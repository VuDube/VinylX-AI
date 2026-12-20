import { expect, test } from '@playwright/test';
import { mockIdentifyAndSearch } from './helpers';

test.describe('Search, landed breakdown, forwarders, filters, crate save, and release sheet', () => {
  test('renders sorted listings, opens Receipt & Forwarder modals, saves crate across reloads, and views Release Sheet', async ({
    page,
  }) => {
    await mockIdentifyAndSearch(page);

    await page.goto('/');
    await page.getByPlaceholder(/Search album, artist/i).fill('Miles Davis - Kind of Blue');
    await page.getByRole('button', { name: 'Search' }).click();

    await page.waitForURL(/\/search/);
    await expect(page.getByRole('heading', { name: 'Kind of Blue', exact: true })).toBeVisible();

    // Verify all 3 cards rendered
    const cards = page.locator('article');
    await expect(cards).toHaveCount(3);
    // Lowest total first -> Local SA Seller (Mr Vinyl R910.00)
    await expect(cards.first()).toContainText('Mr Vinyl');

    // Open Landed Cost Breakdown on US direct listing (Turntable Lab)
    const usCard = page.locator('article', { hasText: 'Turntable Lab' });
    await usCard.getByRole('button', { name: 'View Breakdown' }).click();
    await expect(page.getByRole('heading', { name: 'Listing Details' })).toBeVisible();
    await expect(
      page.getByRole('dialog').getByText(/All import tax and shipping figures are estimates/),
    ).toBeVisible();

    // Switch to Forwarder Hub comparison
    await page.getByRole('button', { name: 'Compare Forwarder Hubs' }).click();
    await expect(page.getByRole('heading', { name: 'Parcel Forwarder Comparison' })).toBeVisible();
    await page.getByRole('button', { name: /Single LP/ }).click();
    await expect(page.getByText('0.5 kg')).toBeVisible();
    await page.getByRole('button', { name: /US Hub/ }).click();
    await expect(page.getByText('Total via United States')).toBeVisible();
    await page.keyboard.press('Escape');

    // Expand hidden CD / non-vinyl accordion
    await page.getByRole('button', { name: /Show 1 hidden CD/ }).click();
    await expect(page.getByText(/Remastered CD/)).toBeVisible();

    // Filter Mint Only via desktop Filters popover -> only Juno Records (M) matches
    await page.getByRole('button', { name: /^Filters/ }).click();
    await page.getByLabel('Filter by condition').selectOption('M');
    await expect(page.locator('article')).toHaveCount(1);
    await expect(page.locator('article').first()).toContainText('Juno Records');
    await page.getByLabel('Filter by condition').selectOption('ANY');
    await page.keyboard.press('Escape');

    // Save to crate -> persists in Dexie across navigation & reload
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved to your crate on this device.')).toBeVisible();

    // Open Release Sheet -> 3-column comparison
    await page.getByRole('link', { name: 'Release Sheet' }).click();
    await page.waitForURL(/\/record\//);
    await expect(page.getByText('Direct vs Forwarder vs Local Comparison')).toBeVisible();
    await expect(page.getByText('Seller Offers')).toBeVisible();

    // Navigate to Saved Crate and verify persistence after reload
    await page.goto('/saved');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Kind of Blue' })).toBeVisible();
  });
});
