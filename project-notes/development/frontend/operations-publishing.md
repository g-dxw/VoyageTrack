# Operations Publishing

## 1. Scope / Trigger

Use this contract when changing `/operations`, `/admin/reviews`, `/admin/resources`,
the public plaza/article/map, or their shared API, authentication and rendering.
Phase one allows ordinary users to browse; operators edit their own drafts and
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
  `{ document: ArticleDocument; assets: Asset[]; name?: string; track?: Track | null; showTitle?: boolean }`.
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

- Pages call `requireOperationsRole` on the server before loading private data.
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
  `PUBLIC_POCKETBASE_URL`. Query keys are limited to page/status/q/revision;
  JSON creation, save, asset metadata and decision bodies use their schemas.
- Responses use private/no-store and Vary Cookie/Authorization. File responses
  retain Content-Type, Content-Length, Content-Disposition, CSP and nosniff;
  upstream cookies and raw diagnostics are not forwarded.
- Required existing runtime keys are `PUBLIC_POCKETBASE_URL`, private `MEILI_URL`
  and `ORIGIN`. For adapter-node uploads, `BODY_SIZE_LIMIT` must accommodate the
  workflow multipart request; existing compose uses Infinity, while the workflow
  itself still enforces its bounds. Do not put private keys in PUBLIC variables.

### Data and editing

- Distances/elevation are meters and duration is **seconds**.
- All mutations carry revision. Accept the complete returned Draft and its new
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

- Platform routes share the monochrome `.homepage-shell` token scope and
  `footer.platform-footer`; the hero and island remain specific to home. Tests
  must distinguish shared chrome from page content rather than asserting that
  the token wrapper disappears on the plaza.
- Preserve desktop header CTA height 40px with scoped component CSS. The
  unlayered `.btn-primary` rule in `css/components.css` overrides a layered
  Tailwind `min-h-10` utility; adding that utility alone does not change its
  computed 36px desktop height. Keep the measured typography regression.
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
- Plaza/map queries always constrain public=true, including authenticated users.
  Preserve existing public/private records and URLs; do not synthesize approval
  history or mix private/shared results into the public plaza.
- Legacy trail/waypoint/comment/share write endpoints are fenced by the hook and
  Go. `/dashboard`, old trail editors and export route into the authorized
  operations flow. Hidden plugin/maintenance settings also have a server role
  guard. Do not reinstate direct-public switches or native writes as a fallback.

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
- Base: a valid GPX with a required submission summary and no cover publishes
  using the consistent missing-cover state. Existing legacy public articles
  remain readable when their publication endpoint returns 404.
- Bad: a stale editor overwrites a newer version; an old review reads a newer
  draft GPX; a publication service outage is presented as missing rich content;
  a normal user's old profile/upload link exposes a creation workflow.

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
