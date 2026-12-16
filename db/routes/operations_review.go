package routes

import (
	"errors"
	"html"
	"mime"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	"github.com/pocketbase/pocketbase/tools/router"
)

func operationsSubmit(e *core.RequestEvent) error {
	var body struct {
		Revision *int64 `json:"revision"`
	}
	if err := opsDecode(e, &body); err != nil {
		return err
	}
	if body.Revision == nil {
		return opsBad()
	}
	id := e.Request.PathValue("id")
	err := e.App.RunInTransaction(func(app core.App) error {
		r, err := opsOwn(e, app, id)
		if err != nil {
			return err
		}
		if r.GetString("status") == "pending" {
			s, err := app.FindFirstRecordByFilter("trail_submissions", "draft={:draft} && status='pending'", dbx.Params{"draft": id})
			if err != nil {
				return err
			}
			if int64(s.GetInt("source_revision")) == *body.Revision {
				return nil
			}
			return opsError(409, "operations_review_pending")
		}
		if int64(r.GetInt("revision")) != *body.Revision || (r.GetString("personal_track") != "" && r.GetString("status") == "published") {
			return opsError(409, "operations_revision_conflict")
		}
		doc, err := opsDocument(r)
		if err != nil {
			return err
		}
		if err = opsValidateDocument(app, r, &doc); err != nil {
			return err
		}
		if strings.TrimSpace(r.GetString("name")) == "" || strings.TrimSpace(doc.Summary) == "" || r.GetString("gpx") == "" {
			return opsError(400, "operations_submission_incomplete")
		}
		r.Set("document", doc)
		snapshot, err := opsDraft(app, r)
		if err != nil {
			return err
		}
		if snapshot.Personal {
			// Only the selected cover and article images are submitted for review.
			snapshot.Assets = opsArticleAssets(snapshot)
		}
		data, err := opsReadFile(app, r, "gpx")
		if err != nil {
			return err
		}
		if _, _, err = opsParseTrack(data); err != nil {
			return err
		}
		file, err := filesystem.NewFileFromBytes(data, "submitted-track.gpx")
		if err != nil {
			return err
		}
		s, err := opsNew(app, "trail_submissions")
		if err != nil {
			return err
		}
		s.Load(map[string]any{"owner": r.GetString("owner"), "draft": r.Id, "trail": r.GetString("trail"), "revision": 1, "source_revision": *body.Revision, "snapshot": snapshot, "gpx": file, "status": "pending"})
		if err = app.Save(s); err != nil {
			return err
		}
		r.Set("status", "pending")
		r.Set("reason", "")
		r.Set("revision", *body.Revision+1)
		return app.Save(r)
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
func operationsReviewList(e *core.RequestEvent) error {
	if err := opsRequire(e, e.App, true); err != nil {
		return err
	}
	filter := "id != ''"
	params := dbx.Params{}
	if status := e.Request.URL.Query().Get("status"); status != "" {
		if status != "pending" && status != "approved" && status != "returned" {
			return opsBad()
		}
		filter += " && status={:status}"
		params["status"] = status
	}
	return opsList(e, "trail_submissions", filter, params, true)
}
func operationsReviewGet(e *core.RequestEvent) error {
	if err := opsRequire(e, e.App, true); err != nil {
		return err
	}
	id := e.Request.PathValue("id")
	if !operationsID.MatchString(id) {
		return opsBad()
	}
	r, err := e.App.FindRecordById("trail_submissions", id)
	if err != nil {
		return err
	}
	review, err := opsReview(e.App, r)
	if err != nil {
		return err
	}
	return e.JSON(200, review)
}

func operationsDecision(e *core.RequestEvent) error {
	if err := opsRequire(e, e.App, true); err != nil {
		return err
	}
	id := e.Request.PathValue("id")
	if !operationsID.MatchString(id) {
		return opsBad()
	}
	var body struct {
		Revision *int64 `json:"revision"`
		Decision string `json:"decision"`
		Reason   string `json:"reason"`
	}
	if err := opsDecode(e, &body); err != nil {
		return err
	}
	body.Reason = strings.TrimSpace(body.Reason)
	if body.Revision == nil || (body.Decision != "approve" && body.Decision != "return") || len([]rune(body.Reason)) > 4000 || (body.Decision == "return" && body.Reason == "") {
		return opsBad()
	}
	desired := "approved"
	if body.Decision == "return" {
		desired = "returned"
	}
	err := e.App.RunInTransaction(func(app core.App) error {
		if err := opsRequire(e, app, true); err != nil {
			return err
		}
		s, err := app.FindRecordById("trail_submissions", id)
		if err != nil {
			return err
		}
		if s.GetString("status") != "pending" {
			if s.GetString("status") == desired && (desired == "approved" || s.GetString("reason") == body.Reason) {
				return nil
			}
			return opsError(409, "operations_review_decided")
		}
		if int64(s.GetInt("revision")) != *body.Revision {
			return opsError(409, "operations_revision_conflict")
		}
		d, err := app.FindRecordById("trail_drafts", s.GetString("draft"))
		if err != nil {
			return err
		}
		if d.GetString("status") != "pending" {
			return opsError(409, "operations_revision_conflict")
		}
		var snapshot OperationsDraft
		if err = s.UnmarshalJSONField("snapshot", &snapshot); err != nil {
			return err
		}
		// The snapshot includes asset metadata and document order, not mutable live draft values.
		if body.Decision == "approve" {
			data, err := opsReadFile(app, s, "gpx")
			if err != nil {
				return err
			}
			track, _, err := opsParseTrack(data)
			if err != nil {
				return err
			}
			file, err := filesystem.NewFileFromBytes(data, "track.gpx")
			if err != nil {
				return err
			}
			var trail *core.Record
			if d.GetString("trail") != "" {
				trail, err = app.FindRecordById("trails", d.GetString("trail"))
				if err != nil {
					return err
				}
				if trail.GetString("author") != d.GetString("author") {
					return opsError(409, "operations_owner_changed")
				}
			} else {
				trail, err = opsNew(app, "trails")
				if err != nil {
					return err
				}
				trail.Set("author", d.GetString("author"))
			}
			trail.Load(map[string]any{"name": snapshot.Name, "description": "<p>" + html.EscapeString(snapshot.Document.Summary) + "</p>", "public": true, "gpx": file, "date": track.Date, "distance": track.Distance, "elevation_gain": track.ElevationGain, "elevation_loss": track.ElevationLoss, "duration": track.Duration, "lat": track.Lat, "lon": track.Lon})
			if details := snapshot.Document.Details; details != nil {
				trail.Load(map[string]any{"location": details.Location, "difficulty": details.Difficulty, "category": details.Category, "subcategory": details.Subcategory, "tags": details.Tags})
			}
			if err = opsSyncApprovedCover(app, trail, d, snapshot.Document.CoverAssetID); err != nil {
				return err
			}
			if err = app.Save(trail); err != nil {
				return err
			}
			// New managed waypoint records are distinct from historical GPX/photo records.
			existing, err := app.FindRecordsByFilter("waypoints", "operations_draft={:draft}", "", -1, 0, dbx.Params{"draft": d.Id})
			if err != nil {
				return err
			}
			for _, p := range existing {
				if err = app.Delete(p); err != nil {
					return err
				}
			}
			for _, block := range snapshot.Document.Blocks {
				if block.Type != "waypoint" || block.Point == nil || block.Point.Hidden || block.Point.Lat == nil || block.Point.Lon == nil {
					continue
				}
				p, err := opsNew(app, "waypoints")
				if err != nil {
					return err
				}
				p.Load(map[string]any{"trail": trail.Id, "author": d.GetString("author"), "name": block.Point.Name, "description": block.Point.Description, "lat": *block.Point.Lat, "lon": *block.Point.Lon, "operations_draft": d.Id})
				if block.Point.Icon != "" {
					p.Set("icon", block.Point.Icon)
				}
				if block.Point.Distance != nil {
					p.Set("distance_from_start", *block.Point.Distance)
				}
				if err = app.Save(p); err != nil {
					return err
				}
			}
			s.Set("trail", trail.Id)
			d.Set("trail", trail.Id)
			d.Set("published", s.Id)
			d.Set("status", "published")
			d.Set("reason", "")
		} else {
			d.Set("status", "returned")
			d.Set("reason", body.Reason)
		}
		s.Set("status", desired)
		s.Set("reason", body.Reason)
		if e.Auth.Collection().Name == "users" {
			s.Set("reviewer", e.Auth.Id)
		}
		s.Set("reviewed_at", time.Now().UTC().Format(time.RFC3339Nano))
		s.Set("revision", s.GetInt("revision")+1)
		d.Set("revision", d.GetInt("revision")+1)
		if err = app.Save(s); err != nil {
			return err
		}
		return app.Save(d)
	})
	if err != nil {
		// Permission/conflict failures are never reconciled into successful reads.
		var api *router.ApiError
		if errors.As(err, &api) {
			return err
		}
		if permissionErr := opsRequire(e, e.App, true); permissionErr != nil {
			return permissionErr
		}
		// After-success search/federation hooks may report failure after storage committed.
		// Re-read the authoritative decision before deciding whether a retry is needed.
		saved, readErr := e.App.FindRecordById("trail_submissions", id)
		if readErr != nil || saved.GetString("status") != desired || (desired == "returned" && saved.GetString("reason") != body.Reason) {
			return err
		}
		e.App.Logger().Error("Operations decision committed with downstream hook failure", "submission", id, "error", err)
	}
	s, err := e.App.FindRecordById("trail_submissions", id)
	if err != nil {
		return err
	}
	review, err := opsReview(e.App, s)
	if err != nil {
		return err
	}
	return e.JSON(200, review)
}

func opsDocumentReferences(d OperationsDocument) map[string]bool {
	refs := map[string]bool{}
	if d.CoverAssetID != "" {
		refs[d.CoverAssetID] = true
	}
	for _, b := range d.Blocks {
		for _, id := range b.AssetIDs {
			refs[id] = true
		}
	}
	return refs
}

func opsArticleAssets(snapshot OperationsDraft) []OperationsAsset {
	refs := opsDocumentReferences(snapshot.Document)
	assets := []OperationsAsset{}
	for _, a := range snapshot.Assets {
		if refs[a.ID] {
			assets = append(assets, a)
		}
	}
	return assets
}

// Articles and their images require the same anonymous access to both
// the public trail and its author, even for a signed-in visitor.
func opsPublicAuthor(app core.App, trailID string) (*core.Record, error) {
	trail, err := app.FindRecordById("trails", trailID)
	if err != nil {
		return nil, err
	}
	if !trail.GetBool("public") {
		return nil, opsError(404, "operations_not_found")
	}
	anonymous := &core.RequestInfo{Query: map[string]string{}}
	allowed, err := app.CanAccessRecord(trail, anonymous, trail.Collection().ViewRule)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, opsError(404, "operations_not_found")
	}
	author, err := app.FindRecordById("activitypub_actors", trail.GetString("author"))
	if err != nil {
		return nil, err
	}
	allowed, err = app.CanAccessRecord(author, anonymous, author.Collection().ViewRule)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, opsError(404, "operations_not_found")
	}
	return author, nil
}

func operationsPublished(e *core.RequestEvent) error {
	id := e.Request.PathValue("id")
	if !operationsID.MatchString(id) {
		return opsBad()
	}
	author, err := opsPublicAuthor(e.App, id)
	if err != nil {
		return err
	}
	d, err := e.App.FindFirstRecordByFilter("trail_drafts", "trail={:trail} && published!=''", dbx.Params{"trail": id})
	if err != nil {
		return err
	}
	s, err := e.App.FindRecordById("trail_submissions", d.GetString("published"))
	if err != nil {
		return err
	}
	if s.GetString("status") != "approved" || s.GetString("draft") != d.Id || s.GetString("trail") != id {
		return opsError(404, "operations_not_found")
	}
	review, err := opsReview(e.App, s)
	if err != nil {
		return err
	}
	snapshot := review.Snapshot
	p := OperationsPublication{SubmissionID: s.Id, TrailID: id, Name: snapshot.Name, Document: snapshot.Document, Track: snapshot.Track, Assets: opsArticleAssets(snapshot), PublishedAt: s.GetString("reviewed_at")}
	p.Author.Name = author.GetString("preferred_username")
	p.Author.Handle = "@" + author.GetString("preferred_username")
	if author.GetString("domain") != "" && !author.GetBool("is_local") {
		p.Author.Handle += "@" + author.GetString("domain")
	}
	e.Response.Header().Set("Cache-Control", "no-store")
	return e.JSON(200, p)
}
func opsCanReadAsset(e *core.RequestEvent, a *core.Record) (bool, error) {
	if e.Auth != nil && e.Auth.IsSuperuser() {
		return true, nil
	}
	if e.Auth != nil && e.Auth.Collection().Name == "users" && a.GetString("owner") == e.Auth.Id {
		draft, err := e.App.FindRecordById("trail_drafts", a.GetString("draft"))
		if err != nil {
			return false, err
		}
		if draft.GetString("owner") == e.Auth.Id && draft.GetString("personal_track") != "" {
			return true, nil
		}
		operator, err := opsHasGrant(e.App, e.Auth, "content_operators")
		if err != nil || operator {
			return operator, err
		}
	}
	reviewer, err := opsHasGrant(e.App, e.Auth, "content_reviewers")
	if err != nil {
		return false, err
	}
	if reviewer {
		return opsAssetReferenced(e.App, a.GetString("draft"), a.Id)
	}

	// Public files belong to the current approval only. Do not deserialize
	// every previous review (and its private media list) for every image.
	d, err := e.App.FindRecordById("trail_drafts", a.GetString("draft"))
	if err != nil || d.GetString("published") == "" {
		return false, err
	}
	s, err := e.App.FindRecordById("trail_submissions", d.GetString("published"))
	if err != nil {
		return false, err
	}
	if s.GetString("status") != "approved" || s.GetString("draft") != d.Id || s.GetString("trail") != d.GetString("trail") {
		return false, nil
	}
	var snap OperationsDraft
	if err = s.UnmarshalJSONField("snapshot", &snap); err != nil {
		return false, err
	}
	if !opsDocumentReferences(snap.Document)[a.Id] {
		return false, nil
	}
	for _, asset := range snap.Assets {
		if asset.ID == a.Id && asset.Filename == a.GetString("file") {
			_, err := opsPublicAuthor(e.App, s.GetString("trail"))
			return err == nil, err
		}
	}
	return false, nil
}
func operationsAssetGet(e *core.RequestEvent) error {
	id := e.Request.PathValue("assetId")
	if !operationsID.MatchString(id) {
		return opsBad()
	}
	a, err := e.App.FindRecordById("trail_assets", id)
	if err != nil {
		return err
	}
	if a.GetString("file") != e.Request.PathValue("filename") {
		return opsError(404, "operations_not_found")
	}
	allowed, err := opsCanReadAsset(e, a)
	if err != nil {
		return err
	}
	if !allowed {
		return opsError(404, "operations_not_found")
	}
	fs, err := e.App.NewFilesystem()
	if err != nil {
		return err
	}
	defer fs.Close()
	e.Response.Header().Set("X-Content-Type-Options", "nosniff")
	e.Response.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	return fs.Serve(e.Response, e.Request, a.BaseFilesPath()+"/"+a.GetString("file"), a.GetString("file"))
}
func operationsTrackGet(e *core.RequestEvent) error {
	d, err := opsOwn(e, e.App, e.Request.PathValue("id"))
	if err != nil {
		return err
	}
	return opsServeTrack(e, d, "track.gpx")
}
func operationsReviewTrackGet(e *core.RequestEvent) error {
	if err := opsRequire(e, e.App, true); err != nil {
		return err
	}
	id := e.Request.PathValue("id")
	if !operationsID.MatchString(id) {
		return opsBad()
	}
	s, err := e.App.FindRecordById("trail_submissions", id)
	if err != nil {
		return err
	}
	return opsServeTrack(e, s, "track.gpx")
}
func opsServeTrack(e *core.RequestEvent, record *core.Record, filename string) error {
	if record.GetString("gpx") == "" {
		return opsError(404, "operations_not_found")
	}
	fs, err := e.App.NewFilesystem()
	if err != nil {
		return err
	}
	defer fs.Close()
	e.Response.Header().Set("Content-Type", "application/gpx+xml")
	e.Response.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": filename}))
	e.Response.Header().Set("X-Content-Type-Options", "nosniff")
	return fs.Serve(e.Response, e.Request, record.BaseFilesPath()+"/"+record.GetString("gpx"), "track.gpx")
}

// OperationsLegacyWriteDisabled fences custom services which bypass native record
// request hooks. Before the new migration exists, older test/upgrade schemas keep
// their original behavior; a migrated production schema never takes this branch.
func OperationsLegacyWriteDisabled(e *core.RequestEvent) error {
	if !operationsWorkflowEnabled(e.App) {
		return nil
	}
	if e.Auth != nil && e.Auth.IsSuperuser() {
		return nil
	}
	if e.Auth == nil {
		return opsError(http.StatusUnauthorized, "operations_auth_required")
	}
	return opsError(http.StatusForbidden, "operations_legacy_write_disabled")
}

// Copy only the approved cover into legacy photos so all existing card/map clients
// see it. Original private assets and historical photos are never overwritten.
func opsSyncApprovedCover(app core.App, trail, draft *core.Record, assetID string) error {
	oldManaged := trail.GetString("operations_cover")
	oldAsset := trail.GetString("operations_cover_asset")
	oldPhotos := trail.GetStringSlice("photos")
	photos := []any{}
	exists := false
	for _, name := range oldPhotos {
		if name == oldManaged {
			exists = true
			continue
		}
		photos = append(photos, name)
	}
	if assetID == "" {
		trail.Set("photos", photos)
		trail.Set("operations_cover", "")
		trail.Set("operations_cover_asset", "")
		return nil
	}
	if assetID == oldAsset && exists {
		trail.Set("thumbnail", 0)
		trail.Set("photos", append([]any{oldManaged}, photos...))
		return nil
	}
	asset, err := app.FindRecordById("trail_assets", assetID)
	if err != nil {
		return err
	}
	if asset.GetString("draft") != draft.Id || asset.GetString("owner") != draft.GetString("owner") {
		return opsBad()
	}
	data, err := opsReadFile(app, asset, "file")
	if err != nil {
		return err
	}
	file, err := opsImage(data, "cover"+filepath.Ext(asset.GetString("file")))
	if err != nil {
		return err
	}
	trail.Set("photos", append([]any{file}, photos...))
	trail.Set("operations_cover", file.Name)
	trail.Set("operations_cover_asset", assetID)
	trail.Set("thumbnail", 0)
	return nil
}
