import { expect, test } from "../fixtures";
import { fixtureAdministrator, fixtureBaseURL as baseURL, fixtureCleanup, fixtureUser, type OperationsFixtureUser } from "./operations-fixture";

test.use({ baseURL });

test.beforeEach(async ({ context }) => {
    await context.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
});

test("mobile password login validates, preserves the revealed value and returns to the requested page", async ({ page }) => {
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    try {
        const user = await fixtureUser(admin, users, "signin");
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto("/settings/profile");
        await expect(page).toHaveURL(/\/login\?r=\/settings\/profile$/);
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        await expect(page.getByRole("link", { name: "忘记密码？" })).toHaveAttribute("href", "/auth/reset");
        await expect(page.getByRole("link", { name: "立即注册" })).toHaveAttribute("href", "/register");
        await page.getByRole("button", { name: "登录", exact: true }).click();
        await expect(page.locator("main").getByRole("alert")).toHaveText(["必填", "必填"]);
        const password = page.locator('input[name="password"]');
        await expect(password).toHaveAccessibleName("密码");
        await expect(password).toHaveAttribute("type", "password");
        await page.getByRole("textbox", { name: "账号", exact: true }).fill(user.username);
        await password.fill(user.password);
        await page.getByRole("button", { name: "显示密码" }).press("Space");
        await expect(password).toHaveAttribute("type", "text");
        await expect(password).toHaveValue(user.password);
        await page.getByRole("button", { name: "隐藏密码" }).click();
        await expect(password).toHaveAttribute("type", "password");
        await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await password.press("Enter");
        await expect(page).toHaveURL(new URL("/settings/profile", baseURL).href);
        await expect(page.locator(".settings-content")).toBeVisible();
    } finally {
        await page.goto("about:blank");
        await fixtureCleanup(admin, users);
    }
});

for (const password of [true, false]) {
    test(`login keeps the provider transaction with password login ${password ? "enabled" : "disabled"}`, async ({ page }) => {
        // Enter via client navigation so the browser can supply a synthetic provider.
        // The local cancellation callback only succeeds if the link saved its state.
        await page.route("**/api/v1/auth/oauth", route => route.fulfill({ json: {
            password: { enabled: password },
            oauth2: { enabled: true, providers: [{
                name: "oidc", displayName: "Example ID", state: "local-state", codeVerifier: "local-verifier",
                url: "/login/redirect?state=local-state&error=access_denied", img: "/favicon.svg",
            }] },
        } }));
        await page.goto("/");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        await page.getByRole("link", { name: "登录", exact: true }).click();
        const provider = page.getByRole("link", { name: "使用 Example ID 登录" });
        await expect(provider).toBeVisible();
        await expect(page.locator('input[name="password"]')).toHaveCount(password ? 1 : 0);
        await expect(page.getByText("或", { exact: true })).toHaveCount(password ? 1 : 0);
        await expect(page.locator('a[href="/register"]')).toHaveCount(password ? 1 : 0);
        await provider.click();
        await expect(page.locator("main").getByRole("alert")).toContainText("已取消登录");
    });
}
