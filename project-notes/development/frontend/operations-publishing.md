# Operations Publishing

## 1. Scope / Trigger

Use this contract when changing `/admin`, `/operations`, `/admin/reviews`, `/admin/resources`,
`/admin/plugins`, `/admin/similar-trails`,
the public plaza/article/map, or their shared API, authentication and rendering.
Signed-in users can upload and request publication of their personal tracks; operators can create standalone drafts and
reviewers decide submitted versions. Homepage curation remains an independent grant.
The Go workflow owns authorization and publication. Web never uses a superuser
credential to author or approve on behalf of the current user.

## 2. Signatures

- `lib/models/operations.ts`: Zod schemas and inferred `Permissions`, `Draft`,
  `Review`, `Publication`, `Asset`, `ArticleDocument`, `ContentBlock` and `Track`.
- `lib/util/operations_api.ts`: typed client functions; every call uses
  `/api/v1/operations/` and `cache: "no-store"`. `OperationsAPIError(status, code)`
  preserves the HTTP status; `operationsErrorKey(cause)` maps safe display copy.
- `lib/server/operations.ts`: `operationsPermissions(pb)`,
  `requireOperationsRole(event, "operator" | "reviewer")`, draft/review load helpers.
- `routes/api/v1/operations/[...path]/+server.ts`: allow-listed GET, POST, PUT,
  PATCH and DELETE forwarding to the same suffix below PocketBase `/operations/`.
- `components/publishing/article_renderer.svelte`:
  `{ document: ArticleDocument; assets: Asset[]; name?: string; track?: Track | null; showTitle?: boolean; mapCover?: Snippet }`.
- `components/publishing/track_preview.svelte`: authenticated GPX fetch/parse;
  `readonly_map.svelte` binds GPX to a preview Trail via `map_preview.ts`.

The principal wire shapes are:

```ts
type ArticleDocument = { summary: string; coverAssetId: string; blocks: ContentBlock[] };
type ContentBlock = {
  id: string; type: "text" | "media" | "waypoint"; title: string;
  html?: string; assetIds?: string[];
  point?: { name: string; description: string; lat?: number; lon?: number; distance?: number };
};
type Permissions = { canOperate: boolean; canReview: boolean };
// Draft contains id/name/revision/status/document/track/assets/trailId/reason/created/updated.
// Review contains a frozen Draft in snapshot, plus its own revision/status/decision metadata.
```

## 3. Contracts

### Identity and requests

- Operator and review pages call `requireOperationsRole` on the server before loading private data.
  It checks a valid PocketBase session whose record ID equals `locals.user.id`,
  then asks Go for the specific grant. Profile fields such as `role` or `admin`
  never grant authoring or review access.
- Layout permission data is `{ userId, canOperate, canReview }`. A client menu
  may show a capability only while its `userId` matches the current identity.
  Optional navigation lookup failures hide those entries; protected page failures
  remain visible HTTP failures.
- Mutations with browser cookies require the exact same `Origin`. An absent
  Origin is allowed only for an explicitly authenticated Authorization request;
  a cross-origin request is rejected even with Authorization.
- `hooks.server.ts` verifies native `Bearer <PocketBase user JWT>` for operations
  via `users.authRefresh` before any search/permission lookup. It never trusts
  decoded JWT claims or falls back to cookies after rejecting an explicit token.
  Existing `wanderer_key...` authentication still uses `/auth/token`.
- The proxy forwards only current-user authorization to the configured
  `PUBLIC_POCKETBASE_URL`. Query keys are limited to `trails` for personal publication
  history and page/status/q/revision for other routes;
  JSON creation, save, asset metadata and decision bodies use their schemas.
- Responses use private/no-store and Vary Cookie/Authorization. File responses
  retain Content-Type, Content-Length, Content-Disposition, CSP and nosniff;
  upstream cookies and raw diagnostics are not forwarded.
