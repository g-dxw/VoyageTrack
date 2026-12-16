# Operations Publishing

## 1. Scope / Trigger

Use this spec when changing trail authoring, role grants, submitted reviews, article/media delivery, or any legacy route that writes trail content. Signed-in users can maintain a private GPX library and request publication of their uploads. Operators can also create standalone drafts. Reviewers decide submitted versions. Homepage curation remains a separate permission.

Owners: `db/routes/operations.go`, `db/routes/operations_review.go`, `db/util/operations_svg.go`; registration is centralized in `db/main.go`. Schema: `db/migrations/1793750400_operations_publishing.go`. Browser consumers use `web/src/lib/models/operations.ts` and the SvelteKit `/api/v1/operations` proxy. No service account or elevated credentials belong in that proxy.

## 2. Signatures (API and database)

Backend registration:

```go
func RegisterOperationsRoutes(r *router.Router[*core.RequestEvent])
func RegisterOperationsGuards(app core.App)
func OperationsLegacyWriteDisabled(e *core.RequestEvent) error
func ValidateOperationsSVG(data []byte) error // package util
```

All Go paths below start with `/operations`; Web uses `/api/v1/operations` with the same suffix.

| Method and suffix | Payload / response |
|---|---|
| `GET /permissions` | `{canOperate, canReview}`; anonymous gets false/false |
| `GET /personal-tracks?page=` | Current user's private tracks, newest first, 20 per page; optional `publication: {id,status,reason,trailId}` |
| `POST /personal-tracks` | Multipart `{name,file}` with GPX → 201 `{id,name,created,track}` |
| `GET /personal-tracks/{id}/track` | Owner's GPX only; another user receives 404 |
| `DELETE /personal-tracks/{id}` | Owner only → `{id}` |
| `POST /personal-tracks/{id}/draft` | JSON `{}` → `{id}` of the existing or new application; no submission |
| `GET /personal-publications?trails=id1,id2` | Current owner's personal applications for up to 100 published trail IDs → `Array<{id,status,reason,trailId}>` |
| `/personal-drafts/{id}` | Same GET/PUT, GET track, POST submit and asset mutations as `/drafts/{id}`; only the owner of a personal draft; no replacement of the original upload |
| `GET /drafts?page=&status=&q=` | Own operator `ListResult<Draft>` |
| `POST /drafts` | JSON `{name?, trailId?}` → `Draft`; optional own legacy adoption is idempotent |
| `GET /legacy-trails?page=` | Own `ListResult<{id,name,public,distance,elevation_gain}>` |
| `GET /drafts/{id}` | Own current `Draft` |
| `PUT /drafts/{id}` | JSON `{revision,name,document}` or multipart `{changes: JSON of the same object, file: edited GPX}` → full updated `Draft` |
| `POST /drafts/{id}/track` | Multipart `{revision,file}` with GPX → full updated `Draft` |
| `GET /drafts/{id}/track` | Owning operator's current GPX |
| `POST /drafts/{id}/assets` | Multipart `{revision,file,category,title,caption,waypoint?}` → `Draft` |
| `PATCH /drafts/{id}/assets/{assetId}` | JSON `{revision,category,title,caption,waypoint?}` → `Draft` |
| `DELETE /drafts/{id}/assets/{assetId}?revision=` | → `Draft` |
| `POST /drafts/{id}/submit` | JSON `{revision}` → pending `Draft` |
| `GET /reviews?page=&status=` | Reviewer `ListResult<Review>` |
| `GET /reviews/{id}` | Reviewer `Review` with frozen snapshot |
| `GET /reviews/{id}/track` | Reviewer GPX copied into that exact submission |
| `POST /reviews/{id}/decision` | JSON `{revision,decision:'approve'|'return',reason?}` → `Review` |
| `GET /published/{trailId}` | Anonymous current approved `Publication`, or404 |
| `GET /assets/{assetId}/{filename}` | Exact protected immutable image file |

Collections:

