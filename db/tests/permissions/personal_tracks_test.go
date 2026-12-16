package permissions_test

import (
	"bytes"
	"encoding/json"
	"io"
	"mime"
	"mime/multipart"
	"net/http/httptest"
	"strings"
	"testing"

	"pocketbase/routes"
)

const personalTracksURL = "/operations/personal-tracks"

func TestPersonalRouteEditsAreAtomicAndKeepOriginal(t *testing.T) {
	f := newOperationsFixture(t)
	member := f.readerToken
	type result struct{ ID string }
	source := decodeOperations[result](t, f.uploadPersonal(t, member, operationsGPX, 201))
	track := personalTracksURL + "/" + source.ID
	draft := decodeOperations[result](t, f.request(t, "POST", track+"/draft", member, struct{}{}, 200))
	path := "/operations/personal-drafts/" + draft.ID
	d := decodeOperations[routes.OperationsDraft](t, f.request(t, "GET", path, member, nil, 200))
	d.Document.Details = &routes.OperationsDetails{Location: "山谷", Difficulty: "moderate", Tags: []string{"环线"}}
	d.Document.Blocks[0].Point.Icon = "camera"
	d.Document.Blocks[0].Point.Name = "新观景台"
	edit := func(token, geometry string, status int) *httptest.ResponseRecorder {
		t.Helper()
		var buf bytes.Buffer
		form := multipart.NewWriter(&buf)
		changes, err := json.Marshal(map[string]any{"revision": d.Revision, "name": "路线修订", "document": d.Document})
		if err != nil {
			t.Fatal(err)
		}
		form.WriteField("changes", string(changes))
		part, err := form.CreateFormFile("file", "route.gpx")
		if err != nil {
			t.Fatal(err)
		}
		io.WriteString(part, geometry)
		form.Close()
		req := httptest.NewRequest("PUT", path, &buf)
		req.Header.Set("Content-Type", form.FormDataContentType())
		req.Header.Set("Authorization", token)
		res := httptest.NewRecorder()
		f.mux.ServeHTTP(res, req)
		if res.Code != status {
			t.Fatalf("route edit: got %d want %d: %s", res.Code, status, res.Body.String())
		}
		return res
	}
	edited := strings.ReplaceAll(operationsGPX, "30.12", "30.15")
	edit(f.operatorToken, edited, 404)
	edit(member, "<gpx/>", 400)
	saved := decodeOperations[routes.OperationsDraft](t, edit(member, edited, 200))
	if saved.Revision != d.Revision+1 || saved.Track.Distance <= d.Track.Distance || saved.Document.Details.Location != "山谷" || saved.Document.Blocks[0].Point.Name != "新观景台" || saved.Document.Blocks[0].Point.Icon != "camera" {
		t.Fatal("route and edits must survive in the same draft")
	}
	edit(member, operationsGPX, 409)
	if f.request(t, "GET", path+"/track", member, nil, 200).Body.String() != edited || f.request(t, "GET", track+"/track", member, nil, 200).Body.String() != operationsGPX || len(f.reviews(t)) != 0 {
		t.Fatal("stale save changed geometry, original or review queue")
	}
}

func (f *operationsFixture) uploadPersonal(t *testing.T, token, content string, status int) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	form.WriteField("name", "私密环线")
	form.WriteField("owner", f.operator.Id)
	form.WriteField("public", "true")
	file, err := form.CreateFormFile("file", "local.gpx")
	if err != nil {
		t.Fatal(err)
	}
	io.WriteString(file, content)
	form.Close()
	req := httptest.NewRequest("POST", personalTracksURL, &buf)
	req.Header.Set("Content-Type", form.FormDataContentType())
	req.Header.Set("Authorization", token)
	res := httptest.NewRecorder()
	f.mux.ServeHTTP(res, req)
	if res.Code != status {
		t.Fatalf("upload: got %d want %d: %s", res.Code, status, res.Body.String())
	}
	return res
}

