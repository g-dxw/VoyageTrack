package permissions_test

import (
	"encoding/json"
	"pocketbase/routes"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
)

func TestSiteSettings(t *testing.T) {
	t.Setenv("POCKETBASE_ENCRYPTION_KEY", "0123456789abcdef0123456789abcdef")
	f := newHomepageFixture(t)
	r, err := apis.NewRouter(f.app)
	if err != nil {
		t.Fatal(err)
	}
	routes.RegisterSiteSettingsRoutes(r)
	f.mux, err = r.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	const path = "/site/settings"
	f.request(t, "GET", "/site/tianditu/vec_w/0/0/0", "", nil, 204, "")
	f.request(t, "GET", "/site/tianditu/unknown/0/0/0", "", nil, 400, "")
	read := func(token string, admin bool) map[string]any {
		t.Helper()
		response := f.request(t, "GET", path, token, nil, 200, "")
		var data map[string]any
		if json.Unmarshal(response.Body.Bytes(), &data) != nil || data["canManageSite"] != admin || strings.Contains(response.Body.String(), "test-secret") || !strings.Contains(response.Header().Get("Cache-Control"), "no-store") {
			t.Fatal("unexpected site settings response")
		}
		return data
	}
	search := map[string]any{"revision": 0, "search": map[string]string{"distance": "advanced"}}
	for _, role := range []string{"content_operators", "content_reviewers"} {
		saveRulesTestRecord(t, f.app, role, map[string]any{"user": f.editor.Id})
	}
	for _, token := range []string{"", f.ordinaryToken, f.editorToken} {
		read(token, false)
		for _, collection := range []string{"site_admins", "site_settings"} {
			f.request(t, "GET", "/api/collections/"+collection+"/records", token, nil, 403, "")
			f.request(t, "POST", "/api/collections/"+collection+"/records", token, map[string]any{"user": f.editor.Id}, 403, "")
		}
		status := 403
		if token == "" {
			status = 401
		}
		f.request(t, "PUT", path+"/search", token, search, status, "")
	}
	grant := saveRulesTestRecord(t, f.app, "site_admins", map[string]any{"user": f.ordinary.Id})
	token := f.ordinaryToken
	read(token, true)
	f.request(t, "PUT", path+"/search", token, search, 200, "")
	f.request(t, "PUT", path+"/search", token, search, 409, "")
	for _, invalid := range []string{`{"revision":1,"search":{"location":"invalid"}}`, `{"revision":1,"search":{},"tiandituKey":"x"}`, `{"revision":1,"search":{},"map":{}}`} {
		f.request(t, "PUT", path+"/search", token, []byte(invalid), 400, "")
	}
	siteMap := read("", false)["map"].(map[string]any)
	body := map[string]any{"revision": 1, "map": siteMap, "tiandituKey": "test-secret"}
	siteMap["mapClusteringMaxZoom"] = 23
	f.request(t, "PUT", path+"/map", token, body, 400, "")
	siteMap["mapClusteringMaxZoom"] = 9
	siteMap["terrain"] = map[string]string{"terrain": "javascript:alert(1)"}
	f.request(t, "PUT", path+"/map", token, body, 400, "")
	siteMap["terrain"] = map[string]string{}
	f.request(t, "PUT", path+"/map", token, body, 200, "")
	stored, err := f.app.FindRecordById("site_settings", "sitesettings001")
	if err != nil || strings.Contains(stored.GetString("tianditu_key"), "test-secret") {
		t.Fatal("provider key not encrypted")
	}
	cat, err := f.app.FindFirstRecordByFilter("categories", "1=1")
	if err != nil {
		t.Fatal(err)
	}
	item := map[string]any{"id": "missing00000000", "visible": false}
	prefs := map[string]any{"categories": []any{item}, "subcategories": []any{}}
	categories := map[string]any{"revision": 2, "categories": prefs}
	f.request(t, "PUT", path+"/categories", token, categories, 400, "")
	item["id"] = cat.Id
	prefs["categories"] = []any{item, item}
	f.request(t, "PUT", path+"/categories", token, categories, 400, "")
	prefs["categories"] = []any{item}
	f.request(t, "PUT", path+"/categories", token, categories, 200, "")
	for _, viewer := range []string{"", token, f.editorToken} {
		s := read(viewer, viewer == token)
		if s["revision"] != float64(3) || s["hasTiandituKey"] != true || s["search"].(map[string]any)["distance"] != "advanced" || s["map"].(map[string]any)["mapClusteringMaxZoom"] != float64(9) || len(s["categories"].(map[string]any)["categories"].([]any)) != 1 {
			t.Fatal("site sections not shared")
		}
	}
	if err := f.app.Delete(grant); err != nil {
		t.Fatal(err)
	}
	read(token, false)
	f.request(t, "PUT", path+"/search", token, search, 403, "")
}
