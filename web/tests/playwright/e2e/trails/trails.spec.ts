import { randomUUID } from 'node:crypto';
import { expect, test } from '../../fixtures';
import { fixtureAdministrator } from '../../components/operations-fixture';

// These are historical records. The companion operations acceptance covers
// publishing fresh ones, including the review gate, cover and article map.
test.use({ browserErrorAllowlist: [{
    source: 'console.error', message: /Failed to load resource: .*404/,
    url: /\/api\/v1\/operations\/published\/[a-z0-9]{15}$/,
    issue: 'https://github.com/g-dxw/VoyageTrack/pull/57',
}] });

test('the plaza paginates public routes, preserves filters and never fetches a full article for each card', async ({ page }) => {
    const admin = await fixtureAdministrator();
    const seed = randomUUID().slice(0, 8);
    const created: string[] = [];
    try {
        const profile = await page.request.get('/api/v1/profile/@Test');
        expect(profile.status()).toBe(200);
        const { actor } = await profile.json();
        for (let i = 0; i < 15; i++) {
            const response = await admin.post('/api/collections/trails/records', { data: {
                author: actor.id, public: i !== 0, name: `${seed} Route ${String(i).padStart(2, '0')}`,
                difficulty: i === 14 ? 'difficult' : 'easy', distance: i === 14 ? 25000 : 4000,
            } });
            expect(response.ok()).toBeTruthy();
            created.push((await response.json()).id);
        }
        const downloads: string[] = [];
        page.on('request', req => {
            if (req.url().includes('/operations/published/')) downloads.push(req.url());
        });
        await page.goto('/trails?tl_lat=48&br_lon=9');
        await expect(page.locator('#nav-bar-links [aria-current="page"]')).toHaveAttribute('href', '/trails');
        const form = page.getByRole('search', { name: 'Filter public trails' });
        await form.getByRole('searchbox').fill(seed);
        await form.getByRole('button', { name: 'Search' }).click();
        await expect(page.getByText('14 public routes', { exact: true })).toBeVisible();
        await form.getByRole('combobox', { name: 'Sort' }).selectOption('name');
        await page.waitForURL(url => url.searchParams.get('sort') === 'name');
        await form.getByRole('button', { name: 'Filters', exact: true }).click();
        const filters = page.getByRole('dialog', { name: 'Filter public trails' });
        await filters.locator('[name=difficulty]').selectOption('easy');
        await filters.locator('[name=distance]').selectOption('short');
        await filters.getByRole('button', { name: 'Apply filters' }).click();
        await expect(filters).toBeHidden();
        const cards = page.getByTestId('public-trail-card');
        await expect(cards).toHaveCount(12);
        await expect(cards.first()).toContainText(`${seed} Route 01`);
        await expect(cards.first()).toHaveAttribute('href', `/map/trail/@${actor.preferred_username}/${created[1]}`);
        await expect(page.getByText('13 public routes', { exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Next page', exact: true }).click();
        await expect(cards).toHaveCount(1);
        await expect(cards).toContainText(`${seed} Route 13`);
        await page.reload();
        await expect(form.getByRole('searchbox')).toHaveValue(seed);
        await expect(form.getByRole('combobox', { name: 'Sort' })).toHaveValue('name');
        await expect(form.getByRole('button', { name: 'Filters · 2' })).toBeVisible();
        await expect(cards).toHaveCount(1);
        await page.goBack();
        await expect(cards).toHaveCount(12);
        expect(downloads).toEqual([]);
        await page.setViewportSize({ width: 390, height: 844 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const [article] = await Promise.all([
            page.waitForResponse(r => r.url().endsWith(`/operations/published/${created[1]}`)),
            cards.first().click(),
        ]);
        expect(article.status()).toBe(404);
        expect((await article.json()).message).toBe('operations_not_found');
        await expect(page.getByRole('heading', { level: 1, name: `${seed} Route 01`, exact: true })).toBeVisible();
        await expect(page.locator('a[href^="/trail/edit"]')).toHaveCount(0);
    } finally {
        for (const id of created) expect.soft((await admin.delete(`/api/collections/trails/records/${id}`)).ok()).toBe(true);
        await admin.dispose();
    }
});
