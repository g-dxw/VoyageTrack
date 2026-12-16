import { MEILI_URL } from '$app/env/private'
import { PUBLIC_DISABLE_SIGNUP, PUBLIC_POCKETBASE_URL } from '$app/env/public'
import type { Settings } from '#lib/models/settings.ts'

import PocketBase, { ClientResponseError } from 'pocketbase'
import { isRouteProtected } from '#lib/util/authorization_util.ts'
import { error, redirect } from '@sveltejs/kit'
import { sequence, type Handle } from '@sveltejs/kit/hooks'
import { Meilisearch } from 'meilisearch'
import { locale } from 'svelte-i18n'
import type { Actor } from '#lib/models/activitypub/actor.ts'
import { LOCALE_COOKIE_NAME, resolveLocalePreference } from '#lib/i18n/preference.ts'
import { handleError } from '#lib/util/api_util.ts'
import { apiErrorsAsJson, isApiRequest } from '#lib/server/api_errors.ts'
import { requireSiteAdmin } from '#lib/server/site_settings.ts'
import { requireOperationsRole } from '#lib/server/operations.ts'
import { clientAddress, publicOrigin, settleOnAbort } from '#lib/server/http.ts'
import { limitRequestBodies } from '#lib/server/request_body.ts'

const SEARCH_TOKEN_VERSION = 1;
const SEARCH_TOKEN_TTL_MS = 60 * 60 * 24 * 1000;
const HEALTH_PATH = "/api/v1/health";
// Budget for all PocketBase calls the auth hook makes for one request. Without
// it a hung PocketBase holds the request for undici's 300 s headers timeout.
const AUTH_BACKEND_TIMEOUT_MS = 10_000;

function csrf(allowedPaths: string[]): Handle {
  return async ({ event, resolve }) => {
    const { request, url } = event;
    const forbidden =
      isFormContentType(request) &&
      (request.method === "POST" ||
        request.method === "PUT" ||
        request.method === "PATCH" ||
        request.method === "DELETE") &&
      request.headers.get("origin") !== publicOrigin(url) &&
      !allowedPaths.some(p => url.pathname.startsWith(p));

    if (forbidden) {
      const message = `Cross-site ${request.method} form submissions are forbidden`;
      if (isApiRequest(url) || request.headers.get("accept") === "application/json") {
        return Response.json({ message }, { status: 403 });
      }
      return new Response(message, { status: 403 });
    }

    return resolve(event);
  };
}

function isContentType(request: Request, ...types: string[]) {
  const type = request.headers.get("content-type")?.split(";", 1)[0].trim() ?? "";
  return types.includes(type.toLowerCase());
}
function isFormContentType(request: Request) {
  return isContentType(
    request,
    "application/x-www-form-urlencoded",
    "multipart/form-data",
    "text/plain",
  );
}

// No response (network failure or timeout) or a 5xx: the backend said nothing
// about the request, so nothing can be concluded from it.
function isBackendFailure(e: unknown) {
  return e instanceof ClientResponseError && (e.status === 0 || e.status >= 500)
}

// Answers without calling resolve, so the request is never handled as
// authenticated and neither queued nor exported cookies reach the client.
function backendUnavailable(url: URL) {
  if (isApiRequest(url)) {
    return Response.json({ message: "backend_unavailable" }, { status: 503 })
  }
  throw error(503, "The server is temporarily unavailable")
}

