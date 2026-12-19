import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { COPY } from '../../src/copy';

test.describe('Phase 3-4 live verification (CSP, model proxy, Settings offline helper)', () => {
  test('serves wasm-unsafe-eval in CSP and enforces /api/model allowlist + honest 503', async ({
    page,
    request,
  }) => {
    const htmlRes = await page.goto('/');
    expect(htmlRes).not.toBeNull();
    const csp = htmlRes!.headers()['content-security-policy'] ?? '';
    expect(csp).toContain("'wasm-unsafe-eval'");

    const badModel = await request.get('/api/model/not-allowed');
    expect(badModel.status()).toBe(404);

    const unpublished = await request.get('/api/model/needle');
    expect(unpublished.status()).toBe(503);
  });

  test('renders opt-in Offline smart helper in Settings with clean unpublished fallback and zero serious a11y issues', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/settings');

    const toggle = page.getByRole('switch', { name: COPY.settings.offlineHelperToggleLabel });
    await expect(toggle).toBeVisible();
    await expect(toggle).not.toBeChecked();

    await toggle.click();
    await expect(toggle).toBeChecked();

    await page.getByRole('button', { name: COPY.settings.offlineHelperDownload }).click();
    await expect(page.getByText(COPY.settings.offlineHelperUnavailable)).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    const severe = axe.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(severe).toEqual([]);
  });
});
