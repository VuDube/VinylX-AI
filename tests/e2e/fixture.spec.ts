import { expect, test } from '@playwright/test';

test.describe('Demo barcode no-match and Turnstile guard', () => {
  test('demo barcode 5060162575605 triggers C16 graceful no-match without fake listings', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Scan barcode or sleeve' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await page.getByRole('button', { name: 'Demo barcode (5060162575605)' }).click();
    await page.waitForURL(/\/search/);

    await expect(
      page.getByRole('heading', { name: 'No vinyl copies found right now' }),
    ).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole('button', { name: 'Save Restock Alert' })).toBeVisible();
  });

  test('Turnstile verification failure shows user-friendly busy copy toast', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      window.__vinylxTurnstileToken = 'force-fail';
    });

    await page.getByPlaceholder(/Search album, artist/i).fill('Miles Davis Kind of Blue');
    await page.getByRole('button', { name: 'Search' }).click();

    await expect(page.getByText('Busy right now — try again in a few seconds.')).toBeVisible({
      timeout: 8000,
    });
  });
});
