package routes

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"
	"github.com/pocketbase/pocketbase/tools/security"
)

const siteSettingsID = "sitesettings001"

func RegisterSiteSettingsRoutes(r *router.Router[*core.RequestEvent]) {
	r.GET("/site/settings", siteSettingsGet)
	r.PUT("/site/settings/{section}", siteSettingsPut)
	r.GET("/site/tianditu/{layer}/{z}/{x}/{y}", siteTile)
}

// Only these fields can be published. Provider credentials never enter the JSON document.
type siteMap struct {
	Base     string `json:"base"`
	MapFocus string `json:"mapFocus"`
	Location *struct {
		Name string   `json:"name"`
		Lat  *float64 `json:"lat"`
		Lon  *float64 `json:"lon"`
	} `json:"location,omitempty"`
	Zoom      *int `json:"mapClusteringMaxZoom"`
	ShowStart bool `json:"showTrailStartMarker"`
	Tilesets  []struct {
		Name string `json:"name"`
		URL  string `json:"url"`
	} `json:"tilesets"`
	Terrain struct {
		Terrain     string `json:"terrain"`
		Hillshading string `json:"hillshading"`
	} `json:"terrain"`
}

type siteCategory struct {
	ID      string `json:"id"`
	Visible *bool  `json:"visible"`
}
type siteCategories struct {
	Categories    []siteCategory `json:"categories"`
	Subcategories []siteCategory `json:"subcategories"`
}

func siteURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && len(raw) <= 2048 && u.Scheme == "https" && u.Hostname() != "" && u.User == nil
}

func (m siteMap) valid() bool {
	if m.Zoom == nil || *m.Zoom < 0 || *m.Zoom > 22 || m.Tilesets == nil || len(m.Tilesets) > 24 {
		return false
	}
	if m.MapFocus != "trails" && m.MapFocus != "location" {
		return false
	}
	if l := m.Location; m.MapFocus == "location" {
		if l == nil || strings.TrimSpace(l.Name) == "" || utf8.RuneCountInString(l.Name) > 120 || l.Lat == nil || l.Lon == nil || *l.Lat < -90 || *l.Lat > 90 || *l.Lon < -180 || *l.Lon > 180 {
			return false
		}
	} else if l != nil {
		return false
	}
	if m.Terrain.Terrain != "" && !siteURL(m.Terrain.Terrain) || m.Terrain.Hillshading != "" && !siteURL(m.Terrain.Hillshading) {
		return false
	}
	styles := []string{"OpenFreeMap", "OpenTopoMap", "OpenHikingMap", "Tianditu", "Tianditu Satellite", "CyclOSM", "Carto Light", "Carto Dark"}
	for _, layer := range m.Tilesets {
		if layer.Name == "" || layer.Name != strings.TrimSpace(layer.Name) || utf8.RuneCountInString(layer.Name) > 60 ||
			slices.Contains(styles, layer.Name) || slices.Contains([]string{"__proto__", "constructor", "prototype"}, layer.Name) ||
			strings.ContainsAny(layer.Name, `<>"'&`) || !siteURL(layer.URL) {
			return false
		}
		styles = append(styles, layer.Name)
	}
	return slices.Contains(styles, m.Base)
}

func validSiteCategories(app core.App, collection string, items []siteCategory) (bool, error) {
	if items == nil || len(items) > 1000 {
		return false, nil
	}
	ids := make([]string, 0, len(items))
	seen := map[string]bool{}
	for _, item := range items {
		if item.Visible == nil || !homepageTrailID.MatchString(item.ID) || seen[item.ID] {
			return false, nil
		}
		seen[item.ID] = true
		ids = append(ids, item.ID)
	}
	if len(ids) == 0 {
		return true, nil
	}
	records, err := app.FindRecordsByIds(collection, ids)
	return len(records) == len(ids), err
}

func siteSettingsGet(e *core.RequestEvent) error {
	homepageCacheHeaders(e, true)
	r, err := e.App.FindRecordById("site_settings", siteSettingsID)
	if err != nil {
		return e.Error(503, "Site settings unavailable", nil)
	}
	allowed, err := opsHasGrant(e.App, e.Auth, "site_admins")
	if err != nil {
		return e.Error(503, "Site settings unavailable", nil)
	}
	return e.JSON(200, map[string]any{
		"revision": r.GetInt("revision"), "map": r.Get("map"), "search": r.Get("search"), "categories": r.Get("categories"),
		"hasTiandituKey": r.GetString("tianditu_key") != "", "canManageSite": allowed,
	})
}

