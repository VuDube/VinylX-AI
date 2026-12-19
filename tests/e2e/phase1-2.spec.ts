import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { landedCost } from '../../shared/landed-cost';
import type { SseEvent } from '../../shared/types';
import { createTestListings, encodeSseBatch, mockIdentifyAndSearch, TEST_FINGERPRINT } from './helpers';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAHklEQVR42mNk+M9QzwAEjDAGNzLgNMAFGBgYGBgAADs+AwX8jF6ZAAAAAElFTkSuQmCC',
  'base64',
);

async function mockSearchWithNullShipping(page: Page): Promise<void> {
  const { listings, excluded } = createTestListings();
  const tbcLanded = landedCost({ itemZar: 620, shipZar: 0 });
  const tbcListing = {
    ...listings[2]!,
    id: 'eu-tbc-store',
    store: 'Euro Crate',
    store_country: 'DE',
    url: 'https://www.hhv.de/shop/en/records/item/test-tbc',
    title: 'Miles Davis - Kind of Blue (TBC Shipping Test LP)',
    price: 32,
    currency: 'EUR' as const,
    price_zar: 620,
    shipping_zar: null,
    ships_to: 'unknown' as const,
    landed: {
      customs: tbcLanded.customs,
      duty: tbcLanded.duty,
      atv: tbcLanded.atv,
      import_vat: tbcLanded.importVat,
      clearance: tbcLanded.clearance,
      total: tbcLanded.total,
      regime: tbcLanded.regime,
    },
  };

  await page.route('**/api/identify', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        fingerprint: TEST_FINGERPRINT,
        fingerprintKey: 'fp:test:kind-of-blue',
        aiUsed: true,
      }),
    });
  });

  await page.route('**/api/search*', async (route) => {
    const events: SseEvent[] = [
      { type: 'fingerprint', fingerprint: TEST_FINGERPRINT },
      { type: 'listing', listing: tbcListing },
      ...listings.map((listing) => ({ type: 'listing' as const, listing })),
      ...excluded.map((ex) => ({ type: 'excluded' as const, ...ex })),
      { type: 'done', total: listings.length + 1, hidden: excluded.length },
    ];
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body: encodeSseBatch(events),
    });
  });
}

