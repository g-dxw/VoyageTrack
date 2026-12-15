import { expect, test } from '../../fixtures';

// The old editor and direct imports must not publish a trail as an ordinary
// account, including on a server with no published routes yet.
test('a reader cannot publish through direct file, URL or form imports', async ({ request }) => {
    const gpx = { name: 'route.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(
        '<gpx version="1.1"><trk><trkseg><trkpt lat="30" lon="107"/><trkpt lat="31" lon="108"/></trkseg></trk></gpx>',
    ) };
    for (const path of ['trail/upload', 'trail/form']) {
        const response = await request.put(`/api/v1/${path}`, {
            multipart: { gpx, public: 'true', name: 'Direct upload', difficulty: 'easy' },
        });
        expect(response.status()).toBe(403);
        expect((await response.json()).message).toBe('operations_legacy_write_disabled');
    }
    const imported = await request.put('/api/v1/trail/import', { data: { url: 'https://example.invalid/route.gpx' } });
    expect(imported.status()).toBe(403);
    expect((await imported.json()).message).toBe('operations_legacy_write_disabled');
});

test('the editor and mutation URLs enforce the same role as the workspace', async ({ page, request }) => {
    await page.goto('/trails');
    await expect(page.locator('a[href^="/trail/edit"],a[href^="/operations"],a[href^="/admin/reviews"]')).toHaveCount(0);
    for (const path of ['/trail/edit/new', '/trail/edit/abcdefghijklmno', '/operations/new', '/admin/reviews']) {
        const denied = await request.get(path, { maxRedirects: 0 });
        expect(denied.status(), path).toBe(403);
    }
    for (const [method, path] of [
        ['POST', 'trail/form/abcdefghijklmno'], ['DELETE', 'trail/abcdefghijklmno'],
        ['PUT', 'waypoint'], ['POST', 'trail-merge'], ['PUT', 'comment'],
    ]) {
        const denied = await request.fetch(`/api/v1/${path}`, { method, data: { public: true } });
        expect(denied.status(), path).toBe(403);
        expect((await denied.json()).message).toBe('operations_legacy_write_disabled');
    }
});
