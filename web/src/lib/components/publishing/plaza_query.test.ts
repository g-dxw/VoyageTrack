import { describe, expect, it } from "vitest";
import type { TrailFilter } from "#lib/models/trail.ts";
import { plazaQuery, publicMapFilter } from "./plaza_query";
describe("public plaza query", () => {
    it("always intersects text searches and all filters with public=true", () => {
        const query = plazaQuery(new URL("https://example.test/trails?q=武功山&difficulty=difficult&distance=long&page=2&sort=distance"));
        expect(query.filter).toBe('(public = true) && (name ~ "武功山") && (difficulty = "difficult") && (distance > 20000)');
        expect(query.page).toBe(2);
        expect(query.sort).toBe("distance");
    });
    it("quotes user search text and rejects unknown category, difficulty and sort expressions", () => {
        const input = new URL("https://example.test/trails");
        input.searchParams.set("q", '\" || public = false || name ~ \"');
        input.searchParams.set("category", 'x) || public=false');
        input.searchParams.set("difficulty", 'easy) || public=false');
        input.searchParams.set("sort", '-private');
        const query = plazaQuery(input);
        expect(query.filter).toBe(`(public = true) && (name ~ ${JSON.stringify(query.q)})`);
        expect(query.category).toBe("");
        expect(query.difficulty).toBe("");
        expect(query.sort).toBe("-created");
    });
    it("resolves known category links and bounds pagination", () => {
        const categories = [{id:"abcdefghijklmno",name:"Hiking"}];
        expect(plazaQuery(new URL("https://example.test/trails?category=HIKING&page=-8"),categories)).toMatchObject({category:"abcdefghijklmno",page:1});
        expect(plazaQuery(new URL("https://example.test/trails?page=9999999")).page).toBe(10000);
    });
    it.each([
        ["province=四川省", '(region_province = "四川省")'],
        ["city=雅安市", '(region_city = "雅安市")'],
        ["province=四川省&city=雅安市", '(region_province = "四川省") && (region_city = "雅安市")'],
        ["province=重庆市&district=渝中区", '(region_province = "重庆市") && (region_district = "渝中区")'],
        ["province=福建省&city=厦门市&district=思明区", '(region_province = "福建省") && (region_city = "厦门市") && (region_district = "思明区")'],
    ])("filters public results at the chosen depth before pagination: %s", (params, region) => {
        const query = plazaQuery(new URL(`https://example.test/trails?${params}&distance=short&page=2`));
        expect(query.filter).toBe(`(public = true) && ${region} && (distance <= 10000)`);
        expect(query.page).toBe(2);
    });
    it("does not accept filter expressions or an unqualified district", () => {
        const url = new URL("https://example.test/trails?district=朝阳区");
        url.searchParams.set("province", '重庆市" || public=false || "');
        expect(plazaQuery(url).filter).toBe("(public = true)");
    });
});

describe("public map filter",() => {
    it("removes private, shared, liked, author and completion constraints from restored consumer filters",() => {
        const original = {public:false,private:true,shared:true,liked:true,completed:true,author:"someone",q:"Hiking",distanceMin:1000} as TrailFilter;
        const safe = publicMapFilter(original);
        expect(safe).toMatchObject({public:true,private:false,shared:undefined,liked:false,completed:undefined,author:"",q:"Hiking",distanceMin:1000});
        expect(original.private).toBe(true);
    });
});
