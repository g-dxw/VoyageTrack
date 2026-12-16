package migrations

import (
	"errors"
	"slices"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		return updateSettingsLanguages(app, true)
	}, func(app core.App) error {
		return updateSettingsLanguages(app, false)
	})
}

func updateSettingsLanguages(app core.App, add bool) error {
	return app.RunInTransaction(func(tx core.App) error {
		settings, err := tx.FindCollectionByNameOrId("settings")
		if err != nil {
			return err
		}
		field, ok := settings.Fields.GetByName("language").(*core.SelectField)
		if !ok {
			return errors.New("settings.language is not a select field")
		}
		for _, language := range []string{"zh-Hant", "ja"} {
			if add {
				if !slices.Contains(field.Values, language) {
					field.Values = append(field.Values, language)
				}
				continue
			}
			// Old clients cannot save a record containing an unsupported selection.
			fallback := "en"
			if language == "zh-Hant" {
				fallback = "zh"
			}
			if _, err := tx.DB().NewQuery("UPDATE settings SET language = {:fallback} WHERE language = {:language}").
				Bind(map[string]any{"fallback": fallback, "language": language}).Execute(); err != nil {
				return err
			}
			field.Values = slices.DeleteFunc(field.Values, func(value string) bool { return value == language })
		}
		return tx.Save(settings)
	})
}
