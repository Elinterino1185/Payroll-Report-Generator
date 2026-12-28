import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
        manifest: {
          id: '/',
          name: 'Payroll Reports Generator',
          short_name: 'PayrollApp',
          description: 'Offline-first DepEd DTR, Form 7, MPWRS, and Transmittal reports generator.',
          theme_color: '#1a2c25',
          background_color: '#ebf0eb',
          display: 'standalone',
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
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,mjs}'],
          globIgnores: ['tesseract/**'],
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^\/tesseract\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'tesseract-local-cache',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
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
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Serve & bundle local Tesseract.js worker, WASM cores, and English traineddata
      // so scanned/image DTR OCR works on every PC without internet or GEMINI_API_KEY.
      {
        name: 'local-tesseract-assets',
        configureServer(server) {
          const assetMap: Record<string, { file: string; type: string }> = {
            '/tesseract/worker.min.js': {
              file: path.resolve(__dirname, 'node_modules/tesseract.js/dist/worker.min.js'),
              type: 'application/javascript; charset=utf-8',
            },
            '/tesseract/tesseract-core-lstm.wasm.js': {
              file: path.resolve(__dirname, 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js'),
              type: 'application/javascript; charset=utf-8',
            },
            '/tesseract/tesseract-core-simd-lstm.wasm.js': {
              file: path.resolve(__dirname, 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
              type: 'application/javascript; charset=utf-8',
            },
            '/tesseract/tesseract-core-relaxedsimd-lstm.wasm.js': {
              file: path.resolve(__dirname, 'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js'),
              type: 'application/javascript; charset=utf-8',
            },
            '/tesseract/lang/eng.traineddata.gz': {
              file: path.resolve(__dirname, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
              type: 'application/gzip',
            },
          };
          server.middlewares.use((req, res, next) => {
            const reqPath = (req.url || '').split('?')[0];
            const hit = assetMap[reqPath];
            if (!hit || !fs.existsSync(hit.file)) {
              next();
              return;
            }
            res.setHeader('Content-Type', hit.type);
            res.setHeader('Cache-Control', 'public, max-age=86400');
            fs.createReadStream(hit.file).pipe(res);
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distTesseract = path.resolve(__dirname, 'dist/tesseract');
          const distLang = path.join(distTesseract, 'lang');
          fs.mkdirSync(distLang, { recursive: true });
          const copies: [string, string][] = [
            [
              path.resolve(__dirname, 'node_modules/tesseract.js/dist/worker.min.js'),
              path.join(distTesseract, 'worker.min.js'),
            ],
            [
              path.resolve(__dirname, 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js'),
              path.join(distTesseract, 'tesseract-core-lstm.wasm.js'),
            ],
            [
              path.resolve(__dirname, 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
              path.join(distTesseract, 'tesseract-core-simd-lstm.wasm.js'),
            ],
            [
              path.resolve(__dirname, 'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js'),
              path.join(distTesseract, 'tesseract-core-relaxedsimd-lstm.wasm.js'),
            ],
            [
              path.resolve(__dirname, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
              path.join(distLang, 'eng.traineddata.gz'),
            ],
          ];
          for (const [src, dest] of copies) {
            if (fs.existsSync(src)) {
              fs.copyFileSync(src, dest);
            }
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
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
