package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		// Personal uploads never enter the public trail index or an operator's
		// publishing queue. Access goes through the owner-scoped routes only.
		tracks := core.NewBaseCollection("personal_tracks")
		tracks.Fields.Add(
			&core.RelationField{Name: "owner", CollectionId: users.Id, MaxSelect: 1, Required: true, CascadeDelete: true},
			&core.TextField{Name: "name", Max: 255, Required: true},
			&core.JSONField{Name: "track", MaxSize: 65536, Required: true},
			&core.FileField{Name: "gpx", Required: true, MaxSelect: 1, MaxSize: 20 << 20, Protected: true},
			&core.AutodateField{Name: "created", OnCreate: true},
		)
		tracks.AddIndex("idx_personal_tracks_owner_created", false, "owner, created DESC, id DESC", "")
		return app.Save(tracks)
	}, func(app core.App) error {
		tracks, err := app.FindCollectionByNameOrId("personal_tracks")
		if err != nil {
			return err
		}
		return app.Delete(tracks)
	})
}
