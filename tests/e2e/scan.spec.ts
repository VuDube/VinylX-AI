import { expect, test } from '@playwright/test';
import { TEST_FINGERPRINT } from './helpers';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

test.describe('Scanner overlay and sleeve upload crop flow', () => {
  test('opens scanner, switches tabs, uploads photo, confirms crop, and identifies record', async ({
    page,
  }) => {
    await page.route('**/api/identify', async (route) => {
      const body = route.request().postDataJSON() as { kind?: string };
      expect(body.kind).toBe('photo');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fingerprint: TEST_FINGERPRINT,
          fingerprintKey: 'fp:photo:test',
          aiUsed: true,
        }),
      });
    });

    await page.route('**/api/search*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream; charset=utf-8',
        body: `event: fingerprint\ndata: ${JSON.stringify({
          type: 'fingerprint',
          fingerprint: TEST_FINGERPRINT,
        })}\n\nevent: done\ndata: ${JSON.stringify({ type: 'done', total: 0, hidden: 0 })}\n\n`,
      });
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Scan barcode or sleeve' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Barcode', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cover / Label', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cover / Label', exact: true }).click();
    await expect(page.getByText('Make sure the sleeve title or label text is clear')).toBeVisible();

    const fileInput = page.locator('[role="dialog"] input[type="file"]');
    await fileInput.setInputFiles({
      name: 'sleeve.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });

    await expect(page.getByRole('heading', { name: 'Check Sleeve Photo' })).toBeVisible();
    await page.getByRole('button', { name: 'Identify Sleeve' }).click();

    await page.waitForURL(/\/search/);
    await expect(page.getByRole('heading', { name: 'Kind of Blue' })).toBeVisible();
  });
});
