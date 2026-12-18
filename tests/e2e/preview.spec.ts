import { expect, test } from '@playwright/test';
import { mockIdentifyAndSearch } from './helpers';

test.describe('Audio preview player and Apple attribution compliance (C9)', () => {
  test('renders iTunes badge and attribution without caching audio URLs in Cache Storage', async ({
    page,
  }) => {
    await mockIdentifyAndSearch(page);

    await page.goto('/');
    await page.getByPlaceholder(/Search album, artist/i).fill('Miles Davis');
    await page.getByRole('button', { name: 'Search' }).click();
    await page.waitForURL(/\/search/);

    await page.getByRole('button', { name: '30s Preview' }).click();
    const aside = page.getByRole('complementary', { name: 'Audio preview player' });
    await expect(aside).toBeVisible();
    await expect(aside.getByText('iTunes', { exact: true })).toBeVisible();
    await expect(aside.getByText('provided courtesy of iTunes')).toBeVisible();

    const cachedAudioUrls = await page.evaluate(async () => {
      if (!('caches' in window)) return [];
      const names = await caches.keys();
      const hits: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        const reqs = await cache.keys();
        for (const r of reqs) {
          if (/mzstatic\.com|apple\.com/i.test(r.url)) hits.push(r.url);
        }
      }
      return hits;
    });
    expect(cachedAudioUrls).toEqual([]);
  });
});