- Required existing runtime keys are `PUBLIC_POCKETBASE_URL`, private `MEILI_URL`
  and `ORIGIN`. For adapter-node uploads, `BODY_SIZE_LIMIT` must accommodate the
  workflow multipart request; existing compose uses Infinity, while the workflow
  itself still enforces its bounds. Do not put private keys in PUBLIC variables.

### Data and editing

- The owner's `/profile/@handle/trails` page offers a private upload library alongside
  historical trails. The shared `track_import_form.svelte` accepts a file or a public
  2bulu share message. Only the exact POST conversion route is exempt from the legacy
  trail write guard for 2bulu. Authenticated `/personal-tracks` list, upload, download
  and delete calls require ownership, independent of publication roles. See
  [personal track imports](2bulu-import.md) for the runtime and API contract.
- Only the owner's explicit action creates or reopens a personal draft. Its editor at
  `/profile/@handle/trails/publish/{id}` checks the session and own profile before
  loading `/personal-drafts/{id}`. Use `Draft.personal` for draft, media, preview and
  submit paths. A member can edit the working route, but not replace the original
  file or open the operator workspace without a grant.
  Reviewers see a frozen submission only after explicit submission. Keep management
  links off the public article. On the owner's history tab, match each page to
  `/personal-publications?trails=...` and use the working status for its action,
  even after the private upload is deleted.
- `operations/draft_editor.svelte` is shared by both workspaces. Use the same
  `RouteCanvas` and `RouteStage` for blank drawings and changes to an existing route.
  Pin positions project onto actual GPX segments, never across a gap. The marker list
  is sorted by distance and numbers only visible, located pins. Keep the document's
  author-defined block order, stable IDs and photo references independent of numbering.
- Route history stays in memory until Apply. Save the working GPX and document as a
  single revision via multipart PUT when geometry changed; use JSON for content alone.
  Original personal downloads are immutable. An edited preview must prefer draft
  geometry and the edited pin list, including an explicitly empty list.
- Distances/elevation are meters and duration is **seconds**.
- Edits and submissions carry revision. Accept the complete returned Draft and its new
  revision. Pending is read-only. A 409 preserves local text, order and selection
  until the user explicitly chooses discard/reload. Reload the article and its
  revision together, including when the conflict occurs in the inline library.
- Publishing updates the public snapshot only after approval. Editing a published
  draft must not update the currently public article immediately.
- Arrays (`assets`, `blocks`, list `items`) are arrays even when empty; absent GPX
  is `track: null`. Decode responses with the shared schema.
- Upload maximum is 20 MiB per image/track. Web parses at most 1 MiB of JSON and
  rejects declared multipart payloads above 21 MiB before form parsing; Go has its
  own body and file limits. Web converts FIT/TCX/KML/KMZ to GPX with `fromFile`;
  Go re-parses GPX and derives metrics.
- Documents have at most 100 ordered blocks. Block IDs match
  `^[A-Za-z0-9_-]{1,80}$`, consistently in Web and Go. Current shared limits include
  name/title 255, summary/caption/review reason 4000 and asset waypoint metadata 80.
  UI inputs may use a smaller limit. Preserve point coordinates and asset order.
- Asset categories `sandbox`, `diagram`, `photo`, `waypoint` describe intended
  use; SVG is a format, not a category. Asset references store IDs, not HTML or
  public file URLs. Sandbox artwork is a static rendered image in this phase.

### Rendering, maps and compatibility

- Only public routes use `.homepage-shell`, the public header and footer.
  The `(workspace)` SvelteKit layout owns `/admin`, `/admin/*` and `/operations*`;
  their public URLs stay unchanged. Its shadcn-svelte sidebar becomes a sheet on
  mobile. The account menu and workspace share one login and theme.
