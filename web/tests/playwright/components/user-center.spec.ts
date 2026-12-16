import { expect, test } from "../fixtures";
import { fixtureAdministrator, fixtureBaseURL as baseURL, fixtureCleanup, fixtureLogin, fixtureUser, type OperationsFixtureUser } from "./operations-fixture";

test.beforeEach(async ({ context, page }) => {
    await context.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
    await page.emulateMedia({ reducedMotion: "reduce" });
});

test("anonymous visitors must sign in before opening the legacy user center", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?r=\/dashboard$/);
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.getByTestId("operations-draft-list")).toHaveCount(0);
});

for (const mobile of [false, true]) {
    test(`${mobile ? "mobile" : "desktop"} ordinary browsing and operator ownership survive the workspace migration`, async ({ page, context }) => {
        test.setTimeout(120000);
        const admin = await fixtureAdministrator();
        const users: OperationsFixtureUser[] = [];
        const feedRequests: string[] = [];
        page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/v1/feed")) feedRequests.push(request.url()); });
        if (mobile) await page.setViewportSize({ width: 390, height: 844 });
        try {
            const ordinary = await fixtureUser(admin, users, "reader");
            const owner = await fixtureUser(admin, users, "operator", true);
            const outsider = await fixtureUser(admin, users, "outsider", true);
            await page.goto("/");
            const heading = await page.locator(".hero h1").textContent();
            const introduction = await page.locator(".hero p").first().textContent();
            await fixtureLogin(page, ordinary);
            await expect(page.locator(".hero h1")).toHaveText(heading!);
            await expect(page.locator(".hero p").first()).toHaveText(introduction!);
            await expect(page.getByTestId("home-floating-island")).toHaveCount(1);
            await expect(page.getByRole("link", { name: "探索公开轨迹", exact: true })).toHaveAttribute("href", "/trails");
            await expect(page.locator('a[href="/operations"], a[href="/dashboard"], a[href="/trail/edit/new"]')).toHaveCount(0);
            if (mobile) await page.getByRole("button", { name: "展开或收起导航", exact: true }).click();
            else await page.getByRole("button", { name: "打开用户菜单", exact: true }).click();
            await expect(page.locator('a[href="/operations"], a[href="/admin"]')).toHaveCount(0);
            expect((await context.request.get("/admin")).status()).toBe(403);
            if (mobile) await page.getByRole("button", { name: "关闭", exact: true }).click();
            expect((await context.request.get("/operations")).status()).toBe(403);
            expect((await context.request.put("/api/v1/trail", { data: { name: "forbidden", public: true } })).status()).toBe(403);
            await page.goto("/trails");
            await expect(page.getByRole("heading", { name: "轨迹广场", level: 1 })).toBeVisible();
            await expect(page.locator('a[href="/trail/edit/new"], a[href="/operations/new"]')).toHaveCount(0);

            const names: string[] = [];
            for (let index = 0; index < 21; index++) {
                const name = `${owner.username} draft ${String(index + 1).padStart(2, "0")}`;
                const created = await owner.native.post("/operations/drafts", { headers: { Authorization: owner.token }, data: { name } });
                expect(created.ok()).toBe(true); names.push(name);
            }
            const excluded = `${outsider.username} excluded`;
            expect((await outsider.native.post("/operations/drafts", { headers: { Authorization: outsider.token }, data: { name: excluded } })).ok()).toBe(true);
            const categoryResponse = await admin.get("/api/collections/categories/records", { params: { perPage: 1 } });
            expect(categoryResponse.ok()).toBe(true);
            const category = (await categoryResponse.json()).items[0];
            expect(category?.id).toBeTruthy();
            const historical: string[] = [];
            for (const publicTrail of [true, false]) {
                const name = `${owner.username} ${publicTrail ? "public" : "private"} historical`;
                historical.push(name);
                expect((await admin.post("/api/collections/trails/records", { data: { name, author: owner.actorID, public: publicTrail, category: category.id, photos: [], distance: 4200, elevation_gain: 240 } })).ok()).toBe(true);
            }
            await fixtureLogin(page, owner);
            await expect(page.locator(".hero h1")).toHaveText(heading!);
            await expect(page.locator("body")).not.toContainText(names[0]);
            await page.getByRole("button", { name: "打开用户菜单", exact: true }).click();
            await page.getByRole("menuitem", { name: "进入管理后台", exact: true }).click();
            await expect(page).toHaveURL(new URL("/admin", baseURL).href);
            await expect(page.locator("[data-app-header], footer.platform-footer")).toHaveCount(0);
            await expect(page.getByRole("heading", { name: "工作台", level: 1 })).toBeVisible();
            if (mobile) await page.getByRole("button", { name: "展开或收起导航", exact: true }).click();
            const adminNav = page.getByRole("navigation", { name: "管理导航", exact: true });
            await expect(adminNav.locator('a[href^="/admin/"]')).toHaveCount(2);
            await expect(adminNav.getByRole("link", { name: "插件管理" })).toHaveAttribute("href", "/admin/plugins");
            await expect(adminNav.getByRole("link", { name: "相似轨迹排查" })).toHaveAttribute("href", "/admin/similar-trails");
            await expect(adminNav.locator('a[href="/admin/reviews"], a[href="/admin/resources"], a[href="/admin/featured"]')).toHaveCount(0);
            await adminNav.getByRole("link", { name: "轨迹管理", exact: true }).click();
            await expect(page).toHaveURL(new URL("/operations", baseURL).href);
            const cards = page.getByTestId("operations-draft-list").locator("article");
            await expect(cards).toHaveCount(20);
            await expect(page.locator("body")).not.toContainText(excluded);
            const first = await cards.locator("h2").allTextContents();
            await page.getByRole("navigation", { name: "分页导航", exact: true }).getByRole("button", { name: "下一页", exact: true }).click();
            await expect(page).toHaveURL(/\/operations\?page=2$/);
            await expect(cards).toHaveCount(1);
            const second = await cards.locator("h2").allTextContents();
            expect([...first, ...second].map(value => value.trim()).sort()).toEqual([...names].sort());
            await page.goto(`/operations?author=${outsider.actorID}`);
            await expect(cards).toHaveCount(20);
            await expect(page.locator("body")).not.toContainText(excluded);
            await page.goto("/dashboard");
            await expect(page).toHaveURL(new URL("/operations", baseURL).href);
            // A hidden account category must not hide the operator's historical assets.
            expect((await context.request.put("/api/v1/user-category-preference", { data: { category: category.id, visible: false } })).ok()).toBe(true);
            await page.goto("/operations/new");
            for (const name of historical) await expect(page.getByText(name, { exact: true })).toBeVisible();
            await expect(page.locator("body")).not.toContainText(excluded);
            await page.goto("/operations");
            await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            expect(feedRequests).toEqual([]);
            if (!mobile) {
                await page.getByRole("button", { name: "切换主题", exact: true }).click();
                await expect(page.locator("html")).toHaveClass(/dark/);
                const contrast = await cards.first().locator("h2 a").evaluate(element => {
                    const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
                    const luminance = (values: number[]) => values.slice(0, 3).map(value => { const c = value / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [.2126,.7152,.0722][index], 0);
                    const foreground = rgb(getComputedStyle(element).color);
                    let parent: Element | null = element, background = [255,255,255];
                    while (parent) { const candidate = rgb(getComputedStyle(parent).backgroundColor); if (candidate.length >= 3 && (candidate.length === 3 || candidate[3] > 0)) { background = candidate; break; } parent = parent.parentElement; }
                    const levels = [luminance(foreground), luminance(background)].sort((a,b) => b-a);
                    return (levels[0]+.05)/(levels[1]+.05);
                });
                expect(contrast).toBeGreaterThanOrEqual(4.5);
                const toggle = page.getByRole("button", { name: "展开或收起导航", exact: true });
                const sidebar = page.locator('[data-slot="sidebar"]');
                await toggle.click();
                await expect(sidebar).toHaveAttribute("data-state", "collapsed");
                await page.reload();
                await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
                await expect(sidebar).toHaveAttribute("data-state", "collapsed");
                await toggle.click();
                await expect(sidebar).toHaveAttribute("data-state", "expanded");
                await page.getByRole("link", { name: "返回前台", exact: true }).click();
                await expect(page.locator("[data-app-header]")).toBeVisible();
                await expect(page.getByTestId("workspace")).toHaveCount(0);
            }
        } finally {
            if (!page.isClosed()) await page.goto("about:blank");
            await fixtureCleanup(admin, users);
        }
    });
}
