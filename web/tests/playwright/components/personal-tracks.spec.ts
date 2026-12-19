import { readFile } from "node:fs/promises";
import { devicePhoto } from "./device-photo-fixture";
import { expect, test, type Page } from "../fixtures";
import {
    fixtureAdministrator, fixtureBaseURL as baseURL, fixtureCleanup, fixtureLogin, fixtureUser,
    type OperationsFixtureUser,
} from "./operations-fixture";

const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="VoyageTrack" xmlns="http://www.topografix.com/GPX/1/1">
<wpt lat="29.6" lon="106.5"><name>出发地</name></wpt>
<trk><name>测试线路</name><trkseg>
<trkpt lat="29.6" lon="106.5"><ele>280</ele><time>2026-07-10T00:00:00Z</time></trkpt>
<trkpt lat="29.61" lon="106.51"><ele>340</ele><time>2026-07-10T00:20:00Z</time></trkpt>
</trkseg></trk></gpx>`;
const library = "/api/v1/operations/personal-tracks";
const link = "https://www.2bulu.com/track/t-YqYYdb2JvTXp%252FR2KBg5Tzw%253D%253D.htm";

test.use({ baseURL });
test.beforeEach(async ({ context }) => {
    await context.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
});

async function downloadGPX(page: Page, filename: string) {
    const download = page.waitForEvent("download");
    await page.getByTestId("personal-tracks").getByRole("link", { name: "GPX" }).click();
    const result = await download;
    expect(result.suggestedFilename()).toBe(filename);
    return readFile(await result.path(), "utf8");
}

test("a member can upload, preview, download and delete a private track without publishing rights", async ({ page }) => {
    test.setTimeout(90000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    try {
        const owner = await fixtureUser(admin, users, "track");
        const other = await fixtureUser(admin, users, "other");
        await fixtureLogin(page, owner);
        const leaked: string[] = [];
        page.on("request", request => {
            const url = new URL(request.url());
            if (url.hostname === "tiles.openfreemap.org" || /\/geocoding\/reverse|\/trail\/[^/]+\/cover$|\/personal-tracks\/[^/]+\/track$/.test(url.pathname)) leaked.push(url.pathname);
        });
        await page.goto(`/profile/@${owner.username}`);
        await page.getByRole("navigation", { name: "个人设置" }).getByRole("link", { name: "我的轨迹" }).click();
        const list = page.getByTestId("personal-tracks");
        await expect(list).toContainText("还没有上传轨迹");
        const open = page.getByRole("button", { name: "上传轨迹", exact: true });
        await open.click();
        const dialog = page.getByRole("dialog");
        const save = dialog.getByRole("button", { name: "保存到我的轨迹" });
        await expect(save).toBeDisabled();
        await dialog.locator('input[type="file"]').setInputFiles({ name: "walk.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(gpx) });
        await dialog.getByLabel("轨迹名称").fill("我的山路");
        await save.click();
        await expect(list).toContainText("我的山路");
        await expect(open).toBeEnabled();
        await page.reload();
        await expect(list).toContainText("2026-07-10");
        const card = list.getByTestId("route-cover");
        await expect(card.locator('[data-map-state="ready"] .outline-route path')).toBeVisible();
        await expect(card.locator(".profile svg")).toBeVisible();
        await expect(card.locator(".measurements dd")).toHaveCount(4);
        expect(leaked).toEqual([]);
        expect(await downloadGPX(page, "我的山路.gpx")).toBe(gpx);
        const url = (await list.getByRole("link", { name: "GPX" }).getAttribute("href"))!;
        await list.getByRole("button", { name: "我的山路" }).click();
        await expect(dialog.getByTestId("readonly-map-frame")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        // Reopening after a quick close must mount a fresh profile. Subsequent
        // mouse clicks must not redraw the chart from the previous dialog.
        await list.getByRole("button", { name: "预览" }).click();
        await expect(dialog.locator("canvas#elevation-profile-chart")).toHaveCount(1);
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await page.getByRole("button", { name: "已发布与历史轨迹" }).click();
        await expect(list).toHaveCount(0);
        await expect(page.getByRole("main")).not.toContainText("我的山路");
        await page.getByRole("button", { name: "个人上传" }).click();
        const headers = { Authorization: `Bearer ${other.token}`, Origin: baseURL };
        // The server refreshes the session cookie, so the two identities need separate cookie stores.
        expect((await other.native.get(baseURL + url, { headers })).status()).toBe(404);
        expect((await other.native.get(baseURL + url.replace(/\/track$/, "/cover"), { headers })).status()).toBe(404);
        expect((await other.native.delete(baseURL + url.replace(/\/track$/, ""), { headers })).status()).toBe(404);
        expect((await (await other.native.get(baseURL + library, { headers })).json()).items).toEqual([]);
        expect((await page.request.post("/api/v1/operations/drafts", { headers: { Origin: baseURL }, data: {} })).status()).toBe(403);
        await list.getByRole("button", { name: "删除" }).click();
        await expect(dialog).toContainText("我的山路");
        await dialog.getByRole("button", { name: "删除", exact: true }).click();
        await expect(list).toContainText("还没有上传轨迹");
        expect((await page.request.get(url)).status()).toBe(404);
        // The public profile refreshes its list on mount. Wait for that request
        // before removing the fixture account, even when private controls are absent.
        const profileSearch = page.waitForResponse(`**/api/v1/profile/@${other.username}/trails`);
        await page.goto(`/profile/@${other.username}/trails`);
        expect((await profileSearch).status()).toBe(200);
        await expect(page.getByText("暂无可显示的路线")).toBeVisible();
        await expect(open).toHaveCount(0);
        await expect(list).toHaveCount(0);
    } finally {
        await fixtureCleanup(admin, users);
    }
});

test("mobile: a copied 2bulu message saves as a private GPX and survives a reload", async ({ page }) => {
    test.setTimeout(150000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    try {
        const owner = await fixtureUser(admin, users, "link");
        await page.setViewportSize({ width: 375, height: 812 });
        await fixtureLogin(page, owner);
        await page.goto(`/profile/@${owner.username}/trails`);
        const list = page.getByTestId("personal-tracks");
        await expect(list).toContainText("还没有上传轨迹");
        const live = process.env.WANDERER_TEST_2BULU_LIVE === "true";
        if (!live) await page.route("**/api/v1/trail/import/2bulu", route => route.fulfill({ json: { fileName: "党岭.gpx", gpx } }));
        await page.getByRole("button", { name: "上传轨迹" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("button", { name: "两步路链接" }).click();
        const input = dialog.getByLabel("两步路轨迹链接或分享文字");
        const save = dialog.getByRole("button", { name: "保存到我的轨迹" });
        await input.fill("https://example.com/track/share");
        await save.click();
        await expect(dialog.getByRole("alert")).toContainText("请输入有效的两步路");
        await input.fill(`分享我的轨迹：${link} ，来自两步路。`);
        expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        const source = page.waitForResponse("**/api/v1/trail/import/2bulu", { timeout: 100000 });
        await save.click();
        const response = await source;
        expect(response.request().postDataJSON()).toEqual({ url: link });
        expect(response.status()).toBe(200);
        const original = (await response.json()).gpx;
        await expect(list).toContainText("党岭", { timeout: 20000 });
        await page.reload();
        await expect(list).toContainText("党岭");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const downloaded = await downloadGPX(page, "党岭.gpx");
        expect(downloaded === original).toBe(true);
        if (live) {
            expect(downloaded.match(/<trkpt\b/g)).toHaveLength(11843);
            expect(downloaded.match(/<wpt\b/g)).toHaveLength(187);
            expect(downloaded.match(/<trkseg\b/g)).toHaveLength(3);
        }
        await page.getByRole("button", { name: "上传轨迹" }).click();
        await expect(dialog.locator('input[type="file"]')).toBeVisible();
        await expect(save).toBeDisabled();
    } finally {
        await fixtureCleanup(admin, users);
    }
});

test("operators can use the same link form to create an editable draft instead of a personal upload", async ({ page }) => {
    test.setTimeout(60000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    try {
        const operator = await fixtureUser(admin, users, "writer", true);
        await fixtureLogin(page, operator);
        await page.goto("/operations/new");
        const form = page.getByTestId("operations-new-trail");
        await expect(form.getByRole("button", { name: "创建空白草稿" })).toBeEnabled();
        await page.route("**/api/v1/trail/import/2bulu", route => route.fulfill({ json: { fileName: "山路.gpx", gpx } }));
        await form.getByRole("button", { name: "两步路链接" }).click();
        await form.getByLabel("两步路轨迹链接或分享文字").fill(link);
        const uploaded = page.waitForResponse(r => r.request().method() === "POST" && /\/drafts\/\w+\/track$/.test(r.url()));
        await form.getByRole("button", { name: "导入并编辑" }).click();
        const draft = await (await uploaded).json();
        expect(draft).toMatchObject({ name: "山路", status: "draft", track: { date: "2026-07-10" } });
        await expect(page).toHaveURL(`${baseURL}/operations/${draft.id}`);
        expect((await (await page.request.get(library)).json()).items).toEqual([]);
        await page.goto("/operations");
        const cover = page.getByTestId("operations-draft-list").getByTestId("trail-cover");
        await expect(cover.locator('[data-map-state="ready"] .outline-route path')).toBeVisible();
        await expect(cover.locator("h2")).toHaveText("山路");
        await expect(cover.locator(".profile svg")).toBeVisible();
        await expect(cover.locator("..")).toHaveAttribute("href", `/operations/${draft.id}`);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto("/operations?mode=media");
        await expect(cover.locator("..")).toHaveAttribute("href", `/operations/${draft.id}/media`);
        await expect(cover.locator('[data-map-state="ready"] .outline-route path')).toBeVisible();
        const box = (await cover.boundingBox())!;
        expect(box.width / box.height).toBeCloseTo(.75, 2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
        // Do not remove the session while the reloaded workspace is still hydrating.
        if (!page.isClosed()) await page.goto("about:blank");
        await fixtureCleanup(admin, users);
    }
});

test("a member can request publication, revise a returned draft and reach the approved public track", async ({ page, browser }) => {
    test.setTimeout(90000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    const moderator = await browser.newPage({ baseURL });
    const visitor = await browser.newPage({ baseURL });
    try {
        const reviewer = await fixtureUser(admin, users, "review");
        const owner = await fixtureUser(admin, users, "member");
        expect((await admin.post("/api/collections/content_reviewers/records", { data: { user: reviewer.id } })).ok()).toBe(true);
        await moderator.context().addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
        await fixtureLogin(moderator, reviewer);
        await fixtureLogin(page, owner);
        const home = `/profile/@${owner.username}/trails`;
        const title = `山林环线-${owner.username}`;
        const list = page.getByTestId("personal-tracks");
        const editor = page.getByTestId("operations-editor");
        const basic = editor.getByRole("button", { name: "基本信息", exact: true });
        const summary = editor.getByLabel("简短介绍", { exact: true });
        const submit = editor.getByRole("button", { name: "提交审核" });
        const back = editor.getByRole("link", { name: "返回我的轨迹" });
        const request = moderator.getByRole("link", { name: title, exact: true });
        const upload = await page.request.post(library, { headers: { Origin: baseURL }, multipart: {
            name: "私人记录", file: { name: "local.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(gpx) },
        } });
        expect(upload.status()).toBe(201);
        await page.setViewportSize({ width: 375, height: 812 });
        await page.goto(home);
        await list.getByRole("button", { name: "编辑轨迹" }).click();
        await expect(editor.getByRole("heading", { name: "私人记录" })).toBeVisible();
        await expect(editor).toContainText("完整 GPX");
        await expect(editor.getByTestId("waypoint-list")).toContainText("出发地");
        await expect(editor.getByTestId("waypoint-pin")).toHaveCount(1);
        await basic.click();
        await expect(editor.getByLabel("上传轨迹文件")).toHaveCount(0);
        await expect(editor.getByLabel("轨迹名称")).toHaveValue("私人记录");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await editor.getByLabel("轨迹名称").fill(title);
        await summary.fill("从村口出发");
        await editor.getByRole("button", { name: "上传 / 插入素材" }).click();
        await editor.getByLabel("上传素材", { exact: true }).setInputFiles({
            name: "环线封面.png", mimeType: "image/png", buffer: await page.screenshot(),
        });
        await expect(editor).toContainText("素材上传完成");
        await editor.getByLabel("封面图（选填）").selectOption({ label: "环线封面" });
        await editor.getByRole("button", { name: "保存草稿" }).click();
        await expect(editor).toContainText("草稿已保存");
        await back.click();
        await list.getByRole("link", { name: "继续编辑" }).click();
        await basic.click();
        await expect(summary).toHaveValue("从村口出发");
        await editor.getByRole("button", { name: "预览", exact: true }).click();
        await expect(editor.getByTestId("readonly-map-frame")).toBeVisible();
        await expect.poll(() => editor.locator('img[src*="/operations/assets/"]').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        await editor.getByRole("button", { name: "返回编辑器" }).click();
        await moderator.goto("/admin/reviews?status=pending");
        await expect(request).toHaveCount(0);
        await submit.click();
        await expect(editor).toContainText("已提交管理员审核");
        await expect(summary).toBeDisabled();
        await back.click();
        await expect(list).toContainText("待审核");
        await expect(list.getByRole("link", { name: "查看申请" })).toBeVisible();
        await expect(list.getByRole("button", { name: "删除" })).toBeDisabled();
        await moderator.reload();
        await expect(moderator.getByRole("row").filter({ hasText: title })).toContainText("个人申请");
        await request.click();
        await moderator.getByLabel("退回原因").fill("请补充路况");
        await moderator.getByRole("button", { name: "退回修改" }).click();
        await expect(moderator.getByText("已退回，提交人可查看原因并修改。")).toBeVisible();
        await page.reload();
        await expect(list).toContainText("请补充路况");
        await list.getByRole("link", { name: "修改后重提" }).click();
        await expect(editor).toContainText("请补充路况");
        await basic.click();
        await summary.fill("从村口出发，前半段多石阶");
        await submit.click();
        await expect(editor).toContainText("已提交管理员审核");
        await moderator.goto("/admin/reviews?status=pending");
        await request.click();
        await expect(moderator.getByText("从村口出发，前半段多石阶").first()).toBeVisible();
        await moderator.getByRole("button", { name: "通过并发布" }).click();
        await expect(moderator.getByText(/已通过并发布，/)).toBeVisible();
        await back.click();
        await expect(list).toContainText("已发布");
        await expect(list).toContainText("私人记录");
        expect(await downloadGPX(page, "私人记录.gpx")).toBe(gpx);
        const href = await list.getByRole("link", { name: "查看公开页" }).getAttribute("href");
        expect(href).toContain(`/trail/view/@${owner.username}/`);
        await page.goto(href!);
        await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
        await expect(page.locator('a[href*="/trails/publish/"]')).toHaveCount(0);
        await expect(page.getByText("查看申请", { exact: true })).toHaveCount(0);
        await visitor.goto(href!);
        await expect(visitor.getByText("从村口出发，前半段多石阶").first()).toBeVisible();
        await expect(visitor.locator('a[href*="/trails/publish/"]')).toHaveCount(0);
        await visitor.goto("/trails");
        await expect(visitor.getByTestId("public-trail-card").filter({ hasText: title })).toBeVisible();
        await page.goto(home);
        await expect(list).toContainText("已发布");
        const history = page.getByRole("button", { name: "已发布与历史轨迹" });
        await history.click();
        await expect(history).toHaveAttribute("aria-pressed", "true");
        await expect(page).toHaveURL(`${baseURL}${home}?tab=history`);
        await expect(page.locator('#trails').getByTestId('trail-cover').filter({ hasText: title }).locator('img')).toBeVisible();
        await page.getByRole("link", { name: "编辑轨迹", exact: true }).click();
        await expect(back).toHaveAttribute("href", `${home}?tab=history`);
        await expect(submit).toBeDisabled();
        await basic.click();
        await summary.fill("仍是私人草稿");
        await editor.getByRole("button", { name: "保存草稿" }).click();
        await expect(editor).toContainText("草稿已保存");
        await visitor.goto(href!);
        await expect(visitor.getByText("从村口出发，前半段多石阶").first()).toBeVisible();
        await expect(visitor.getByText("仍是私人草稿")).toHaveCount(0);
        await back.click();
        await expect(history).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByRole("link", { name: "继续编辑" })).toBeVisible();
        await page.getByRole("button", { name: "个人上传" }).click();
        await list.getByRole("button", { name: "删除" }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toContainText("已发布的版本仍会在轨迹广场展示");
        await dialog.getByRole("button", { name: "删除", exact: true }).click();
        await expect(list).toContainText("还没有上传轨迹");
        await history.click();
        await expect(history).toHaveAttribute("aria-pressed", "true");
        await page.reload();
        await expect(history).toHaveAttribute("aria-pressed", "true");
        const resume = page.getByRole("link", { name: "继续编辑" });
        await expect(resume).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const display = page.getByRole("combobox", { name: "显示方式" });
        await display.selectOption("list");
        await expect(resume).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await display.selectOption("table");
        const editRow = page.getByRole("row").filter({ hasText: title }).getByRole("link", { name: "继续编辑" });
        await expect(editRow).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await editRow.click();
        await basic.click();
        await expect(summary).toHaveValue("仍是私人草稿");
    } finally {
        await visitor.close();
        await moderator.close();
        await fixtureCleanup(admin, users);
    }
});

test("a member can draw, place pins, edit the route and reopen the saved working copy", async ({ page }) => {
    test.setTimeout(90000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const map = page.getByTestId("route-canvas").locator("canvas.maplibregl-canvas");
    const clickMap = async (x: number, y: number) => {
        await expect(map).toBeVisible();
        const size = (await map.boundingBox())!;
        await map.click({ position: { x: size.width * x, y: size.height * y } });
    };
    try {
        const owner = await fixtureUser(admin, users, "draw");
        await fixtureLogin(page, owner);
        await page.goto(`/profile/@${owner.username}/trails`);
        await button("绘制路线").click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("轨迹名称").fill("林间步道");
        await clickMap(.25, .35);
        await expect(button("保存到我的轨迹")).toBeDisabled();
        await clickMap(.48, .55);
        await clickMap(.72, .28);
        const handles = page.getByTestId("route-vertex");
        await expect(handles).toHaveCount(3);
        await button("撤销").click();
        await expect(handles).toHaveCount(2);
        await button("重做").click();
        await expect(handles).toHaveCount(3);
        await button("保存到我的轨迹").click();
        const editor = page.getByTestId("operations-editor");
        await expect(editor.getByRole("heading", { name: "林间步道" })).toBeVisible();
        await expect(button("查看完整轨迹")).toBeVisible();
        const id = page.url().split("/").at(-1);
        const api = `/api/v1/operations/personal-drafts/${id}`;
        const original = await (await page.request.get(`${api}/track`)).text();
        await button("添加点位").click();
        await clickMap(.68, .36);
        const name = editor.getByLabel("点位名称");
        await name.fill("眺望台");
        await button("观景点").click();
        const panel = editor.getByTestId("waypoint-panel");
        await panel.getByLabel("上传照片").setInputFiles({
            name: "云海.png", mimeType: "image/png", buffer: await page.screenshot(),
        });
        await expect(panel.locator("figure")).toContainText("云海");
        await button("完成编辑").click();
        await clickMap(.32, .36);
        await button("在这里添加").click();
        await name.fill("溪边");
        await button("补给点").click();
        await button("完成编辑").click();
        const rows = editor.getByTestId("waypoint-list").getByRole("button");
        await expect(rows.first()).toContainText("溪边");
        const pins = editor.getByTestId("waypoint-pin");
        await expect(pins).toHaveCount(2);
        await button("1 · 溪边").click();
        await expect(name).toHaveValue("溪边");
        const selected = button("1 · 溪边");
        await expect(selected).toHaveAttribute("aria-pressed", "true");
        await editor.getByRole("switch", { name: "吸附到轨迹" }).click();
        const pin = (await selected.boundingBox())!;
        const x = pin.x + pin.width / 2, y = pin.y + pin.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 24, y - 30, {steps: 8});
        await page.mouse.up();
        await expect.poll(async () => (await selected.boundingBox())!.x).toBeGreaterThan(pin.x + 15);
        await button("下一个标记点").click();
        await expect(name).toHaveValue("眺望台");
        await button("编辑路线").click();
        await button("反转").click();
        await button("应用路线").click();
        await button("完成编辑").click();
        await expect(rows.first()).toContainText("眺望台");
        await button("保存草稿").click();
        await expect(editor).toContainText("草稿已保存");
        await page.reload();
        await expect(pins).toHaveCount(2);
        await expect(rows.first()).toContainText("眺望台");
        await rows.first().click();
        await expect(button("观景点")).toHaveAttribute("aria-pressed", "true");
        await expect(panel.locator("figure")).toContainText("云海");
        const saved = await (await page.request.get(api)).json();
        expect(saved.status).toBe("draft");
        expect(saved.document.blocks.map((b: {point: {name:string}}) => b.point.name)).toEqual(["溪边", "眺望台"]);
        expect(await (await page.request.get(`${api}/track`)).text()).not.toBe(original);
        const track = (await (await page.request.get(library)).json()).items[0];
        expect(await (await page.request.get(`${library}/${track.id}/track`)).text()).toBe(original);
        await button("在地图上隐藏").click();
        await button("完成编辑").click();
        await expect(pins).toHaveCount(1);
        await expect(button("1 · 溪边")).toBeVisible();
        await expect(rows).toHaveCount(2);
        expect(errors).toEqual([]);
    } finally {
        await fixtureCleanup(admin, users);
    }
});


test("geotagged photos at the same stop share a pin and survive manual relocation", async ({ page }) => {
    test.setTimeout(60000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    try {
        const owner = await fixtureUser(admin, users, "geotag");
        await fixtureLogin(page, owner);
        const file = gpx.replace(/<wpt.*?<\/wpt>/, "").replaceAll("29.6", "46.5").replaceAll("106.5", "-7.25");
        const upload = await page.request.post(library, { headers: { Origin: baseURL }, multipart: {
            name: "测试步道", file: { name: "route.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(file) },
        } });
        expect(upload.status()).toBe(201);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`/profile/@${owner.username}/trails`);
        await page.getByRole("button", {name: "编辑轨迹"}).click();
        const editor = page.getByTestId("operations-editor");
        const panel = editor.getByTestId("waypoint-panel");
        await expect(editor.getByTestId("route-canvas")).toBeVisible();
        const exif = devicePhoto("jpeg");
        const pixels = await page.screenshot({type:"jpeg"});
        const buffer = Buffer.concat([exif.subarray(0,-2), pixels.subarray(2)]);
        await panel.getByLabel("从照片添加").setInputFiles([
            {name:"山谷.jpg", mimeType:"image/jpeg", buffer}, {name:"村落.jpg", mimeType:"image/jpeg", buffer},
            {name:"无坐标.jpg", mimeType:"image/jpeg", buffer:pixels},
        ]);
        await expect(editor).toContainText("已跳过没有定位信息的照片");
        await expect(panel.getByLabel("点位名称")).toHaveValue("山谷");
        await expect(panel.locator("figure")).toHaveCount(2);
        await expect(editor.getByTestId("waypoint-pin")).toHaveCount(1);
        await panel.getByRole("button", {name: "重新定位"}).click();
        await editor.getByRole("switch", {name: "吸附到轨迹"}).click();
        await editor.getByRole("button", {name: "使用地图中心"}).click();
        await editor.getByRole("button", {name: "保存草稿"}).click();
        await expect(editor).toContainText("草稿已保存");
        await page.reload();
        await editor.getByTestId("waypoint-list").getByRole("button", {name:/山谷/}).click();
        await expect(panel.locator("figure")).toHaveCount(2);
        const id = page.url().split("/").at(-1);
        const saved = await (await page.request.get(`/api/v1/operations/personal-drafts/${id}`)).json();
        expect(saved.assets).toHaveLength(2);
        expect(saved.document.blocks[0].point).not.toMatchObject({lat:46.5,lon:-7.25});
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
        await fixtureCleanup(admin, users);
    }
});
