package hooks

import (
	"pocketbase/services/trailregion"

	"github.com/pocketbase/pocketbase/core"
)

// SetTrailRegion runs on model saves including imports, review approval and
// changes to visibility. These are derived fields, never input from a client.
func SetTrailRegion(e *core.RecordEvent) error {
	var region trailregion.Region
	if e.Record.GetBool("public") {
		var err error
		region, err = trailregion.Resolve(e.Record.GetFloat("lat"), e.Record.GetFloat("lon"), e.Record.GetString("location"))
		if err != nil {
			return err
		}
	}
	e.Record.Set("region_province", region.Province)
	e.Record.Set("region_city", region.City)
	e.Record.Set("region_district", region.District)
	return e.Next()
}
