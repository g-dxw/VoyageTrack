import { render } from "svelte/server";
import { addMessages, init } from "svelte-i18n";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ArticleDocument, Asset } from "#lib/models/operations.ts";
import ArticleRenderer from "./article_renderer.svelte";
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