- The public, personal and management headers share the same account menu. The
  first row pairs the username with “Personal center” and links to the owner's
  profile. It is followed by personal settings, open workspace (only for a
  granted user) and logout. On mobile these actions are also in the avatar menu,
  separate from the public navigation drawer. A signed-in user's own
  `/profile/@handle` pages and `/settings/*` reuse the same `workspace_shell.svelte`
  as admin, with a separate menu (`personal_navigation.ts`). Only the server's
  `isOwnProfile` result switches a profile into this layout. Other profiles retain
  the public navigation and never display private account fields or editing controls.
  Local follows use the current PocketBase session and accepted relationships only;
  remote collections keep the existing federation cursor flow.
- The `/admin` overview verifies the authenticated record and requests only
  granted data. Show real counts, not placeholder analytics; never serialize
  entire draft bodies, private assets or submission snapshots in overview data.
  Menu visibility is not authorization. Each page and action still needs its own
  PocketBase grant checks. Homepage editors are not automatically reviewers.
- Keep the public desktop header login button 40px high. Check mobile width,
  keyboard access, theme switching and the path back to the public site.
- Article rendering is a pure display component shared by preview, review and
  public pages. Text and point HTML use `sanitizeHTML` immediately at the sink.
  Only permission-checked `/api/v1/operations/assets/{id}/{filename}` URLs may be
  image sources (`publicationAssetURL`). Display SVG with an img element; never
  inject SVG or unrestricted image HTML into the DOM.
- Operators preview `/drafts/{id}/track`; reviewers use the immutable
  `/reviews/{submissionId}/track`. A reviewer must never load the current draft
  GPX through an old submission.
- The map component consumes loaded geometry through `Trail.expand.gpx` and the
  active trail index. Passing an unused GPX prop to the old map wrapper gives a
  blank route; preserve the `mapPreviewTrail` adapter and its regression test.
- Public article/map loaders use `readPublishedArticle`: only 404 returns null
  and selects a sanitized legacy view. An unavailable service must not silently
  appear to be a legacy article. Optional card artwork may fail independently of
  the article page; it is not the authority for publication state.
- Use the edited point list for previews, the submitted list for reviews and
  the approved list for readers. An empty list overrides GPX and legacy points.
- Plaza cards use the title, summary and cover copied to the trail at approval.
  Do not load a full article for every card.
- `components/trail/cover/card.ts` selects artwork for the plaza, featured trails,
  profile history, personal uploads and operator drafts (including media mode).
  `card_cover.svelte` shares one 3:4 presentation. Keep the title inside the cover,
  management actions and status outside it, and the original upload independent
  from edits to its working copy. A selected image takes precedence over a map;
  missing or failed media must not expose a different version of the trail.
- `route_cover.svelte` renders the route, profile and measurements. Only full-size
  public cards use third-party tiles and reverse geocoding. Small list thumbnails
  prefer the stored outline. Private history uses the authorized search polyline;
  visible uploads and drafts request `GET /api/v1/operations/{personal-tracks|drafts}/{id}/cover`.
  The proxy samples the corresponding protected `/track` using the caller's own
  identity, returning at most 480 points and metrics with private/no-store headers.
  Never substitute the public `/trail/{id}/cover` endpoint for a private file.
  The interactive viewer shares the palette, line and profile, not the 3:4 layout.
- `/map/trail/[handle]/[id]` is the canonical viewer for the plaza, homepage and
  sharing. `/trail/view/[handle]/[id]` remains a compatible entry using the same
  loader and component. Do not link the two views to each other. Keep `/print`
  independent. The viewer has one toolbar and one full-width `ReadonlyMap` with
  basemap switching, geolocation and configuration-gated terrain/sandbox controls.
  Public tracks default to TraceBloom; private tracks use the site basemap and
  skip public cover and geocoding calls. Reuse the loaded GPX for all interactions.
  Keep the profile directly below the interactive map, not in the independently
  scrolling information pane. Narrow screens stack map, profile, then information.
  Show the editor's numbered stops by default, clustering dense points on zoom.
  Text-only and map-hidden stops remain in the list without a numbered marker.
  Browser bookmarks and share URLs are public-route-only and omit query tokens.
