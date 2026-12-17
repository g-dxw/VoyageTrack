import { componentDevModes } from './build-modes';
import { expect, test } from '../fixtures';
import { fileURLToPath } from 'node:url';
import { buildTrailModalFixture, mountTrailModalFixture } from './trail-modal-fixture';

// Keep both real pages and MetaTags; replace unrelated map/panel presentation.
const sourceStubs = {
    [fileURLToPath(new URL('../../../src/lib/components/publishing/readonly_map.svelte', import.meta.url))]: `
        <script>
            let { trails = [] } = $props();
            let clicks = $state(0);
        </script>
        <button data-testid="map-control" onclick={() => clicks++}>Map {trails[0]?.name}: {clicks}</button>
    `,
};

for (const dev of componentDevModes) {
    for (const route of ['trail/view', 'map/trail']) {
        test.describe(`${route} metadata in ${dev ? 'development' : 'production'}`, () => {
            let bundle: string;
            test.beforeAll(async () => {
                bundle = await buildTrailModalFixture(dev, `
                    <script>
                        import Page from ${JSON.stringify(fileURLToPath(new URL(`../../../src/routes/${route}/[handle]/[id]/+page.svelte`, import.meta.url)))};
                        import { page } from '$app/state';
                        page.params = { handle: '@fixture', id: 'testtrail000001' };
                        const tags = Object.freeze([
                            Object.freeze({ id: 'firsttag0000001', name: 'Berg Tour' }),
                            Object.freeze({ id: 'secondtag000001', name: 'See Ufer' }),
                            Object.freeze({ id: 'thirdtag0000001', name: 'Berg Tour' }),
                            Object.freeze({ id: 'fourthtag000001', name: '<b>&amp;</b>' }),
                        ]);
                        let data = $state({ trail: {
                            id: 'testtrail000001', name: 'Trail', public: true, photos: [], expand: { tags },
                            description: '<p>Read-only legacy article.</p>', distance: 4200,
                            duration: 3600, elevation_gain: 240, elevation_loss: 240,
                        } });
                        window.inspectSourceTags = () => tags;
                        window.removeTagExpansion = () => { data.trail.expand = {}; };
                        window.setEmptyTags = () => { data.trail.expand = { tags: [] }; };
                    </script>
                    <Page {data} />
                `, sourceStubs);
            });

            test('deduplicates article names without dropping tag IDs or breaking interaction', async ({ page }) => {
                const errors: string[] = [];
                page.on('pageerror', error => errors.push(error.message));
                try {
                    await mountTrailModalFixture(page, bundle);
                } catch (error) {
                    if (errors.length) throw new Error(errors.join('\n'));
                    throw error;
                }
                const meta = page.locator('meta[property="article:tag"]');
                await expect(meta).toHaveCount(3);
                expect(await meta.evaluateAll(nodes => nodes.map(node => node.getAttribute('content')))).toEqual([
                    'Berg Tour', 'See Ufer', '<b>&amp;</b>',
                ]);
                await page.getByTestId('map-control').click();
                await expect(page.getByTestId('map-control')).toHaveText('Map Trail: 1');
                const destination = new URL('/map/trail/@fixture/testtrail000001', page.url()).href;
                await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', destination);
                await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', destination);
                await expect(page.getByTestId('trail-detail')).toHaveCount(1);
                await expect(page.locator('a[href^="/map/trail/"], a[href^="/trail/view/"]')).toHaveCount(0);
                await expect(page.locator('a[href^="/trail/edit/"], button[name="delete"]')).toHaveCount(0);
                expect(await page.evaluate(() => (window as any).inspectSourceTags())).toEqual([
                    { id: 'firsttag0000001', name: 'Berg Tour' },
                    { id: 'secondtag000001', name: 'See Ufer' },
                    { id: 'thirdtag0000001', name: 'Berg Tour' },
                    { id: 'fourthtag000001', name: '<b>&amp;</b>' },
                ]);
                await page.evaluate(() => (window as any).removeTagExpansion());
                await expect(meta).toHaveCount(0);
                await page.evaluate(() => (window as any).setEmptyTags());
                await expect(meta).toHaveCount(0);
                expect(errors).toEqual([]);
            });
        });
    }
}