func TestPersonalTracksOwnerOnly(t *testing.T) {
	f := newOperationsFixture(t)
	const path = personalTracksURL
	type item struct {
		ID    string
		Name  string
		Track routes.OperationsTrack
	}
	f.uploadPersonal(t, "", operationsGPX, 401)
	f.uploadPersonal(t, f.readerToken, "<gpx/>", 400)
	created := decodeOperations[item](t, f.uploadPersonal(t, f.readerToken, operationsGPX, 201))
	if created.Name != "私密环线" || created.Track.Distance <= 0 || created.Track.Duration != 1200 {
		t.Fatalf("wrong track summary: %+v", created)
	}
	for _, collection := range []string{"trails", "trail_drafts", "trail_submissions"} {
		if n, err := f.app.CountRecords(collection); err != nil || n != 0 {
			t.Fatalf("unexpected write to %s: %d, %v", collection, n, err)
		}
	}
	f.request(t, "GET", path, "", nil, 401)
	for _, token := range []string{f.readerToken, f.operatorToken, f.reviewerToken} {
		list := decodeOperations[struct {
			TotalItems int
			Items      []item
		}](t, f.request(t, "GET", path+"?owner="+f.reader.Id, token, nil, 200))
		if token == f.readerToken {
			if list.TotalItems != 1 || len(list.Items) != 1 || list.Items[0].ID != created.ID {
				t.Fatalf("owner list: %+v", list)
			}
		} else if list.TotalItems != 0 || len(list.Items) != 0 {
			t.Fatal("foreign track visible")
		}
	}
	track := path + "/" + created.ID
	f.request(t, "GET", track+"/track", "", nil, 401)
	f.request(t, "GET", track+"/track", f.operatorToken, nil, 404)
	f.request(t, "DELETE", track, f.reviewerToken, nil, 404)
	f.request(t, "GET", "/api/collections/personal_tracks/records/"+created.ID, f.readerToken, nil, 403)
	record, err := f.app.FindRecordById("personal_tracks", created.ID)
	if err != nil {
		t.Fatal(err)
	}
	f.request(t, "GET", "/api/files/personal_tracks/"+created.ID+"/"+record.GetString("gpx"), "", nil, 404)
	file := f.request(t, "GET", track+"/track", f.readerToken, nil, 200)
	disposition, params, err := mime.ParseMediaType(file.Header().Get("Content-Disposition"))
	if err != nil || disposition != "attachment" || params["filename"] != "私密环线.gpx" || created.Track.Filename != params["filename"] {
		t.Fatalf("unexpected download name: %v %v", params, err)
	}
	if file.Body.String() != operationsGPX || !strings.Contains(file.Header().Get("Cache-Control"), "no-store") {
		t.Fatal("file did not round-trip privately")
	}
	f.request(t, "DELETE", track, f.readerToken, nil, 200)
	f.request(t, "GET", track+"/track", f.readerToken, nil, 404)
	f.uploadPersonal(t, f.readerToken, operationsGPX, 201)
	if err := f.app.Delete(f.reader); err != nil {
		t.Fatal(err)
	}
	if count, err := f.app.CountRecords("personal_tracks"); err != nil || count != 0 {
		t.Fatalf("expected no tracks after account deletion: %d %v", count, err)
	}
}

