import { expect, test, type Page } from '../../fixtures';

// Use the shipped map, search handlers and MapLibre worker. Only the outside
// basemap is synthetic; a missing API response must not look like zero hits.
test.beforeEach(async ({ page }) => {
    await page.route('**/styles/ofm.json', route => route.fulfill({ json: {
        version: 8, sources: {}, layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#dae5df' } },
        ],
    } }));
});

const results = (page: Page) => page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/search/trails');
const clusters = (page: Page, above = -1) => page.waitForResponse(r =>
    new URL(r.url()).pathname === '/api/v1/search/trails/cluster' && r.request().postDataJSON().zoom > above);

for (const width of [390, 1280]) {
    test(`public map at ${width}px limits cards and clusters to public routes and the visible area`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        const [cards, markers] = await Promise.all([results(page), clusters(page), page.goto('/map')]);
        expect(cards.status()).toBe(200);
        expect(markers.status()).toBe(200);
        const request = cards.request().postDataJSON().options;
        const area = markers.request().postDataJSON();
        for (const filter of [request.filter, area.filterText]) {
            expect(filter).toContain('public = TRUE');
            expect(filter).not.toContain('public = FALSE');
        }
        expect(request.filter).toContain('max_lat >=');
        expect(area.northEast.lat).toBeGreaterThan(area.southWest.lat);
        const map = page.locator('#trail-map canvas.maplibregl-canvas');
        await expect(map).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Public trail map' })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const toggle = page.getByRole('button', { name: 'Toggle map', exact: true });
        if (width < 768) {
            await toggle.click();
            await expect(map).toBeHidden();
            await expect(page.locator('#trail-list h3')).toHaveText('No results found');
            await toggle.click();
            await expect(map).toBeVisible();
        } else {
            await expect(toggle).toBeHidden();
            await expect(page.locator('#nav-bar-links a[aria-current="page"]')).toHaveAttribute('href', '/map');
            const [sorted] = await Promise.all([results(page), page.locator('#sort-order-btn').click()]);
            expect(sorted.request().postDataJSON().options.sort).not.toEqual(request.sort);
        }
        const [zoom] = await Promise.all([clusters(page, area.zoom), page.getByRole('button', { name: 'Zoom in', exact: true }).click()]);
        expect(zoom.request().postDataJSON().zoom).toBeGreaterThan(area.zoom);
        await page.locator('#trail-list a[href="/trails"]').click();
        await expect(page).toHaveURL(/\/trails$/);
        await expect(page.getByRole('heading', { name: 'Trail plaza' })).toBeVisible();
    });
}

test.describe('simulated search outage', () => {
    test.use({ browserErrorAllowlist: [{
        source: 'console.error', message: /Failed to load resource: .*503/,
        url: /\/api\/v1\/search\/trails$/, issue: 'https://github.com/g-dxw/VoyageTrack/pull/57',
    }] });
    test('an unavailable area search offers a retry and keeps the map usable', async ({ page }) => {
        await page.route('**/api/v1/search/trails', route => route.fulfill({ status: 503, json: { message: 'Unavailable' } }), { times: 1 });
        await page.goto('/map');
        const alert = page.locator('#trail-list [role="alert"]');
        await expect(alert).toBeVisible();
        await expect(page.locator('#trail-list h3')).toHaveCount(0);
        const [response] = await Promise.all([results(page), alert.getByRole('button').click()]);
        expect(response.status()).toBe(200);
        await expect(alert).toHaveCount(0);
        await expect(page.locator('#trail-list h3')).toHaveText('No results found');
        await expect(page.getByRole('region', { name: 'Map', exact: true })).toBeVisible();
    });
});
