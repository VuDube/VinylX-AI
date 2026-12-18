import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Workbox & PWA manifest compliance (C9, C12)', () => {
  it('configures NetworkOnly for Apple/iTunes audio preview hosts and never caches them', () => {
    const viteConfig = fs.readFileSync('vite.config.ts', 'utf8');
    expect(viteConfig).toContain('VitePWA(');
    expect(viteConfig).toContain("handler: 'NetworkOnly'");
    expect(viteConfig).toMatch(/apple\\\.com\|mzstatic\\\.com/);
    expect(viteConfig).toContain("handler: 'StaleWhileRevalidate'");
    expect(viteConfig).toContain("handler: 'CacheFirst'");
    expect(viteConfig).toContain('navigateFallbackDenylist: [/^\\/api\\//]');
  });

  it('ships valid installable manifest.webmanifest with distinct any & maskable icons', () => {
    const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8')) as {
      id?: string;
      short_name?: string;
      display?: string;
      icons?: Array<{ src: string; sizes: string; purpose?: string }>;
    };

    expect(manifest.id).toBe('/');
    expect(manifest.short_name).toBeDefined();
    expect((manifest.short_name ?? '').length).toBeLessThanOrEqual(12);
    expect(manifest.display).toBe('standalone');

    const icons = manifest.icons ?? [];
    expect(icons.some((i) => i.sizes === '192x192' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);

    for (const icon of icons) {
      expect(fs.existsSync(`public${icon.src}`)).toBe(true);
    }
  });
});
