import { expect, test } from '../../fixtures';
import { IndexPage } from '../../pages/index_page';

test('index page does not show error', async ({ page }) => {
	const indexPage = new IndexPage(page);
	await indexPage.goto()
	await indexPage.hasNoError()
});

test('location search works', async ({ page }) => {
	// Exercise the real search UI and Meilisearch while isolating the external
	// geocoder. A public provider timeout must not make navigation nondeterministic.
	await page.route('**/api/v1/geocoding/search?*', async route => {
		expect(new URL(route.request().url()).searchParams.get('q')).toBe('Munich');
		await route.fulfill({ json: { type: 'FeatureCollection', features: [{
			type: 'Feature', geometry: { type: 'Point', coordinates: [11.575, 48.137] },
			properties: { name: 'Munich', display_name: 'Munich, Bavaria, Germany', category: 'place', type: 'city', address: { city: 'Munich', state: 'Bavaria', country: 'Germany', country_code: 'de' } },
		}] } });
	});
	const indexPage = new IndexPage(page);
	await indexPage.goto()
	await indexPage.search()
});