- Public list cards show the stored polyline first. Visible cards mount a noninteractive
  map, fetch `GET /api/v1/trail/{id}/cover` (public default covers only, at most
  480 samples, no raw XML, timestamps or notes) and release the map offscreen.
  If tiles fail, keep the vector outline and measurements; allow retry on detail.
- A plaza card is one 3:4 link, with no separate details panel. Hover and keyboard
  focus reveal the detail action; only the map or photo scales. The map byline
  uses location, route date and author. Prefer the author's location, then the
  locally resolved start area. Only when both are missing may a visible public map
  send one point rounded to two decimal places to the reverse-geocoding proxy,
  not the GPX. A failed lookup must not block rendering or navigation.
- Prefer published measurements. Use the file moving timer or moving intervals
  on the original segments, never wall-clock duration, for motion and pace.
  Missing values stay unavailable; distinguish estimated and assigned difficulty.
- Plaza/map queries always constrain public=true, including authenticated users.
  Preserve existing public/private records and URLs; do not synthesize approval
  history or mix private/shared results into the public plaza.
- The plaza filters by start area before pagination. Province and city are each
  valid stopping points; municipalities skip the duplicate city. Use the grouped
  `public_trail_regions` view with the same category exclusions as the list.
  Apply `1797508800_public_trail_regions.go` before Web: it backfills public
  starts from WGS84 coordinates offline, falling back to unambiguous legacy
  locations. Saves refresh these fields; making a route private clears them.
- Personal settings contain profile, account, privacy (including optional automatic
  geolocation), language/units and notifications. Web discovery is configured under
  `/admin/settings/map`, `/admin/settings/search` and `/admin/settings/categories`.
  Legacy `/settings/{section}` links check the site grant before redirecting.
- Deploy the DB migration before Web. A PocketBase superuser grants access by adding
  the verified website user ID to `site_admins.user`. There is no automatic grant
  for any username, operator, reviewer or homepage editor. A site grant alone gives
  no publishing powers. Neither native collection is open to website accounts.
- `GET /site/settings` supplies public defaults and the current caller's permission.
  `PUT /api/v1/admin/settings/{section}` checks the browser origin and forwards only
  the current identity. Go rechecks the grant, validates one section and compares the
  revision within the same transaction. A stale document returns 409, not an overwrite.
  Map provider credentials are write-only and encrypted with the deployment encryption
  key. The tile proxy falls back to the legacy server environment only if unset.
  Custom map style/terrain URLs and a fixed map center are public; never seed from
  personal records. Explicit map links take priority over the site view.
- Use the same site visibility and ordering for guests and signed-in visitors.
  Apply hidden category/subcategory filters before paging in PocketBase and
  Meilisearch discovery, not to direct links, owner exports or administrative assets.
  Hiding does not rewrite published records. Retain legacy personal APIs for older
  clients. Search placement only groups supported controls, never search values.
- Operator tools live under
  `/admin/plugins` and `/admin/similar-trails`, not in either settings menu.
  Both pages require the operator grant; review or homepage access alone is
  insufficient. The previous settings URLs redirect after authorization.
- The plugin OAuth redirect URI `/settings/plugins/oauth/callback` is registered
  externally and checked by Go. Serve it inside the workspace, consume the state
  there and return to `/admin/plugins` without forwarding the code. Manage only
  the current account's connections. Do not reset hidden import preferences.
- Legacy trail/waypoint/comment/share write endpoints are fenced by the hook and
  Go. `/dashboard`, old trail editors and export route into the authorized
  operations flow. Similar-track comparison uses only Go's read-only
  `maintenance-groups` suggestion for authored and editable tracks. Never expose
  direct merges, plugin sync imports or mass category rewrites around review.

## 4. Validation & Error Matrix

