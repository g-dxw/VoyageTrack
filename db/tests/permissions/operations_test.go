package permissions_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"pocketbase/routes"
	"strings"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	"github.com/pocketbase/pocketbase/tools/types"
)

const operationsGPX = `<?xml version="1.0"?><gpx version="1.1" creator="operations-test" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="30.1" lon="104.1"><name>观景点</name><desc>&lt;p&gt;点位介绍&lt;/p&gt;</desc></wpt><trk><name>合成线路</name><trkseg><trkpt lat="30.1" lon="104.1"><ele>100</ele><time>2026-11-01T01:00:00Z</time></trkpt><trkpt lat="30.11" lon="104.11"><ele>150</ele><time>2026-11-01T01:10:00Z</time></trkpt><trkpt lat="30.12" lon="104.12"><ele>120</ele><time>2026-11-01T01:20:00Z</time></trkpt></trkseg></trk></gpx>`
const operationsSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>路线图解</title><path d="M0 0 L100 100" stroke="black"/></svg>`

type operationsFixture struct {
	app                                                          *core.BaseApp
	mux                                                          http.Handler
	operator, other, reader, reviewer, actor, grant, reviewGrant *core.Record
	operatorToken, otherToken, readerToken, reviewerToken        string
}

func newOperationsFixture(t *testing.T) *operationsFixture {
	t.Helper()
	f := &operationsFixture{app: newRulesTestApp(t)}
	user := func(name string) *core.Record {
		return saveRulesTestRecord(t, f.app, "users", map[string]any{"username": name, "email": name + "@example.com", "password": "test-password"})
	}
	f.operator = user("route-operator")
	f.other = user("other-operator")
	f.reader = user("route-reader")
	f.reviewer = user("route-reviewer")
	f.grant = saveRulesTestRecord(t, f.app, "content_operators", map[string]any{"user": f.operator.Id})
	saveRulesTestRecord(t, f.app, "content_operators", map[string]any{"user": f.other.Id})
	f.reviewGrant = saveRulesTestRecord(t, f.app, "content_reviewers", map[string]any{"user": f.reviewer.Id})
	actor := func(user *core.Record) *core.Record {
		return saveRulesTestRecord(t, f.app, "activitypub_actors", map[string]any{"username": user.GetString("username"), "preferred_username": user.GetString("username"), "user": user.Id, "domain": "example.com", "is_local": true, "public_key": "test-key", "iri": "https://example.com/" + user.Id, "inbox": "https://example.com/" + user.Id + "/inbox"})
	}
	f.actor = actor(f.operator)
	actor(f.other)
	actor(f.reader)
	token := func(r *core.Record) string {
		s, err := r.NewAuthToken()
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	f.operatorToken = token(f.operator)
	f.otherToken = token(f.other)
	f.readerToken = token(f.reader)
	f.reviewerToken = token(f.reviewer)
	routes.RegisterOperationsGuards(f.app)
	r, err := apis.NewRouter(f.app)
	if err != nil {
		t.Fatal(err)
	}
	routes.RegisterOperationsRoutes(r)
	r.POST("/trails/merge", routes.TrailMerge(nil))
	r.POST("/plugins/remap", routes.PluginSystemCategoryRemapApply)
	f.mux, err = r.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	return f
}
func (f *operationsFixture) request(t *testing.T, method, path, token string, body any, status int) *httptest.ResponseRecorder {
	t.Helper()
	var data []byte
	if body != nil {
		var err error
		data, err = json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
	}
	response := homepageRequest(f.mux, method, path, token, data)
	if response.Code != status {
		t.Fatalf("%s %s = %d want %d: %s", method, path, response.Code, status, response.Body.String())
	}
	return response
}
func decodeOperations[T any](t *testing.T, response *httptest.ResponseRecorder) T {
	t.Helper()
	var result T
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result
}
func (f *operationsFixture) draft(t *testing.T) routes.OperationsDraft {
	return decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts", f.operatorToken, map[string]any{"name": "合成测试线路"}, 200))
}
func (f *operationsFixture) upload(t *testing.T, d routes.OperationsDraft, endpoint, name, content string, fields map[string]string, status int) routes.OperationsDraft {
	t.Helper()
	path, token := "/operations/drafts/", f.operatorToken
	if d.Personal {
		path, token = "/operations/personal-drafts/", f.readerToken
	}
	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	writer.WriteField("revision", fmt.Sprint(d.Revision))
	for k, v := range fields {
		writer.WriteField(k, v)
	}
	part, err := writer.CreateFormFile("file", name)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = io.WriteString(part, content); err != nil {
		t.Fatal(err)
	}
	writer.Close()
	req := httptest.NewRequest("POST", path+d.ID+"/"+endpoint, &buf)
	req.Header.Set("Authorization", token)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	response := httptest.NewRecorder()
	f.mux.ServeHTTP(response, req)
	if response.Code != status {
		t.Fatalf("upload %s = %d want %d: %s", endpoint, response.Code, status, response.Body.String())
	}
	if status != 200 {
		return d
	}
	return decodeOperations[routes.OperationsDraft](t, response)
}
func (f *operationsFixture) save(t *testing.T, d routes.OperationsDraft) routes.OperationsDraft {
	return decodeOperations[routes.OperationsDraft](t, f.request(t, "PUT", "/operations/drafts/"+d.ID, f.operatorToken, map[string]any{"revision": d.Revision, "name": d.Name, "document": d.Document}, 200))
}
func (f *operationsFixture) reviews(t *testing.T) []routes.OperationsReview {
	t.Helper()
	result := decodeOperations[struct {
		Items []routes.OperationsReview `json:"items"`
	}](t, f.request(t, "GET", "/operations/reviews", f.reviewerToken, nil, 200))
	return result.Items
}
func operationsFileURL(a routes.OperationsAsset) string { return strings.TrimPrefix(a.URL, "/api/v1") }

func TestOperationsRoleIsolationAndNativeFences(t *testing.T) {
	f := newOperationsFixture(t)
	for _, tc := range []struct {
		token           string
		operate, review bool
	}{{"", false, false}, {f.readerToken, false, false}, {f.operatorToken, true, false}, {f.reviewerToken, false, true}} {
		p := decodeOperations[routes.OperationsPermissions](t, f.request(t, "GET", "/operations/permissions", tc.token, nil, 200))
		if p.CanOperate != tc.operate || p.CanReview != tc.review {
			t.Fatalf("incorrect permission: %+v", p)
		}
	}
	f.request(t, "POST", "/operations/drafts", f.readerToken, map[string]any{}, 403)
	f.request(t, "GET", "/operations/reviews", f.operatorToken, nil, 403)
	f.request(t, "GET", "/operations/drafts", f.reviewerToken, nil, 403)
	d := f.draft(t)
	if d.Track != nil || d.Assets == nil || d.Document.Blocks == nil {
		t.Fatalf("empty DTO must use null track and array fields: %+v", d)
	}
	f.request(t, "GET", "/operations/drafts/"+d.ID, f.otherToken, nil, 404)
	own := decodeOperations[struct {
		TotalItems int
		Items      []routes.OperationsDraft
	}](t, f.request(t, "GET", "/operations/drafts?q=合成", f.operatorToken, nil, 200))
	if own.TotalItems != 1 || len(own.Items) != 1 {
		t.Fatalf("list mismatch: %+v", own)
	}
	empty := decodeOperations[struct{ Items []routes.OperationsDraft }](t, f.request(t, "GET", "/operations/drafts", f.otherToken, nil, 200))
	if empty.Items == nil || len(empty.Items) != 0 {
		t.Fatal("other owner's draft leaked")
	}
	for _, name := range []string{"content_operators", "content_reviewers", "trail_drafts", "trail_assets", "trail_submissions"} {
		col, err := f.app.FindCollectionByNameOrId(name)
		if err != nil {
			t.Fatal(err)
		}
		if col.ListRule != nil || col.ViewRule != nil || col.CreateRule != nil || col.UpdateRule != nil || col.DeleteRule != nil {
			t.Fatalf("native %s not locked", name)
		}
		f.request(t, "POST", "/api/collections/"+name+"/records", f.operatorToken, map[string]any{"user": f.operator.Id}, 403)
	}
	trail := saveRulesTestRecord(t, f.app, "trails", map[string]any{"author": f.actor.Id, "name": "legacy private", "public": false})
	f.request(t, "GET", "/api/collections/trails/records/"+trail.Id, f.operatorToken, nil, 200)
	f.request(t, "PATCH", "/api/collections/trails/records/"+trail.Id, f.operatorToken, map[string]any{"public": true}, 403)
	f.request(t, "POST", "/api/collections/trails/records", f.operatorToken, map[string]any{"author": f.actor.Id, "name": "bypass", "public": true}, 403)
	f.request(t, "POST", "/trails/merge", f.operatorToken, map[string]any{}, 403)
	f.request(t, "POST", "/plugins/remap", f.operatorToken, map[string]any{}, 403)
	if err := f.app.Delete(f.grant); err != nil {
		t.Fatal(err)
	}
	f.request(t, "GET", "/operations/drafts/"+d.ID, f.operatorToken, nil, 403)
}

func TestOperationsSaveReturnsOwnRevision(t *testing.T) {
	f := newOperationsFixture(t)
	d := f.draft(t)
	// Simulate a second tab saving immediately after this write commits but
	// before the HTTP response is built. The first tab must not submit its edit.
	hook := f.app.OnRecordAfterUpdateSuccess("trail_drafts").BindFunc(func(e *core.RecordEvent) error {
		_, err := f.app.DB().Update("trail_drafts", dbx.Params{
			"name": "另一处保存的标题", "revision": d.Revision + 2,
		}, dbx.HashExp{"id": d.ID, "revision": d.Revision + 1}).Execute()
		if err != nil {
			return err
		}
		return e.Next()
	})
	saved := f.save(t, d)
	f.app.OnRecordAfterUpdateSuccess("trail_drafts").Unbind(hook)
	if saved.Revision != d.Revision+1 || saved.Name != d.Name {
		t.Fatalf("save returned another writer's version: %+v", saved)
	}
	f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": saved.Revision}, 409)
}

func TestOperationsTrackImportPreservesArticleEdits(t *testing.T) {
	f := newOperationsFixture(t)
	d := f.draft(t)
	d.Document.Blocks = []routes.OperationsBlock{{ID: "intro", Type: "text", Title: "概要"}}
	d = f.upload(t, f.save(t, d), "track", "first.gpx", operationsGPX, nil, 200)
	if len(d.Document.Blocks) != 2 || d.Document.Blocks[0].ID != "intro" || d.Document.Blocks[1].Point == nil {
		t.Fatalf("first upload did not keep both the introduction and GPX point: %+v", d.Document.Blocks)
	}
	d.Document.Blocks = nil
	d = f.upload(t, f.save(t, d), "track", "second.gpx", operationsGPX, nil, 200)
	if len(d.Document.Blocks) != 0 {
		t.Fatal("replacing GPX restored a removed point")
	}
}

func TestOperationsReviewSnapshotsAndProtectedAssets(t *testing.T) {
	f := newOperationsFixture(t)
	d := f.draft(t)
	f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": d.Revision}, 400)
	d = f.upload(t, d, "track", "route.gpx", operationsGPX, nil, 200)
	if d.Track == nil || d.Track.Distance < 1000 || d.Track.Duration != 1200 || d.Track.ElevationGain <= 0 || len(d.Document.Blocks) != 1 {
		t.Fatalf("GPX metrics/points missing: draft=%+v track=%+v", d, d.Track)
	}
	d = f.upload(t, d, "assets", "diagram.svg", operationsSVG, map[string]string{"category": "diagram", "title": "冻结图解"}, 200)
	asset := d.Assets[0]
	d = f.upload(t, d, "assets", "draft-only.svg", operationsSVG, map[string]string{"category": "photo", "title": "未引用素材"}, 200)
	unreferenced := d.Assets[1]
	f.request(t, "GET", operationsFileURL(asset), "", nil, 404)
	f.request(t, "GET", operationsFileURL(asset), f.readerToken, nil, 404)
	f.request(t, "GET", operationsFileURL(asset), f.reviewerToken, nil, 404)
	f.request(t, "GET", operationsFileURL(asset), f.operatorToken, nil, 200)
	record, err := f.app.FindRecordById("trail_assets", asset.ID)
	if err != nil {
		t.Fatal(err)
	}
	native := "/api/files/" + record.Collection().Id + "/" + record.Id + "/" + record.GetString("file")
	f.request(t, "GET", native, "", nil, 404)
	f.request(t, "GET", native, f.operatorToken, nil, 404)
	fileToken, err := f.operator.NewFileToken()
	if err != nil {
		t.Fatal(err)
	}
	f.request(t, "GET", native+"?token="+fileToken, "", nil, 404)
	// Neither a valid owner token nor the native protected-file token unlocks
	// a draft GPX through PocketBase's alternate file endpoint.
	draftRecord, err := f.app.FindRecordById("trail_drafts", d.ID)
	if err != nil {
		t.Fatal(err)
	}
	nativeTrack := "/api/files/" + draftRecord.Collection().Id + "/" + draftRecord.Id + "/" + draftRecord.GetString("gpx")
	f.request(t, "GET", nativeTrack+"?token="+fileToken, "", nil, 404)
	foreign := decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts", f.operatorToken, map[string]any{"name": "另一个草稿"}, 200))
	foreign.Document.CoverAssetID = asset.ID
	f.request(t, "PUT", "/operations/drafts/"+foreign.ID, f.operatorToken, map[string]any{"revision": foreign.Revision, "name": foreign.Name, "document": foreign.Document}, 400)
	stale := d.Revision
	duplicate := routes.OperationsBlock{ID: "duplicate", Type: "media", AssetIDs: []string{asset.ID, asset.ID}}
	f.request(t, "PUT", "/operations/drafts/"+d.ID, f.operatorToken, map[string]any{"revision": stale, "name": d.Name, "document": routes.OperationsDocument{Blocks: []routes.OperationsBlock{duplicate}}}, 400)
	d.Document.Summary = "发布摘要"
	d.Document.CoverAssetID = asset.ID
	d.Document.Blocks = append(d.Document.Blocks, routes.OperationsBlock{ID: "introduction", Type: "text", Title: "路线概览", HTML: `<h2>地形说明</h2><p>正常内容<script>alert(1)</script><img src=x onerror=alert(1)></p>`}, routes.OperationsBlock{ID: "diagram", Type: "media", Title: "路线图解", AssetIDs: []string{asset.ID}})
	d = f.save(t, d)
	if strings.Contains(d.Document.Blocks[1].HTML, "<script") || strings.Contains(d.Document.Blocks[1].HTML, "<img") {
		t.Fatal("unsafe article HTML survived")
	}
	f.request(t, "PUT", "/operations/drafts/"+d.ID, f.operatorToken, map[string]any{"revision": stale, "name": d.Name, "document": d.Document}, 409)
	sourceRevision := d.Revision
	d = decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": sourceRevision}, 200))
	if d.Status != "pending" {
		t.Fatal("not pending")
	}
	f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": sourceRevision}, 200)
	reviews := f.reviews(t)
	if len(reviews) != 1 {
		t.Fatalf("duplicate submission: %d", len(reviews))
	}
	review := reviews[0]
	f.request(t, "PUT", "/operations/drafts/"+d.ID, f.operatorToken, map[string]any{"revision": d.Revision, "name": "pending edit", "document": d.Document}, 409)
	f.request(t, "GET", operationsFileURL(asset), f.reviewerToken, nil, 200)
	f.request(t, "GET", "/operations/reviews/"+review.ID+"/track", f.reviewerToken, nil, 200)
	f.request(t, "GET", "/operations/drafts/"+d.ID+"/track", f.reviewerToken, nil, 403)
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.operatorToken, map[string]any{"revision": review.Revision, "decision": "approve"}, 403)
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": 99, "decision": "approve"}, 409)
	review = decodeOperations[routes.OperationsReview](t, f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "approve"}, 200))
	if review.TrailID == "" || review.Status != "approved" {
		t.Fatalf("not published: %+v", review)
	}
	publication := decodeOperations[routes.OperationsPublication](t, f.request(t, "GET", "/operations/published/"+review.TrailID, "", nil, 200))
	if publication.Document.Summary != "发布摘要" || len(publication.Assets) != 1 {
		t.Fatalf("wrong publication: %+v", publication)
	}
	f.request(t, "GET", operationsFileURL(asset), "", nil, 200)
	f.request(t, "GET", operationsFileURL(unreferenced), "", nil, 404)
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": 1, "decision": "approve"}, 200)
	count, err := f.app.CountRecords("trails", dbx.HashExp{"author": f.actor.Id})
	if err != nil || count != 1 {
		t.Fatalf("approve duplicated trail: %d %v", count, err)
	}
	points, err := f.app.FindRecordsByFilter("waypoints", "trail={:trail}", "", -1, 0, dbx.Params{"trail": review.TrailID})
	if err != nil || len(points) != 1 || points[0].GetString("author") != f.actor.Id {
		t.Fatalf("published point missing: %v %v", points, err)
	}
	d = decodeOperations[routes.OperationsDraft](t, f.request(t, "GET", "/operations/drafts/"+d.ID, f.operatorToken, nil, 200))
	d.Document.Summary = "下一稿摘要"
	d = f.save(t, d)
	if d.Status != "draft" {
		t.Fatalf("published edit did not open draft: %s", d.Status)
	}
	d = decodeOperations[routes.OperationsDraft](t, f.request(t, "PATCH", "/operations/drafts/"+d.ID+"/assets/"+asset.ID, f.operatorToken, map[string]any{"revision": d.Revision, "category": "diagram", "title": "新版标题", "caption": "新图注"}, 200))
	if d.Assets[0].Title != "新版标题" {
		t.Fatal("asset metadata not saved")
	}
	d = f.upload(t, d, "track", "new-route.gpx", strings.ReplaceAll(operationsGPX, "30.12", "30.22"), nil, 200)
	frozen := f.request(t, "GET", "/operations/reviews/"+review.ID+"/track", f.reviewerToken, nil, 200)
	if strings.Contains(frozen.Body.String(), "30.22") {
		t.Fatal("review read mutable draft track")
	}
	current := f.request(t, "GET", "/operations/drafts/"+d.ID+"/track", f.operatorToken, nil, 200)
	if !strings.Contains(current.Body.String(), "30.22") {
		t.Fatal("owner did not read current draft track")
	}
	publication = decodeOperations[routes.OperationsPublication](t, f.request(t, "GET", "/operations/published/"+review.TrailID, "", nil, 200))
	if publication.Document.Summary != "发布摘要" || publication.Assets[0].Title != "冻结图解" {
		t.Fatal("unapproved draft changed public snapshot")
	}
	f.request(t, "DELETE", "/operations/drafts/"+d.ID+"/assets/"+asset.ID+"?revision="+fmt.Sprint(d.Revision), f.operatorToken, nil, 409)
	trail, err := f.app.FindRecordById("trails", review.TrailID)
	if err != nil {
		t.Fatal(err)
	}
	trail.Set("public", false)
	if err = f.app.Save(trail); err != nil {
		t.Fatal(err)
	}
	f.request(t, "GET", "/operations/published/"+review.TrailID, "", nil, 404)
	f.request(t, "GET", operationsFileURL(asset), "", nil, 404)
}

func TestOperationsReturnAdoptionAndValidation(t *testing.T) {
	f := newOperationsFixture(t)
	file, err := filesystem.NewFileFromBytes([]byte(operationsGPX), "legacy.gpx")
	if err != nil {
		t.Fatal(err)
	}
	source := saveRulesTestRecord(t, f.app, "trails", map[string]any{"name": "旧轨迹", "author": f.actor.Id, "public": true, "gpx": file, "description": "<p>既有介绍</p>"})
	d := decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts", f.operatorToken, map[string]any{"trailId": source.Id}, 200))
	again := decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts", f.operatorToken, map[string]any{"trailId": source.Id}, 200))
	if again.ID != d.ID || d.Track == nil || d.TrailID != source.Id {
		t.Fatal("adoption not idempotent")
	}
	if len(again.Document.Blocks) != 2 || again.Document.Blocks[0].Type != "text" || again.Document.Blocks[1].Point == nil || again.Document.Blocks[1].Point.Name != "观景点" {
		t.Fatalf("adopted route lost its article or GPX point: %+v", again.Document.Blocks)
	}
	f.request(t, "POST", "/operations/drafts", f.otherToken, map[string]any{"trailId": source.Id}, 404)
	f.request(t, "GET", "/operations/published/"+source.Id, "", nil, 404)
	f.upload(t, d, "assets", "unsafe.svg", `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>`, map[string]string{"category": "diagram"}, 400)
	f.upload(t, d, "track", "invalid.gpx", `<gpx><trk><trkseg><trkpt lat="999" lon="10"/><trkpt lat="1" lon="2"/></trkseg></trk></gpx>`, nil, 400)
	d.Document.Summary = "审核摘要"
	d = f.save(t, d)
	d = decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": d.Revision}, 200))
	review := f.reviews(t)[0]
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "return"}, 400)
	returned := decodeOperations[routes.OperationsReview](t, f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "return", "reason": "请补充路况"}, 200))
	if returned.Status != "returned" {
		t.Fatal("not returned")
	}
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": 1, "decision": "return", "reason": "不同原因"}, 409)
	d = decodeOperations[routes.OperationsDraft](t, f.request(t, "GET", "/operations/drafts/"+d.ID, f.operatorToken, nil, 200))
	if d.Status != "returned" || d.Reason != "请补充路况" {
		t.Fatal("return reason missing")
	}
	d.Document.Summary = "补充后摘要"
	d = f.save(t, d)
	d = decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": d.Revision}, 200))
	pending := decodeOperations[struct{ Items []routes.OperationsReview }](t, f.request(t, "GET", "/operations/reviews?status=pending", f.reviewerToken, nil, 200))
	if len(pending.Items) != 1 {
		t.Fatalf("pending count %d", len(pending.Items))
	}
	review = pending.Items[0]
	approved := decodeOperations[routes.OperationsReview](t, f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "approve"}, 200))
	if approved.TrailID != source.Id {
		t.Fatal("approval replaced legacy URL")
	}
	// Locked anonymous ViewRule must deny article and assets despite a public flag.
	collection, err := f.app.FindCollectionByNameOrId("trails")
	if err != nil {
		t.Fatal(err)
	}
	collection.ViewRule = types.Pointer("id = 'never'")
	if err = f.app.Save(collection); err != nil {
		t.Fatal(err)
	}
	f.request(t, "GET", "/operations/published/"+source.Id, "", nil, 404)
	if err = f.app.Delete(f.reviewGrant); err != nil {
		t.Fatal(err)
	}
	f.request(t, "GET", "/operations/reviews/"+review.ID, f.reviewerToken, nil, 403)
}

func TestOperationsFailedPublicationRollsBack(t *testing.T) {
	f := newOperationsFixture(t)
	d := f.draft(t)
	d = f.upload(t, d, "track", "route.gpx", operationsGPX, nil, 200)
	d.Document.Summary = "失败保留待审核"
	d = f.save(t, d)
	d = decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": d.Revision}, 200))
	review := f.reviews(t)[0]
	failing := f.app.OnRecordCreate("waypoints").BindFunc(func(e *core.RecordEvent) error { return errors.New("synthetic publication storage failure") })
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "approve"}, 503)
	count, err := f.app.CountRecords("trails", dbx.HashExp{"author": f.actor.Id})
	if err != nil || count != 0 {
		t.Fatalf("partial publication escaped rollback: count=%d err=%v", count, err)
	}
	latest := decodeOperations[routes.OperationsDraft](t, f.request(t, "GET", "/operations/drafts/"+d.ID, f.operatorToken, nil, 200))
	if latest.Status != "pending" || latest.Revision != d.Revision || latest.TrailID != "" {
		t.Fatalf("failed decision changed draft: %+v", latest)
	}
	latestReview := f.reviews(t)[0]
	if latestReview.Status != "pending" || latestReview.Revision != review.Revision {
		t.Fatal("failed decision consumed review")
	}
	f.app.OnRecordCreate("waypoints").Unbind(failing)
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "approve"}, 200)
}

func TestOperationsApprovedCoverPreservesLegacyPhotos(t *testing.T) {
	f := newOperationsFixture(t)
	gpxFile, err := filesystem.NewFileFromBytes([]byte(operationsGPX), "legacy.gpx")
	if err != nil {
		t.Fatal(err)
	}
	original, err := filesystem.NewFileFromBytes([]byte(operationsSVG), "original.svg")
	if err != nil {
		t.Fatal(err)
	}
	trail := saveRulesTestRecord(t, f.app, "trails", map[string]any{"name": "保留历史照片", "author": f.actor.Id, "public": true, "gpx": gpxFile, "photos": []*filesystem.File{original}, "thumbnail": 1})
	originalName := trail.GetStringSlice("photos")[0]
	d := decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts", f.operatorToken, map[string]any{"trailId": trail.Id}, 200))
	publish := func(d routes.OperationsDraft) routes.OperationsDraft {
		t.Helper()
		d = decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": d.Revision}, 200))
		reviews := decodeOperations[struct{ Items []routes.OperationsReview }](t, f.request(t, "GET", "/operations/reviews?status=pending", f.reviewerToken, nil, 200))
		review := reviews.Items[0]
		f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "approve"}, 200)
		return decodeOperations[routes.OperationsDraft](t, f.request(t, "GET", "/operations/drafts/"+d.ID, f.operatorToken, nil, 200))
	}
	d = f.upload(t, d, "assets", "first-cover.svg", operationsSVG, map[string]string{"category": "sandbox", "title": "已审核封面一"}, 200)
	first := d.Assets[len(d.Assets)-1]
	d.Document.Summary = "带封面摘要"
	d.Document.CoverAssetID = first.ID
	d = f.save(t, d)
	d = publish(d)
	trail, err = f.app.FindRecordById("trails", trail.Id)
	if err != nil {
		t.Fatal(err)
	}
	photos := trail.GetStringSlice("photos")
	if len(photos) != 2 || photos[0] != trail.GetString("operations_cover") || photos[1] != originalName || trail.GetInt("thumbnail") != 0 {
		t.Fatalf("approved cover lost original photos: %v", photos)
	}
	oldCover := photos[0]
	d = f.upload(t, d, "assets", "next-cover.svg", strings.ReplaceAll(operationsSVG, "路线图解", "新版图解"), map[string]string{"category": "sandbox"}, 200)
	second := d.Assets[len(d.Assets)-1]
	d.Document.CoverAssetID = second.ID
	d = f.save(t, d)
	trail, err = f.app.FindRecordById("trails", trail.Id)
	if err != nil {
		t.Fatal(err)
	}
	if trail.GetStringSlice("photos")[0] != oldCover {
		t.Fatal("unapproved cover changed public card")
	}
	f.request(t, "GET", operationsFileURL(second), "", nil, 404)
	d = publish(d)
	trail, err = f.app.FindRecordById("trails", trail.Id)
	if err != nil {
		t.Fatal(err)
	}
	photos = trail.GetStringSlice("photos")
	if len(photos) != 2 || photos[0] == oldCover || photos[1] != originalName || trail.GetString("operations_cover_asset") != second.ID {
		t.Fatalf("cover replacement lost history: %v", photos)
	}
	// Replacing the public derivative keeps the immutable private source intact.
	f.request(t, "GET", operationsFileURL(first), f.operatorToken, nil, 200)
	f.request(t, "GET", operationsFileURL(first), f.reviewerToken, nil, 200)
	f.request(t, "GET", operationsFileURL(first), "", nil, 404)
	f.request(t, "GET", operationsFileURL(second), "", nil, 200)
	f.request(t, "GET", "/api/files/"+trail.Collection().Id+"/"+trail.Id+"/"+originalName, "", nil, 200)
	d.Document.CoverAssetID = ""
	d = f.save(t, d)
	publish(d)
	trail, err = f.app.FindRecordById("trails", trail.Id)
	if err != nil {
		t.Fatal(err)
	}
	photos = trail.GetStringSlice("photos")
	if len(photos) != 1 || photos[0] != originalName || trail.GetString("operations_cover") != "" {
		t.Fatalf("clearing cover deleted a historical photo: %v", photos)
	}
}

func TestOperationsPostCommitFailureKeepsAuthoritativeDecision(t *testing.T) {
	f := newOperationsFixture(t)
	d := f.draft(t)
	d = f.upload(t, d, "track", "route.gpx", operationsGPX, nil, 200)
	d.Document.Summary = "已提交并发布"
	d = f.save(t, d)
	d = decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", "/operations/drafts/"+d.ID+"/submit", f.operatorToken, map[string]any{"revision": d.Revision}, 200))
	review := f.reviews(t)[0]
	failing := f.app.OnRecordAfterCreateSuccess("trails").BindFunc(func(e *core.RecordEvent) error { return errors.New("synthetic downstream search failure after commit") })
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "approve"}, 200)
	f.app.OnRecordAfterCreateSuccess("trails").Unbind(failing)
	approved := f.reviews(t)[0]
	if approved.Status != "approved" || approved.TrailID == "" {
		t.Fatal("committed approval was misreported")
	}
	f.request(t, "GET", "/operations/published/"+approved.TrailID, "", nil, 200)
	f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": "approve"}, 200)
	count, err := f.app.CountRecords("trails", dbx.HashExp{"author": f.actor.Id})
	if err != nil || count != 1 {
		t.Fatalf("post-commit retry duplicated trail: %d %v", count, err)
	}
}
