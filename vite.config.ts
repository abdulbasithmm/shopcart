import fs from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const EXPECTED_GOOGLE_SITE_VERIFICATION = 'rZWNskvFO_vW4fSBecl95DtRLwd00TXLOgX1g05bLh0';
const EXPECTED_GOOGLE_VERIFICATION_META = `<meta name="google-site-verification" content="${EXPECTED_GOOGLE_SITE_VERIFICATION}" />`;

export default defineConfig(({command}) => {
  const rootDir = path.resolve(import.meta.dirname);

  return {
    plugins: [
      {
        name: 'shopcart-google-site-verification-check',
        closeBundle() {
          if (command !== 'build') return;
          const distHtmlPath = path.resolve(rootDir, 'dist', 'index.html');
          if (!fs.existsSync(distHtmlPath)) {
            this.error(
              `[SEO Build Error] Expected generated HTML file at ${distHtmlPath}, but it was not found.`
            );
            return;
          }
          const builtHtml = fs.readFileSync(distHtmlPath, 'utf8');
          if (builtHtml.includes('%VITE_GOOGLE_SITE_VERIFICATION%')) {
            this.error(
              '[SEO Build Error] Unresolved placeholder %VITE_GOOGLE_SITE_VERIFICATION% detected in dist/index.html.'
            );
            return;
          }
          const headMatch = builtHtml.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
          if (!headMatch) {
            this.error('[SEO Build Error] Missing <head> section in dist/index.html.');
            return;
          }
          const headHtml = headMatch[1];
          const metaMatches = Array.from(
            headHtml.matchAll(
              /<meta\s+name=["']google-site-verification["']\s+content=["']([^"']+)["']\s*\/?>/gi
            )
          );
          if (metaMatches.length !== 1) {
            this.error(
              `[SEO Build Error] Expected exactly 1 google-site-verification meta tag in dist/index.html <head>, found ${metaMatches.length}.`
            );
            return;
          }
          const actualToken = (metaMatches[0][1] || '').trim();
          if (actualToken !== EXPECTED_GOOGLE_SITE_VERIFICATION) {
            this.error(
              `[SEO Build Error] google-site-verification token mismatch in dist/index.html. Expected "${EXPECTED_GOOGLE_SITE_VERIFICATION}", found "${actualToken}".`
            );
            return;
          }
          if (!headHtml.includes(EXPECTED_GOOGLE_VERIFICATION_META)) {
            this.error(
              `[SEO Build Error] Exact static meta tag ${EXPECTED_GOOGLE_VERIFICATION_META} was not preserved in dist/index.html.`
            );
          }
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'icon.svg',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'manifest.json',
        ],
        manifest: {
          id: '/',
          name: 'ShopCart — Online Shopping Marketplace',
          short_name: 'ShopCart',
          description: 'Shop Cart online shopping for electronics, fashion, home essentials, and lifestyle products with instant UPI checkout.',
          theme_color: '#0b5c37',
          background_color: '#ffffff',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,json}'],
          navigateFallbackDenylist: [/^\/api(\/|$)/],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/images\.unsplash\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'unsplash-images-cache',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
