import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const ROUTES = ['/', '/saved', '/settings'];

test.describe('Accessibility audit (@axe-core/playwright)', () => {
  for (const routePath of ROUTES) {
    test(`zero serious or critical accessibility violations on ${routePath}`, async ({ page }) => {
      await page.goto(routePath);
      const results = await new AxeBuilder({ page }).analyze();
      const severe = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(severe).toEqual([]);
    });
  }

  test('Escape key closes scanner modal dialog cleanly', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Scan barcode or sleeve' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
