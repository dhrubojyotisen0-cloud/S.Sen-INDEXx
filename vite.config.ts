import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {execSync} from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

function pad2(num: number): string {
  const safe = Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  return String(safe).padStart(2, '0');
}

function pad3(num: number): string {
  const safe = Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  return String(safe).padStart(3, '0');
}

/**
 * Rollover format: MM.BBB.CC starting at 01.000.00
 * - Right (CC): 00..09, after 10 changes rolls over -> BBB + 1, CC = 00
 * - Middle (BBB): 000..999, after 999 -> MM + 1, BBB = 000
 */
function formatVersionFromCount(totalCount: number): string {
  const safeCount = Number.isFinite(totalCount) && totalCount > 0 ? Math.floor(totalCount) : 0;
  const patch = safeCount % 10;
  const totalMinor = Math.floor(safeCount / 10);
  const minor = totalMinor % 1000;
  const major = 1 + Math.floor(totalMinor / 1000);
  return `${pad2(major)}.${pad3(minor)}.${pad2(patch)}`;
}

function computeWorkspaceSourceHash(rootDir: string): string | null {
  try {
    const hash = crypto.createHash('sha256');
    const walk = (dirPath: string) => {
      if (!fs.existsSync(dirPath)) return;
      const entries = fs
        .readdirSync(dirPath, {withFileTypes: true})
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
          continue;
        }
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
          hash.update(rel);
          hash.update('\0');
          hash.update(fs.readFileSync(fullPath));
          hash.update('\0');
        }
      }
    };

    walk(path.join(rootDir, 'src'));
    for (const singleFile of ['index.html', 'firestore.rules']) {
      const fullPath = path.join(rootDir, singleFile);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        hash.update(singleFile);
        hash.update('\0');
        hash.update(fs.readFileSync(fullPath));
        hash.update('\0');
      }
    }
    return hash.digest('hex').slice(0, 16);
  } catch {
    return null;
  }
}

// Read & auto-bump tracked version metadata whenever source files change (works without .git)
function readTrackedVersionCount(): number {
  const rootDir = import.meta.dirname;
  const versionFile = path.resolve(rootDir, 'version.json');
  let count = 24;
  let savedHash: string | null = null;
  let savedVersion: string | null = null;

  try {
    const raw = fs.readFileSync(versionFile, 'utf8');
    const parsed = JSON.parse(raw) as {
      updateCount?: unknown;
      sourceHash?: unknown;
      version?: unknown;
    };
    const parsedCount = Number(parsed?.updateCount);
    if (Number.isFinite(parsedCount) && parsedCount > 0) {
      count = Math.floor(parsedCount);
    }
    if (typeof parsed?.sourceHash === 'string' && parsed.sourceHash.trim()) {
      savedHash = parsed.sourceHash.trim();
    }
    if (typeof parsed?.version === 'string' && parsed.version.trim()) {
      savedVersion = parsed.version.trim();
    }
  } catch {
    // Fallback to default count above if version.json is missing or unreadable
  }

  const currentHash = computeWorkspaceSourceHash(rootDir);
  if (currentHash) {
    const hashChanged = savedHash !== null && savedHash !== currentHash;
    if (hashChanged) {
      count += 1;
    }
    const nextVersion = formatVersionFromCount(count);
    if (hashChanged || savedHash === null || savedVersion !== nextVersion) {
      try {
        fs.writeFileSync(
          versionFile,
          `${JSON.stringify({updateCount: count, version: nextVersion, sourceHash: currentHash}, null, 2)}\n`,
          'utf8'
        );
      } catch {
        // Ignore write failure in read-only sandboxes
      }
    }
  }

  return count;
}

function resolveAppVersionInfo(): {version: string; updateCount: number} {
  const trackedCount = readTrackedVersionCount();
  let effectiveCount = trackedCount;

  try {
    const totalRaw = execSync('git rev-list --count HEAD', {
      cwd: import.meta.dirname,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    const totalCommits = Number(totalRaw);
    if (Number.isFinite(totalCommits) && totalCommits > 0) {
      effectiveCount = Math.max(Math.floor(totalCommits), trackedCount);
    }
  } catch {
    // .git is not available in preview environments; use version.json count
  }

  const envVersion = process.env.VITE_APP_VERSION?.trim();
  if (envVersion && /^\d+(?:\.\d+){1,2}(?:[-+][0-9A-Za-z.-]+)?$/.test(envVersion)) {
    return {version: envVersion, updateCount: effectiveCount};
  }

  return {version: formatVersionFromCount(effectiveCount), updateCount: effectiveCount};
}

function resolveSiteBaseUrl(): string {
  const explicit = (process.env.SITE_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (explicit && /^https?:\/\//i.test(explicit)) {
    return explicit;
  }

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`;
  }

  const ghRepo = process.env.GITHUB_REPOSITORY?.trim();
  if (ghRepo && ghRepo.includes('/')) {
    const [owner, repo] = ghRepo.split('/');
    const lowerOwner = owner.toLowerCase();
    if (repo.toLowerCase() === `${lowerOwner}.github.io`) {
      return `https://${lowerOwner}.github.io`;
    }
    return `https://${lowerOwner}.github.io/${repo}`;
  }

  return 'https://ais-pre-7cf4dli7kqnzxxxbhnmzwo-1026309678005.asia-southeast1.run.app';
}

export default defineConfig(() => {
  const {version: appVersion, updateCount} = resolveAppVersionInfo();
  const builtAt = new Date().toISOString();
  const versionPayload = JSON.stringify({version: appVersion, updateCount, builtAt}, null, 2);
  const siteBaseUrl = resolveSiteBaseUrl();
  const ogImageUrl = `${siteBaseUrl}/og-share-card.jpg`;
  return {
    base: './',
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
    },
    plugins: [
      {
        name: 'inject-og-meta-urls',
        transformIndexHtml(html: string) {
          return html
            .replaceAll('%APP_VERSION%', appVersion)
            .replaceAll('%OG_SITE_URL%', `${siteBaseUrl}/`)
            .replaceAll('%OG_IMAGE_URL%', ogImageUrl);
        },
      },
      {
        name: 'app-version-manifest',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const rawUrl = req.url || '';
            const qIndex = rawUrl.indexOf('?');
            const urlPath = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl;
            const query = qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '';
            const params = new URLSearchParams(query);
            if (urlPath === '/version.json' && !params.has('import') && !params.has('url')) {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
              res.end(versionPayload);
              return;
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(path.join(distDir, 'version.json'), `${versionPayload}\n`, 'utf8');
          }
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        filename: 'service-worker.js',
        manifestFilename: 'manifest.json',
        injectRegister: false,
        includeAssets: [
          'logo.png',
          'aa-mark.png',
          'aa-icon.svg',
          'aa-apple-touch-icon.png',
          'aa-icon-192.png',
          'aa-icon-512.png',
          'aa-icon-maskable-512.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'sw-notifications.js',
        ],
        manifest: {
          id: '/',
          name: 'Apna360',
          short_name: 'Apna360',
          description:
            'Fleet income tracking, revenue analytics, engine oil maintenance logs, and mParivahan document tracker.',
          theme_color: '#0b0e08',
          background_color: '#0b0e08',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/aa-icon-192.png?v=4',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/aa-icon-512.png?v=4',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/aa-icon-maskable-512.png?v=4',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          importScripts: ['sw-notifications.js'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/__/, /^\/version\.json$/],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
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
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'firebase';
            }
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'react';
            }
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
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
