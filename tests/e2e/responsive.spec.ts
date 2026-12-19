import http from 'node:http';
import { expect, test } from '@playwright/test';
import { COPY } from '../../src/copy';

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

test.describe('Responsive matrix, touch targets, reduced motion, and CSP headers', () => {
  for (const vp of VIEWPORTS) {
    test(`no horizontal overflow & 44px hit targets at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await page.goto('/');

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);

      const smallTargets = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll<HTMLElement>('button, a, select'));
        const bad: string[] = [];
        for (const el of els) {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (rect.height < 43.5 || rect.width < 43.5) {
            bad.push(`${el.tagName}:${el.textContent?.trim()}:${rect.width}x${rect.height}`);
          }
        }
        return bad;
      });
      expect(smallTargets).toEqual([]);
    });
  }

  test('HTML document returns Content-Security-Policy and disables animations under reduced motion', async ({
    page,
  }) => {
    const res = await page.goto('/');
    expect(res).not.toBeNull();
    const csp = res!.headers()['content-security-policy'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("default-src 'self'");

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const animDuration = await page.evaluate(() => {
      const disc = document.querySelector('.record-disc');
      return disc ? getComputedStyle(disc).animationDuration : '0s';
    });
    expect(['0s', '0.01ms']).toContain(animDuration);
  });

  test('renders cleanly inside a cross-origin preview iframe with zero runtime errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    const hostSrv = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html><body><iframe id="preview" src="http://127.0.0.1:3000/" style="width:1024px;height:768px;border:0"></iframe></body></html>',
      );
    });
    await new Promise<void>((resolve) => hostSrv.listen(0, '127.0.0.1', resolve));
    const addr = hostSrv.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      await page.goto(`http://127.0.0.1:${port}/`);
      const frame = page.frameLocator('#preview');
      await expect(
        frame.getByRole('heading', { name: COPY.home.heroHeadline, exact: true }),
      ).toBeVisible();
      expect(errors).toEqual([]);
    } finally {
      hostSrv.close();
    }
  });
});
