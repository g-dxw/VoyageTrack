import { expect, test } from "../fixtures";
import { fixtureAdministrator, fixtureCleanup, fixtureLogin, fixtureUser, type OperationsFixtureUser } from "./operations-fixture";

const baseURL = process.env.WANDERER_TEST_BASE_URL ?? "http://localhost:3000";
test.use({ baseURL });

test.beforeEach(async ({ context }) => {
    await context.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
});

for (const mobile of [false, true]) {
    const device = mobile ? "mobile" : "desktop";
    test(`${device} public pages use compact controls and retain all content`, async ({ page }) => {
        if (mobile) await page.setViewportSize({ width: 375, height: 812 });
        await page.goto("/");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        const header = await page.locator("[data-app-header]").boundingBox();
        expect(header?.height).toBe(64);
        if (mobile) {
            expect(header?.x).toBe(0);
            await page.getByRole("button", { name: "展开或收起导航" }).click();
            const drawer = page.getByRole("dialog", { name: "VoyageTrack" });
            await expect(drawer).toBeVisible();
            await drawer.getByRole("link", { name: "轨迹广场", exact: true }).click();
            await expect(page).toHaveURL(new URL("/trails", baseURL).href);
            await expect(drawer).toHaveCount(0);
            await page.goBack();
            await expect(page.locator(".hero")).toBeVisible();
        } else {
            const nav = await page.getByRole("navigation", { name: "主导航" }).boundingBox();
            expect(nav!.width).toBeGreaterThan(0);
            expect(nav!.x + nav!.width).toBeLessThanOrEqual(header!.x);
        }
        const hero = await page.locator(".hero").boundingBox();
        const trails = await page.locator("#trails").boundingBox();
        const about = await page.locator("#about").boundingBox();
        expect(trails!.y).toBeGreaterThanOrEqual(hero!.y + hero!.height - 1);
        expect(about!.y).toBeGreaterThan(trails!.y);
        const search = page.locator('input[name="q"]');
        expect((await search.boundingBox())?.height).toBe(mobile ? 52 : 48);
        if (mobile) expect((await page.locator("footer").boundingBox())?.height).toBeLessThan(380);

        for (const route of ["/login", "/register"]) {
            await page.goto(route);
            await expect(page.locator('input[type="password"]')).toBeVisible();
            const form = await page.locator(".login-panel").boundingBox();
            expect(form!.y + form!.height).toBeLessThan(mobile ? 760 : 720);
            const username = await page.locator('input[name="username"]').boundingBox();
            if (route === "/login") {
                await expect(page.locator(".login-scene")).toBeVisible({ visible: !mobile });
                await expect(page.locator("#nav-bar-links, [data-app-header], .platform-footer")).toHaveCount(0);
                expect(username?.height).toBe(52);
                expect((await page.locator('input[name="password"]').boundingBox())?.height).toBe(52);
                expect((await page.getByRole("button", { name: "登录", exact: true }).boundingBox())?.height).toBe(52);
                expect(form?.width).toBe(mobile ? 375 - 48 : 420);
            } else {
                expect(username?.height).toBeGreaterThanOrEqual(mobile ? 44 : 36);
                expect(username?.height).toBeLessThanOrEqual(mobile ? 46 : 38);
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        }
        for (const route of ["/trails", "/lists", "/map"]) {
            await page.goto(route);
            await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
            await expect(page.locator("main")).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        }
        const map = await page.locator("#trail-map").boundingBox();
        expect(map!.y).toBeGreaterThanOrEqual(header!.height);
        expect(map!.y + map!.height).toBeLessThanOrEqual(mobile ? 812 : 720);
    });

    test(`${device} signed-in settings are reachable without a navigation wall`, async ({ page, context }) => {
        if (mobile) await page.setViewportSize({ width: 375, height: 812 });
        const admin = await fixtureAdministrator();
        const users: OperationsFixtureUser[] = [];
        const settingsWrites: string[] = [];
        page.on("request", request => {
            if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith("/api/v1/settings")) {
                settingsWrites.push(request.url());
            }
        });
        try {
            const ordinary = await fixtureUser(admin, users, "density");
            await fixtureLogin(page, ordinary);
            await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
            if (!mobile) await expect(page.getByRole("button", { name: "打开用户菜单", exact: true })).toBeVisible();

            const metrics: { route: string; contentTop: number; contentHeight: number }[] = [];
            await page.goto("/settings/profile");
            await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
            for (const route of ["profile", "account", "privacy", "language", "notifications"]) {
                if (route !== "profile") {
                    if (mobile) {
                        await page.getByRole("combobox", { name: "个人设置", exact: true }).selectOption(`/settings/${route}`);
                    } else {
                        await page.locator(`nav[aria-label="个人设置"] a[href="/settings/${route}"]`).click();
                    }
                    await expect(page).toHaveURL(new URL(`/settings/${route}`, baseURL).href);
                }
                const content = page.locator(".settings-content");
                await expect(content).toBeVisible();
                await expect(content.locator("h2, h3").first()).toBeVisible();
                const bounds = await content.boundingBox();
                metrics.push({ route, contentTop: bounds!.y, contentHeight: bounds!.height });
                expect(bounds!.y).toBeLessThan(mobile ? 240 : 130);
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            }
            console.log(`density-${device}: ${JSON.stringify(metrics)}`);
            if (mobile) {
                const navigation = page.getByRole("combobox", { name: "个人设置", exact: true });
                await navigation.selectOption("/settings/profile");
                await expect(page).toHaveURL(/\/settings\/profile$/);
            }
            const settingsTools = page.locator('nav[aria-label="个人设置"] a, select[name="settings-section"] option')
                .filter({ hasText: /插件|相似轨迹|重复路线|导入|导出|搜索|分类|地图/ });
            await expect(settingsTools).toHaveCount(0);
            for (const path of ["/operations", "/trail/edit/new", "/settings/export", "/settings/plugins", "/settings/plugins/oauth/callback",
                "/settings/maintenance/similar-trails", "/admin/plugins", "/admin/similar-trails",
                ...["map", "search", "categories"].flatMap(section => [`/settings/${section}`, `/admin/settings/${section}`])]) {
                expect((await context.request.get(path)).status(), `Ordinary user cannot open ${path}`).toBe(403);
            }
            const operator = await fixtureUser(admin, users, "densityop", true);
            await fixtureLogin(page, operator);
            await page.goto("/settings/profile");
            await expect(page.locator('.settings-content')).toBeVisible();
            await expect(settingsTools).toHaveCount(0);
            for (const [from, to, title] of [
                ["/settings/plugins", "/admin/plugins", "插件管理"],
                ["/settings/maintenance/similar-trails", "/admin/similar-trails", "相似轨迹排查"],
            ]) {
                const response = await page.goto(`${from}?from=bookmark`);
                await expect(page).toHaveURL(new URL(`${to}?from=bookmark`, baseURL).href);
                expect(response?.headers()["cache-control"]).toContain("no-store");
                await expect(page.getByTestId("workspace").getByRole("heading", { name: title, level: 1 })).toBeVisible();
                await expect(page.locator('[data-app-header], .settings-content')).toHaveCount(0);
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            }
            await expect(page.getByText("未发现相似轨迹")).toBeVisible();
            await page.goto("/trail/edit/new");
            await expect(page).toHaveURL(new URL("/operations/new", baseURL).href);
            await expect(page.getByTestId("operations-new-trail")).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            await page.getByRole("textbox", { name: "轨迹名称", exact: true }).fill("Synthetic layout draft");
            await page.getByRole("button", { name: "创建空白草稿", exact: true }).click();
            await expect(page.getByTestId("operations-editor")).toBeVisible();
            await expect(page.getByTestId("operations-editor").getByRole("heading", { level: 1, name: "Synthetic layout draft", exact: true })).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            expect(settingsWrites).toEqual([]);
        } finally {
            await page.goto("about:blank");
            await fixtureCleanup(admin, users);
        }
    });
}

test("the map responds to the content width when the desktop sidebar changes", async ({ page }) => {
    await page.setViewportSize({ width: 860, height: 800 });
    await page.goto("/map");
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    const toggle = page.getByRole("button", { name: "展开或收起导航" });
    const mapToggle = page.getByRole("button", { name: "切换地图显示" });
    const map = page.locator("#trail-map");
    await expect(mapToggle).toBeVisible();
    await mapToggle.click();
    await expect(map).toBeHidden();
    await toggle.click();
    await expect(mapToggle).toBeHidden();
    await expect(map).toBeVisible();
    await expect.poll(async () => (await map.boundingBox())?.width).toBeGreaterThan(400);
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(mapToggle).toBeHidden();
    await toggle.click();
    await expect(mapToggle).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