| Collection / fields | Native access |
|---|---|
| `content_operators`: unique required `user → users` | All five rules nil; superuser provisions grants |
| `content_reviewers`: unique required `user → users` | Independent locked reviewer grants |
| `personal_tracks`: required `owner → users`, `name`, `track`, protected `gpx`, `created` | All native rules nil. Deleting the owner cascades. |
| `trail_drafts`: `owner`, `author`, optional unique `trail` and `personal_track`, `name`, `revision`, `status`, `document`, `track`, protected `gpx`, `reason`, `published` | All native rules nil |
| `trail_assets`: `owner`, `draft`, protected immutable `file`, `category`, `title`, `caption`, `waypoint` | All native rules nil |
| `trail_submissions`: `owner`, `draft`, `trail`, `reviewer`, decision `revision`, `source_revision`, frozen `snapshot`, protected copied `gpx`, `status`, `reason`, `reviewed_at` | All native rules nil; unique pending submission per draft |
| `waypoints.operations_draft` | Identifies managed point records; existing read rules retained |
| `trails.operations_cover`, `operations_cover_asset` | Identify the approved cover derivative in legacy `photos`; photo capacity100 reserves one managed slot alongside99 historical photos |

Migration does not grant roles, delete old trails, change historical read rules, or fabricate approvals.

`db/routes/personal_tracks.go` and `db/migrations/1797379200_personal_tracks.go` isolate personal uploads from publication. The caller must be an authenticated `users` record. Its ID is the only owner source and scopes every query, even for operators and reviewers. Validate GPX and derive metrics before saving a single record; never create a trail, search document, draft or submission from this endpoint.

`db/routes/personal_publication.go` and `1797382800_personal_publication.go` bind at most one application to a personal upload. The draft carries a separate GPX copy and the member's local actor. Only explicitly registered member routes accept the owner check without an operator grant, and only for drafts with a nonempty `personal_track`. The submission snapshot includes only referenced images for these drafts. The original GPX is never redacted by editing waypoint blocks.

Pending applications block source deletion. Deleting an unpublished upload also removes its draft, submissions and images. A published application survives removal of the private source. Its owner can access the current draft from personal publication history; the approved article response has no owner-only editing link. Account deletion removes personal applications and their dependent records in the account transaction.

## 3. Contracts (roles, payloads, files, environment)

### Provision and revoke roles

1. Sign in to the target PocketBase superuser dashboard at its `/_/` path. Confirm the intended environment.
2. Open `content_operators`, create a record, and select the intended authenticated `users` record in `user`.
3. For a reviewer, independently create `content_reviewers.user`. Explicitly granting both roles is possible; one grant never implies the other. `homepage_editors` grants neither.
4. Revoke by deleting that specific grant. The next request checks the current database grant; a prior UI capability or still-valid user token does not retain the role.

Equivalent native requests require a **superuser** token:

```http
POST /api/collections/content_operators/records
Authorization: <superuser-token>
Content-Type: application/json

{"user":"<users-record-id>"}
```

Use `content_reviewers` for the independent review grant. Normal users cannot read or modify these collections. Never store role flags in user-writable settings or auto-promote the first account. Server mutations recheck grants within their transaction. Superusers retain controlled maintenance access; Web users authenticate as ordinary `users` records with explicit grants.

### DTO and document shape

```ts
type ArticleDocument = {
  summary:string;coverAssetId:string;blocks:ContentBlock[];
  details?:{location:string;difficulty:''|'easy'|'moderate'|'difficult';category:string;subcategory:string;tags:string[]};
};
type ContentBlock = {
  id:string; type:'text'|'media'|'waypoint'; title:string;
  html?:string; assetIds?:string[];
  point?:{name:string;description:string;lat?:number;lon?:number;distance?:number;icon?:string;hidden?:boolean};
};
type Draft = {
  id:string; name:string; revision:number; personal?:boolean;
  status:'draft'|'pending'|'returned'|'published';
  document:ArticleDocument;
  track:null|{filename:string;date:string;distance:number;elevation_gain:number;
    elevation_loss:number;duration:number;lat:number;lon:number};
  assets:Asset[]; trailId:string; reason:string; created:string; updated:string;
};
type Asset = {
  id:string;draftId:string;filename:string;
  category:'sandbox'|'diagram'|'photo'|'waypoint';
  title:string;caption:string;waypoint?:string;url:string;
};
```

