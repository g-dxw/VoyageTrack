import { expect, test } from "../fixtures";
import {
    fixtureAdministrator,
    fixtureBaseURL as baseURL,
    fixtureCleanup,
    fixtureLogin,
    fixtureUser,
    type OperationsFixtureUser,
} from "./operations-fixture";

test.use({ baseURL });

test("operator tools require login, scan only editable tracks and keep the registered OAuth callback", async ({
    context,
    page,
}) => {
    for (const path of ["/admin/plugins", "/admin/similar-trails", "/settings/plugins/oauth/callback"]) {
        const response = await context.request.get(path, { maxRedirects: 0 });
        expect(response.status()).toBe(302);
        expect(response.headers().location).toBe(`/login?r=${path}`);
    }
    const admin = await fixtureAdministrator();
    const users: OperationsFixtureUser[] = [];
    try {
        const operator = await fixtureUser(admin, users, "tools", true);
        const other = await fixtureUser(admin, users, "other", true);
        await context.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
        await fixtureLogin(page, operator);
        await page.goto("/admin");
        const nav = page.getByRole("navigation", { name: "管理导航" });
        await nav.getByRole("link", { name: "相似轨迹排查" }).click();
        await expect(page.getByText("未发现相似轨迹")).toBeVisible();
        const categories = await admin.get("/api/collections/categories/records", { params: { perPage: 1 } });
        const category = (await categories.json()).items[0].id;
        const gpx =
            '<gpx version="1.1" creator="fixture" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>' +
            '<trkpt lat="31.10" lon="102.90"/><trkpt lat="31.11" lon="102.91"/><trkpt lat="31.12" lon="102.92"/>' +
            "</trkseg></trk></gpx>";
        for (const [index, user] of [operator, operator, other].entries()) {
            const response = await admin.post("/api/collections/trails/records", {
                multipart: {
                    name: `${user.username} ${index}`,
                    author: user.actorID,
                    category,
                    public: true,
                    distance: 2950,
                    gpx: { name: "scan.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(gpx) },
                },
            });
            expect(response.ok()).toBe(true);
        }
        await page.getByRole("button", { name: "重新扫描" }).click();
        await expect(page.getByText("2 条相似轨迹")).toBeVisible();
        await expect(page.getByRole("link", { name: new RegExp(operator.username) })).toHaveCount(2);
        await expect(page.getByTestId("workspace")).not.toContainText(other.username);
        // Exercise the real GPX/map path without depending on a third-party tile server.
        await page.route("**/styles/ofm.json", (route) =>
            route.fulfill({
                json: {
                    version: 8,
                    sources: {
                        base: { type: "raster", tiles: [`${baseURL}/fixture-tiles/{z}/{x}/{y}.png`], tileSize: 256 },
                    },
                    layers: [{ id: "base", type: "raster", source: "base" }],
                },
            })
        );
        await page.route("**/fixture-tiles/**", (route) =>
            route.fulfill({
                contentType: "image/png",
                body: Buffer.from(
                    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO49fQ+AAU7Ap8mN9tNAAAAAElFTkSuQmCC",
                    "base64"
                ),
            })
        );
        await page.getByRole("button", { name: "地图对比" }).click();
        await expect(page.getByTestId("readonly-map-frame")).toHaveAttribute("data-map-state", "ready", { timeout: 15000 });
        await page.getByRole("button", { name: "隐藏地图" }).click();
        await expect(page.getByTestId("readonly-map-frame")).toHaveCount(0);
        await expect(page.getByRole("button", { name: /合并|删除/ })).toHaveCount(0);
        expect((await context.request.post("/api/v1/trail-merge", { data: {} })).status()).toBe(403);
        await nav.getByRole("link", { name: "插件管理" }).click();
        await expect(page).toHaveURL(new URL("/admin/plugins", baseURL).href);
        await page.evaluate(() => sessionStorage.setItem("wanderer_plugin_oauth_test-state", "test-instance"));
        const callbacks: unknown[] = [];
        await page.route("**/api/v1/plugin-system/oauth/callback", async (route) => {
            callbacks.push(route.request().postDataJSON());
            await route.fulfill({ json: { ok: true } });
        });
        const callback = await page.goto("/settings/plugins/oauth/callback?code=test-code&state=test-state");
        expect(callback?.headers()["cache-control"]).toContain("no-store");
        expect(callback?.headers()["referrer-policy"]).toBe("no-referrer");
        await expect(page).toHaveURL(new URL("/admin/plugins", baseURL).href);
        await expect(page.getByRole("heading", { name: "插件管理", level: 1 })).toBeVisible();
        expect(callbacks).toEqual([{ instanceId: "test-instance", code: "test-code", state: "test-state" }]);
        expect(await page.evaluate(() => sessionStorage.getItem("wanderer_plugin_oauth_test-state"))).toBeNull();
    } finally {
        await page.goto("about:blank");
        await fixtureCleanup(admin, users);
    }
});