const auth: Handle = async ({ event, resolve }) => {
  let refreshedBearer = false;
  const pb = new PocketBase(PUBLIC_POCKETBASE_URL)
  pb.beforeSend = (url, options) => {
    // Keep a plain object: the SDK reads headers by key after beforeSend
    // (e.g. to JSON-serialize the body), which a Headers instance breaks.
    const headers: Record<string, string> = {}
    for (const [key, value] of Object.entries(options.headers ?? {})) {
      if (key.toLowerCase() !== 'x-forwarded-for') headers[key] = value
    }
    const address = clientAddress(event)
    if (address) {
      headers['X-Forwarded-For'] = address
    }
    return { url, options: { ...options, headers } }
  }
  // event.request.url still carries the /__data.json suffix of client-side
  // navigations, which would hide the page path from the checks below.
  const { url } = event;

  // The health probe reports whether PocketBase is responding, so it must not
  // depend on the token checks and search-token fetch below: those can wait for
  // the full timeout or fail with a 500, and clients only treat 503 as offline.
  if (url.pathname === HEALTH_PATH) {
    event.locals.pb = pb
    return resolve(event)
  }

  // requestKey: null on the calls below is required: the SDK's auto-cancellation
  // replaces the signal of any request that has a key.
  const signal = AbortSignal.timeout(AUTH_BACKEND_TIMEOUT_MS);
  const backendFetch: typeof fetch = (input, init) => settleOnAbort(event.fetch(input, init), signal);

  // Handle API token based auth for API requests
  if (event.request.headers.has("Authorization") && url.pathname.startsWith("/api")) {
    const authHeader = event.request.headers.get("Authorization") as string;
    const apiToken = authHeader.replace("Bearer ", "");
    if (apiToken.startsWith("wanderer_key")) {
      try {
        const authData = await pb.send("/auth/token", {
          method: "POST",
          body: JSON.stringify({
            api_token: apiToken
          }),
          fetch: backendFetch,
          requestKey: null,
          signal,
        })
        pb.authStore.save(authData.token, authData.record)
      } catch (e) {
        // Only a 401 rejects the token; a missing auth endpoint or a backend
        // failure is not a token rejection.
        if (e instanceof ClientResponseError && e.status === 401) {
          return Response.json({ message: "invalid_token" }, {
            status: 401,
            headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' },
          })
        }
        if (isBackendFailure(e)) {
          return backendUnavailable(url)
        }
        throw error(500, "Failed to verify API token " + e)
      }

    } else if (url.pathname.startsWith("/api/v1/operations/") || url.pathname === "/api/v1/trail/import/2bulu") {
      // Operations clients may use a native PocketBase user JWT. Verify it
      // before permissions/search lookup; do not trust a decoded JWT record or
      // fall back to a browser cookie when an explicit bearer is rejected.
      if (!/^Bearer\s+\S+$/i.test(authHeader)) {
        return Response.json({ message: "invalid_token" }, { status: 401, headers: { "cache-control": "private, no-store", "WWW-Authenticate": 'Bearer error="invalid_token"' } });
      }
      pb.authStore.save(authHeader.replace(/^Bearer\s+/i, ""), null);
      try {
        await pb.collection("users").authRefresh({ requestKey: null, fetch: backendFetch, signal });
        refreshedBearer = true;
      } catch (cause) {
        pb.authStore.clear();
        const rejected = cause instanceof ClientResponseError && [401, 403].includes(cause.status);
        return Response.json({ message: rejected ? "invalid_token" : "operations_unavailable" }, {
          status: rejected ? 401 : 503,
          headers: { "cache-control": "private, no-store", ...(rejected ? { "WWW-Authenticate": 'Bearer error="invalid_token"' } : {}) },
        });
      }
    }
  } else {
    // load the store data from the request cookie string
    pb.authStore.loadFromCookie(event.request.headers.get('cookie') || '')
  }


  // Phase-one authoring uses versioned operations endpoints. Go also guards
  // native collection APIs and custom service entrypoints.
  // These two authenticated conversions return a file and never write a trail.
  const convertOnly = event.request.method === "POST" &&
    (url.pathname === "/api/v1/trail/convert" || url.pathname === "/api/v1/trail/import/2bulu");
  if (!convertOnly && !["GET", "HEAD", "OPTIONS"].includes(event.request.method) &&
      /^\/api\/v1\/(?:trail(?:\/|$)|trail-merge(?:\/|$)|waypoint(?:\/|$)|summit-log(?:\/|$)|trail-like(?:\/|$)|trail-share(?:\/|$)|trail-link-share(?:\/|$)|comment(?:\/|$))/.test(url.pathname)) {
    return Response.json({ message: pb.authStore.record ? "operations_legacy_write_disabled" : "operations_auth_required" }, {
      status: pb.authStore.record ? 403 : 401,
      headers: { "cache-control": "private, no-store", vary: "Cookie, Authorization" },
    });
  }

  const secure = publicOrigin(event.url).startsWith("https:")
  let meiliCookie = event.cookies.get('meilisearch_token');
  let meilisearchToken: string | undefined = undefined;
  const currentUserId = pb.authStore.record?.id || 'public';

  if (meiliCookie) {
    const [token, ownerId, version, expiresAtMs] = meiliCookie.split('|');

    if (ownerId === currentUserId && Number(version) === SEARCH_TOKEN_VERSION && Number(expiresAtMs) > Date.now() + 60_000) {
      meilisearchToken = token;
    } else {
      // Identity mismatch (e.g. just logged in/out), stale token version, or expired token
      event.cookies.delete('meilisearch_token', { path: '/' });
    }
  }

  if (!meilisearchToken) {
    try {
      const tokenResponse = await pb.send("/search/token", { method: "GET", fetch: backendFetch, requestKey: null, signal });
      meilisearchToken = tokenResponse.token
      const expiresAtMs = Date.now() + SEARCH_TOKEN_TTL_MS;
      event.cookies.set('meilisearch_token', `${meilisearchToken}|${currentUserId}|${SEARCH_TOKEN_VERSION}|${expiresAtMs}`, {
        path: '/',
        httpOnly: false,
        maxAge: SEARCH_TOKEN_TTL_MS / 1000,
        sameSite: 'lax',
        secure: secure
      });
    } catch (e) {
      if (isBackendFailure(e)) {
        return backendUnavailable(url)
      }
      if (url.pathname.startsWith("/api")) {
        return handleError(e)
      }
      throw error(500, "Failed to invalidate meilisearch token: " + e)
    }

  }

  // validate the user existence and if the path is acceesible
  if (!pb.authStore.record && isRouteProtected(url)) {
    if (url.pathname.startsWith("/api")) {
      return Response.json({ message: "Unauthorized" }, { status: 401 })
    }
    throw redirect(302, '/login?r=' + url.pathname);
  } else if (pb.authStore.record && url.pathname === "/login") {
    throw redirect(302, '/');
  } else if (PUBLIC_DISABLE_SIGNUP === "true" && url.pathname === "/register") {
    throw redirect(302, '/');
  }

  try {
    // get an up-to-date auth store state by verifying and refreshing the loaded auth model (if any)
    if (pb.authStore.isValid && !refreshedBearer) {
      await pb.collection('users').authRefresh({ requestKey: null, signal })
    }
  } catch (e) {
    // The cookie is client-supplied and still unverified, so any other outcome
    // must not continue as authenticated, nor log the user out.
    if (!(e instanceof ClientResponseError && (e.status === 401 || e.status === 403))) {
      return backendUnavailable(url)
    }
    pb.authStore.clear()
    event.cookies.delete('meilisearch_token', { path: '/' });
  }

  let settings: Settings | undefined;
  let actor: Actor | undefined;

  if (pb.authStore.record) {
    try {
      settings = await pb.collection('settings').getFirstListItem<Settings>(`user="${pb.authStore.record.id}"`, { requestKey: null, signal })
      actor = await pb.collection("activitypub_actors").getFirstListItem(`is_local=1&&user='${pb.authStore.record.id}'`, { requestKey: null, signal })
    } catch (e) {
      if (isBackendFailure(e)) {
        return backendUnavailable(url)
      }
      throw e
    }
  }
  const meiliHost = MEILI_URL;
  if (!meiliHost) {
    throw error(500, "Missing MEILI_URL");
  }
  const ms = new Meilisearch({ host: meiliHost, apiKey: meilisearchToken });

  event.locals.ms = ms
  event.locals.pb = pb
  event.locals.user = pb.authStore.record
  if (event.locals.user) {
    event.locals.user.actor = actor?.id
  }
  event.locals.settings = settings

  const legacyTool = url.pathname.replace(/\/$/, "");
  const siteSection = legacyTool.match(/^\/settings\/(map|search|categories)$/)?.[1];
  if (siteSection) {
    await requireSiteAdmin(event, true);
    redirect(303, `/admin/settings/${siteSection}${url.search}`);
  }
  if (legacyTool === "/settings/plugins" || legacyTool === "/settings/maintenance/similar-trails") {
    await requireOperationsRole(event, "operator");
    const target = legacyTool === "/settings/plugins" ? "/admin/plugins" : "/admin/similar-trails";
    redirect(303, target + url.search);
  }

  if (url.pathname === "/dashboard" || /^\/trail\/edit(?:\/|$)/.test(url.pathname) || url.pathname === "/settings/export") {
    await requireOperationsRole(event, "operator");
    if (url.pathname === "/dashboard") redirect(303, "/operations");
    const legacyId = url.pathname.match(/^\/trail\/edit\/([a-zA-Z0-9]{15})$/)?.[1];
    redirect(303, legacyId ? `/operations/new?trailId=${encodeURIComponent(legacyId)}` : "/operations/new");
  }

  const normalizedLocale = resolveLocalePreference(
    event.cookies.get(LOCALE_COOKIE_NAME),
    settings?.language,
    event.request.headers.get('accept-language'),
  )
  await locale.set(normalizedLocale)
  if (pb.authStore.record) {
    pb.authStore.record.language = normalizedLocale;
  }

  const response = await resolve(event)

  // send back the default 'pb_auth' cookie to the client with the latest store state
  const pbCookie = pb.authStore.exportToCookie({ httpOnly: false, secure: secure, sameSite: "Lax" });
  if (pbCookie) {
    response.headers.append('set-cookie', pbCookie);
  }


  return response
}

const removeLinkFromHeaders: Handle =
  async ({ event, resolve }) => {
    const response = await resolve(event);
    response.headers.delete('link');
    return response;
  }


export const handle = sequence(apiErrorsAsJson, limitRequestBodies, csrf(['/api/v1']), auth, removeLinkFromHeaders)
