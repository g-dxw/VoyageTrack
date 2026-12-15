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
			actors, err := tx.FindCollectionByNameOrId("activitypub_actors")
			if err != nil {
				return err
			}
			trails, err := tx.FindCollectionByNameOrId("trails")
			if err != nil {
				return err
			}
			// One managed approved cover plus all 99 legacy source photos.
			trails.Fields.Add(&core.TextField{Name: "operations_cover", Max: 150}, &core.TextField{Name: "operations_cover_asset", Max: 15})
			if photos, ok := trails.Fields.GetByName("photos").(*core.FileField); ok {
				photos.MaxSelect = 100
			}
			if err = tx.Save(trails); err != nil {
				return err
			}
			locked := func(name string) *core.Collection {
				c := core.NewBaseCollection(name)
				c.ListRule = nil
				c.ViewRule = nil
				c.CreateRule = nil
				c.UpdateRule = nil
				c.DeleteRule = nil
				c.Fields.Add(&core.AutodateField{Name: "created", OnCreate: true}, &core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true})
				return c
			}
			relation := func(name, id string, required bool) *core.RelationField {
				return &core.RelationField{Name: name, CollectionId: id, MaxSelect: 1, Required: required}
			}
			for _, name := range []string{"content_operators", "content_reviewers"} {
				c := locked(name)
				c.Fields.Add(relation("user", users.Id, true))
				c.Indexes = []string{"CREATE UNIQUE INDEX idx_" + name + "_user ON " + name + " (user)"}
				if err := tx.Save(c); err != nil {
					return err
				}
			}
			drafts := locked("trail_drafts")
			drafts.Fields.Add(relation("owner", users.Id, true), relation("author", actors.Id, true), relation("trail", trails.Id, false), &core.TextField{Name: "name", Max: 255}, &core.NumberField{Name: "revision", OnlyInt: true, Min: types.Pointer(float64(0))}, &core.SelectField{Name: "status", Values: []string{"draft", "pending", "returned", "published"}, MaxSelect: 1, Required: true}, &core.JSONField{Name: "document", MaxSize: 1048576}, &core.JSONField{Name: "track", MaxSize: 65536}, &core.FileField{Name: "gpx", MaxSelect: 1, MaxSize: 20971520, Protected: true}, &core.TextField{Name: "reason", Max: 4000}, &core.TextField{Name: "published", Max: 15})
			drafts.Indexes = []string{"CREATE UNIQUE INDEX idx_trail_drafts_trail ON trail_drafts (trail) WHERE trail != ''"}
			if err := tx.Save(drafts); err != nil {
				return err
			}
			waypoints, err := tx.FindCollectionByNameOrId("waypoints")
			if err != nil {
				return err
			}
			waypoints.Fields.Add(&core.TextField{Name: "operations_draft", Max: 15})
			if err = tx.Save(waypoints); err != nil {
				return err
			}
			assets := locked("trail_assets")
			assets.Fields.Add(relation("owner", users.Id, true), relation("draft", drafts.Id, true), &core.FileField{Name: "file", Required: true, MaxSelect: 1, MaxSize: 20971520, Protected: true, MimeTypes: []string{"image/png", "image/jpeg", "image/webp", "image/svg+xml"}}, &core.SelectField{Name: "category", Required: true, MaxSelect: 1, Values: []string{"sandbox", "diagram", "photo", "waypoint"}}, &core.TextField{Name: "title", Max: 255}, &core.TextField{Name: "caption", Max: 4000}, &core.TextField{Name: "waypoint", Max: 80})
			if err := tx.Save(assets); err != nil {
				return err
			}
			submissions := locked("trail_submissions")
			submissions.Fields.Add(relation("owner", users.Id, true), relation("draft", drafts.Id, true), relation("trail", trails.Id, false), relation("reviewer", users.Id, false), &core.NumberField{Name: "revision", OnlyInt: true, Min: types.Pointer(float64(0))}, &core.NumberField{Name: "source_revision", OnlyInt: true, Min: types.Pointer(float64(0))}, &core.JSONField{Name: "snapshot", MaxSize: 2097152}, &core.FileField{Name: "gpx", Required: true, MaxSelect: 1, MaxSize: 20971520, Protected: true}, &core.SelectField{Name: "status", Required: true, MaxSelect: 1, Values: []string{"pending", "approved", "returned"}}, &core.TextField{Name: "reason", Max: 4000}, &core.TextField{Name: "reviewed_at", Max: 64})
			submissions.Indexes = []string{"CREATE UNIQUE INDEX idx_trail_submissions_pending ON trail_submissions (draft) WHERE status = 'pending'"}
			return tx.Save(submissions)
		})
	}, func(app core.App) error {
		return app.RunInTransaction(func(tx core.App) error {
			trails, err := tx.FindCollectionByNameOrId("trails")
			if err != nil {
				return err
			}
			trails.Fields.RemoveByName("operations_cover")
			trails.Fields.RemoveByName("operations_cover_asset")
			if photos, ok := trails.Fields.GetByName("photos").(*core.FileField); ok {
				photos.MaxSelect = 99
			}
			if err = tx.Save(trails); err != nil {
				return err
			}
			waypoints, err := tx.FindCollectionByNameOrId("waypoints")
			if err != nil {
				return err
			}
			waypoints.Fields.RemoveByName("operations_draft")
			if err = tx.Save(waypoints); err != nil {
				return err
			}
			for _, name := range []string{"trail_submissions", "trail_assets", "trail_drafts", "content_reviewers", "content_operators"} {
				c, err := tx.FindCollectionByNameOrId(name)
				if err != nil {
					return err
				}
				if err = tx.Delete(c); err != nil {
					return err
				}
			}
			return nil
		})
	})
}