func TestPersonalPublicationLifecycle(t *testing.T) {
	f := newOperationsFixture(t)
	member := f.readerToken
	type result struct{ ID string }
	source := decodeOperations[result](t, f.uploadPersonal(t, member, operationsGPX, 201))
	track := personalTracksURL + "/" + source.ID
	apply := track + "/draft"
	f.request(t, "POST", apply, "", struct{}{}, 401)
	f.request(t, "POST", apply, f.operatorToken, struct{}{}, 404)
	f.request(t, "POST", apply, member, map[string]any{"status": "published"}, 400)
	created := decodeOperations[result](t, f.request(t, "POST", apply, member, struct{}{}, 200))
	if again := decodeOperations[result](t, f.request(t, "POST", apply, member, struct{}{}, 200)); again.ID != created.ID || created.ID == "" {
		t.Fatal("applying twice created a second draft")
	}
	path := "/operations/personal-drafts/" + created.ID
	load := func() routes.OperationsDraft {
		return decodeOperations[routes.OperationsDraft](t, f.request(t, "GET", path, member, nil, 200))
	}
	d := load()
	if d.Name != "私密环线" || !d.Personal || d.Status != "draft" || d.Track == nil || len(d.Document.Blocks) != 1 || len(f.reviews(t)) != 0 {
		t.Fatalf("application should open a private prefilled draft: %+v", d)
	}
	f.request(t, "GET", "/operations/drafts/"+d.ID, member, nil, 403)
	f.request(t, "GET", "/operations/personal-drafts/"+f.draft(t).ID, f.operatorToken, nil, 404)
	for _, token := range []string{f.operatorToken, f.reviewerToken} {
		f.request(t, "GET", path, token, nil, 404)
		f.request(t, "GET", path+"/track", token, nil, 404)
		f.request(t, "POST", path+"/submit", token, map[string]any{"revision": d.Revision}, 404)
	}
	f.request(t, "POST", path+"/submit", member, map[string]any{"revision": d.Revision}, 400)
	d = f.upload(t, d, "assets", "cover.svg", operationsSVG, map[string]string{"category": "photo", "title": "cover"}, 200)
	cover := d.Assets[0]
	d = f.upload(t, d, "assets", "unused.svg", operationsSVG, map[string]string{"category": "photo", "title": "unused"}, 200)
	for _, a := range d.Assets {
		f.request(t, "GET", operationsFileURL(a), member, nil, 200)
		f.request(t, "GET", operationsFileURL(a), f.reviewerToken, nil, 404)
	}
	save := func(summary string) {
		d.Document.Summary = summary
		d.Document.CoverAssetID = cover.ID
		d = decodeOperations[routes.OperationsDraft](t, f.request(t, "PUT", path, member, map[string]any{"revision": d.Revision, "name": "公开环线", "document": d.Document}, 200))
	}
	submit := func() {
		d = decodeOperations[routes.OperationsDraft](t, f.request(t, "POST", path+"/submit", member, map[string]any{"revision": d.Revision}, 200))
	}
	save("首版")
	if len(f.reviews(t)) != 0 {
		t.Fatal("saving a draft must not submit it")
	}
	submit()
	if d.Status != "pending" || len(d.Assets) != 2 {
		t.Fatal("pending draft should retain its private media")
	}
	f.request(t, "DELETE", track, member, nil, 409)
	f.request(t, "PUT", path, member, map[string]any{"revision": d.Revision, "name": "改动"}, 409)
	f.request(t, "GET", operationsFileURL(cover), "", nil, 404)
	for _, a := range d.Assets {
		if a.ID != cover.ID {
			f.request(t, "GET", operationsFileURL(a), f.reviewerToken, nil, 404)
		}
	}
	reviews := f.reviews(t)
	if len(reviews) != 1 || len(reviews[0].Snapshot.Assets) != 1 || reviews[0].Snapshot.Assets[0].ID != cover.ID {
		t.Fatal("review exposed unused media")
	}
	f.request(t, "GET", operationsFileURL(cover), f.reviewerToken, nil, 200)
	decide := func(review routes.OperationsReview, decision, reason string) {
		f.request(t, "POST", "/operations/reviews/"+review.ID+"/decision", f.reviewerToken, map[string]any{"revision": review.Revision, "decision": decision, "reason": reason}, 200)
		d = load()
	}
	decide(reviews[0], "return", "请补充路况")
	list := decodeOperations[struct {
		Items []struct{ Publication routes.OperationsDraft }
	}](t, f.request(t, "GET", personalTracksURL, member, nil, 200))
	if len(list.Items) != 1 || list.Items[0].Publication.ID != d.ID || list.Items[0].Publication.Status != "returned" || list.Items[0].Publication.Reason != "请补充路况" {
		t.Fatalf("missing return feedback: %+v", list)
	}
	if n, err := f.app.CountRecords("trails"); err != nil || n != 0 {
		t.Fatal("review created a public trail before approval")
	}
	save("多石阶")
	submit()
	for _, review := range f.reviews(t) {
		if review.Status == "pending" {
			decide(review, "approve", "")
		}
	}
	if d.Status != "published" || d.TrailID == "" {
		t.Fatal("approval failed")
	}
	published := "/operations/published/" + d.TrailID
	article := decodeOperations[routes.OperationsPublication](t, f.request(t, "GET", published, "", nil, 200))
	if article.Author.Handle != "@route-reader" || article.Name != "公开环线" || article.Document.Summary != "多石阶" {
		t.Fatalf("wrong published version: %+v", article)
	}
	history := "/operations/personal-publications?trails=unused000000001," + d.TrailID
	f.request(t, "GET", history, "", nil, 401)
	f.request(t, "GET", "/operations/personal-publications?trails=bad", member, nil, 400)
	f.request(t, "GET", "/operations/personal-publications?trails="+strings.Repeat(d.TrailID+",", 100)+d.TrailID, member, nil, 400)
	checkHistory := func(status string) {
		t.Helper()
		items := decodeOperations[[]routes.OperationsDraft](t, f.request(t, "GET", history, member, nil, 200))
		if len(items) != 1 || items[0].ID != d.ID || items[0].TrailID != d.TrailID || items[0].Status != status {
			t.Fatalf("incorrect personal history: %+v", items)
		}
	}
	checkHistory("published")
	f.request(t, "POST", path+"/submit", member, map[string]any{"revision": d.Revision}, 409)
	if file := f.request(t, "GET", track+"/track", member, nil, 200); file.Body.String() != operationsGPX {
		t.Fatal("original file changed")
	}
	f.request(t, "GET", track+"/track", f.reviewerToken, nil, 404)
	f.request(t, "DELETE", track, member, nil, 200)
	checkHistory("published")
	save("未公开的修改")
	checkHistory("draft")
	submit()
	checkHistory("pending")
	for _, token := range []string{f.reviewerToken, f.operatorToken} {
		if items := decodeOperations[[]routes.OperationsDraft](t, f.request(t, "GET", history, token, nil, 200)); len(items) != 0 {
			t.Fatal("other members must not have access to the owner's draft")
		}
	}
	for _, token := range []string{"", f.reviewerToken, f.operatorToken, member} {
		res := f.request(t, "GET", published, token, nil, 200)
		if strings.Contains(res.Body.String(), "personalDraftId") || strings.Contains(res.Body.String(), "未公开的修改") {
			t.Fatal("the published article must not include personal editing state")
		}
	}
	f.request(t, "GET", operationsFileURL(cover), "", nil, 200)
}

