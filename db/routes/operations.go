package routes

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"math"
	"net/http"
	"net/url"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/gabriel-vasile/mimetype"
	"github.com/microcosm-cc/bluemonday"
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	"github.com/pocketbase/pocketbase/tools/router"
	"github.com/tkrajina/gpxgo/gpx"
	"pocketbase/services/routeimage"
	"pocketbase/util"
)

const operationsFileLimit = 20 * 1024 * 1024

var operationsID = regexp.MustCompile(`^[a-zA-Z0-9]{15}$`)
var operationsBlockID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,80}$`)

type OperationsPermissions struct {
	CanOperate bool `json:"canOperate"`
	CanReview  bool `json:"canReview"`
}
type OperationsAsset struct {
	ID       string `json:"id"`
	DraftID  string `json:"draftId"`
	Filename string `json:"filename"`
	Category string `json:"category"`
	Title    string `json:"title"`
	Caption  string `json:"caption"`
	Waypoint string `json:"waypoint,omitempty"`
	URL      string `json:"url"`
}
type OperationsPoint struct {
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Icon        string   `json:"icon,omitempty"`
	Hidden      bool     `json:"hidden,omitempty"`
	Lat         *float64 `json:"lat,omitempty"`
	Lon         *float64 `json:"lon,omitempty"`
	Distance    *float64 `json:"distance,omitempty"`
}
type OperationsBlock struct {
	ID       string           `json:"id"`
	Type     string           `json:"type"`
	Title    string           `json:"title"`
	HTML     string           `json:"html,omitempty"`
	AssetIDs []string         `json:"assetIds,omitempty"`
	Point    *OperationsPoint `json:"point,omitempty"`
}
type OperationsDocument struct {
	Summary      string             `json:"summary"`
	CoverAssetID string             `json:"coverAssetId"`
	Details      *OperationsDetails `json:"details,omitempty"`
	Blocks       []OperationsBlock  `json:"blocks"`
}
type OperationsDetails struct {
	Location    string   `json:"location"`
	Difficulty  string   `json:"difficulty"`
	Category    string   `json:"category"`
	Subcategory string   `json:"subcategory"`
	Tags        []string `json:"tags"`
}
type OperationsTrack struct {
	Filename      string  `json:"filename"`
	Date          string  `json:"date"`
	Distance      float64 `json:"distance"`
	ElevationGain float64 `json:"elevation_gain"`
	ElevationLoss float64 `json:"elevation_loss"`
	Duration      float64 `json:"duration"`
	Lat           float64 `json:"lat"`
	Lon           float64 `json:"lon"`
}
type OperationsDraft struct {
	ID       string             `json:"id"`
	Personal bool               `json:"personal,omitempty"`
	Name     string             `json:"name"`
	Revision int64              `json:"revision"`
	Status   string             `json:"status"`
	Document OperationsDocument `json:"document"`
	Track    *OperationsTrack   `json:"track"`
	Assets   []OperationsAsset  `json:"assets"`
	TrailID  string             `json:"trailId"`
	Reason   string             `json:"reason"`
	Created  string             `json:"created"`
	Updated  string             `json:"updated"`
}
type OperationsReview struct {
	ID         string          `json:"id"`
	DraftID    string          `json:"draftId"`
	Revision   int64           `json:"revision"`
	Status     string          `json:"status"`
	Reason     string          `json:"reason"`
	OwnerName  string          `json:"ownerName"`
	Created    string          `json:"created"`
	ReviewedAt string          `json:"reviewedAt"`
	TrailID    string          `json:"trailId"`
	Snapshot   OperationsDraft `json:"snapshot"`
}
type OperationsPublication struct {
	SubmissionID string             `json:"submissionId"`
	TrailID      string             `json:"trailId"`
	Name         string             `json:"name"`
	Document     OperationsDocument `json:"document"`
	Track        *OperationsTrack   `json:"track"`
	Assets       []OperationsAsset  `json:"assets"`
	Author       struct {
		Name   string `json:"name"`
		Handle string `json:"handle"`
	} `json:"author"`
	PublishedAt string `json:"publishedAt"`
}

func opsError(status int, code string) error {
	return &router.ApiError{Status: status, Message: code, Data: map[string]any{"code": code}}
}
func opsBad() error { return opsError(400, "operations_invalid_request") }
func opsRoute(fn func(*core.RequestEvent) error) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		e.Response.Header().Set("Cache-Control", "private, no-store")
		e.Response.Header().Set("Vary", "Authorization, Cookie")
		e.Request.Body = http.MaxBytesReader(e.Response, e.Request.Body, 22*1024*1024)
		err := fn(e)
		if err == nil {
			return nil
		}
		var api *router.ApiError
		if errors.As(err, &api) {
			return err
		}
		if errors.Is(err, sql.ErrNoRows) {
			return opsError(404, "operations_not_found")
		}
		e.App.Logger().Error("Operations request failed", "error", err)
		return opsError(503, "operations_unavailable")
	}
}
func RegisterOperationsRoutes(r *router.Router[*core.RequestEvent]) {
	r.GET("/operations/personal-tracks", personalTrackRoute(personalTrackList))
	r.POST("/operations/personal-tracks", personalTrackRoute(personalTrackCreate))
	r.GET("/operations/personal-tracks/{id}/track", personalTrackRoute(personalTrackGet))
	r.DELETE("/operations/personal-tracks/{id}", personalTrackRoute(personalTrackDelete))
	r.POST("/operations/personal-tracks/{id}/draft", personalTrackRoute(personalTrackDraft))
	r.GET("/operations/personal-publications", personalTrackRoute(personalPublicationList))
	r.GET("/operations/personal-drafts/{id}", personalDraftRoute(operationsDraftGet))
	r.PUT("/operations/personal-drafts/{id}", personalDraftRoute(operationsDraftPut))
	r.GET("/operations/personal-drafts/{id}/track", personalDraftRoute(operationsTrackGet))
	r.POST("/operations/personal-drafts/{id}/submit", personalDraftRoute(operationsSubmit))
	r.POST("/operations/personal-drafts/{id}/assets", personalDraftRoute(operationsAssetPost))
	r.PATCH("/operations/personal-drafts/{id}/assets/{assetId}", personalDraftRoute(operationsAssetPatch))
	r.DELETE("/operations/personal-drafts/{id}/assets/{assetId}", personalDraftRoute(operationsAssetDelete))
	r.GET("/operations/permissions", opsRoute(operationsPermissions))
	r.GET("/operations/drafts", opsRoute(operationsDraftList))
	r.POST("/operations/drafts", opsRoute(operationsDraftCreate))
	r.GET("/operations/legacy-trails", opsRoute(operationsLegacyTrails))
	r.GET("/operations/drafts/{id}", opsRoute(operationsDraftGet))
	r.PUT("/operations/drafts/{id}", opsRoute(operationsDraftPut))
	r.POST("/operations/drafts/{id}/track", opsRoute(operationsTrackPost))
	r.GET("/operations/drafts/{id}/track", opsRoute(operationsTrackGet))
	r.POST("/operations/drafts/{id}/assets", opsRoute(operationsAssetPost))
	r.PATCH("/operations/drafts/{id}/assets/{assetId}", opsRoute(operationsAssetPatch))
	r.DELETE("/operations/drafts/{id}/assets/{assetId}", opsRoute(operationsAssetDelete))
	r.POST("/operations/drafts/{id}/submit", opsRoute(operationsSubmit))
	r.GET("/operations/reviews/{id}/track", opsRoute(operationsReviewTrackGet))
	r.GET("/operations/reviews", opsRoute(operationsReviewList))
	r.GET("/operations/reviews/{id}", opsRoute(operationsReviewGet))
	r.POST("/operations/reviews/{id}/decision", opsRoute(operationsDecision))
	r.GET("/operations/published/{id}", opsRoute(operationsPublished))
	r.GET("/operations/assets/{assetId}/{filename}", opsRoute(operationsAssetGet))
}

// All human content writes go through the review workflow. Trusted internal model
// saves (federation caches, derived counters and publication) remain unaffected.
func RegisterOperationsGuards(app core.App) {
	app.OnRecordDelete("users").BindFunc(deleteMemberApplications)
	collections := []string{"trails", "waypoints", "summit_logs", "comments", "trail_like", "trail_share", "trail_link_share"}
	guard := func(e *core.RecordRequestEvent) error {
		if !operationsWorkflowEnabled(e.App) {
			return e.Next()
		}
		if e.Auth != nil && e.Auth.IsSuperuser() {
			return e.Next()
		}
		return opsError(403, "operations_legacy_write_disabled")
	}
	app.OnRecordCreateRequest(collections...).BindFunc(guard)
	app.OnRecordUpdateRequest(collections...).BindFunc(guard)
	app.OnRecordDeleteRequest(collections...).BindFunc(guard)
}
func operationsWorkflowEnabled(app core.App) bool {
	_, err := app.FindCollectionByNameOrId("trail_drafts")
	return err == nil
}
func opsHasGrant(app core.App, auth *core.Record, collection string) (bool, error) {
	if auth == nil {
		return false, nil
	}
	if auth.IsSuperuser() {
		return true, nil
	}
	if auth.Collection().Name != "users" {
		return false, nil
	}
	_, err := app.FindFirstRecordByFilter(collection, "user={:user}", dbx.Params{"user": auth.Id})
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}
func opsRequire(e *core.RequestEvent, app core.App, review bool) error {
	if e.Auth == nil {
		return opsError(401, "operations_auth_required")
	}
	collection := "content_operators"
	if review {
		collection = "content_reviewers"
	}
	allowed, err := opsHasGrant(app, e.Auth, collection)
	if err != nil {
		return err
	}
	if !allowed {
		return opsError(403, "operations_permission_required")
	}
	return nil
}
func operationsPermissions(e *core.RequestEvent) error {
	a, err := opsHasGrant(e.App, e.Auth, "content_operators")
	if err != nil {
		return err
	}
	b, err := opsHasGrant(e.App, e.Auth, "content_reviewers")
	if err != nil {
		return err
	}
	return e.JSON(200, OperationsPermissions{a, b})
}
func opsDecode(e *core.RequestEvent, v any) error {
	return opsDecodeReader(e.Request.Body, v)
}
func opsDecodeReader(reader io.Reader, v any) error {
	dec := json.NewDecoder(io.LimitReader(reader, 1048577))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return opsBad()
	}
	var rest any
	if dec.Decode(&rest) != io.EOF {
		return opsBad()
	}
	return nil
}
func opsNew(app core.App, name string) (*core.Record, error) {
	c, err := app.FindCollectionByNameOrId(name)
	if err != nil {
		return nil, err
	}
	return core.NewRecord(c), nil
}
func opsOwn(e *core.RequestEvent, app core.App, id string) (*core.Record, error) {
	personal := e.Get(personalDraftContext) == true
	if !personal {
		if err := opsRequire(e, app, false); err != nil {
			return nil, err
		}
	}
	if !operationsID.MatchString(id) {
		return nil, opsBad()
	}
	r, err := app.FindRecordById("trail_drafts", id)
	if err != nil {
		return nil, err
	}
	if r.GetString("owner") != e.Auth.Id || (personal && r.GetString("personal_track") == "") {
		return nil, opsError(404, "operations_not_found")
	}
	return r, nil
}
func opsDocument(r *core.Record) (OperationsDocument, error) {
	d := OperationsDocument{Blocks: []OperationsBlock{}}
	if err := r.UnmarshalJSONField("document", &d); err != nil {
		return d, err
	}
	if d.Blocks == nil {
		d.Blocks = []OperationsBlock{}
	}
	return d, nil
}
func opsAssets(app core.App, id string) ([]OperationsAsset, error) {
	rs, err := app.FindRecordsByFilter("trail_assets", "draft={:draft}", "created,id", -1, 0, dbx.Params{"draft": id})
	if err != nil {
		return nil, err
	}
	a := make([]OperationsAsset, 0, len(rs))
	for _, r := range rs {
		a = append(a, opsAsset(r))
	}
	return a, nil
}
func opsAsset(r *core.Record) OperationsAsset {
	f := r.GetString("file")
	return OperationsAsset{r.Id, r.GetString("draft"), f, r.GetString("category"), r.GetString("title"), r.GetString("caption"), r.GetString("waypoint"), "/api/v1/operations/assets/" + r.Id + "/" + url.PathEscape(f)}
}
func opsDraft(app core.App, r *core.Record) (OperationsDraft, error) {
	d, err := opsDocument(r)
	if err != nil {
		return OperationsDraft{}, err
	}
	assets, err := opsAssets(app, r.Id)
	if err != nil {
		return OperationsDraft{}, err
	}
	var track *OperationsTrack
	if r.GetString("gpx") != "" {
		track = &OperationsTrack{}
		if err = r.UnmarshalJSONField("track", track); err != nil {
			return OperationsDraft{}, err
		}
		track.Filename = r.GetString("gpx")
	}
	return OperationsDraft{
		ID: r.Id, Personal: r.GetString("personal_track") != "", Name: r.GetString("name"),
		Revision: int64(r.GetInt("revision")), Status: r.GetString("status"), Document: d,
		Track: track, Assets: assets, TrailID: r.GetString("trail"), Reason: r.GetString("reason"),
		Created: r.GetString("created"), Updated: r.GetString("updated"),
	}, nil
}
func opsReview(app core.App, r *core.Record) (OperationsReview, error) {
	var snap OperationsDraft
	if err := r.UnmarshalJSONField("snapshot", &snap); err != nil {
		return OperationsReview{}, err
	}
	if snap.Document.Blocks == nil {
		snap.Document.Blocks = []OperationsBlock{}
	}
	if snap.Assets == nil {
		snap.Assets = []OperationsAsset{}
	}
	owner, err := app.FindRecordById("users", r.GetString("owner"))
	if err != nil {
		return OperationsReview{}, err
	}
	return OperationsReview{r.Id, r.GetString("draft"), int64(r.GetInt("revision")), r.GetString("status"), r.GetString("reason"), owner.GetString("username"), r.GetString("created"), r.GetString("reviewed_at"), r.GetString("trail"), snap}, nil
}
func opsPage(e *core.RequestEvent) (int, int, error) {
	page := 1
	size := 20
	if s := e.Request.URL.Query().Get("page"); s != "" {
		v, err := strconv.Atoi(s)
		if err != nil || v < 1 || v > 1000000 {
			return 0, 0, opsBad()
		}
		page = v
	}
	return page, size, nil
}
func opsList(e *core.RequestEvent, collection, filter string, params dbx.Params, review bool) error {
	page, size, err := opsPage(e)
	if err != nil {
		return err
	}
	rs, err := e.App.FindRecordsByFilter(collection, filter, "-updated,-id", size, (page-1)*size, params)
	if err != nil {
		return err
	}
	conditions := []dbx.Expression{}
	if v, ok := params["owner"]; ok {
		conditions = append(conditions, dbx.HashExp{"owner": v})
	}
	if v, ok := params["status"]; ok {
		conditions = append(conditions, dbx.HashExp{"status": v})
	}
	if v, ok := params["q"]; ok {
		conditions = append(conditions, dbx.Like("name", fmt.Sprint(v)))
	}
	total, err := e.App.CountRecords(collection, conditions...)
	if err != nil {
		return err
	}
	items := make([]any, 0, len(rs))
	for _, r := range rs {
		if review {
			x, err := opsReview(e.App, r)
			if err != nil {
				return err
			}
			items = append(items, x)
		} else {
			x, err := opsDraft(e.App, r)
			if err != nil {
				return err
			}
			items = append(items, x)
		}
	}
	pages := (total + int64(size) - 1) / int64(size)
	return e.JSON(200, map[string]any{"page": page, "perPage": size, "totalItems": total, "totalPages": pages, "items": items})
}
func operationsDraftList(e *core.RequestEvent) error {
	if err := opsRequire(e, e.App, false); err != nil {
		return err
	}
	filter := "owner={:owner}"
	params := dbx.Params{"owner": e.Auth.Id}
	if s := e.Request.URL.Query().Get("status"); s != "" {
		if s != "draft" && s != "pending" && s != "returned" && s != "published" {
			return opsBad()
		}
		filter += " && status={:status}"
		params["status"] = s
	}
	if q := strings.TrimSpace(e.Request.URL.Query().Get("q")); q != "" {
		if utf8.RuneCountInString(q) > 120 {
			return opsBad()
		}
		filter += " && name~{:q}"
		params["q"] = q
	}
	return opsList(e, "trail_drafts", filter, params, false)
}
func operationsDraftGet(e *core.RequestEvent) error {
	r, err := opsOwn(e, e.App, e.Request.PathValue("id"))
	if err != nil {
		return err
	}
	d, err := opsDraft(e.App, r)
	if err != nil {
		return err
	}
	return e.JSON(200, d)
}
func opsReadFile(app core.App, r *core.Record, field string) ([]byte, error) {
	f := r.GetString(field)
	if f == "" {
		return nil, opsBad()
	}
	fs, err := app.NewFilesystem()
	if err != nil {
		return nil, err
	}
	defer fs.Close()
	reader, err := fs.GetReader(r.BaseFilesPath() + "/" + f)
	if err != nil {
		return nil, err
	}
	defer reader.Close()
	return io.ReadAll(io.LimitReader(reader, operationsFileLimit+1))
}
func operationsDraftCreate(e *core.RequestEvent) error {
	if err := opsRequire(e, e.App, false); err != nil {
		return err
	}
	var body struct {
		Name    string `json:"name"`
		TrailID string `json:"trailId"`
	}
	if err := opsDecode(e, &body); err != nil {
		return err
	}
	body.Name = strings.TrimSpace(body.Name)
	if utf8.RuneCountInString(body.Name) > 255 {
		return opsBad()
	}
	var id string
	err := e.App.RunInTransaction(func(app core.App) error {
		if err := opsRequire(e, app, false); err != nil {
			return err
		}
		actor, err := app.FindFirstRecordByFilter("activitypub_actors", "user={:user} && is_local=true", dbx.Params{"user": e.Auth.Id})
		if err != nil {
			return opsError(400, "operations_actor_required")
		}
		doc := OperationsDocument{Blocks: []OperationsBlock{}}
		var source *core.Record
		if body.TrailID != "" {
			if !operationsID.MatchString(body.TrailID) {
				return opsBad()
			}
			source, err = app.FindRecordById("trails", body.TrailID)
			if err != nil {
				return err
			}
			if source.GetString("author") != actor.Id {
				return opsError(404, "operations_not_found")
			}
			existing, err := app.FindFirstRecordByFilter("trail_drafts", "trail={:trail}", dbx.Params{"trail": source.Id})
			if err == nil {
				if existing.GetString("owner") != e.Auth.Id {
					return opsError(404, "operations_not_found")
				}
				id = existing.Id
				return nil
			}
			if !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			body.Name = source.GetString("name")
			doc.Details = &OperationsDetails{Location: source.GetString("location"), Difficulty: source.GetString("difficulty"),
				Category: source.GetString("category"), Subcategory: source.GetString("subcategory"), Tags: append([]string{}, source.GetStringSlice("tags")...)}
			safe := util.SanitizeHTMLText(source.GetString("description"))
			doc.Summary = strings.TrimSpace(html.UnescapeString(bluemonday.StrictPolicy().Sanitize(safe)))
			if utf8.RuneCountInString(doc.Summary) > 4000 {
				doc.Summary = string([]rune(doc.Summary)[:4000])
			}
			doc.Blocks = append(doc.Blocks, OperationsBlock{ID: "legacy-introduction", Type: "text", Title: "", HTML: safe})
		}
		r, err := opsNew(app, "trail_drafts")
		if err != nil {
			return err
		}
		r.Load(map[string]any{"owner": e.Auth.Id, "author": actor.Id, "name": body.Name, "revision": 1, "status": "draft", "document": doc})
		if source != nil {
			r.Set("trail", source.Id)
			if source.GetString("gpx") != "" {
				data, err := opsReadFile(app, source, "gpx")
				if err != nil {
					return err
				}
				file, err := filesystem.NewFileFromBytes(data, "track.gpx")
				if err != nil {
					return err
				}
				track, points, err := opsParseTrack(data)
				if err != nil {
					return err
				}
				doc.Blocks = append(doc.Blocks, points...)
				r.Set("document", doc)
				r.Set("gpx", file)
				r.Set("track", track)
			}
		}
		if err = app.Save(r); err != nil {
			return err
		}
		id = r.Id
		if source != nil {
			for photoIndex, name := range routeimage.WithoutPlaceholder(source.GetStringSlice("photos")) {
				if photoIndex >= 99 {
					break
				}
				fs, err := app.NewFilesystem()
				if err != nil {
					return err
				}
				reader, err := fs.GetReader(source.BaseFilesPath() + "/" + name)
				if err != nil {
					fs.Close()
					return err
				}
				data, err := io.ReadAll(io.LimitReader(reader, operationsFileLimit+1))
				reader.Close()
				fs.Close()
				if err != nil {
					return err
				}
				file, err := opsImage(data, name)
				if err != nil {
					continue
				}
				asset, err := opsNew(app, "trail_assets")
				if err != nil {
					return err
				}
				asset.Load(map[string]any{"owner": e.Auth.Id, "draft": id, "file": file, "category": "photo", "title": name})
				if err = app.Save(asset); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	r, err := e.App.FindRecordById("trail_drafts", id)
	if err != nil {
		return err
	}
	d, err := opsDraft(e.App, r)
	if err != nil {
		return err
	}
	return e.JSON(200, d)
}
func operationsLegacyTrails(e *core.RequestEvent) error {
	if err := opsRequire(e, e.App, false); err != nil {
		return err
	}
	actor, err := e.App.FindFirstRecordByFilter("activitypub_actors", "user={:user} && is_local=true", dbx.Params{"user": e.Auth.Id})
	if err != nil {
		return err
	}
	page, size, err := opsPage(e)
	if err != nil {
		return err
	}
	rs, err := e.App.FindRecordsByFilter("trails", "author={:author}", "-created,-id", size, (page-1)*size, dbx.Params{"author": actor.Id})
	if err != nil {
		return err
	}
	total, err := e.App.CountRecords("trails", dbx.HashExp{"author": actor.Id})
	if err != nil {
		return err
	}
	items := []any{}
	for _, r := range rs {
		items = append(items, map[string]any{"id": r.Id, "name": r.GetString("name"), "public": r.GetBool("public"), "distance": r.GetFloat("distance"), "elevation_gain": r.GetFloat("elevation_gain")})
	}
	return e.JSON(200, map[string]any{"page": page, "perPage": size, "totalItems": total, "totalPages": (total + int64(size) - 1) / int64(size), "items": items})
}
func opsChange(e *core.RequestEvent, revision *int64, change func(core.App, *core.Record) error) error {
	if revision == nil || *revision < 0 || *revision >= 9007199254740991 {
		return opsBad()
	}
	id := e.Request.PathValue("id")
	var result OperationsDraft
	err := e.App.RunInTransaction(func(app core.App) error {
		r, err := opsOwn(e, app, id)
		if err != nil {
			return err
		}
		if r.GetString("status") == "pending" {
			return opsError(409, "operations_review_pending")
		}
		if int64(r.GetInt("revision")) != *revision {
			return opsError(409, "operations_revision_conflict")
		}
		if err := change(app, r); err != nil {
			return err
		}
		r.Set("revision", *revision+1)
		if r.GetString("status") == "published" {
			r.Set("status", "draft")
		}
		if err = app.Save(r); err != nil {
			return err
		}
		// Return exactly the version we wrote. A subsequent save in another
		// tab must not supply the revision used by this tab's next mutation.
		result, err = opsDraft(app, r)
		return err
	})
	if err != nil {
		return err
	}
	return e.JSON(200, result)
}
func opsValidateDocument(app core.App, draft *core.Record, doc *OperationsDocument) error {
	if details := doc.Details; details != nil {
		details.Location = strings.TrimSpace(details.Location)
		if utf8.RuneCountInString(details.Location) > 255 || len(details.Tags) > 30 {
			return opsBad()
		}
		switch details.Difficulty {
		case "", "easy", "moderate", "difficult":
		default:
			return opsBad()
		}
		if details.Category != "" {
			if _, err := app.FindRecordById("categories", details.Category); err != nil {
				return opsBad()
			}
		}
		if details.Subcategory != "" {
			sub, err := app.FindRecordById("subcategories", details.Subcategory)
			if err != nil || details.Category == "" || sub.GetString("category") != details.Category {
				return opsBad()
			}
		}
		tags := []string{}
		seen := map[string]bool{}
		for _, tag := range details.Tags {
			tag = strings.TrimSpace(tag)
			if utf8.RuneCountInString(tag) > 64 {
				return opsBad()
			}
			if tag != "" && !seen[tag] {
				tags = append(tags, tag)
				seen[tag] = true
			}
		}
		details.Tags = tags
	}
	doc.Summary = strings.TrimSpace(doc.Summary)
	if utf8.RuneCountInString(doc.Summary) > 4000 || len(doc.Blocks) > 100 {
		return opsBad()
	}
	if doc.Blocks == nil {
		doc.Blocks = []OperationsBlock{}
	}
	ids := map[string]bool{}
	refs := []string{}
	if doc.CoverAssetID != "" {
		refs = append(refs, doc.CoverAssetID)
	}
	total := 0
	for i := range doc.Blocks {
		b := &doc.Blocks[i]
		if !operationsBlockID.MatchString(b.ID) || ids[b.ID] || utf8.RuneCountInString(b.Title) > 255 {
			return opsBad()
		}
		ids[b.ID] = true
		switch b.Type {
		case "text":
			b.HTML = util.SanitizeHTMLText(b.HTML)
			if b.Point != nil || len(b.AssetIDs) > 0 {
				return opsBad()
			}
		case "media":
			if b.HTML != "" || b.Point != nil || len(b.AssetIDs) > 99 {
				return opsBad()
			}
		case "waypoint":
			if b.Point == nil || utf8.RuneCountInString(b.Point.Name) > 255 || b.HTML != "" || len(b.AssetIDs) > 99 {
				return opsBad()
			}
			b.Point.Description = util.SanitizeHTMLText(b.Point.Description)
			switch b.Point.Icon {
			case "", "location-dot", "camera", "droplet", "signs-post", "triangle-exclamation", "mug-hot", "square-parking", "campground", "flag":
			default:
				return opsBad()
			}
			if b.Point.Lat != nil && (!opsFinite(*b.Point.Lat) || *b.Point.Lat < -90 || *b.Point.Lat > 90) {
				return opsBad()
			}
			if b.Point.Lon != nil && (!opsFinite(*b.Point.Lon) || *b.Point.Lon < -180 || *b.Point.Lon > 180) {
				return opsBad()
			}
			if b.Point.Distance != nil && (!opsFinite(*b.Point.Distance) || *b.Point.Distance < 0) {
				return opsBad()
			}
		default:
			return opsBad()
		}
		total += len(b.HTML)
		if b.Point != nil {
			total += len(b.Point.Description)
		}
		// A photo may appear in different sections, but each gallery uses
		// the asset ID as its unique key.
		inBlock := make(map[string]bool, len(b.AssetIDs))
		for _, assetID := range b.AssetIDs {
			if inBlock[assetID] {
				return opsBad()
			}
			inBlock[assetID] = true
			refs = append(refs, assetID)
		}
	}
	if total > 500000 {
		return opsBad()
	}
	checked := map[string]bool{}
	for _, id := range refs {
		if checked[id] {
			continue
		}
		checked[id] = true
		if !operationsID.MatchString(id) {
			return opsBad()
		}
		a, err := app.FindRecordById("trail_assets", id)
		if err != nil {
			return opsBad()
		}
		if a.GetString("draft") != draft.Id || a.GetString("owner") != draft.GetString("owner") {
			return opsBad()
		}
	}
	return nil
}
func operationsDraftPut(e *core.RequestEvent) error {
	var body struct {
		Revision *int64             `json:"revision"`
		Name     string             `json:"name"`
		Document OperationsDocument `json:"document"`
	}
	// When the route was edited, commit the new geometry and its article in one
	// guarded revision. The member's original upload is never a mutation target.
	var geometry []byte
	if strings.HasPrefix(e.Request.Header.Get("Content-Type"), "multipart/form-data") {
		_, data, err := opsUploadedFile(e)
		if err != nil {
			return err
		}
		payload := e.Request.MultipartForm.Value["changes"]
		if len(payload) != 1 || len(payload[0]) > 1048576 || len(e.Request.MultipartForm.Value) != 1 || len(e.Request.MultipartForm.File) != 1 || len(data) == 0 {
			return opsBad()
		}
		if err := opsDecodeReader(strings.NewReader(payload[0]), &body); err != nil {
			return err
		}
		geometry = data
	} else if err := opsDecode(e, &body); err != nil {
		return err
	}
	body.Name = strings.TrimSpace(body.Name)
	if utf8.RuneCountInString(body.Name) > 255 {
		return opsBad()
	}
	return opsChange(e, body.Revision, func(app core.App, r *core.Record) error {
		if err := opsValidateDocument(app, r, &body.Document); err != nil {
			return err
		}
		if geometry != nil {
			track, _, err := opsParseTrack(geometry)
			if err != nil {
				return err
			}
			if track.Distance <= 0 {
				return opsBad()
			}
			file, err := filesystem.NewFileFromBytes(geometry, "route.gpx")
			if err != nil {
				return err
			}
			r.Set("gpx", file)
			r.Set("track", track)
		}
		r.Set("name", body.Name)
		r.Set("document", body.Document)
		return nil
	})
}
func opsFinite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }
func opsParseTrack(data []byte) (*OperationsTrack, []OperationsBlock, error) {
	if len(data) == 0 || len(data) > operationsFileLimit {
		return nil, nil, opsBad()
	}
	parsed, err := gpx.Parse(bytes.NewReader(data))
	if err != nil {
		return nil, nil, opsError(400, "operations_invalid_track")
	}
	if len(parsed.Tracks) == 0 && len(parsed.Routes) > 0 {
		for _, route := range parsed.Routes {
			parsed.Tracks = append(parsed.Tracks, gpx.GPXTrack{Segments: []gpx.GPXTrackSegment{{Points: route.Points}}})
		}
	}
	count := 0
	var first *gpx.GPXPoint
	for _, t := range parsed.Tracks {
		for _, s := range t.Segments {
			for _, pt := range s.Points {
				if !opsFinite(pt.Latitude) || !opsFinite(pt.Longitude) || pt.Latitude < -90 || pt.Latitude > 90 || pt.Longitude < -180 || pt.Longitude > 180 {
					return nil, nil, opsBad()
				}
				if first == nil {
					x := pt
					first = &x
				}
				count++
			}
		}
	}
	if count < 2 {
		return nil, nil, opsError(400, "operations_invalid_track")
	}
	ud := parsed.UphillDownhill()
	moving := parsed.MovingData()
	track := &OperationsTrack{Distance: parsed.Length2D(), ElevationGain: ud.Uphill, ElevationLoss: ud.Downhill, Duration: moving.MovingTime + moving.StoppedTime, Lat: first.Latitude, Lon: first.Longitude}
	if !first.Timestamp.IsZero() {
		track.Date = first.Timestamp.UTC().Format("2006-01-02")
	}
	for _, v := range []float64{track.Distance, track.ElevationGain, track.ElevationLoss, track.Duration} {
		if !opsFinite(v) || v < 0 {
			return nil, nil, opsBad()
		}
	}
	blocks := []OperationsBlock{}
	for i, point := range parsed.Waypoints {
		if i >= 50 {
			break
		}
		lat, lon := point.Latitude, point.Longitude
		if !opsFinite(lat) || !opsFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180 {
			continue
		}
		name := point.Name
		if utf8.RuneCountInString(name) > 255 {
			name = string([]rune(name)[:255])
		}
		blocks = append(blocks, OperationsBlock{ID: fmt.Sprintf("imported-point-%d", i+1), Type: "waypoint", Title: name, Point: &OperationsPoint{Name: name, Description: util.SanitizeHTMLText(point.Description), Lat: &lat, Lon: &lon}})
	}
	return track, blocks, nil
}
func opsUploadedFile(e *core.RequestEvent) (*filesystem.File, []byte, error) {
	files, err := e.FindUploadedFiles("file")
	if err != nil || len(files) != 1 {
		return nil, nil, opsBad()
	}
	if files[0].Size > operationsFileLimit {
		return nil, nil, opsError(400, "operations_file_too_large")
	}
	r, err := files[0].Reader.Open()
	if err != nil {
		return nil, nil, err
	}
	defer r.Close()
	data, err := io.ReadAll(io.LimitReader(r, operationsFileLimit+1))
	if err != nil {
		return nil, nil, err
	}
	if len(data) > operationsFileLimit {
		return nil, nil, opsError(400, "operations_file_too_large")
	}
	return files[0], data, nil
}
func opsUploaded(e *core.RequestEvent) (*filesystem.File, []byte, *int64, error) {
	file, data, err := opsUploadedFile(e)
	if err != nil {
		return nil, nil, nil, err
	}
	revision, err := strconv.ParseInt(e.Request.FormValue("revision"), 10, 64)
	if err != nil {
		return nil, nil, nil, opsBad()
	}
	return file, data, &revision, nil
}
func operationsTrackPost(e *core.RequestEvent) error {
	file, data, revision, err := opsUploaded(e)
	if err != nil {
		return err
	}
	track, points, err := opsParseTrack(data)
	if err != nil {
		return err
	}
	gpxFile, err := filesystem.NewFileFromBytes(data, filepath.Base(file.OriginalName))
	if err != nil {
		return err
	}
	return opsChange(e, revision, func(app core.App, r *core.Record) error {
		if r.GetString("personal_track") != "" {
			return opsError(403, "operations_permission_required")
		}
		firstUpload := r.GetString("gpx") == ""
		r.Set("gpx", gpxFile)
		r.Set("track", track)
		// Replacing the geometry must not resurrect removed points or change
		// the operator's edited descriptions and photo associations.
		if !firstUpload || len(points) == 0 {
			return nil
		}
		doc, err := opsDocument(r)
		if err != nil {
			return err
		}
		ids := make(map[string]bool, len(doc.Blocks))
		for _, block := range doc.Blocks {
			ids[block.ID] = true
		}
		for _, point := range points {
			if len(doc.Blocks) >= 100 {
				break
			}
			if !ids[point.ID] {
				doc.Blocks = append(doc.Blocks, point)
			}
		}
		r.Set("document", doc)
		return nil
	})
}
func opsImage(data []byte, name string) (*filesystem.File, error) {
	if len(data) == 0 || len(data) > operationsFileLimit {
		return nil, opsError(400, "operations_file_too_large")
	}
	kind := strings.Split(mimetype.Detect(data).String(), ";")[0]
	ext := ""
	switch kind {
	case "image/png":
		ext = ".png"
	case "image/jpeg":
		ext = ".jpg"
	case "image/webp":
		ext = ".webp"
	case "image/svg+xml":
		if err := util.ValidateOperationsSVG(data); err != nil {
			return nil, opsError(400, "operations_invalid_svg")
		}
		ext = ".svg"
	default:
		return nil, opsError(400, "operations_invalid_image")
	}
	base := strings.TrimSuffix(filepath.Base(name), filepath.Ext(name))
	if base == "" {
		base = "image"
	}
	return filesystem.NewFileFromBytes(data, base+ext)
}
func opsCategory(s string) bool {
	return s == "sandbox" || s == "diagram" || s == "photo" || s == "waypoint"
}
func opsAssetMetadata(category, title, caption, waypoint string) error {
	if !opsCategory(category) || utf8.RuneCountInString(title) > 255 || utf8.RuneCountInString(caption) > 4000 || utf8.RuneCountInString(waypoint) > 80 {
		return opsBad()
	}
	return nil
}
func operationsAssetPost(e *core.RequestEvent) error {
	file, data, revision, err := opsUploaded(e)
	if err != nil {
		return err
	}
	category, title, caption, waypoint := e.Request.FormValue("category"), e.Request.FormValue("title"), e.Request.FormValue("caption"), e.Request.FormValue("waypoint")
	if err := opsAssetMetadata(category, title, caption, waypoint); err != nil {
		return err
	}
	image, err := opsImage(data, file.OriginalName)
	if err != nil {
		return err
	}
	return opsChange(e, revision, func(app core.App, r *core.Record) error {
		count, err := app.CountRecords("trail_assets", dbx.HashExp{"draft": r.Id})
		if err != nil {
			return err
		}
		if count >= 99 {
			return opsError(400, "operations_too_many_assets")
		}
		a, err := opsNew(app, "trail_assets")
		if err != nil {
			return err
		}
		a.Load(map[string]any{"owner": e.Auth.Id, "draft": r.Id, "file": image, "category": category, "title": title, "caption": caption, "waypoint": waypoint})
		return app.Save(a)
	})
}
func operationsAssetPatch(e *core.RequestEvent) error {
	var body struct {
		Revision *int64 `json:"revision"`
		Category string `json:"category"`
		Title    string `json:"title"`
		Caption  string `json:"caption"`
		Waypoint string `json:"waypoint"`
	}
	if err := opsDecode(e, &body); err != nil {
		return err
	}
	if err := opsAssetMetadata(body.Category, body.Title, body.Caption, body.Waypoint); err != nil {
		return err
	}
	return opsChange(e, body.Revision, func(app core.App, r *core.Record) error {
		a, err := app.FindRecordById("trail_assets", e.Request.PathValue("assetId"))
		if err != nil {
			return err
		}
		if a.GetString("draft") != r.Id {
			return opsError(404, "operations_not_found")
		}
		a.Set("category", body.Category)
		a.Set("title", body.Title)
		a.Set("caption", body.Caption)
		a.Set("waypoint", body.Waypoint)
		return app.Save(a)
	})
}
func opsAssetReferenced(app core.App, draftID, assetID string) (bool, error) {
	rs, err := app.FindRecordsByFilter("trail_submissions", "draft={:draft}", "", -1, 0, dbx.Params{"draft": draftID})
	if err != nil {
		return false, err
	}
	for _, r := range rs {
		var snapshot OperationsDraft
		if err = r.UnmarshalJSONField("snapshot", &snapshot); err != nil {
			return false, err
		}
		for _, a := range snapshot.Assets {
			if a.ID == assetID {
				return true, nil
			}
		}
	}
	return false, nil
}
func operationsAssetDelete(e *core.RequestEvent) error {
	revision, err := strconv.ParseInt(e.Request.URL.Query().Get("revision"), 10, 64)
	if err != nil {
		return opsBad()
	}
	return opsChange(e, &revision, func(app core.App, r *core.Record) error {
		id := e.Request.PathValue("assetId")
		a, err := app.FindRecordById("trail_assets", id)
		if err != nil {
			return err
		}
		if a.GetString("draft") != r.Id {
			return opsError(404, "operations_not_found")
		}
		referenced, err := opsAssetReferenced(app, r.Id, id)
		if err != nil {
			return err
		}
		if referenced {
			return opsError(409, "operations_asset_locked")
		}
		doc, err := opsDocument(r)
		if err != nil {
			return err
		}
		if doc.CoverAssetID == id {
			return opsError(409, "operations_asset_in_use")
		}
		for _, b := range doc.Blocks {
			for _, ref := range b.AssetIDs {
				if ref == id {
					return opsError(409, "operations_asset_in_use")
				}
			}
		}
		return app.Delete(a)
	})
}
