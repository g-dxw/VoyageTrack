import { fileURLToPath } from 'node:url';
import { expect, test } from '../fixtures';
import { buildTrailModalFixture, mountTrailModalFixture } from './trail-modal-fixture';

// No tile service or publication backend required. fitBounds / resize synchronously
// notify the marker layer, as the real map does when entering and exiting full view.
const source = (path: string) => fileURLToPath(new URL(`../../../src/lib/components/${path}`, import.meta.url));
test('trail viewer shares the route, pins and interactive profile across layouts', async ({ page }) => {
    const bundle = await buildTrailModalFixture(false, `
        <script>
            import Detail from '#lib/components/trail/detail/trail_detail.svelte';
            const name = 'Island walk';
            const trail = { id: 'fixturetrail001', name, public: true, photos: [], distance: 1000,
                expand: { gpx_data: '<gpx><trk><trkseg><trkpt lat="0" lon="0"><ele>12</ele></trkpt><trkpt lat="0" lon="0.01"><ele>45</ele></trkpt></trkseg></trk></gpx>',
                    waypoints_via_trail: [{ name: 'Jetty', lat: 0, lon: .008 }, { name: 'Beach', lat: 0, lon: .002 }] } };
        </script>
        <div style="display:flex;flex-direction:column;height:100dvh">
            <Detail {trail} {name} publication={null} tags={[]} url="/map/trail/@fixture/fixturetrail001" />
        </div>
        <style>:global(*){ margin:0; box-sizing:border-box }</style>
    `, {
        [source('trail/map_with_elevation_maplibre.svelte')]: `
            <script>
                import { onMount } from 'svelte';
                let { presentation, onmapcreated, showTerrain, showSandboxControl, showElevation, showFullscreen,
                    sandboxMode = $bindable(false) } = $props();
                const handlers = new Map();
                const move = () => handlers.get('move')?.();
                const map = {
                    on(event, fn) { handlers.set(event, fn); return { unsubscribe: () => handlers.delete(event) }; },
                    off(event) { handlers.delete(event); },
                    getCenter: () => ({ lng: 0 }), getZoom: () => 17,
                    project: ([lng]) => ({ x: 80 + lng * 20000, y: 160 }),
                    getBounds: () => ({ contains: () => true }), easeTo: move,
                    getContainer: () => document.body, resize: move, fitBounds: move,
                    isStyleLoaded: () => true, setGlobalStateProperty() {}, areTilesLoaded: () => true,
                };
                export function selectMapView() { sandboxMode = false; }
                onMount(() => {
                    onmapcreated(map);
                    queueMicrotask(() => handlers.get('sourcedata')?.({ source: {type: 'vector'}, tile: {state: 'loaded'} }));
                });
            </script>
            {#if presentation && showTerrain && showSandboxControl && !showFullscreen && !showElevation}
                <button data-testid="map-mode" onclick={() => sandboxMode = !sandboxMode}>
                    {presentation.base?.name} · {presentation.data.features[0].geometry.coordinates[0].length}
                </button>
            {/if}
        `,
    });
    await page.setViewportSize({ width: 1280, height: 820 });
    const writes = await mountTrailModalFixture(page, bundle);
    const map = page.getByTestId('detail-map');
    const frame = map.locator('.map-frame');
    const profile = map.locator('.profile');
    await expect(frame.getByTestId('readonly-map-frame')).toHaveAttribute('data-map-state', 'ready');
    await expect(map.locator('.stop-pin')).toHaveCount(2);
    await expect(map.locator('.endpoint')).toHaveCount(2);
    await expect(page.getByTestId('map-mode')).toHaveText('TraceBloom · 2');
    await expect(page.locator('a[href^="/map/trail/"]')).toHaveCount(0);
    await expect(page.getByTestId('detail-stats')).toHaveCount(1);
    const bounds = await frame.boundingBox();
    expect((await profile.boundingBox())!.y).toBeCloseTo(bounds!.y + bounds!.height, 0);
    const slider = map.getByRole('slider');
    await slider.press('End');
    await expect(profile.locator('strong')).toHaveText('1.00 KM · 45 M');
    await expect(map.locator('.cursor-dot')).toBeVisible();
    await map.getByRole('button', { name: '1 · Beach' }).click();
    await expect(page.getByTestId('stop-list').locator('[aria-pressed=true]')).toContainText('Beach');
    await page.getByTestId('map-mode').click();
    await expect(map.locator('.stop-pin')).toHaveCount(0);
    await page.getByTestId('stop-list').getByRole('button', { name: /Jetty/ }).click();
    await expect(map.locator('.stop-popover')).toContainText('Jetty');
    await map.getByRole('button', { name: 'map-enter-fullscreen' }).click();
    await expect(map).toHaveCSS('position', 'fixed');
    await page.keyboard.press('Escape');
    await expect(map).toHaveCSS('position', 'relative');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(map).toHaveCSS('width', '390px');
    await expect.poll(() => page.evaluate(() => {
        const chart = document.querySelector('.profile')!.getBoundingClientRect();
        return document.querySelector('aside')!.getBoundingClientRect().top - chart.bottom;
    })).toBeCloseTo(0, 0);
    expect(writes).toEqual([]);
});
