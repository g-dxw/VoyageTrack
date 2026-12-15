import { z } from "zod";

export const PermissionsSchema = z.object({ canOperate: z.boolean(), canReview: z.boolean() });
export const AssetCategorySchema = z.enum(["sandbox", "diagram", "photo", "waypoint"]);
export const AssetSchema = z.object({
    id: z.string().min(1), draftId: z.string(), filename: z.string(), category: AssetCategorySchema,
    title: z.string(), caption: z.string(), waypoint: z.string().optional(), url: z.string(),
});
export const PointSchema = z.object({
    name: z.string(), description: z.string(), lat: z.number().finite().min(-90).max(90).optional(),
    lon: z.number().finite().min(-180).max(180).optional(), distance: z.number().finite().nonnegative().optional(),
});
export const ContentBlockSchema = z.object({
    id: z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/), type: z.enum(["text", "media", "waypoint"]), title: z.string().max(255),
    html: z.string().optional(), assetIds: z.array(z.string()).max(99).optional(), point: PointSchema.optional(),
});
export const ArticleDocumentSchema = z.object({
    summary: z.string().max(4000), coverAssetId: z.string(), blocks: z.array(ContentBlockSchema).max(100),
});
export const TrackSchema = z.object({
    filename: z.string(), date: z.string(), distance: z.number().finite().nonnegative(),
    elevation_gain: z.number().finite().nonnegative(), elevation_loss: z.number().finite().nonnegative(),
    duration: z.number().finite().nonnegative(), lat: z.number().finite(), lon: z.number().finite(),
});
export const DraftSchema = z.object({
    id: z.string().min(1), name: z.string(), revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    status: z.enum(["draft", "pending", "returned", "published"]), document: ArticleDocumentSchema,
    track: TrackSchema.nullable(), assets: z.array(AssetSchema), trailId: z.string(), reason: z.string(),
    created: z.string(), updated: z.string(),
});
export const ReviewSchema = z.object({
    id: z.string().min(1), draftId: z.string(), revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    status: z.enum(["pending", "approved", "returned"]), reason: z.string(), ownerName: z.string(),
    created: z.string(), reviewedAt: z.string(), trailId: z.string(), snapshot: DraftSchema,
});
export const PublicationSchema = z.object({
    submissionId: z.string(), trailId: z.string(), name: z.string(), document: ArticleDocumentSchema,
    track: TrackSchema, assets: z.array(AssetSchema), author: z.object({ name: z.string(), handle: z.string() }),
    publishedAt: z.string(),
});
export const LegacyTrailSchema = z.object({
    id: z.string(), name: z.string(), public: z.boolean(), distance: z.number(), elevation_gain: z.number(),
});
const listSchema = <T extends z.ZodTypeAny>(schema: T) => z.object({
    page: z.number().int().positive(), perPage: z.number().int().positive(), totalItems: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    totalPages: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), items: z.array(schema),
});
export const DraftListSchema = listSchema(DraftSchema);
export const ReviewListSchema = listSchema(ReviewSchema);
export const LegacyTrailListSchema = listSchema(LegacyTrailSchema);
export const SaveDraftSchema = z.object({ revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), name: z.string().min(1).max(255), document: ArticleDocumentSchema });
export const AssetMetadataSchema = z.object({
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), category: AssetCategorySchema, title: z.string().max(255),
    caption: z.string().max(4000), waypoint: z.string().max(80).optional(),
});
export const DecisionSchema = z.object({
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), decision: z.enum(["approve", "return"]), reason: z.string().max(4000).optional(),
});
export type Permissions = z.infer<typeof PermissionsSchema>;
export type AssetCategory = z.infer<typeof AssetCategorySchema>;
export type Asset = z.infer<typeof AssetSchema>;
export type Point = z.infer<typeof PointSchema>;
export type ContentBlock = z.infer<typeof ContentBlockSchema>;
export type ArticleDocument = z.infer<typeof ArticleDocumentSchema>;
export type Track = z.infer<typeof TrackSchema>;
export type Draft = z.infer<typeof DraftSchema>;
export type Review = z.infer<typeof ReviewSchema>;
export type Publication = z.infer<typeof PublicationSchema>;
export type LegacyTrail = z.infer<typeof LegacyTrailSchema>;
export type DraftList = z.infer<typeof DraftListSchema>;
export type ReviewList = z.infer<typeof ReviewListSchema>;
export type LegacyTrailList = z.infer<typeof LegacyTrailListSchema>;
