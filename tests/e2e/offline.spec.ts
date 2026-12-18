import { expect, test } from '@playwright/test';

test.describe('Offline mode and Dexie crate survival', () => {
  test('displays offline banner and lets user browse Saved and Settings cleanly offline', async ({
    context,
    page,
  }) => {
    await page.goto('/saved');
    await page.waitForLoadState('networkidle');

    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));

    await expect(
      page.getByText(
        'Offline preview — browsing saved crates. Reconnect to check live store prices.',
      ),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Delivery Settings' }).first().click();
    await expect(page.getByRole('heading', { name: 'Delivery & Pricing Settings' })).toBeVisible();

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
  });
});
