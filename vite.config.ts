import fs from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const VERIFICATION_PLACEHOLDER = '%VITE_GOOGLE_SITE_VERIFICATION%';

function extractGoogleVerificationToken(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const metaContentMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  const extracted =
    metaContentMatch && metaContentMatch[1]
      ? metaContentMatch[1].trim()
      : trimmed.replace(/^["']|["']$/g, '').trim();

  if (!extracted || extracted.includes(VERIFICATION_PLACEHOLDER) || /^%.*%$/.test(extracted)) {
    return '';
  }
  return extracted;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export default defineConfig(({command, mode}) => {
  const rootDir = path.resolve(import.meta.dirname);
  const rootEnv = loadEnv(mode, rootDir, '');
  const cwdEnv = loadEnv(mode, process.cwd(), '');

  const rawVerification =
    rootEnv.VITE_GOOGLE_SITE_VERIFICATION ||
    cwdEnv.VITE_GOOGLE_SITE_VERIFICATION ||
    process.env.VITE_GOOGLE_SITE_VERIFICATION ||
    rootEnv.GOOGLE_SITE_VERIFICATION ||
    cwdEnv.GOOGLE_SITE_VERIFICATION ||
    process.env.GOOGLE_SITE_VERIFICATION ||
    '';

  const googleSiteVerification = extractGoogleVerificationToken(rawVerification);

  return {
    define: {
      'import.meta.env.VITE_GOOGLE_SITE_VERIFICATION': JSON.stringify(googleSiteVerification),
    },
    plugins: [
      {
        name: 'shopcart-google-site-verification',
        buildStart() {
          if (command === 'build' && !googleSiteVerification) {
            this.error(
              '[SEO Build Error] VITE_GOOGLE_SITE_VERIFICATION is missing or unresolved. ' +
                'Configure VITE_GOOGLE_SITE_VERIFICATION in your Production environment variables ' +
                'before building so %VITE_GOOGLE_SITE_VERIFICATION% is never emitted into dist/index.html.'
            );
          }
        },
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            if (!googleSiteVerification) {
              if (command === 'build') {
                throw new Error(
                  '[SEO Build Error] VITE_GOOGLE_SITE_VERIFICATION is missing or unresolved during HTML transform.'
                );
              }
              return html.replace(
                /\s*<meta\s+name=["']google-site-verification["']\s+content=["']%VITE_GOOGLE_SITE_VERIFICATION%["']\s*\/?>/gi,
                ''
              );
            }
            const safeToken = escapeHtmlAttr(googleSiteVerification);
            return html.replace(/%VITE_GOOGLE_SITE_VERIFICATION%/g, safeToken);
          },
        },
        closeBundle() {
          if (command !== 'build' || !googleSiteVerification) return;
          const distHtmlPath = path.resolve(rootDir, 'dist', 'index.html');
          if (!fs.existsSync(distHtmlPath)) {
            this.error(`[SEO Build Error] Expected generated HTML file at ${distHtmlPath}, but it was not found.`);
            return;
          }
          const builtHtml = fs.readFileSync(distHtmlPath, 'utf8');
          if (builtHtml.includes(VERIFICATION_PLACEHOLDER)) {
            this.error(
              '[SEO Build Error] Unresolved placeholder %VITE_GOOGLE_SITE_VERIFICATION% detected in dist/index.html.'
            );
            return;
          }
          const tagMatch = builtHtml.match(
            /<meta\s+name=["']google-site-verification["']\s+content=["']([^"']+)["']\s*\/?>/i
          );
          if (!tagMatch || !tagMatch[1] || tagMatch[1].trim() !== googleSiteVerification) {
            this.error(
              '[SEO Build Error] Valid <meta name="google-site-verification" content="..." /> tag is missing or mismatched in dist/index.html.'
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