func siteSettingsPut(e *core.RequestEvent) error {
	homepageCacheHeaders(e, true)
	if e.Auth == nil {
		return e.UnauthorizedError("Authentication required", nil)
	}
	section := e.Request.PathValue("section")
	var body struct {
		Revision    *int64            `json:"revision"`
		Map         *siteMap          `json:"map"`
		Search      map[string]string `json:"search"`
		Categories  *siteCategories   `json:"categories"`
		TiandituKey *string           `json:"tiandituKey"`
	}
	invalid := e.BadRequestError("Invalid site settings", nil)
	dec := json.NewDecoder(http.MaxBytesReader(e.Response, e.Request.Body, 131072))
	dec.DisallowUnknownFields()
	if dec.Decode(&body) != nil || dec.Decode(new(any)) != io.EOF || body.Revision == nil || *body.Revision < 0 || *body.Revision >= 9007199254740991 {
		return invalid
	}
	if (body.Map != nil) != (section == "map") || (body.Search != nil) != (section == "search") || (body.Categories != nil) != (section == "categories") || (body.TiandituKey != nil && section != "map") {
		return invalid
	}
	err := e.App.RunInTransaction(func(tx core.App) error {
		allowed, err := opsHasGrant(tx, e.Auth, "site_admins")
		if err != nil {
			return err
		}
		if !allowed {
			return e.ForbiddenError("Site administrator required", nil)
		}
		r, err := tx.FindRecordById("site_settings", siteSettingsID)
		if err != nil {
			return err
		}
		if int64(r.GetInt("revision")) != *body.Revision {
			return e.Error(409, "Site settings changed", nil)
		}
		switch section {
		case "map":
			if !body.Map.valid() {
				return invalid
			}
			if body.TiandituKey != nil {
				key := strings.TrimSpace(*body.TiandituKey)
				if len(key) > 256 {
					return invalid
				}
				if key != "" {
					key, err = security.Encrypt([]byte(key), os.Getenv("POCKETBASE_ENCRYPTION_KEY"))
					if err != nil {
						return err
					}
				}
				r.Set("tianditu_key", key)
			}
			r.Set(section, body.Map)
		case "search":
			for key, value := range body.Search {
				if !slices.Contains([]string{"activity", "distance", "difficulty", "tags", "gain", "loss", "date"}, key) || (value != "general" && value != "advanced") {
					return invalid
				}
			}
			r.Set(section, body.Search)
		case "categories":
			for collection, items := range map[string][]siteCategory{"categories": body.Categories.Categories, "subcategories": body.Categories.Subcategories} {
				ok, err := validSiteCategories(tx, collection, items)
				if err != nil {
					return err
				}
				if !ok {
					return invalid
				}
			}
			r.Set(section, body.Categories)
		default:
			return invalid
		}
		r.Set("revision", *body.Revision+1)
		return tx.Save(r)
	})
	if err != nil {
		var api *router.ApiError
		if errors.As(err, &api) {
			return err
		}
		return e.Error(503, "Site settings unavailable", nil)
	}
	return e.JSON(200, map[string]int64{"revision": *body.Revision + 1})
}

// Proxy only the three supported layers. Never return upstream error bodies,
// redirects or URLs (which may contain the key) to clients or logs.
var tileCoordinate = regexp.MustCompile(`^[0-9]{1,9}$`)
var siteTiles = &http.Client{Timeout: 12 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func siteTile(e *core.RequestEvent) error {
	p := e.Request.PathValue
	layer := map[string]string{"vec_w": "vec", "img_w": "img", "cia_w": "cia"}[p("layer")]
	if layer == "" || !tileCoordinate.MatchString(p("z")) || !tileCoordinate.MatchString(p("x")) || !tileCoordinate.MatchString(p("y")) {
		return e.BadRequestError("Invalid tile", nil)
	}
	r, err := e.App.FindRecordById("site_settings", siteSettingsID)
	if err != nil {
		return e.Error(503, "Map unavailable", nil)
	}
	// Only the absence of an override permits Web to use its deployment key.
	if r.GetString("tianditu_key") == "" {
		e.Response.Header().Set("Cache-Control", "no-store")
		return e.NoContent(http.StatusNoContent)
	}
	key, err := security.Decrypt(r.GetString("tianditu_key"), os.Getenv("POCKETBASE_ENCRYPTION_KEY"))
	if err != nil {
		return e.Error(503, "Map unavailable", nil)
	}
	q := url.Values{
		"SERVICE": {"WMTS"}, "REQUEST": {"GetTile"}, "VERSION": {"1.0.0"}, "LAYER": {layer}, "STYLE": {"default"},
		"TILEMATRIXSET": {"w"}, "FORMAT": {"tiles"}, "TILEMATRIX": {p("z")},
		"TILEROW": {p("y")}, "TILECOL": {p("x")}, "tk": {string(key)},
	}
	req, err := http.NewRequestWithContext(e.Request.Context(), http.MethodGet, "https://t0.tianditu.gov.cn/"+p("layer")+"/wmts?"+q.Encode(), nil)
	if err != nil {
		return e.BadRequestError("Invalid tile", nil)
	}
	resp, err := siteTiles.Do(req)
	if err != nil {
		return e.Error(502, "Map unavailable", nil)
	}
	defer resp.Body.Close()
	mime := resp.Header.Get("Content-Type")
	if resp.StatusCode != 200 || !strings.HasPrefix(mime, "image/") {
		return e.Error(502, "Map unavailable", nil)
	}
	e.Response.Header().Set("Cache-Control", "public, max-age=86400")
	return e.Stream(200, mime, resp.Body)
}
