import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: false,
        workbox: {
          globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /\/api\/img(?:\?.*)?$/,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'vinylx-img',
                expiration: {
                  maxEntries: 200,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
              },
            },
            {
              urlPattern: /\/api\/shard\/.*/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'vinylx-shards',
                expiration: {
                  maxEntries: 64,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
              },
            },
            {
              urlPattern: /^https:\/\/(?:.*\.)?(?:apple\.com|mzstatic\.com)\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      {
        name: 'preload-display-font',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const assetsDir = path.join(distDir, 'assets');
          const htmlPath = path.join(distDir, 'index.html');
          if (!fs.existsSync(assetsDir) || !fs.existsSync(htmlPath)) return;

          const fontFiles = fs
            .readdirSync(assetsDir)
            .filter(
              (f) =>
                f.endsWith('.woff2') &&
                (f.includes('playfair-display-latin-700') || f.includes('inter-latin-400')),
            );
          if (fontFiles.length === 0) return;

          const tags = fontFiles
            .map(
              (f) =>
                `<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/${f}" />`,
            )
            .join('\n    ');
          const html = fs.readFileSync(htmlPath, 'utf8');
          if (!html.includes('rel="preload" as="font"')) {
            fs.writeFileSync(htmlPath, html.replace('</head>', `    ${tags}\n  </head>`), 'utf8');
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/')) {
              return 'react-vendor';
            }
            if (
              id.includes('/node_modules/react-router') ||
              id.includes('/node_modules/@tanstack/react-query')
            ) {
              return 'router-query';
            }
            if (id.includes('/node_modules/dexie') || id.includes('/node_modules/zustand')) {
              return 'dexie';
            }
            return undefined;
          },
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react-router',
        '@tanstack/react-query',
        'lucide-react',
        'dexie',
        'zustand',
        'barcode-detector',
        '@zxing/browser',
        'tesseract.js',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
