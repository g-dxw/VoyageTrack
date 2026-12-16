package routes

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
)

const personalDraftContext = "voyagetrack.personalDraft"

// Only the explicitly registered member routes use this scope. opsOwn checks
// both the owner and the draft's origin on every read and inside every write.
func personalDraftRoute(fn func(*core.RequestEvent) error) func(*core.RequestEvent) error {
	return personalTrackRoute(func(e *core.RequestEvent) error {
		e.Set(personalDraftContext, true)
		return fn(e)
	})
}

type personalPublication struct {
	ID      string `json:"id" db:"id"`
	Status  string `json:"status"`
	Reason  string `json:"reason"`
	TrailID string `json:"trailId" db:"trail"`
	Source  string `json:"-" db:"personal_track"`
}

// Match one history page to the member's working drafts. A published draft
// survives deletion of its source file and can be under review again.
func personalPublicationList(e *core.RequestEvent) error {
	trails := strings.SplitN(e.Request.URL.Query().Get("trails"), ",", 101)
	if len(trails) > 100 {
		return opsBad()
	}
	ids := make([]any, 0, len(trails))
	for _, id := range trails {
		if !operationsID.MatchString(id) {
			return opsBad()
		}
		ids = append(ids, id)
	}
	rows := make([]personalPublication, 0, len(ids))
	err := e.App.DB().Select("id", "status", "reason", "trail").From("trail_drafts").
		Where(dbx.HashExp{"owner": e.Auth.Id}).AndWhere(dbx.In("trail", ids...)).
		AndWhere(dbx.NewExp("personal_track != '' AND published != ''")).All(&rows)
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, rows)
}

func personalPublications(app core.App, owner string, tracks []*core.Record) (map[string]*personalPublication, error) {
	bySource := make(map[string]*personalPublication, len(tracks))
	if len(tracks) == 0 {
		return bySource, nil
	}
	ids := make([]any, 0, len(tracks))
	for _, track := range tracks {
		ids = append(ids, track.Id)
	}
	// A page only needs the application state, never all of its articles or images.
	var rows []*personalPublication
	err := app.DB().Select("id", "status", "reason", "trail", "personal_track").From("trail_drafts").
		Where(dbx.HashExp{"owner": owner}).AndWhere(dbx.In("personal_track", ids...)).All(&rows)
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		bySource[row.Source] = row
	}
	return bySource, nil
}

func personalTrackDraft(e *core.RequestEvent) error {
	var body struct{}
	if err := opsDecode(e, &body); err != nil {
		return err
	}
	var id string
	err := e.App.RunInTransaction(func(app core.App) error {
		source, err := ownedPersonalTrack(e, app)
		if err != nil {
			return err
		}
		existing, err := app.FindFirstRecordByData("trail_drafts", "personal_track", source.Id)
		if err == nil {
			if existing.GetString("owner") != e.Auth.Id {
				return opsError(404, "operations_not_found")
			}
			id = existing.Id
			return nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		actor, err := app.FindFirstRecordByFilter("activitypub_actors", "user={:user} && is_local=true", dbx.Params{"user": e.Auth.Id})
		if err != nil {
			return opsError(400, "operations_actor_required")
		}
		data, err := opsReadFile(app, source, "gpx")
		if err != nil {
			return err
		}
		track, points, err := opsParseTrack(data)
		if err != nil {
			return err
		}
		file, err := filesystem.NewFileFromBytes(data, "track.gpx")
		if err != nil {
			return err
		}
		draft, err := opsNew(app, "trail_drafts")
		if err != nil {
			return err
		}
		draft.Load(map[string]any{
			"personal_track": source.Id, "owner": e.Auth.Id, "author": actor.Id,
			"name": source.GetString("name"), "revision": 1, "status": "draft",
			"document": OperationsDocument{Blocks: points}, "track": track, "gpx": file,
		})
		if err := app.Save(draft); err != nil {
			return err
		}
		id = draft.Id
		return nil
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]string{"id": id})
}

// Remove dependent files and copies with an abandoned draft. The public trail
// lifecycle remains separate from deletion of a private library entry.
func deleteMemberDraft(app core.App, draft *core.Record) error {
	for _, collection := range []string{"trail_submissions", "trail_assets"} {
		items, err := app.FindRecordsByFilter(collection, "draft={:draft}", "", 0, 0, dbx.Params{"draft": draft.Id})
		if err != nil {
			return err
		}
		for _, item := range items {
			if err := app.Delete(item); err != nil {
				return err
			}
		}
	}
	return app.Delete(draft)
}

// Required owner/author relations in the review workflow must not prevent a
// member from deleting their account. Roll back cleanup if account deletion fails.
func deleteMemberApplications(e *core.RecordEvent) error {
	collection, err := e.App.FindCollectionByNameOrId("trail_drafts")
	if errors.Is(err, sql.ErrNoRows) || (err == nil && collection.Fields.GetByName("personal_track") == nil) {
		return e.Next()
	}
	if err != nil {
		return err
	}
	original := e.App
	return original.RunInTransaction(func(tx core.App) error {
		drafts, err := tx.FindRecordsByFilter("trail_drafts", "owner={:owner} && personal_track!=''", "", 0, 0, dbx.Params{"owner": e.Record.Id})
		if err != nil {
			return err
		}
		for _, draft := range drafts {
			if err := deleteMemberDraft(tx, draft); err != nil {
				return err
			}
		}
		e.App = tx
		defer func() { e.App = original }()
		return e.Next()
	})
}
