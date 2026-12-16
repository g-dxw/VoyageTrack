package routes

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
)

type personalTrack struct {
	ID          string               `json:"id"`
	Name        string               `json:"name"`
	Created     string               `json:"created"`
	Track       OperationsTrack      `json:"track"`
	Publication *personalPublication `json:"publication,omitempty"`
}

func personalTrackRoute(fn func(*core.RequestEvent) error) func(*core.RequestEvent) error {
	return opsRoute(func(e *core.RequestEvent) error {
		if e.Auth == nil || e.Auth.Collection().Name != "users" {
			return opsError(http.StatusUnauthorized, "operations_auth_required")
		}
		return fn(e)
	})
}

func personalTrackFilename(name string) string {
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '_'
		}
		return r
	}, name)
	// Keep the extension intact on filesystems with a 255-byte filename limit.
	for len(name) > 250 {
		_, n := utf8.DecodeLastRuneInString(name)
		name = name[:len(name)-n]
	}
	return name + ".gpx"
}

func personalTrackSummary(r *core.Record) (personalTrack, error) {
	item := personalTrack{ID: r.Id, Name: r.GetString("name"), Created: r.GetString("created")}
	err := r.UnmarshalJSONField("track", &item.Track)
	item.Track.Filename = personalTrackFilename(item.Name)
	return item, err
}

func personalTrackCreate(e *core.RequestEvent) error {
	_, data, err := opsUploadedFile(e)
	if err != nil {
		return err
	}
	name := strings.TrimSpace(e.Request.PostFormValue("name"))
	if name == "" || utf8.RuneCountInString(name) > 255 {
		return opsBad()
	}
	track, _, err := opsParseTrack(data)
	if err != nil {
		return err
	}
	file, err := filesystem.NewFileFromBytes(data, "track.gpx")
	if err != nil {
		return err
	}
	// Validate before the single save: failed imports must not leave empty rows.
	r, err := opsNew(e.App, "personal_tracks")
	if err != nil {
		return err
	}
	r.Load(map[string]any{"owner": e.Auth.Id, "name": name, "track": track, "gpx": file})
	if err := e.App.Save(r); err != nil {
		return err
	}
	item, err := personalTrackSummary(r)
	if err != nil {
		return err
	}
	return e.JSON(http.StatusCreated, item)
}

func personalTrackList(e *core.RequestEvent) error {
	page, size, err := opsPage(e)
	if err != nil {
		return err
	}
	owner := dbx.HashExp{"owner": e.Auth.Id}
	total, err := e.App.CountRecords("personal_tracks", owner)
	if err != nil {
		return err
	}
	var records []*core.Record
	if err := e.App.RecordQuery("personal_tracks").Where(owner).OrderBy("created DESC", "id DESC").Limit(int64(size)).Offset(int64((page - 1) * size)).All(&records); err != nil {
		return err
	}
	publications, err := personalPublications(e.App, e.Auth.Id, records)
	if err != nil {
		return err
	}
	items := make([]personalTrack, 0, len(records))
	for _, r := range records {
		item, err := personalTrackSummary(r)
		if err != nil {
			return err
		}
		item.Publication = publications[r.Id]
		items = append(items, item)
	}
	return e.JSON(http.StatusOK, map[string]any{
		"page": page, "perPage": size, "totalItems": total, "items": items,
		"totalPages": (total + int64(size) - 1) / int64(size),
	})
}

func ownedPersonalTrack(e *core.RequestEvent, app core.App) (*core.Record, error) {
	id := e.Request.PathValue("id")
	if !operationsID.MatchString(id) {
		return nil, opsBad()
	}
	return app.FindFirstRecordByFilter("personal_tracks", "id={:id} && owner={:owner}", dbx.Params{"id": id, "owner": e.Auth.Id})
}

func personalTrackGet(e *core.RequestEvent) error {
	r, err := ownedPersonalTrack(e, e.App)
	if err != nil {
		return err
	}
	return opsServeTrack(e, r, personalTrackFilename(r.GetString("name")))
}

func personalTrackDelete(e *core.RequestEvent) error {
	err := e.App.RunInTransaction(func(app core.App) error {
		r, err := ownedPersonalTrack(e, app)
		if err != nil {
			return err
		}
		draft, err := app.FindFirstRecordByData("trail_drafts", "personal_track", r.Id)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if draft != nil {
			if draft.GetString("owner") != e.Auth.Id {
				return opsError(404, "operations_not_found")
			}
			if draft.GetString("status") == "pending" {
				return opsError(409, "operations_review_pending")
			}
			if draft.GetString("published") == "" {
				if err := deleteMemberDraft(app, draft); err != nil {
					return err
				}
			}
		}
		return app.Delete(r)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]string{"id": e.Request.PathValue("id")})
}
