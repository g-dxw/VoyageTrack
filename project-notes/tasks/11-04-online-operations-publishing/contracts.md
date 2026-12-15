# Frontend / Backend implementation contract (v1)

All paths below are PocketBase custom Go routes. SvelteKit exposes the SAME suffix below /api/v1/operations/. PB authorization uses authenticated e.Auth; no elevated server credentials in Web. Error JSON uses stable message operations_*; 401/403/409/400/503 preserve status. Listings use PocketBase ListResult shape (page/perPage/totalItems/totalPages/items). Private responses no-store.

## Types (exact camelCase unless named otherwise)
```ts
type Permissions = {canOperate:boolean;canReview:boolean};
type AssetCategory = 'sandbox'|'diagram'|'photo'|'waypoint';
type Asset = {id:string;draftId:string;filename:string;category:AssetCategory;title:string;caption:string;waypoint?:string;url:string};
type Point = {name:string;description:string;lat?:number;lon?:number;distance?:number};
type ContentBlock = {id:string;type:'text'|'media'|'waypoint';title:string;html?:string;assetIds?:string[];point?:Point};
type ArticleDocument = {summary:string;coverAssetId:string;blocks:ContentBlock[]};
// Metric units: meters and SECONDS, matching existing trails. date is YYYY-MM-DD.
type Track = {filename:string;date:string;distance:number;elevation_gain:number;elevation_loss:number;duration:number;lat:number;lon:number};
type Draft = {id:string;name:string;revision:number;status:'draft'|'pending'|'returned'|'published';document:ArticleDocument;track:Track|null;assets:Asset[];trailId:string;reason:string;created:string;updated:string};
type Review = {id:string;draftId:string;revision:number;status:'pending'|'approved'|'returned';reason:string;ownerName:string;created:string;reviewedAt:string;trailId:string;snapshot:Draft};
type Publication = {submissionId:string;trailId:string;name:string;document:ArticleDocument;track:Track;assets:Asset[];author:{name:string;handle:string};publishedAt:string};
type LegacyTrail = {id:string;name:string;public:boolean;distance:number;elevation_gain:number};
```

## Routes
- GET /operations/permissions → Permissions; anonymous false/false; server failures not false.
- GET /operations/drafts?page=&status=&q= → ListResult<Draft>, own operator records only.
- POST /operations/drafts JSON {name?:string,trailId?:string} → Draft. Optional trailId seeds OWN existing trail + GPX + sanitized description/images into a draft; repeated seed returns same draft. Otherwise empty document and track=null.
- GET /operations/legacy-trails?page= → ListResult<LegacyTrail>, own existing records for adoption (omit already seeded if useful).
- GET /operations/drafts/{id} → Draft.
- PUT /operations/drafts/{id} JSON {revision,name,document} → Draft.
- POST /operations/drafts/{id}/track multipart {revision,file} GPX → Draft with server-derived metrics. Web proxy converts FIT/TCX/KML/KMZ to GPX using existing fromFile helper before forwarding; Go validates GPX. Preserve waypoints as editable point blocks when feasible.
- POST /operations/drafts/{id}/assets multipart {revision,file,category,title,caption,waypoint?} → Draft.
- PATCH /operations/drafts/{id}/assets/{assetId} JSON {revision,category,title,caption,waypoint?} → Draft.
- DELETE /operations/drafts/{id}/assets/{assetId}?revision= → Draft. Immutable referenced files cannot be replaced/deleted; replacements create new assets.
- POST /operations/drafts/{id}/submit JSON {revision} → Draft pending; require name, summary, valid GPX and owned valid referenced assets; cover optional. Pending immutable, duplicate submit must not duplicate pending snapshot.
- GET /operations/reviews?page=&status= → ListResult<Review>, reviewer only.
- GET /operations/reviews/{id} → Review.
- POST /operations/reviews/{id}/decision JSON {revision,decision:'approve'|'return',reason?:string} → Review. Reason required for return; approve atomically publishes/binds trail.
- GET /operations/published/{trailId} → Publication, anonymous only current public trail/approved snapshot, 404 when legacy has no article (frontend falls back to safe legacy display).
- GET /operations/assets/{assetId}/{filename} → protected image bytes; own operator OR reviewer with submitted reference OR current published reference. SVG as image, no raw DOM injection. Asset.url = /api/v1/operations/assets/{assetId}/{encodedFilename}.
- GET /operations/drafts/{id}/track → protected current GPX for own operator only.
- GET /operations/reviews/{id}/track → protected frozen GPX for that submission, reviewer only; never read a newer draft track through an older review.

## Shared Web modules owned by root
- $lib/models/operations.ts exports types above plus Zod schemas AssetSchema, ArticleDocumentSchema, DraftSchema, DraftListSchema, ReviewSchema, ReviewListSchema, PublicationSchema, PermissionsSchema, LegacyTrailListSchema.
- $lib/util/operations_api.ts exports OperationsAPIError(status,code), getOperationsPermissions, listDrafts(query?,fetch?), createDraft(input,fetch?), readDraft(id,fetch?), saveDraft(id,{revision,name,document},fetch?), uploadTrack(id,revision,file,fetch?), uploadAsset(id,revision,file,category,title,caption,fetch?), updateAsset(id,assetId,input,fetch?), deleteAsset(id,assetId,revision,fetch?), submitDraft(id,revision,fetch?), listReviews(query?,fetch?), readReview(id,fetch?), decideReview(id,input,fetch?), readPublishedArticle(trailId,fetch?)→Publication|null, listLegacyTrails(query?,fetch?). All request through Web proxy; readPublishedArticle returns null only404, not failures.
- $lib/server/operations.ts exports operationsPermissions(pb), requireOperationsRole(event,'operator'|'reviewer') (page redirect on anonymous), loadOperationsDraftList(event), loadOperationsDraft(event,id), loadOperationsReviewList(event), loadOperationsReview(event,id). Functions set no-store and validate payloads.
- LayoutServerData adds operationsPermissions:{userId:string|null;canOperate:boolean;canReview:boolean}; UI gates against current identity.
- Worker A owns operations route server-load files and pages, using shared server helpers; worker B owns manager page/server-load and public universal loads.
- Renderer owned by worker B: $lib/components/publishing/article_renderer.svelte accepts {document:ArticleDocument,assets:Asset[],name?:string,track?:Track|null,showTitle?:boolean}, pure display, no API/mutation/user controls; A imports it for preview.

## Translation ownership
Workers use $_ with unique operations-* / publishing-* keys and write translations as {key:{en,zh}} into TASK/research/operator-translations.json or publishing-translations.json. Root merges into shared locale catalogs. Do not edit catalogs concurrently.

## Limits and invariants
Images <=20MiB, JPEG/PNG/WebP/SVG; document <=100 blocks, titles/captions bounded, plain metadata; HTML body uses current safe text policy. GPX parse at backend, ownership derived from auth, no client author/public controls. Revision guards on every mutation; malformed metadata/asset cross-owner refs400, role failures403, pending mutation409. Existing legacy public/private records retain reads and data; only approved work creates public mutations. Grant collections separate from homepage editor.
