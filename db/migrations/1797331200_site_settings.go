package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(func(app core.App) error {
		return app.RunInTransaction(func(tx core.App) error {
			users, err := tx.FindCollectionByNameOrId("users")
			if err != nil {
				return err
			}
			// Native APIs stay locked. Never infer a grant from a name or content role.
			admins := core.NewBaseCollection("site_admins")
			admins.Fields.Add(&core.RelationField{Name: "user", CollectionId: users.Id, Required: true, MaxSelect: 1, CascadeDelete: true})
			admins.Indexes = []string{"CREATE UNIQUE INDEX idx_site_admins_user ON site_admins (user)"}
			if err := tx.Save(admins); err != nil {
				return err
			}

			settings := core.NewBaseCollection("site_settings")
			id := settings.Fields.GetByName("id").(*core.TextField)
			id.Pattern, id.AutogeneratePattern = "^sitesettings001$", "sitesettings001"
			settings.Fields.Add(
				&core.JSONField{Name: "map", MaxSize: 65536},
				&core.JSONField{Name: "search", MaxSize: 4096},
				&core.JSONField{Name: "categories", MaxSize: 131072},
				&core.TextField{Name: "tianditu_key", Max: 512, Hidden: true},
				&core.NumberField{Name: "revision", OnlyInt: true, Min: types.Pointer(float64(0)), Max: types.Pointer(float64(9007199254740991))},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			if err := tx.Save(settings); err != nil {
				return err
			}
			// No user's location, preferences or credentials are copied to the site.
			record := core.NewRecord(settings)
			record.Set("map", `{"base":"OpenFreeMap","mapFocus":"trails","mapClusteringMaxZoom":11,"showTrailStartMarker":false,"tilesets":[],"terrain":{"terrain":"","hillshading":""}}`)
			record.Set("search", `{}`)
			record.Set("categories", `{"categories":[],"subcategories":[]}`)
			return tx.Save(record)
		})
	}, func(app core.App) error {
		return app.RunInTransaction(func(tx core.App) error {
			for _, name := range []string{"site_settings", "site_admins"} {
				c, err := tx.FindCollectionByNameOrId(name)
				if err != nil {
					return err
				}
				if err := tx.Delete(c); err != nil {
					return err
				}
			}
			return nil
		})
	})
}
