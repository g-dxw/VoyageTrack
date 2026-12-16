package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		drafts, err := app.FindCollectionByNameOrId("trail_drafts")
		if err != nil {
			return err
		}
		// The source ID is provenance, not a live file reference. A published
		// version must survive removal of the private copy from the library.
		drafts.Fields.Add(&core.TextField{Name: "personal_track", Max: 15})
		drafts.AddIndex("idx_draft_personal_track", true, "personal_track", "personal_track != ''")
		return app.Save(drafts)
	}, func(app core.App) error {
		drafts, err := app.FindCollectionByNameOrId("trail_drafts")
		if err != nil {
			return err
		}
		drafts.RemoveIndex("idx_draft_personal_track")
		drafts.Fields.RemoveByName("personal_track")
		return app.Save(drafts)
	})
}
