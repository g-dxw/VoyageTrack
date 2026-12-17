package main

import (
	"pocketbase/hooks"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func TestPublicTrailRegions(t *testing.T) {
	f := newRecordHooksFixture(t)
	app := f.app
	var migration *core.Migration
	for _, item := range core.AppMigrations.Items() {
		if item.File == "1797508800_public_trail_regions.go" {
			migration = item
		}
	}
	if migration == nil {
		t.Fatal("missing trail region migration")
	}
	if err := app.RunInTransaction(migration.Down); err != nil {
		t.Fatal(err)
	}
	public := f.save("trails", map[string]any{"public": true, "lat": 29.5623949, "lon": 106.5807083, "location": "重庆老街"})
	private := f.save("trails", map[string]any{"public": false, "location": "山西省忻州市"})
	if err := app.RunInTransaction(migration.Up); err != nil {
		t.Fatal(err)
	}
	read := func(id string) *core.Record {
		t.Helper()
		r, err := app.FindRecordById("trails", id)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	record := read(public.Id)
	if record.GetString("region_district") != "渝中区" || record.GetString("location") != "重庆老街" || record.GetString("updated") != public.GetString("updated") {
		t.Fatal("backfill must preserve the caption and edit timestamp and populate the district")
	}
	if read(private.Id).GetString("region_province") != "" {
		t.Fatal("private trails should not be indexed")
	}
	app.OnRecordCreate("trails").BindFunc(hooks.SetTrailRegion)
	app.OnRecordUpdate("trails").BindFunc(hooks.SetTrailRegion)
	duplicate := f.save("trails", map[string]any{"public": true, "location": "重庆市渝中区", "region_province": " forged "})
	assertChoices := func(provinces ...string) {
		t.Helper()
		rows, err := app.FindRecordsByFilter("public_trail_regions", "", "province", 0, 0)
		if err != nil || len(rows) != len(provinces) {
			t.Fatalf("got %d region choices, want %v, err=%v", len(rows), provinces, err)
		}
		for i, p := range provinces {
			if rows[i].GetString("province") != p {
				t.Fatalf("unexpected province: %v", rows[i])
			}
		}
	}
	assertChoices("重庆市")
	duplicate.Set("location", "四川省雅安市")
	if err := app.SaveNoValidate(duplicate); err != nil {
		t.Fatal(err)
	}
	assertChoices("四川省", "重庆市")
	record.Set("public", false)
	if err := app.SaveNoValidate(record); err != nil {
		t.Fatal(err)
	}
	assertChoices("四川省")
	if read(public.Id).GetString("region_district") != "" {
		t.Fatal("making a route private must clear its derived area")
	}
}