| Boundary / condition | Required behavior |
|---|---|
| Anonymous protected page | Login redirect with encoded return path |
| Authenticated user without the required grant | 403 |
| Role service or malformed response failure | 503; no inferred grant |
| Rejected native bearer | Safe 401; no cookie fallback |
| Native bearer verification service failure | Safe 503 |
| Cookie mutation missing Origin / different Origin | 403 before forwarding |
| Unsupported route / traversal | 404 |
| Invalid JSON, revision, metadata or track | 400 (backend may use 415/422) |
| Oversized upload/JSON | 413 at Web boundary |
| Stale revision / pending edit / already changed decision | Preserve 409 and local edits |
| Publication 404 | Sanitized legacy article fallback |
| Publication 503 | Article load fails explicitly |
| Failed cover / media / map | Localized placeholder or retry; no fake success |
| Raw backend text / credentials in failure | Discard; expose only stable operations_* code |

## 5. Good / Base / Bad Cases

- Good: an operator saves ordered text/media/point blocks, submits, receives a
  return reason, edits and resubmits; a reviewer approves that frozen version;
  anonymous users see the approved article and its map.
- Base: a valid GPX with a required submission summary and no selected cover
  publishes with the live route cover. Existing legacy public articles
  remain readable when their publication endpoint returns 404.
- Bad: a stale editor overwrites a newer version; an old review reads a newer
  draft GPX; a publication service outage is presented as missing rich content;
  a normal user edits an operator draft, another member's upload, or a public trail directly.

## 6. Tests Required

- `hooks.server.test.ts`: real local HTTP backend verifies native bearer success,
  rejection and outage, existing API Key behavior and direct settings guards.
- `operations_api.test.ts` and the operations proxy `server.test.ts`: schema
  validation, revision/status preservation, cross-origin denial, no privileged
  fields, protected response headers, safe errors and 404-only article fallback.
- Operations editor state tests: deep copy prevents mutation of saved snapshots,
  media/point reorder preserves references, and media blocks store only IDs.
- Publishing tests: safe URLs and sanitized text, public-only filters and hostile
  query inputs, ordered sections, map geometry/points and empty publication points.
- Catalog checks must cover both English and Chinese, including dynamic category
  and state labels. Re-merge worker translation maps before the final catalog run.
- Built application browser coverage uses a **dedicated synthetic** DB/search/Web
  stack and test-owned ordinary/operator/reviewer accounts. Exercise GPX and
  raster/SVG upload, rich edits/reload, return/resubmit/approve, public article/map,
  pending locks, conflicts, changed-published-draft isolation and private files.
  Verify desktop and 390px layout with no document overflow.
- Never run the shared legacy Test-account setup/teardown on a human-owned or
  production database. Older tests expecting direct native trail creation or an
  unrestricted user center require explicit fixture/expectation migration; do not
  skip them merely to make the suite green. A passing focused workflow is not a
  claim that the entire historical browser suite passed.

## 7. Wrong vs Correct

Wrong — a successful decode or stale menu state grants access, a service failure
silently drops approved content, or a review fetches mutable source data:

```ts
if (user.role === "operator") showUpload();
const publication = await readPublishedArticle(id).catch(() => null);
const reviewTrack = `/api/v1/operations/drafts/${review.draftId}/track`;
```

Correct — authorize at the server, bind navigation to the current identity,
allow only the documented 404 fallback, and load submitted bytes:

```ts
await requireOperationsRole(event, "operator");
const canOperate = permissions.userId === currentUser?.id && permissions.canOperate;
const publication = await readPublishedArticle(id, event.fetch); // null only on 404
const reviewTrack = `/api/v1/operations/reviews/${review.id}/track`;
```

Wrong: `{@html svgSource}` or `{@html block.html}`.
Correct: `<img src={publicationAssetURL(asset)} alt={asset.title} />` and
`{@html sanitizeHTML(block.html)}`.
