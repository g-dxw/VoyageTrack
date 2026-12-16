import { expect, test } from "../fixtures";

const baseURL = process.env.WANDERER_TEST_BASE_URL ?? "http://localhost:3000";

test("homepage uses orange actions in both themes and shares platform chrome with the public plaza", async ({ page, context }) => {
    await context.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    const shell = page.locator(".homepage-shell");
    await expect(shell).toBeVisible();
    const action = page.getByRole("link", { name: "探索公开轨迹", exact: true });
    const colors = () => action.evaluate(element => {
        const channels = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number).slice(0, 3);
        const ownStyle = getComputedStyle(element);
        const parentStyle = getComputedStyle(element.closest(".homepage-shell")!);
        const headerStyle = getComputedStyle(document.querySelector("[data-app-header]")!);
        const inputStyle = getComputedStyle(document.querySelector('input[name="q"]')!);
        const loginStyle = getComputedStyle(document.querySelector('[data-app-header] a[href="/login"]')!);
        return {
            action: channels(ownStyle.backgroundColor), label: channels(ownStyle.color),
            background: channels(parentStyle.backgroundColor), content: channels(parentStyle.color),
            header: channels(headerStyle.backgroundColor), input: channels(inputStyle.backgroundColor),
            login: channels(loginStyle.backgroundColor), loginLabel: channels(loginStyle.color),
        };
    });
    await expect.poll(colors).toEqual({ action: [244, 91, 31], label: [255, 255, 255], background: [255, 255, 255], content: [32, 37, 43], header: [255, 255, 255], input: [249, 248, 247], login: [244, 91, 31], loginLabel: [255, 255, 255] });
    expect(await page.locator(".hero h1").evaluate(element => getComputedStyle(element).fontSize)).toBe("48px");
    const eyebrowContrast = await page.locator(".home-eyebrow").evaluate(element => {
        const channels = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
        const foreground = channels(getComputedStyle(element).color);
        const background = channels(getComputedStyle(element.closest(".homepage-shell")!).backgroundColor);
        const alpha = foreground[3] ?? 1;
        const luminance = (color: number[]) => color.slice(0, 3).map(channel => {
            const value = channel / 255;
            return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
        const blended = foreground.slice(0, 3).map((channel, index) => channel * alpha + background[index] * (1 - alpha));
        const values = [luminance(blended), luminance(background)].sort((a, b) => b - a);
        return (values[0] + .05) / (values[1] + .05);
    });
    expect(eyebrowContrast, "Small homepage text keeps readable contrast").toBeGreaterThanOrEqual(4.5);

    await expect(page.locator("footer.platform-footer")).toHaveCount(1);
    await expect(page.locator('footer a[href="https://github.com/g-dxw/VoyageTrack"]')).toBeVisible();
    await page.getByRole("button", { name: "切换主题", exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect.poll(colors).toEqual({ action: [255, 124, 70], label: [255, 255, 255], background: [28, 29, 31], content: [245, 244, 242], header: [28, 29, 31], input: [38, 39, 42], login: [255, 124, 70], loginLabel: [255, 255, 255] });
    await page.locator(".hero h1").evaluate(element => {
        window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 20);
    });
    expect(await page.locator(".hero h1").evaluate(element => {
        const bounds = element.getBoundingClientRect();
        return Boolean(document.elementFromPoint(bounds.left + 20, bounds.top + 15)?.closest("[data-app-header]"));
    }), "The sticky navigation remains above hero text while scrolling").toBe(true);
    await page.locator('#nav-bar-links a[href="/trails"]').click();
    await expect(page).toHaveURL(new URL("/trails", baseURL).href);
    await expect(page.locator(".homepage-shell")).toHaveCount(1);
    await expect(page.locator(".hero, [data-testid=home-floating-island]")).toHaveCount(0);
    await expect(page.locator("[data-app-header].home-nav")).toHaveCount(1);
    await expect(page.locator("footer.platform-footer")).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "轨迹广场", level: 1 })).toBeVisible();
    await expect(page.locator('a[href="/operations/new"], a[href="/trail/edit/new"]')).toHaveCount(0);
});

for (const width of [1280, 390]) {
    test(`plaza at ${width}px applies filters without losing the search or sort`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 844 });
        await context.addCookies([{ name: "wanderer_locale", value: "zh", url: baseURL }]);
        await page.goto("/trails?sort=distance");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
        const search = page.getByRole("searchbox", { name: "路线名称", exact: true });
        await search.fill("雪山");
        await page.getByRole("button", { name: "筛选", exact: true }).click();
        const sheet = page.getByRole("dialog", { name: "筛选公开轨迹" });
        await sheet.locator('[name="distance"]').selectOption("medium");
        await sheet.locator('[name="difficulty"]').selectOption("easy");
        await sheet.getByRole("button", { name: "应用筛选", exact: true }).click();
        await expect(page).toHaveURL(url => url.searchParams.get("q") === "雪山" && url.searchParams.get("distance") === "medium" && url.searchParams.get("difficulty") === "easy" && url.searchParams.get("sort") === "distance");
        await expect(sheet).not.toBeVisible();
        await page.locator('select[name="sort"]').selectOption("name");
        await expect(page).toHaveURL(url => url.searchParams.get("sort") === "name" && url.searchParams.get("difficulty") === "easy");
        await expect(search).toHaveValue("雪山");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.locator('main a[href="/trails"]').click();
        await expect(page).toHaveURL(new URL("/trails", baseURL).href);
        await expect(search).toHaveValue("");
    });
}