test.describe('Phase 1 & Phase 2 forensic verification', () => {
  for (const vp of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
  ]) {
    test(`mobile Results layout, >=2 cards above fold, zero overlay overlap (${vp.width}x${vp.height}, safe-bottom 34px)`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await mockIdentifyAndSearch(page);

      await page.goto('/search?fp=fp%3Atest%3Akind-of-blue&q=Miles+Davis+Kind+of+Blue');
      await page.addStyleTag({ content: ':root { --safe-bottom: 34px; }' });
      await expect(page.locator('article')).toHaveCount(3);

      // No horizontal overflow
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);

      // Verify horizontal compact card layout (<640px)
      const imgSideBySide = await page.locator('article').first().evaluate((article) => {
        const row = article.querySelector('.flex-row');
        const imgBox = row?.children[0]?.getBoundingClientRect();
        const metaBox = row?.children[1]?.getBoundingClientRect();
        if (!imgBox || !metaBox) return false;
        return metaBox.left >= imgBox.right - 2 && imgBox.width <= 110;
      });
      expect(imgSideBySide).toBe(true);

      // Measure cards visible above BottomNav fold
      const foldMetrics = await page.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Mobile navigation"]');
        const navRect = nav?.getBoundingClientRect();
        const foldBottom = navRect ? navRect.top : window.innerHeight;
        const articles = Array.from(document.querySelectorAll('article')).map((el) => {
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
        });
        return {
          foldBottom: Math.round(foldBottom),
          viewportHeight: window.innerHeight,
          articles,
        };
      });
      console.log(`FOLD_METRICS_${vp.width}x${vp.height}:`, JSON.stringify(foldMetrics));
      // At least 2 cards must be meaningfully visible above the mobile nav bar
      const visibleCardsAboveFold = foldMetrics.articles.filter(
        (a) => a.top < foldMetrics.foldBottom - 40,
      );
      expect(visibleCardsAboveFold.length).toBeGreaterThanOrEqual(2);

      // Open PreviewPlayer + trigger toast (save pressing) and verify zero overlap with BottomNav FAB & Footer
      await page.getByRole('button', { name: '30s Preview' }).click();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.locator('aside[aria-label="Audio preview player"]')).toBeVisible();

      const overlayBoxes = await page.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Mobile navigation"]');
        const fab = document.querySelector('nav[aria-label="Mobile navigation"] button[aria-label="Scan"]');
        const player = document.querySelector('aside[aria-label="Audio preview player"]');
        const toast = document.querySelector('[aria-live="polite"] > div');
        const box = (el: Element | null) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
        };
        return { nav: box(nav), fab: box(fab), player: box(player), toast: box(toast) };
      });
      console.log(`OVERLAY_BOXES_${vp.width}x${vp.height}:`, JSON.stringify(overlayBoxes));
      expect(overlayBoxes.player!.bottom).toBeLessThanOrEqual(overlayBoxes.fab!.top);
      if (overlayBoxes.toast) {
        expect(overlayBoxes.toast.bottom).toBeLessThanOrEqual(overlayBoxes.player!.top);
      }

      // Check footer clears BottomNav FAB when scrolled to bottom
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const footerClearance = await page.evaluate(() => {
        const footerP = document.querySelector('footer p:last-child')?.getBoundingClientRect();
        const fab = document
          .querySelector('nav[aria-label="Mobile navigation"] button[aria-label="Scan"]')
          ?.getBoundingClientRect();
        return {
          footerTextBottom: footerP ? Math.round(footerP.bottom) : null,
          fabTop: fab ? Math.round(fab.top) : null,
        };
      });
      console.log(`FOOTER_CLEARANCE_${vp.width}x${vp.height}:`, JSON.stringify(footerClearance));
      expect(footerClearance.footerTextBottom!).toBeLessThanOrEqual(footerClearance.fabTop!);

      // Open mobile FilterSheet bottom drawer
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole('button', { name: /Filters/ }).click();
      const filterDialog = page.getByRole('dialog');
      await expect(filterDialog.getByRole('heading', { name: 'Filter & Sort Listings' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }

  test('truth-in-pricing: shipping_zar === null renders Shipping TBC / excl. shipping and never R0.00', async ({
    page,
  }) => {
    await mockSearchWithNullShipping(page);
    await page.goto('/search?fp=fp%3Atest%3Akind-of-blue&q=Miles+Davis+Kind+of+Blue');

    const tbcCard = page.locator('article', { hasText: 'Euro Crate' });
    await expect(tbcCard).toBeVisible();
    await expect(tbcCard).toContainText('excl. shipping');
    await expect(tbcCard).toContainText('Shipping TBC');
    expect(await tbcCard.textContent()).not.toMatch(/\+\s*R\s*0(?:[.,]00)?\s*\+/);

    const cardTotal = (await tbcCard.locator('span.font-mono.text-xl').textContent())?.trim();
    await tbcCard.getByRole('button', { name: 'View Breakdown' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Unconfirmed (TBC)');
    await expect(dialog).toContainText('Est. Total (Excl. Shipping)');
    await expect(dialog).toContainText('Store did not return a shipping quote');
    const receiptTotal = (await dialog.locator('span.font-mono.text-2xl').textContent())?.trim();
    expect(receiptTotal).toBe(cardTotal);
  });

  test('667x375 landscape: all modals fit, scroll cleanly, lock body scroll, and mark background inert', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await mockIdentifyAndSearch(page);
    await page.goto('/search?fp=fp%3Atest%3Akind-of-blue&q=Miles+Davis+Kind+of+Blue');

    const checkModalScrollAndLock = async (label: string) => {
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const state = await page.evaluate(() => {
        const bodyOverflow = document.body.style.overflow;
        const headerInert = document.querySelector('header')?.inert ?? false;
        const footerInert = document.querySelector('footer')?.inert ?? false;
        const dialogRoot = document.querySelector('[role="dialog"]') as HTMLElement | null;
        const panel = (dialogRoot?.firstElementChild as HTMLElement | null) ?? dialogRoot;
        const rect = panel?.getBoundingClientRect();
        return {
          bodyOverflow,
          headerInert,
          footerInert,
          panelHeight: rect ? Math.round(rect.height) : 0,
          viewportHeight: window.innerHeight,
          scrollable: panel ? panel.scrollHeight >= panel.clientHeight : false,
        };
      });
      console.log(`LANDSCAPE_MODAL_${label}:`, JSON.stringify(state));
      expect(state.bodyOverflow).toBe('hidden');
      expect(state.headerInert).toBe(true);
      expect(state.footerInert).toBe(true);
      expect(state.panelHeight).toBeLessThanOrEqual(state.viewportHeight + 1);
      expect(state.scrollable).toBe(true);
    };

    // ReceiptSheet
    await page.locator('article', { hasText: 'Turntable Lab' }).getByRole('button', { name: 'View Breakdown' }).click();
    await checkModalScrollAndLock('ReceiptSheet');
    // ForwarderModal from ReceiptSheet
    await page.getByRole('button', { name: 'Compare Forwarder Hubs' }).click();
    await checkModalScrollAndLock('ForwarderModal');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // AlertModal
    await page.getByRole('button', { name: 'Alert', exact: true }).click();
    await checkModalScrollAndLock('AlertModal');
    await page.keyboard.press('Escape');

    // ScannerOverlay + PhotoCropModal
    await page.locator('button[aria-label="Scan barcode or sleeve"]').click();
    const scanner = page.getByRole('dialog');
    await expect(scanner).toBeVisible();
    const scannerBox = await scanner.boundingBox();
    expect(Math.round(scannerBox!.height)).toBeLessThanOrEqual(376);
    const demoBtn = scanner.getByRole('button', { name: /Demo barcode/ });
    const demoBox = await demoBtn.boundingBox();
    expect(demoBox!.y + demoBox!.height).toBeLessThanOrEqual(376);

    await scanner.getByRole('button', { name: 'Cover / Label', exact: true }).click();
    const fileInput = scanner.locator('input[type="file"]');
    await fileInput.setInputFiles({ name: 'sleeve.png', mimeType: 'image/png', buffer: TINY_PNG });
    await expect(page.getByRole('heading', { name: 'Check Sleeve Photo' })).toBeVisible();
    await checkModalScrollAndLock('PhotoCropModal');
    // Exercise canvas rotate / zoom / reset
    await page.getByRole('button', { name: 'Rotate 90°' }).click();
    await page.locator('#crop-zoom').fill('1.5');
    await page.getByRole('button', { name: 'Reset crop' }).click();
    await page.keyboard.press('Escape');

    // MenuDrawer
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await checkModalScrollAndLock('MenuDrawer');
    // GradeGuide from MenuDrawer
    await page.getByRole('button', { name: 'Grade Guide' }).click();
    await checkModalScrollAndLock('GradeGuide');
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });

  test('/record/:id persists full state across hard reload and BottomNav highlights #alerts exclusively', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockIdentifyAndSearch(page);
    await page.goto('/search?fp=fp%3Atest%3Akind-of-blue&q=Miles+Davis+Kind+of+Blue');
    await expect(page.locator('article')).toHaveCount(3);

    await page.getByRole('link', { name: 'Release Sheet' }).click();
    await page.waitForURL(/\/record\//);
    await expect(page.getByRole('heading', { name: 'Kind of Blue', exact: true })).toBeVisible();
    await expect(page.getByText('Turntable Lab').first()).toBeVisible();

    // Hard reload — must hydrate full state from IndexedDB without losing offers or tracklist
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Kind of Blue', exact: true })).toBeVisible({
      timeout: 8000,
    });
    await expect(page.getByText('A1 · So What')).toBeVisible();
    await expect(page.getByText('Turntable Lab').first()).toBeVisible();

    // Save pressing from Record page so /saved has an item
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    // BottomNav exact #alerts active state
    await page.goto('/saved');
    const mobileNav = page.locator('nav[aria-label="Mobile navigation"]');
    await expect(mobileNav.getByRole('link', { name: 'Saved' })).toHaveAttribute('aria-current', 'page');
    await expect(mobileNav.getByRole('link', { name: 'Alerts' })).not.toHaveAttribute('aria-current', 'page');
    // Verb-first a11y + numeric cap editor
    await expect(page.getByRole('button', { name: 'Remove Kind of Blue' })).toBeVisible();
    await expect(page.locator('input[id^="cap-input-"]')).toHaveAttribute('inputmode', 'numeric');

    await mobileNav.getByRole('link', { name: 'Alerts' }).click();
    await page.waitForURL(/\/saved#alerts/);
    await expect(mobileNav.getByRole('link', { name: 'Alerts' })).toHaveAttribute('aria-current', 'page');
    await expect(mobileNav.getByRole('link', { name: 'Saved' })).not.toHaveAttribute('aria-current', 'page');

    // Settings a11y switches + numeric clearance + Reset Defaults
    await page.goto('/settings');
    await expect(page.getByLabel('Conservative Duty (5%)')).toHaveAttribute('role', 'switch');
    await expect(page.locator('#pref-clearance')).toHaveAttribute('inputmode', 'numeric');
    await page.getByLabel('Conservative Duty (5%)').click();
    await expect(page.getByLabel('Conservative Duty (5%)')).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Reset Defaults' }).click();
    await expect(page.getByLabel('Conservative Duty (5%)')).toHaveAttribute('aria-checked', 'false');

    // AlertModal currency formatting (USD)
    await page.locator('#header-currency').selectOption('USD');
    await page.goto('/search?fp=fp%3Atest%3Akind-of-blue&q=Miles+Davis+Kind+of+Blue');
    await page.getByRole('button', { name: 'Alert', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('$');
  });

  test('axe-core: 0 serious/critical violations on Search Results, Record, Saved#alerts, and open ReceiptSheet', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockIdentifyAndSearch(page);

    const checkAxe = async (label: string) => {
      const res = await new AxeBuilder({ page }).analyze();
      const severe = res.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      if (severe.length > 0) {
        console.log(`AXE_VIOLATIONS_${label}:`, JSON.stringify(severe, null, 2));
      }
      expect(severe).toEqual([]);
    };

    await page.goto('/search?fp=fp%3Atest%3Akind-of-blue&q=Miles+Davis+Kind+of+Blue');
    await expect(page.locator('article')).toHaveCount(3);
    await checkAxe('SearchResults');

    await page.locator('article').first().getByRole('button', { name: 'View Breakdown' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await checkAxe('ReceiptSheet');
    await page.keyboard.press('Escape');

    await page.getByRole('link', { name: 'Release Sheet' }).click();
    await page.waitForURL(/\/record\//);
    await expect(page.getByRole('heading', { name: 'Kind of Blue', exact: true })).toBeVisible();
    await checkAxe('Record');

    await page.goto('/saved#alerts');
    await checkAxe('SavedAlerts');
  });
});