func TestPersonalPublicationCleanup(t *testing.T) {
	f := newOperationsFixture(t)
	type result struct{ ID string }
	for _, deleteAccount := range []bool{false, true} {
		track := personalTracksURL + "/" + decodeOperations[result](t, f.uploadPersonal(t, f.readerToken, operationsGPX, 201)).ID
		id := decodeOperations[result](t, f.request(t, "POST", track+"/draft", f.readerToken, struct{}{}, 200)).ID
		path := "/operations/personal-drafts/" + id
		d := decodeOperations[routes.OperationsDraft](t, f.request(t, "GET", path, f.readerToken, nil, 200))
		d = f.upload(t, d, "assets", "extra.svg", operationsSVG, map[string]string{"category": "photo"}, 200)
		if deleteAccount {
			d.Document.Summary = "简介"
			d = decodeOperations[routes.OperationsDraft](t, f.request(t, "PUT", path, f.readerToken, map[string]any{"revision": d.Revision, "name": d.Name, "document": d.Document}, 200))
			f.request(t, "POST", path+"/submit", f.readerToken, map[string]any{"revision": d.Revision}, 200)
			if err := f.app.Delete(f.reader); err != nil {
				t.Fatal(err)
			}
		} else {
			f.request(t, "DELETE", track, f.readerToken, nil, 200)
		}
		for _, collection := range []string{"personal_tracks", "trail_assets", "trail_submissions", "trail_drafts"} {
			if count, err := f.app.CountRecords(collection); err != nil || count != 0 {
				t.Fatalf("orphan %s after deletion: %d %v", collection, count, err)
			}
		}
	}
}