- `Review` adds `id,draftId,revision,status,reason,ownerName,created,reviewedAt,trailId,snapshot:Draft`; decision status is `pending|approved|returned`. Its status is authoritative, not the pre-submit draft status inside the snapshot.
- `Publication` is `{submissionId,trailId,name,document,track,assets,author:{name,handle},publishedAt}`. Only currently referenced approved assets are included.
- Lists are `{page,perPage,totalItems,totalPages,items}` with20 items/page. Empty `blocks`, `assets`, and `items` are `[]`, never null. Missing draft GPX means `track:null`.
- Metrics are meters and **seconds**. Date is `YYYY-MM-DD` when available. Backend parses and calculates GPX metrics even when Web converted another format to GPX.
- A multipart PUT validates the edited GPX, recomputes metrics and commits the file
  and article under one ownership and revision check. It never writes `personal_tracks`.
  A pending draft is immutable. Only approval materializes the submitted details and
  visible, geolocated points in the public trail. Hiding a point does not redact GPX.
- Every content/track/media mutation returns the full draft and revision from its own write transaction. A later save must not supply the revision used for submission. Client-supplied owner, author, or public fields are rejected, not trusted.
- Article limit100 blocks; block IDs unique `[A-Za-z0-9_-]{1,80}`. Names/titles at most255 Unicode code points, summary/caption/reason4000, media waypoint association80. Library at most99 images; block media references at most99. All references must belong to the same owning draft.
- Article and point HTML uses current `util.SanitizeHTMLText`, including its existing link policy; do not broaden legacy `trails.description` to embed arbitrary media. Render uploaded media separately by asset ID.

### State and immutable publication

`draft → pending → returned|published`; returned content can be changed and resubmitted. All pending mutation paths return409. Submit requires name, summary, and valid GPX; cover is optional. Same-source duplicate submission reuses one pending snapshot.

Each submission freezes document order, metadata, and a separately copied GPX. Files are immutable; metadata may change in a later draft but old review/public metadata comes from the snapshot. Any asset in a submitted snapshot cannot be deleted or overwritten. Replacements create new asset IDs.

Editing published content changes current draft state to `draft`, retaining the `published` submission pointer. Until the next approval, public article/files/GPX remain the previous approved version. Approval atomically saves the snapshot to the bound legacy trail, or creates one; repeated same approval does not create a second trail. Adoption preserves the original trail ID/URL.

Approval uses normal model saves so polyline, search, and federation handlers run. It replaces only waypoints marked with that draft, preserving historical waypoints. Cover sync copies only the approved cover to `photos[0]`, sets `thumbnail=0`, and replaces/clears only its managed derivative while preserving historical photos and private asset sources. Existing SVG photo/thumbnail fallback remains valid.

A pre-commit storage failure keeps the submission pending and rolls back all trail/point/decision writes. A post-commit downstream hook failure is logged and reconciled against the saved decision; permission/conflict errors are never converted into successful reads. Retrying a committed approval must remain idempotent.

### Private and public file boundary

`Asset.url` is `/api/v1/operations/assets/{id}/{encodedFilename}`. Authorization is:

- Owning operator for an operator draft, or the owning member for a personal draft.
- Reviewer for assets contained in a submitted snapshot; never for later unsubmitted uploads.
- Anonymous access only when referenced by the current approved document and its trail **and author** pass actual anonymous `CanAccessRecord` view rules with no caller auth/share query.

Native PB file paths remain denied for new locked/protected collections, even with an owner's file token. Reviewers use `/reviews/{id}/track`, never a historical permission to fetch mutable `/drafts/{id}/track`. Responses are no-store; SVG uses sandbox CSP and `nosniff`, delivered via `<img>`.

Images are at most20 MiB, JPEG/PNG/WebP or validated static SVG. MIME selects the normalized filename extension. SVG allow-list accepts ordinary static vectors, gradients, and local fragment references; reject script/event/style/foreign HTML/animation/directives, external/data references, and CSS escapes. Do not inject SVG into DOM.

### Legacy write fences and runtime

After the workflow schema exists, native human create/update/delete hooks deny trails, waypoints, summit logs, comments, likes, and trail shares for normal users, including operators. Custom merge/category-remap writes are fenced, and old plugin import sync/cron cannot write around review. Imports intended for publication must target drafts. Preserve trusted internal/federation/derived `app.Save` behavior; do not install a global model-save prohibition. Superuser maintenance and old unit-fixture schemas without this migration retain their intended paths.

