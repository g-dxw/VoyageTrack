// Package trailregion assigns public routes to their starting administrative area.
package trailregion

import (
	"strings"
	"sync"

	geotoolcn "github.com/13Cohen/GeoToolCN/packages/go/v3"
)

type Region struct {
	Province, City, District string
}

var geocoder = sync.OnceValues(geotoolcn.New)

// Resolve uses local WGS84 boundaries. Never send a trail to a geocoding service
// or overwrite the location caption chosen by its author.
func Resolve(lat, lon float64, location string) (Region, error) {
	if lat != 0 || lon != 0 {
		geo, err := geocoder()
		if err != nil {
			return Region{}, err
		}
		place := geo.Reverse(lat, lon)
		if place.Province != nil {
			r := Region{Province: place.Province.Name}
			if place.City != nil {
				r.City = place.City.Name
			}
			if place.District != nil {
				r.District = place.District.Name
			}
			return r, nil
		}
	}
	location = strings.TrimSpace(location)
	if location == "" {
		return Region{}, nil
	}
	names, err := locationNames()
	if err != nil {
		return Region{}, err
	}
	// Legacy captions are either province/city/district or "city, state, country".
	parts := strings.FieldsFunc(location, func(c rune) bool { return strings.ContainsRune(",， /·", c) })
	var forward, reverse string
	for _, part := range parts {
		if part != "中国" && part != "中國" && !strings.EqualFold(part, "China") {
			forward += part
			reverse = part + reverse
		}
	}
	if r, ok := names[forward]; ok {
		return r, nil
	}
	return names[reverse], nil
}

// Only accept exact, unambiguous administrative names without a usable start point.
// In particular a standalone 朝阳区 must not be assigned to an arbitrary city.
var locationNames = sync.OnceValues(func() (map[string]Region, error) {
	tree, err := geotoolcn.GetAdministrativeTree()
	if err != nil {
		return nil, err
	}
	names := make(map[string]Region)
	add := func(key string, r Region) {
		if old, ok := names[key]; ok && old != r {
			r = Region{}
		}
		names[key] = r
	}
	for _, p := range tree {
		province := Region{Province: p.Label}
		for _, c := range p.Children {
			city := Region{Province: p.Label, City: c.Label}
			if p.Label == c.Label {
				province = city // municipalities have one city with the province's name
			}
			add(c.Label, city)
			add(p.Label+c.Label, city)
			for _, d := range c.Children {
				r := Region{Province: p.Label, City: c.Label, District: d.Label}
				if d.Label != c.Label {
					add(d.Label, r)
				}
				add(c.Label+d.Label, r)
				add(p.Label+c.Label+d.Label, r)
			}
		}
		add(p.Label, province)
	}
	return names, nil
})
