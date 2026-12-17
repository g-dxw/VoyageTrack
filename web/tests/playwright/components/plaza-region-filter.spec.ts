import { expect, test } from '../fixtures';
import { componentDevModes } from './build-modes';
import { buildTrailModalFixture, mountTrailModalFixture } from './trail-modal-fixture';

for (const dev of componentDevModes) {
    test(`plaza permits partial start areas and clears stale children (${dev ? 'development' : 'production'})`, async ({ page }) => {
        const bundle = await buildTrailModalFixture(dev, `
            <script>
                import Region from '#lib/components/publishing/plaza_region_filter.svelte';
                const regions = [
                    { province: '四川省', city: '雅安市', district: '汉源县' },
                    { province: '四川省', city: '成都市', district: '青羊区' },
                    { province: '重庆市', city: '重庆市', district: '渝中区' },
                ];
                const selected = { province: '', city: '', district: '' };
            </script>
            <form><Region {regions} {selected} /></form>
        `);
        await mountTrailModalFixture(page, bundle);
        const province = page.locator('select[name=province]');
        const city = page.locator('select[name=city]');
        const district = page.locator('select[name=district]');
        const values = () => page.evaluate(() =>
            Object.fromEntries([...new FormData(document.forms[0]).entries()].filter(([, value]) => value)));

        await province.selectOption('四川省');
        expect(await values()).toEqual({ province: '四川省' });
        await expect(district).toBeDisabled();
        await province.selectOption('');
        await city.selectOption('雅安市');
        expect(await values()).toEqual({ province: '四川省', city: '雅安市' });
        await district.selectOption('汉源县');
        await city.selectOption('成都市');
        await expect(district).toHaveValue('');
        await district.selectOption('青羊区');
        await province.selectOption('重庆市');
        await expect(city).toHaveCount(0);
        expect(await values()).toEqual({ province: '重庆市' });
        await district.selectOption('渝中区');
        expect(await values()).toEqual({ province: '重庆市', district: '渝中区' });
    });
}
