import type { TrailBoundingBox, TrailFilter } from "#lib/models/trail.ts";
import { categories_index } from "#lib/stores/category_store.ts";
import { subcategories_index } from "#lib/stores/subcategory_store.ts";
import { publicMapFilter } from "#lib/components/publishing/plaza_query.ts";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({fetch}) => {
    const emptyBounds:TrailBoundingBox = {min_lat:0,max_lat:0,min_lon:0,max_lon:0,has_trails:false};
    const bounds = async () => {
        try {
            const response = await fetch("/api/v1/search/multi",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({queries:["min_lat:asc","max_lat:desc","min_lon:asc","max_lon:desc"].map(sort => ({indexUid:"trails",q:"",filter:"public = true",attributesToRetrieve:["min_lat","max_lat","min_lon","max_lon"],sort:[sort],limit:1}))})});
            if (!response.ok) return emptyBounds;
            const result = await response.json();
            const hits = result.results?.map((item:{hits:Record<string,number>[]}) => item.hits[0]);
            if (!hits || hits.length !== 4 || hits.some((item:unknown) => !item)) return emptyBounds;
            const values = [hits[0].min_lat,hits[1].max_lat,hits[2].min_lon,hits[3].max_lon];
            if (!values.every((value:unknown) => typeof value === "number" && Number.isFinite(value))) return emptyBounds;
            return {min_lat:values[0],max_lat:values[1],min_lon:values[2],max_lon:values[3],has_trails:true};
        } catch { return emptyBounds; } // The map can still open and report search failures inline.
    };
    const [boundingBox] = await Promise.all([bounds(),categories_index(fetch),subcategories_index(fetch)]);
    const filter:TrailFilter = publicMapFilter({q:"",category:[],subcategory:[],tags:[],difficulty:[0,1,2],author:"",public:true,near:{radius:2000},distanceMin:0,distanceMax:20000,distanceLimit:20000,elevationGainMin:0,elevationGainMax:4000,elevationGainLimit:4000,elevationLossMin:0,elevationLossMax:4000,elevationLossLimit:4000,sort:"created",sortOrder:"-"});
    return {filter,boundingBox};
};
