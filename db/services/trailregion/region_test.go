package trailregion

import "testing"

func TestResolveTrailRegion(t *testing.T) {
	for _, tt := range []struct {
		name     string
		lat, lon float64
		location string
		want     Region
	}{
		{"start fills missing county", 24.4470422, 118.0548583, "福建省厦门市", Region{"福建省", "厦门市", "思明区"}},
		{"municipality", 29.5623949, 106.5807083, "", Region{"重庆市", "重庆市", "渝中区"}},
		{"autonomous prefecture", 30.8933649, 102.9045165, "四川省阿坝州", Region{"四川省", "阿坝藏族羌族自治州", "汶川县"}},
		{"province only", 0, 0, "四川省", Region{"四川省", "", ""}},
		{"legacy city", 0, 0, "厦门市, 福建省, 中国", Region{"福建省", "厦门市", ""}},
		{"legacy region", 0, 0, "四川省雅安市汉源县", Region{"四川省", "雅安市", "汉源县"}},
		{"legacy municipality", 0, 0, "重庆市江津区", Region{"重庆市", "重庆市", "江津区"}},
		{"ambiguous district", 0, 0, "朝阳区", Region{}},
		{"outside the index", 47.1, 11.2, "Innsbruck, Tyrol", Region{}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Resolve(tt.lat, tt.lon, tt.location)
			if err != nil || got != tt.want {
				t.Fatalf("Resolve() = %+v, %v; want %+v", got, err, tt.want)
			}
		})
	}
}
