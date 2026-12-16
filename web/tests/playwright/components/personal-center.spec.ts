import { expect, test, type Page } from "../fixtures";
import {
    fixtureAdministrator,
    fixtureBaseURL as baseURL,
    fixtureCleanup,
    fixtureLogin,
    fixtureUser,
    type OperationsFixtureUser,
} from "./operations-fixture";

test.use({ baseURL });
test.beforeEach(async ({ context }) => {
    await context.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
});

async function enter(page: Page, mobile: boolean) {
    if (mobile) await page.getByRole("button", { name: "展开或收起导航", exact: true }).click();
    const nav = page.getByRole("navigation", { name: "主导航", exact: true });
    await expect(nav.getByRole("link")).toHaveText(["主页", "轨迹广场", "地图"]);
    await expect(nav.getByText("工具", { exact: true })).toHaveCount(0);
    if (mobile) await page.getByRole("button", { name: "关闭", exact: true }).click();
    await page.getByRole("button", { name: "打开用户菜单", exact: true }).click();
    await page.getByRole("menuitem", { name: "个人中心" }).click();
    await expect(page.getByTestId("personal-center")).toBeVisible();
    await expect(page.locator("[data-app-header], footer.platform-footer, [data-testid=workspace]")).toHaveCount(0);
}

test("the account menu keeps the same destinations across layouts and follows the signed-in account", async ({ page }) => {
    test.setTimeout(60000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    const trigger = page.getByRole("button", { name: "打开用户菜单", exact: true });
    const menu = page.getByRole("menu");
    const profile = menu.getByRole("menuitem", { name: "个人中心" });
    const openMenu = async (user: OperationsFixtureUser, canManage: boolean) => {
        await trigger.click();
        await expect(trigger).not.toContainText(user.username);
        await expect(profile.getByText(user.username, { exact: true })).toBeVisible();
        await expect(profile).toHaveAttribute("href", `/profile/@${user.username}`);
        await expect(menu.getByRole("menuitem")).toHaveText([
            /个人中心/, "个人设置", ...(canManage ? ["进入管理后台"] : []), "登出",
        ]);
        await expect(menu.getByRole("menuitem", { name: "个人设置" })).toHaveAttribute("href", "/settings/profile");
        if (canManage) await expect(menu.getByRole("menuitem", { name: "进入管理后台" })).toHaveAttribute("href", "/admin");
    };
    try {
        const operator = await fixtureUser(admin, users, "menuop", true);
        const reader = await fixtureUser(admin, users, "menureader");
        await fixtureLogin(page, operator);
        await openMenu(operator, true);
        await menu.getByRole("menuitem", { name: "个人设置" }).click();
        await expect(page.getByTestId("personal-center")).toBeVisible();
        await openMenu(operator, true);
        await menu.getByRole("menuitem", { name: "进入管理后台" }).click();
        await expect(page.getByTestId("workspace")).toBeVisible();
        await openMenu(operator, true);
        await profile.click();
        await expect(page).toHaveURL(new URL(`/profile/@${operator.username}`, baseURL).href);
        await openMenu(operator, true);
        await menu.getByRole("menuitem", { name: "登出" }).click();
        await expect(page.locator('[data-app-header] a[href="/login"]')).toBeVisible();
        await page.setViewportSize({ width: 375, height: 812 });
        await fixtureLogin(page, reader);
        await openMenu(reader, false);
        await profile.click();
        await expect(page.getByTestId("personal-center")).toBeVisible();
        await openMenu(reader, false);
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
        await expect(trigger).toBeFocused();
    } finally {
        await fixtureCleanup(admin, users);
    }
});

for (const mobile of [false, true]) {
    test(`${mobile ? "mobile" : "desktop"} own profile and settings share a personal sidebar, other profiles stay public`, async ({
        page,
    }) => {
        test.setTimeout(90000);
        if (mobile) await page.setViewportSize({ width: 375, height: 812 });
        const admin = await fixtureAdministrator();
        const users: OperationsFixtureUser[] = [];
        try {
            const owner = await fixtureUser(admin, users, "center", true);
            const other = await fixtureUser(admin, users, "friend");
            const path = `/profile/@${owner.username}`;
            await fixtureLogin(page, owner);
            await enter(page, mobile);
            await expect(page).toHaveURL(new URL(path, baseURL).href);
            await expect(page.getByRole("heading", { name: "我的主页", level: 1 })).toBeVisible();
            const center = page.getByTestId("personal-center");
            await center.getByRole("button", { name: "分享个人资料" }).click();
            const share = page.getByRole("dialog", { name: "分享个人资料" });
            await expect(share.getByRole("textbox")).toHaveValue(new URL(path, baseURL).href);
            await expect(share.getByRole("img", { name: "二维码" })).toHaveAttribute("src", /^data:image/);
            await page.keyboard.press("Escape");
            await expect(share).toHaveCount(0);
            const toggle = page.getByRole("button", { name: "展开或收起导航", exact: true });
            if (!mobile) {
                await toggle.click();
                await expect(page.locator('[data-slot="sidebar"]')).toHaveAttribute("data-state", "collapsed");
                await toggle.click();
            } else {
                await page.getByRole("button", { name: "切换主题" }).click();
                await expect(page.locator("html")).toHaveClass(/dark/);
            }
            const edit = center.getByRole("link", { name: "编辑资料", exact: true });
            await expect(edit).toHaveCSS("color", "rgb(255, 255, 255)");
            await expect(edit.locator("svg")).toHaveCSS("stroke", "rgb(255, 255, 255)");
            for (const [target, title] of [
                ["/trails", "我的轨迹"],
                ["/stats", "统计"],
                ["/users/following", "已关注"],
                ["/users/followers", "关注者"],
                ["/settings/profile", "编辑资料"],
            ]) {
                if (mobile) await toggle.click();
                const nav = page.getByRole("navigation", { name: "个人设置", exact: true });
                await expect(nav.locator('a[href="/"],a[href="/trails"],a[href="/map"],a[href^="/admin"],a[href^="/operations"]')).toHaveCount(0);
                await nav.getByRole("link", { name: title, exact: true }).click();
                await expect(page).toHaveURL(
                    new URL(target.startsWith("/settings/") ? target : path + target, baseURL).href
                );
                if (mobile) await expect(page.getByRole("dialog")).toHaveCount(0);
                await expect(center).toBeVisible();
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
                if (target === "/stats") {
                    const period = page.locator('select[name="statistics-period"]');
                    await period.selectOption("current_year");
                    await expect(period).toHaveValue("current_year");
                    await page.locator('[data-slot="dropdown-menu-trigger"][aria-label*="设置"]').click();
                    const line = page.getByRole("menuitemcheckbox").last();
                    await line.click();
                    await expect(line).toBeChecked();
                    await page.keyboard.press("Escape");
                }
            }
            await expect(page.getByRole("button", { name: "更换头像" })).toBeVisible();
            await page.locator('[contenteditable="true"]').fill("VoyageTrack profile check");
            const saved = page.waitForResponse(
                (r) => r.request().method() === "POST" && r.url().includes("/api/v1/settings/")
            );
            await center.getByRole("button", { name: "保存", exact: true }).click();
            expect((await saved).ok()).toBe(true);
            await expect(center.getByRole("button", { name: "保存", exact: true })).toBeDisabled();
            await center.getByRole("link", { name: "查看主页" }).click();
            await expect(page).toHaveURL(new URL(path, baseURL).href);
            await expect(center.getByRole("heading", { name: "我的主页", level: 1 })).toBeVisible();
            await expect(center).toContainText("VoyageTrack profile check");
            if (mobile) await toggle.click();
            await page.getByRole("link", { name: "返回前台", exact: true }).click();
            await expect(page).toHaveURL(new URL("/", baseURL).href);
            await expect(page.locator("[data-app-header]")).toBeVisible();
            if (mobile) await expect(page.getByRole("dialog")).toHaveCount(0);
            await page.goto(`/profile/@${other.username}`);
            await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
            await expect(page.locator("[data-app-header]")).toBeVisible();
            await expect(page.getByTestId("personal-center")).toHaveCount(0);
            await expect(page.locator('a[href^="/settings/"]')).toHaveCount(0);
            await expect(page.getByRole("main")).not.toContainText(owner.username + "@example.invalid");
            const follow = page.waitForResponse("**/api/v1/follow");
            await page.getByRole("main").getByRole("button", { name: "关注", exact: true }).click();
            expect((await follow).ok()).toBe(true);
            await expect(page.getByRole("main").getByRole("button", { name: "已关注", exact: true })).toBeVisible();
            await page.goto(path + "/users/following");
            await expect(center.getByRole("link", { name: new RegExp(other.username) })).toBeVisible();
            await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
            await page.getByRole("button", { name: "打开用户菜单" }).click();
            await page.getByRole("menuitem", { name: "登出", exact: true }).click();
            await expect(page).toHaveURL(new URL("/", baseURL).href);
            await page.goto(path);
            await expect(page.locator("[data-app-header]")).toBeVisible();
            await expect(center).toHaveCount(0);
            await expect(page.getByRole("main")).toContainText("VoyageTrack profile check");
        } finally {
            await fixtureCleanup(admin, users);
        }
    });
}

test("account language persists without a browser preference for Traditional Chinese and Japanese", async ({ page, context }) => {
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    try {
        const user = await fixtureUser(admin, users, "locale");
        await fixtureLogin(page, user);
        await page.goto("/settings/language");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        const selector = page.locator("#account-language");
        for (const [code, heading] of [["zh-Hant", "語言與單位"], ["ja", "言語と単位"]]) {
            const saved = page.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/api/v1/settings/"));
            await selector.selectOption(code);
            const response = await saved;
            expect(response.ok()).toBe(true);
            await expect(page.locator("html")).toHaveAttribute("lang", code);
            // Saving reloads the document, so read the persisted preference directly.
            const settings = await admin.get("/api/collections/settings/records", {
                params: { filter: `user="${user.id}"`, fields: "language" },
            });
            expect((await settings.json()).items).toEqual([{ language: code }]);
            expect((await context.cookies()).find(cookie => cookie.name === "wanderer_locale")?.value).toBe(code);
            await context.clearCookies({ name: "wanderer_locale" });
            await page.reload();
            await expect(page.locator("html")).toHaveAttribute("lang", code);
            await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
            await expect(selector).toHaveValue(code);
        }
    } finally {
        await page.close();
        await fixtureCleanup(admin, users);
    }
});

test("personal preferences persist and account actions require deliberate confirmation", async ({ page }) => {
    test.setTimeout(90000);
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    try {
        const user = await fixtureUser(admin, users, "prefs");
        await fixtureLogin(page, user);
        const center = page.getByTestId("personal-center");
        const preference = async (change: () => Promise<void>) => {
            const saved = page.waitForResponse(
                (r) => r.request().method() === "POST" && r.url().includes("/api/v1/settings/")
            );
            await change();
            const response = await saved;
            expect(response.ok()).toBe(true);
            return response.request().postDataJSON();
        };
        await page.goto("/settings/privacy");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        const makePublic = page.locator("#trails-public");
        const change = await preference(() => makePublic.click());
        expect(change.privacy).toMatchObject({ trails: "public", lists: "private" });
        await expect(makePublic).toBeEnabled();
        await expect(center.getByRole("alert")).toContainText("公开内容");
        await page.reload();
        await expect(makePublic).toBeChecked();
        await page.goto("/settings/notifications");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        await expect(center.getByRole("switch")).toHaveCount(18);
        const first = center.getByRole("switch").first();
        const old = await first.isChecked();
        const notification = await preference(() => first.click());
        expect(notification.notifications.trail_comment.web).toBe(!old);
        await expect(first).toBeEnabled();
        await page.reload();
        await expect(first).toBeChecked({ checked: !old });
        await page.goto("/settings/language");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        const metric = center.locator("#metric");
        const target = (await metric.isChecked()) ? "imperial" : "metric";
        expect((await preference(() => center.locator(`#${target}`).click())).unit).toBe(target);
        await expect(metric).toBeEnabled();
        await page.reload();
        await expect(center.locator(`#${target}`)).toBeChecked();
        await page.goto("/settings/account");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        const dialog = page.getByRole("dialog");
        await center.getByRole("button", { name: "更改邮箱" }).click();
        await expect(dialog.locator('input[name="email"]')).toHaveValue(user.username + "@example.invalid");
        await page.keyboard.press("Escape");
        await center.getByRole("button", { name: "更改密码" }).click();
        for (const input of await dialog.locator('input[type="password"]').all()) await input.fill("example-new");
        await dialog.locator('[name="passwordConfirm"]').fill("not-the-same");
        await dialog.getByRole("button", { name: "保存" }).click();
        await expect(dialog.getByRole("alert")).toContainText("两次输入的密码必须一致");
        await page.keyboard.press("Escape");
        await center.getByRole("button", { name: "新建令牌" }).click();
        await dialog.locator('[name="name"]').fill("Test token");
        await dialog.getByRole("switch").click();
        await expect(dialog.locator('[name="expiration"]')).toBeVisible();
        await dialog.getByRole("switch").click();
        await dialog.getByRole("button", { name: "保存" }).click();
        await expect(dialog).toContainText("此令牌仅显示一次");
        expect(Boolean(await dialog.locator("input[readonly]").inputValue())).toBe(true);
        await page.keyboard.press("Escape");
        await expect(page.locator("[data-slot=dialog-content] input[readonly]")).toHaveCount(0);
        await expect(center.getByRole("table")).toContainText("Test token");
        await center.getByRole("button", { name: "删除 API 令牌" }).click();
        const confirmation = page.getByRole("alertdialog");
        await expect(confirmation).toContainText("Test token");
        await confirmation.getByRole("button", { name: "删除" }).click();
        await expect(center.getByRole("table")).toHaveCount(0);
        await center.locator("#delete-account").click();
        await expect(confirmation).toContainText("注销账户");
        await confirmation.getByRole("button", { name: "取消" }).click();
        await expect(confirmation).toHaveCount(0);
        await expect(center.getByRole("heading", { name: "我的账户" })).toBeVisible();
    } finally {
        await fixtureCleanup(admin, users);
    }
});
