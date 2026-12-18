import { expect, test } from '@playwright/test';
import { mockIdentifyAndSearch } from './helpers';

test.describe('ReceiptSheet, tax setting parity, empty search validation, and SARS disclaimer', () => {
  test('shows validation message on empty search submit and keeps Card and ReceiptSheet totals identical across tax toggles', async ({
    page,
  }) => {
    await mockIdentifyAndSearch(page);

    await page.goto('/');

    // Empty submit must show inline validation hint instead of silently doing nothing
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Enter an album, artist, label, or catalog number to search.',
    );
    await expect(page).toHaveURL(/\/$/);

    // Execute search and verify SARS disclaimer appears in Footer
    await page.getByPlaceholder(/Search album, artist/i).fill('Miles Davis - Kind of Blue');
    await page.getByRole('button', { name: 'Search' }).click();
    await page.waitForURL(/\/search/);

    await expect(
      page.locator('footer').getByText(/All import tax and shipping figures are estimates/),
    ).toBeVisible();

    // Capture Turntable Lab card total and compare with ReceiptSheet total
    const usCard = page.locator('article', { hasText: 'Turntable Lab' });
    const cardTotalBefore = await usCard.locator('span.font-mono.text-xl').textContent();
    await usCard.getByRole('button', { name: 'View Breakdown' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Landed Cost Breakdown' })).toBeVisible();
    await expect(
      dialog.getByText(/All import tax and shipping figures are estimates/),
    ).toBeVisible();

    const receiptTotalBefore = await dialog.locator('span.font-mono.text-2xl').textContent();
    expect(receiptTotalBefore?.trim()).toBe(cardTotalBefore?.trim());
    await page.keyboard.press('Escape');

    // Toggle Conservative Duty (5%) in Settings and verify Card & ReceiptSheet update identically
    await page.goto('/settings');
    await page.getByLabel('Conservative Duty (5%)').click();

    await page.goto('/search?fp=fp%3Atest%3Akind-of-blue&q=Miles+Davis+Kind+of+Blue');
    const usCardAfter = page.locator('article', { hasText: 'Turntable Lab' });
    const cardTotalAfter = await usCardAfter.locator('span.font-mono.text-xl').textContent();
    expect(cardTotalAfter?.trim()).not.toBe(cardTotalBefore?.trim());

    await usCardAfter.getByRole('button', { name: 'View Breakdown' }).click();
    const receiptTotalAfter = await page
      .getByRole('dialog')
      .locator('span.font-mono.text-2xl')
      .textContent();
    expect(receiptTotalAfter?.trim()).toBe(cardTotalAfter?.trim());
  });
});
