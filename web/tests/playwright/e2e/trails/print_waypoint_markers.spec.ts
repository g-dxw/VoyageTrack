import { fixtureAdministrator, fixtureBaseURL } from '../../components/operations-fixture';
import { expect, test } from '../../fixtures';

test('shows numbered waypoints in the viewer and keeps print markers off the profile', async ({ page, context }) => {
    // Keep the real vector map and pins, but serve empty tiles without an external network dependency.
    await context.route('https://tiles.openfreemap.org/planet', route => route.fulfill({ json: {
        tilejson: '3.0.0', tiles: [`${fixtureBaseURL}/test-tiles/{z}/{x}/{y}.pbf`], maxzoom: 14,
    } }));
    await context.route('**/test-tiles/**', route => route.fulfill({ contentType: 'application/vnd.mapbox-vector-tile', body: Buffer.alloc(0) }));
    await context.route('**/styles/ofm.json', route => route.fulfill({ json: {
        version: 8,
        sources: {},
        glyphs: `${new URL(route.request().url()).origin}/test-glyphs/{fontstack}/{range}.pbf`,
        layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#dae5df' } }],
    } }));
    await context.route('**/test-glyphs/**', route => route.fulfill({ body: '' }));
    await context.route('https://api.dicebear.com/**', route => route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>',
    }));

    const profile = await page.request.get('/api/v1/profile/@Test');
    expect(profile.ok(), await profile.text()).toBeTruthy();
    const { actor } = await profile.json();
    const track = [500, 540, 620, 580, 530].map((elevation, i) =>
        `<trkpt lat="${47 + i * 0.002}" lon="${11 + i * 0.003}"><ele>${elevation}</ele></trkpt>`
    ).join('');
    const admin = await fixtureAdministrator();
    const created = await admin.post('/api/collections/trails/records', { multipart: {
        author: actor.id,
        name: 'Print waypoint fixture', public: 'true',
        lat: '47',
        lon: '11',
        gpx: { name: 'track.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(
            `<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${track}</trkseg></trk></gpx>`
        ) },
    } });
    expect(created.ok(), await created.text()).toBeTruthy();
    const { id } = await created.json();

    try {
        const name = 'Fixture viewpoint';
        const waypoint = await admin.post('/api/collections/waypoints/records', { data: {
            author: actor.id, trail: id, name, lat: 47.004, lon: 11.006, icon: 'binoculars',
        } });
        expect(waypoint.ok(), await waypoint.text()).toBeTruthy();
        const { id: waypointId } = await waypoint.json();
        const mapMarker = `.maplibregl-marker[id="${waypointId}"]`;
        const trailPath = `/map/trail/@Test/${id}`;

        await page.goto(trailPath);
        const viewer = page.getByTestId('detail-map');
        await expect(viewer.getByRole('slider')).toBeVisible();
        await viewer.getByRole('button', { name: `1 · ${name}`, exact: true }).click();
        await expect(page.getByTestId('stop-list').locator('[aria-pressed=true]')).toContainText(name);

        await page.goto(`${trailPath}/print`);
        await expect(page.locator('#elevation-profile-chart')).toBeVisible();
        await expect(page.locator(`#paper ${mapMarker}`)).toBeVisible();
        // The ruler appears when the loaded trail is fitted, after profile data is set.
        await expect(page.locator('#ruler text').first()).toBeVisible();
        await expect(page.locator('#elevation-profile .wp-marker')).toHaveCount(0);
    } finally {
        const deleted = await admin.delete(`/api/collections/trails/records/${id}`);
        expect.soft(deleted.ok(), await deleted.text()).toBeTruthy();
        await admin.dispose();
    }
});
