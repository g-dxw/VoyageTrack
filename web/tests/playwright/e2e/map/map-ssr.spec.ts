import { expect, test } from '@playwright/test';

test.use({ javaScriptEnabled: false });

test('the public map renders navigation, search and sort before hydration', async ({ page }) => {
    for (const width of [390, 1280]) await test.step(`${width}px`, async () => {
        await page.setViewportSize({ width, height: 844 });
        const response = await page.goto('/map');
        expect(response?.status()).toBe(200);
        const toolbar = page.locator('#trail-list');
        await expect(toolbar.getByRole('heading', { name: 'Public trail map' })).toBeVisible();
        await expect(toolbar.locator('input[name="q"]')).toBeVisible();
        await expect(toolbar.getByRole('button', { name: 'Change sort order' })).toBeVisible();
        await expect(toolbar.getByRole('button', { name: 'Open filter' })).toBeVisible();
        await expect(toolbar.locator('a[href="/trails"]')).toBeVisible();
        const toggle = toolbar.locator('button[aria-label="Toggle map"]');
        if (width < 768) await expect(toggle).toBeVisible();
        else await expect(toggle).toBeHidden();
    });
});
