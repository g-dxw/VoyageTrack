import { expect, test } from '../../fixtures';

// Callback failures must never hand a code or an untrusted URL to another app.
for (const [scenario, query, reason] of [
    ['forged app state', 'code=abc&state=wanderer-app.e30.AAAA', 'This login could not be verified'],
    ['old app marker', 'code=abc&state=abc123.wanderer-app', 'This login attempt has expired'],
    ['script URI', 'error=x&error_uri=javascript:alert(1)', 'The login callback is incomplete or invalid'],
    ['external help URI', 'error=x&error_uri=https://idp.example/help', 'The login callback is incomplete or invalid'],
]) {
    test(`${scenario} offers only the local login page`, async ({ page }) => {
        await page.goto(`/login/redirect?${query}`);
        await expect(page.locator('main [role="alert"]')).toContainText(reason);
        await expect(page.locator('main a')).toHaveCount(1);
        await expect(page.locator('main a')).toHaveAttribute('href', '/login');
        await expect(page).toHaveURL(/\/login\/redirect$/);
    });
}
