import { render } from "svelte/server";
import { addMessages, init } from "svelte-i18n";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ArticleDocument, Asset } from "#lib/models/operations.ts";
import type { Trail } from "#lib/models/trail.ts";
import ArticleRenderer from "./article_renderer.svelte";
import LegacyArticle from "./legacy_article.svelte";
import TrailCard from "./trail_card.svelte";
import CoverCredits from "../trail/cover/cover_credits.svelte";
import { outline } from "../trail/cover/track";
import DetailMap from "../trail/detail/detail_map.svelte";
import FeaturedTrailCard from "../trail/featured_trail_card.svelte";
vi.mock("$app/state",() => ({page:{data:{settings:{unit:"metric"}}}}));
beforeAll(() => { addMessages("en",{"publishing-no-cover":"No cover image","publishing-article-contents":"Contents","publishing-enlarge-image":"View image: {name}","publishing-point-coordinates":"Coordinates","publishing-image-unavailable":"Image unavailable","publishing-no-image":"No images"}); init({fallbackLocale:"en",initialLocale:"en"}); });
const asset:Asset = {id:"abcdefghijklmno",draftId:"draft",filename:"diagram.svg",category:"diagram",title:"Route SVG",caption:"Selected diagram",url:"/api/v1/operations/assets/abcdefghijklmno/diagram.svg"};
const document:ArticleDocument = {summary:"A real route",coverAssetId:"",blocks:[{id:"intro",type:"text",title:"Introduction",html:'<p>Keep this text</p><script>alert(1)</script><img src="https://tracker.test/a.png"><svg onload="alert(2)"></svg>'},{id:"photo",type:"media",title:"Route diagram",assetIds:[asset.id]},{id:"point",type:"waypoint",title:"Checkpoint",point:{name:"Camp",description:'<p>Water point</p><iframe src="https://tracker.test"></iframe>',lat:30,lon:100}}]};
describe("public article display",() => {
    it("renders ordered chapters, an image-only SVG, checkpoints and a contents index",() => {
        const {body}=render(ArticleRenderer,{props:{document,assets:[asset],name:"Hiking route"}});
        expect(body).toContain('aria-label="Contents"');
        expect(body).toContain('data-article-block="text"');
        expect(body.indexOf('data-article-block="text"')).toBeLessThan(body.indexOf('data-article-block="media"'));
        expect(body.indexOf('data-article-block="media"')).toBeLessThan(body.indexOf('data-article-block="waypoint"'));
        expect(body).toMatch(/<img[^>]+src="\/api\/v1\/operations\/assets\/abcdefghijklmno\/diagram.svg"/);
        expect(body).toContain("Water point");
        expect(body).toContain("No cover image");
    });
    it("omits duplicate placeholder and measurement panels on detail but retains authored images", () => {
        const props = { document, assets: [asset], showCoverPlaceholder: false };
        expect(render(ArticleRenderer, { props }).body).not.toContain("No cover image");
        const selected = render(ArticleRenderer, { props: { ...props, document: { ...document, coverAssetId: asset.id } } });
        expect(selected.body).toContain("Selected diagram");
        const trail = { name: "Walk", public: true, gpx: "walk.gpx", photos: ["wanderer_route_placeholder_123.svg"] } as Trail;
        const legacy = render(LegacyArticle, { props: { trail } }).body;
        expect(legacy).not.toContain("<dl");
        expect(legacy).not.toContain(trail.photos[0]);
        expect(render(LegacyArticle, { props: { trail: { ...trail, photos: ['manual.jpg'] } } }).body).toContain('manual.jpg');
    });
    it("renders the same route on plaza and featured cards before JS, without replacing authored images", () => {
        const trail = { id: "abcdefghijklmno", name: "厦门 · 鼓浪屿", public: true, author: "walker",
            polyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@", photos: ["wanderer_route_placeholder_123.svg"] } as Trail;
        const cards = () => [
            render(TrailCard, { props: { trail } }).body,
            render(FeaturedTrailCard, { props: { featured: { trail, href: "/trails" } } }).body,
        ];
        for (const html of cards()) {
            expect(html).toContain('data-testid="route-cover"');
            expect(html).toContain('outline-route');
            expect(html).not.toMatch(/OpenFreeMap|OpenMapTiles|OpenStreetMap/);
            expect(html).not.toContain(trail.photos[0]);
            expect(html).not.toContain('<button');
        }
        trail.photos = ["manual.jpg"];
        for (const html of cards()) {
            expect(html).not.toContain('data-testid="route-cover"');
            expect(html).toContain("manual.jpg");
        }
    });
    it("credits a grid of maps once, skips photo-only grids and keeps attribution on the interactive map", () => {
        const trail: Trail = { name: "Walk", public: true, gpx: "walk.gpx", photos: [], author: "walker", completed: false, tags: [], like_count: 0 };
        const photo = { ...trail, photos: ["manual.jpg"] };
        const credits = (trails: Trail[]) => render(CoverCredits, { props: { trails } }).body;
        const track = outline({ ...trail, polyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" })!;
        const detail = render(DetailMap, { props: { trail: { ...trail, id: 'walk00000000001' }, track, profile: null, stops: [], selected: '', onselect: () => {} } });
        for (const html of [credits([photo, trail, trail]), detail.body]) {
            expect(html.match(/href="https:\/\/openmaptiles.org\/"/g)).toHaveLength(1);
            expect(html.match(/href="https:\/\/www.openstreetmap.org\/copyright"/g)).toHaveLength(1);
        }
        expect(credits([photo])).not.toContain("<a");
        expect(credits([])).not.toContain("<a");
    });
    it("keeps a single plaza heading and puts the route byline and detail action inside the cover link", () => {
        addMessages("en", { "publishing-read-route": "View details" });
        const trail = { id: "abcdefghijklmno", name: "北碚张飞古道", public: true, gpx: "walk.gpx",
            date: "2025-01-11", created: "2026-12-16", location: "北碚区, 重庆市, 中国", description: "Duplicate summary",
            expand: { author: { preferred_username: "admin" } } } as Trail;
        const { body } = render(TrailCard, { props: { trail } });
        expect(body).toContain('href="/map/trail/@admin/abcdefghijklmno"');
        expect(body.match(/<h2\b/g)).toHaveLength(1);
        expect(body).toContain("重庆市北碚区 · 2025-01-11 · admin");
        expect(body).toContain("View details");
        expect(body).not.toContain("Duplicate summary");
        expect(body).not.toContain("VoyageTrack");
        expect(body).not.toContain('data-slot="card-content"');
    });
    it("sanitizes text and point HTML without widening the global media policy",() => {
        const {body}=render(ArticleRenderer,{props:{document,assets:[asset]}});
        expect(body).toContain("Keep this text");
        expect(body).not.toContain("tracker.test");
        expect(body).not.toContain("<script");
        expect(body).not.toContain("<iframe");
        expect(body).not.toContain("<svg");
        expect(body).not.toContain("onload=");
    });
});