Runtime uses existing `POCKETBASE_ENCRYPTION_KEY` (32 characters), `MEILI_URL`, `MEILI_MASTER_KEY`, and `ORIGIN`. No CDN or Agent/MCP environment is introduced. For tests, use a fresh isolated PB directory and search service; never run old shared teardown/migrations against a human database.

## 4. Validation & Error Matrix

Errors use `router.ApiError` with matching stable `message` and `data.code`; never expose database diagnostics.

| Condition | Result |
|---|---|
| Anonymous permission summary | 200 false/false |
| Auth required / missing current role | 401 `operations_auth_required` /403 `operations_permission_required` |
| Wrong owner / hidden or inaccessible file/article | 404 `operations_not_found` |
| Malformed/unknown JSON fields, invalid references/category/coordinates | 400 `operations_invalid_request` |
| Invalid GPX / image / SVG | 400 `operations_invalid_track` / `operations_invalid_image` / `operations_invalid_svg` |
| Missing name/summary/track on submit | 400 `operations_submission_incomplete` |
| Image too large / too many assets | 400 `operations_file_too_large` / `operations_too_many_assets` |
| Stale editable revision | 409 `operations_revision_conflict` |
| Pending mutation / conflicting completed decision | 409 `operations_review_pending` / `operations_review_decided` |
| Delete submitted asset / currently referenced asset | 409 `operations_asset_locked` / `operations_asset_in_use` |
| Existing bound author changed | 409 `operations_owner_changed` |
| Legacy native/custom user content write | 403 `operations_legacy_write_disabled` |
| Unexpected DB/rule/storage failure | 503 `operations_unavailable`, server-side diagnostic log |

A repeated completed matching decision returns the saved200 result. Return requires a nonempty reason; a different completed reason or opposite decision conflicts.

## 5. Good / Base / Bad Cases

- **Good:** operator uploads GPX and private static sandbox/diagram media, saves ordered text/media/point blocks, submits, receives a return reason, corrects and resubmits; reviewer approves; anonymous article/map/card use that approved version.
- **Base:** new draft returns empty arrays and null track; summary may be empty until submit; cover is optional; legacy public trails without approved articles still use the existing safe read-only presentation.
- **Bad:** another operator references an owned asset from a different draft; ordinary user flips `trails.public`; reviewer reads an unsubmitted replacement GPX; a stale editor overwrites the pending version; an unused image becomes public merely because its draft was published. All are rejected or remain private.

## 6. Tests Required (assertion points)

Use real migrations, real auth/file tokens, native PB routes, and temporary databases. `db/tests/permissions/operations_test.go` covers:

1. Role separation, native locked collections, same-owner lists, empty arrays/null, foreign owner denial, custom merge/remap fences, and immediate revocation.
2. Backend GPX metrics/point import and seconds; unsafe HTML cleaning; stale409; pending immutability; duplicate submission/approval; immutable reviewer GPX and metadata; private native file/file-token denial; cross-draft assets; public filtering; later draft edits leaving publication unchanged.
3. Own legacy adoption preserving URL, unsafe SVG/coordinates, required return reason, resubmission, actual anonymous rules, and reviewer revocation.
4. Forced storage failure after a trail save rolls everything back and permits retry.
5. Approved cover synchronization/thumbnail selection; replacements/clearing preserve historical photos/private sources and cannot publish an unapproved cover.
6. Forced post-commit downstream failure returns the saved approval; retries create only one trail.

`db/util/operations_svg_test.go` asserts static vectors/local gradients accepted and active/remote/CSS-escaped/foreign/malformed/multi-root SVG rejected. Required gate remains `go fmt ./...`, `go vet ./...`, `go test ./...`.

## 7. Wrong vs Correct

**Wrong:** reviewer retrieves a draft's current GPX because some older submission exists; publishing uses live draft fields; an owner file token bypasses application access rules; denying all `app.Save` breaks federation.

**Correct:** reviewer retrieves that submission's copied GPX; approval/public reads use its frozen snapshot; new native collections have nil view rules plus protected files; enforce human request/custom-service boundaries while preserving trusted model saves.

```go
// Wrong: an empty AND generates WHERE (), breaking an unfiltered review list.
app.CountRecords(collection, dbx.And(conditions...))

// Correct: zero variadic conditions means an unfiltered count.
app.CountRecords(collection, conditions...)
```

Never infer anonymous publication eligibility from `public` alone, caller ownership, share tokens, or a successful privileged `FindRecordById`.
