import { expect, test } from "../fixtures";
import {
    fixtureAdministrator,
    fixtureBaseURL as baseURL,
    fixtureCleanup,
    fixtureLogin,
    fixtureUser,
    type OperationsFixtureUser,
} from "./operations-fixture";
import type { SiteSettings } from "../../../src/lib/models/site_settings";

test.use({ baseURL });

test("site settings apply across accounts and guest discovery, independently of content grants", async ({
    page,
    context,
    browser,
}) => {
    test.setTimeout(120000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    const read = async (): Promise<SiteSettings> => {
        const result = await admin.get("/site/settings");
        expect(result.ok()).toBe(true);
        return result.json();
    };
    const original = await read();
    const guest = await browser.newContext({ baseURL, locale: "zh-CN" });
    const visitor = await guest.newPage();
    try {
        for (const ctx of [context, guest]) await ctx.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
        const owner = await fixtureUser(admin, users, "sitecfg");
        const other = await fixtureUser(admin, users, "siteop", true);
        const grant = await admin.post("/api/collections/site_admins/records", { data: { user: owner.id } });
        expect(grant.ok()).toBe(true);
        const role = (await grant.json()).id;
        expect((await guest.request.get("/admin/settings/map", { maxRedirects: 0 })).status()).toBe(302);
        await fixtureLogin(page, owner);
        await page.goto("/admin");
        await expect(page.locator('nav a[href^="/admin/settings/"]')).toHaveCount(3);
        await expect(page.locator('nav a[href="/operations"]')).toHaveCount(0);
        const save = async (section: string) => {
            const response = page.waitForResponse(`**/api/v1/admin/settings/${section}`);
            await page.getByRole("button", { name: "保存更改" }).click();
            expect((await response).status(), `save ${section}`).toBe(200);
            await expect(page.getByRole("status").filter({ hasText: "设置已保存" })).toBeVisible();
            await expect(page.getByRole("button", { name: "保存更改" })).toBeEnabled();
        };
        await page.goto("/settings/map?from=bookmark");
        await expect(page).toHaveURL(/\/admin\/settings\/map\?from=bookmark$/);
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        await page.locator("#map-focus").selectOption("location");
        await page.locator("#place").fill("重庆");
        await page.locator("#lat").fill("29.56");
        await page.locator("#lon").fill("106.55");
        await page.locator("#zoom").fill("16");
        await page.locator("#start-marker").check();
        if (!original.hasTiandituKey) await page.locator("#map-key").fill("synthetic-site-key");
        await save("map");
        const first = await read();
        const publicMap = await (await guest.request.get("/map")).text();
        expect(publicMap).toContain("重庆");
        expect(publicMap).not.toContain("synthetic-site-key");
        expect(first.map).toMatchObject({
            mapFocus: "location",
            location: { name: "重庆", lat: 29.56, lon: 106.55 },
            mapClusteringMaxZoom: 16,
            showTrailStartMarker: true,
        });
        expect(first.hasTiandituKey).toBe(true);
        expect(JSON.stringify(first)).not.toContain("synthetic-site-key");
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        await expect(page.locator("#map-key")).toHaveValue("");
        await expect(page.locator("#place")).toHaveValue("重庆");
        await page.locator('nav a[href="/admin/settings/search"]').click();
        await page.locator("#filter-distance").selectOption("advanced");
        await page.locator("#filter-tags").selectOption("general");
        await save("search");
        expect((await read()).search).toMatchObject({ distance: "advanced", tags: "general" });
        const update = { headers: { Origin: baseURL }, data: { revision: first.revision, search: {} } };
        expect((await context.request.put("/api/v1/admin/settings/search", update)).status()).toBe(409);
        expect(
            (
                await context.request.put("/api/v1/admin/settings/search", {
                    ...update,
                    headers: { Origin: "https://example.invalid" },
                })
            ).status()
        ).toBe(403);
        await page.locator('nav a[href="/admin/settings/categories"]').click();
        const categoryRows = page.locator('fieldset [id^="visible-"]:visible');
        const id = async (index: number) => (await categoryRows.nth(index).getAttribute("id"))!.slice("visible-".length);
        const hidden = await id(2);
        const top = await id(1);
        await categoryRows.nth(2).uncheck();
        await page
            .getByRole("button", { name: /^上移 / })
            .nth(1)
            .click();
        expect(await id(0)).toBe(top);
        await page
            .getByRole("button", { name: /· 子分类/ })
            .first()
            .click();
        const child = page.locator('[data-collapsible-content] [id^="visible-"]').first();
        await child.uncheck();
        await save("categories");
        const config = await read();
        expect(config.categories.categories[0].id).toBe(top);
        expect(config.categories.categories).toContainEqual({ id: hidden, visible: false });
        expect(config.categories.subcategories.some((item) => !item.visible)).toBe(true);
        expect(config.map).toEqual(first.map);
        const name = `site-hidden-${owner.id}`;
        const trail = await admin.post("/api/collections/trails/records", {
            data: { author: owner.actorID, category: hidden, public: true, name },
        });
        expect(trail.ok()).toBe(true);
        const trailId = (await trail.json()).id;
        const checkDiscovery = async (viewer: typeof page) => {
            await viewer.goto(`/trails?q=${name}`);
            await expect(viewer.locator("html")).toHaveAttribute("lang", "zh-CN");
            await expect(viewer.getByText(name, { exact: true })).toHaveCount(0);
            await viewer.getByRole("button", { name: "筛选", exact: true }).click();
            await expect(viewer.locator("#trail-category option").nth(1)).toHaveAttribute("value", top);
            await expect(viewer.locator(`#trail-category option[value="${hidden}"]`)).toHaveCount(0);
            await expect(viewer.locator("#trail-distance")).not.toBeVisible();
            await viewer.getByRole("button", { name: "更多筛选" }).click();
            await expect(viewer.locator("#trail-distance")).toBeVisible();
            expect((await viewer.request.get(`/api/v1/trail/${trailId}`)).status()).toBe(200);
        };
        await checkDiscovery(visitor);
        await fixtureLogin(page, other);
        expect(
            (await context.request.put("/api/v1/user-category-preference", { data: { category: top, visible: false } })).ok()
        ).toBe(true);
        await checkDiscovery(page);
        const userSettings = (
            await (await admin.get("/api/collections/settings/records", { params: { filter: `user="${other.id}"` } })).json()
        ).items[0];
        await admin.patch(`/api/collections/settings/records/${userSettings.id}`, {
            data: {
                behavior: {
                    allowAutoGeolocate: false,
                    mapClusteringMaxZoom: 4,
                    searchFilterSections: { distance: "general" },
                },
            },
        });
        await page.goto("/settings/privacy");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        const consent = page.waitForResponse(`**/api/v1/settings/${userSettings.id}`);
        await page.getByText("从当前位置开始绘制新轨迹", { exact: true }).click();
        expect((await consent).status()).toBe(200);
        expect(
            (await (await admin.get(`/api/collections/settings/records/${userSettings.id}`)).json()).behavior
        ).toMatchObject({ allowAutoGeolocate: true, mapClusteringMaxZoom: 4 });
        expect((await read()).revision).toBe(config.revision);
        await page.goto("/admin");
        await expect(page.locator('nav a[href^="/admin/settings/"]')).toHaveCount(0);
        for (const section of ["map", "search", "categories"]) {
            expect((await context.request.get(`/settings/${section}`)).status()).toBe(403);
            expect((await context.request.get(`/admin/settings/${section}`)).status()).toBe(403);
            expect((await context.request.put(`/api/v1/admin/settings/${section}`, update)).status()).toBe(403);
        }
        await visitor.goto("/map");
        await expect(visitor.locator("html")).toHaveAttribute("lang", "zh-CN");
        await visitor.getByRole("button", { name: "打开筛选" }).click();
        const panel = visitor.locator(".trail-filter");
        await expect(panel.getByText("标签", { exact: true })).toBeVisible();
        await expect(panel.getByText("距离", { exact: true })).not.toBeVisible();
        await panel.getByRole("button", { name: "更多筛选" }).click();
        await expect(panel.getByText("距离", { exact: true })).toBeVisible();
        await fixtureLogin(page, owner);
        expect((await admin.delete(`/api/collections/site_admins/records/${role}`)).ok()).toBe(true);
        expect((await context.request.put("/api/v1/admin/settings/search", update)).status()).toBe(403);
    } finally {
        await guest.close();
        try {
            for (const section of ["map", "search", "categories"] as const) {
                const current = await read();
                if (
                    JSON.stringify(current[section]) === JSON.stringify(original[section]) &&
                    (section !== "map" || current.hasTiandituKey === original.hasTiandituKey)
                )
                    continue;
                const restore = await admin.put(`/site/settings/${section}`, {
                    data: {
                        revision: current.revision,
                        [section]: original[section],
                        ...(section === "map" && !original.hasTiandituKey ? { tiandituKey: "" } : {}),
                    },
                });
                expect(restore.ok()).toBe(true);
            }
        } finally {
            await fixtureCleanup(admin, users);
        }
    }
});
