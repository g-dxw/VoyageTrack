package migrations

import (
	"pocketbase/services/trailregion"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(func(app core.App) error {
		trails, err := app.FindCollectionByNameOrId("trails")
		if err != nil {
			return err
		}
		for _, field := range []string{"region_province", "region_city", "region_district"} {
			trails.Fields.Add(&core.TextField{Name: field, Max: 64})
		}
		trails.AddIndex("idx_trails_public_region", false, "public, region_province, region_city, region_district, category, subcategory", "")
		if err := app.Save(trails); err != nil {
			return err
		}
		if err := indexPublicTrailRegions(app); err != nil {
			return err
		}
		// Group independently of pagination. Keep the two category IDs so the
		// same discovery exclusions as the public list can be applied to choices.
		regions := core.NewViewCollection("public_trail_regions")
		regions.ListRule = types.Pointer("")
		regions.ViewQuery = `SELECT MIN(id) AS id, region_province AS province,
			region_city AS city, region_district AS district, category, subcategory
			FROM trails WHERE public = 1 AND region_province != ''
			GROUP BY region_province, region_city, region_district, category, subcategory`
		return app.Save(regions)
	}, func(app core.App) error {
		regions, err := app.FindCollectionByNameOrId("public_trail_regions")
		if err != nil {
			return err
		}
		if err := app.Delete(regions); err != nil {
			return err
		}
		trails, err := app.FindCollectionByNameOrId("trails")
		if err != nil {
			return err
		}
		trails.RemoveIndex("idx_trails_public_region")
		for _, field := range []string{"region_province", "region_city", "region_district"} {
			trails.Fields.RemoveByName(field)
		}
		return app.Save(trails)
	})
}

// Update only derived columns, without changing edit timestamps, sending
// federation updates or reading GPX files during an upgrade.
func indexPublicTrailRegions(app core.App) error {
	var cursor string
	for {
		var rows []struct {
			Id, Location string
			Lat, Lon     float64
		}
		err := app.DB().NewQuery(`SELECT id, location, lat, lon FROM trails
			WHERE public = 1 AND id > {:cursor} ORDER BY id LIMIT 500`).Bind(dbx.Params{"cursor": cursor}).All(&rows)
		if err != nil || len(rows) == 0 {
			return err
		}
		for _, row := range rows {
			cursor = row.Id
			region, err := trailregion.Resolve(row.Lat, row.Lon, row.Location)
			if err != nil {
				return err
			}
			if region.Province == "" {
				continue
			}
			_, err = app.DB().Update("trails", dbx.Params{
				"region_province": region.Province, "region_city": region.City, "region_district": region.District,
			}, dbx.HashExp{"id": row.Id}).Execute()
			if err != nil {
				return err
			}
		}
	}
}
