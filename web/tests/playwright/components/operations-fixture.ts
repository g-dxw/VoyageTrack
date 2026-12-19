import { randomUUID } from "node:crypto";
import { expect, request as playwrightRequest, type APIRequestContext, type Page } from "@playwright/test";

export const fixtureBaseURL = process.env.WANDERER_TEST_BASE_URL ?? "http://localhost:3000";
export const fixturePocketBaseURL = process.env.WANDERER_TEST_POCKETBASE_URL ?? "";
export type OperationsFixtureUser = { id: string; username: string; password: string; token: string; actorID: string; native: APIRequestContext };

/** Requires a deliberately provisioned disposable stack, never the default human DB. */
export async function fixtureAdministrator(): Promise<APIRequestContext> {
    expect(process.env.WANDERER_TEST_OPERATIONS_FIXTURES, "Enable only the dedicated synthetic operations stack").toBe("true");
    expect(Boolean(process.env.WANDERER_TEST_BASE_URL && process.env.WANDERER_TEST_POCKETBASE_URL)).toBe(true);
    for (const origin of [fixtureBaseURL, fixturePocketBaseURL]) {
        const url = new URL(origin);
        expect(["localhost", "127.0.0.1", "[::1]"]).toContain(url.hostname);
        expect(["8090", "8091"]).not.toContain(url.port);
    }
    expect(Boolean(process.env.WANDERER_TEST_ADMIN_EMAIL && process.env.WANDERER_TEST_ADMIN_PASSWORD)).toBe(true);
    const login = await playwrightRequest.newContext({ baseURL: fixturePocketBaseURL });
    try {
        const result = await login.post("/api/collections/_superusers/auth-with-password", { data: { identity: process.env.WANDERER_TEST_ADMIN_EMAIL, password: process.env.WANDERER_TEST_ADMIN_PASSWORD } });
        expect(result.ok(), "Authenticate only the synthetic fixture administrator").toBe(true);
        const token: string = (await result.json()).token;
        return playwrightRequest.newContext({ baseURL: fixturePocketBaseURL, extraHTTPHeaders: { Authorization: token } });
    } finally { await login.dispose(); }
}

export async function fixtureUser(admin: APIRequestContext, users: OperationsFixtureUser[], prefix: string, operator = false) {
    const username = `${prefix}${randomUUID().replaceAll("-", "").slice(0, 14)}`;
    const password = randomUUID();
    const created = await admin.post("/api/collections/users/records", { data: { username, email: `${username}@example.invalid`, password, passwordConfirm: password } });
    expect(created.ok()).toBe(true);
    const record = await created.json();
    const native = await playwrightRequest.newContext({ baseURL: fixturePocketBaseURL });
    const user: OperationsFixtureUser = { id: record.id, username, password, token: "", actorID: "", native };
    users.push(user);
    const auth = await native.post("/api/collections/users/auth-with-password", { data: { identity: username, password } });
    expect(auth.ok()).toBe(true);
    user.token = (await auth.json()).token;
    const actors = await admin.get("/api/collections/activitypub_actors/records", { params: { filter: `user="${user.id}"` } });
    expect(actors.ok()).toBe(true);
    const records = (await actors.json()).items;
    expect(records).toHaveLength(1);
    user.actorID = records[0].id;
    if (operator) {
        const grant = await admin.post("/api/collections/content_operators/records", { data: { user: user.id } });
        expect(grant.ok()).toBe(true);
    }
    return user;
}

export async function fixtureCleanup(admin: APIRequestContext, users: OperationsFixtureUser[]) {
    const failures: string[] = [];
    for (const user of [...users].reverse()) {
        try {
            for (const [collection, filter] of [
                ["trail_submissions", `owner="${user.id}"`], ["trail_assets", `owner="${user.id}"`],
                ["trail_drafts", `owner="${user.id}"`], ["trails", `author="${user.actorID}"`],
                ["content_operators", `user="${user.id}"`], ["content_reviewers", `user="${user.id}"`],
            ]) {
                if (collection === "trails" && !user.actorID) continue;
                const listed = await admin.get(`/api/collections/${collection}/records`, { params: { filter, perPage: 200 } });
                if (!listed.ok()) { failures.push(`list fixture ${collection}`); continue; }
                const data = await listed.json();
                expect(data.totalPages).toBeLessThanOrEqual(1);
                for (const record of data.items) {
                    const removed = await admin.delete(`/api/collections/${collection}/records/${record.id}`);
                    if (![204, 404].includes(removed.status())) failures.push(`delete fixture ${collection}`);
                }
            }
            const removed = await admin.delete(`/api/collections/users/records/${user.id}`);
            if (![204, 404].includes(removed.status())) failures.push("delete fixture user");
        } finally { await user.native.dispose(); }
    }
    await admin.dispose();
    expect(failures, "Clean only UUID identities and records created by this fixture").toEqual([]);
}

export async function fixtureLogin(page: Page, user: OperationsFixtureUser, language: "zh" | "en" = "zh") {
    // Stop the previous account's requests before they can refresh its cookie.
    await page.goto("about:blank");
    await page.context().clearCookies({ name: "pb_auth" });
    await page.goto("/login");
    await expect(page.locator(".login-panel")).toHaveJSProperty("noValidate", true);
    await page.locator('input[name="username"]').fill(user.username);
    await page.locator('input[name="password"]').fill(user.password);
    const response = page.waitForResponse("**/api/v1/auth/login");
    await page.getByRole("button", { name: language === "zh" ? "登录" : "Login", exact: true }).click();
    expect((await response).status()).toBe(200);
    await expect(page).toHaveURL(new URL("/", fixtureBaseURL).href);
    // Login reloads the document. The layout sets this attribute when the
    // server-rendered menu buttons have their client-side handlers attached.
    if (language === "zh") await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
}
