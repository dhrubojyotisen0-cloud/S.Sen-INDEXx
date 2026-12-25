import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AnalyzeDocError,
  analyzeVehicleDocImage,
  verifyFirebaseBearerToken,
} from './lib/analyzeVehicleDoc.ts';
import { getPushPublicConfig, sendWebPushBatch } from './lib/pushNotifications.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self)');
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  // Lightweight in-memory Idempotency-Key deduplication for critical POST routes (5 min TTL)
  const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;
  const MAX_IDEMPOTENCY_ENTRIES = 500;
  const recentIdempotency = new Map<
    string,
    { status: number; body: unknown; expiresAt: number; inFlight?: boolean }
  >();

  function pruneIdempotencyCache(now: number) {
    for (const [k, v] of recentIdempotency) {
      if (v.expiresAt <= now && !v.inFlight) {
        recentIdempotency.delete(k);
      }
    }
    if (recentIdempotency.size > MAX_IDEMPOTENCY_ENTRIES) {
      const oldestKey = recentIdempotency.keys().next().value;
      if (oldestKey) recentIdempotency.delete(oldestKey);
    }
  }

  function withIdempotencyGuard(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) {
    const rawKey = req.headers['idempotency-key'];
    const key = Array.isArray(rawKey) ? rawKey[0]?.trim() : rawKey?.trim();
    if (!key) {
      next();
      return;
    }
    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key)) {
      res.status(400).json({ error: 'Invalid Idempotency-Key header format.' });
      return;
    }
    const now = Date.now();
    pruneIdempotencyCache(now);
    const cacheKey = `${req.path}:${key}`;
    const existing = recentIdempotency.get(cacheKey);
    if (existing) {
      if (existing.inFlight) {
        res.status(409).json({ error: 'Duplicate request is already processing.' });
        return;
      }
      if (existing.expiresAt > now) {
        res.setHeader('X-Idempotent-Replay', 'true');
        res.status(existing.status).json(existing.body);
        return;
      }
    }

    recentIdempotency.set(cacheKey, {
      status: 202,
      body: null,
      expiresAt: now + IDEMPOTENCY_TTL_MS,
      inFlight: true,
    });

    const originalJson = res.json.bind(res);
    res.json = (payload: unknown) => {
      const status = res.statusCode || 200;
      if (status < 500) {
        recentIdempotency.set(cacheKey, {
          status,
          body: payload,
          expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
          inFlight: false,
        });
      } else {
        recentIdempotency.delete(cacheKey);
      }
      return originalJson(payload);
    };

    res.on('close', () => {
      const entry = recentIdempotency.get(cacheKey);
      if (entry?.inFlight) {
        recentIdempotency.delete(cacheKey);
      }
    });

    next();
  }

  app.get('/api/push-config', (_req, res) => {
    res.json(getPushPublicConfig());
  });

  app.post('/api/send-push', withIdempotencyGuard, async (req, res) => {
    try {
      const caller = await verifyFirebaseBearerToken(req.headers.authorization);
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await sendWebPushBatch({
        senderUid: caller.uid,
        subscriptions: body.subscriptions,
        title: body.title,
        body: body.body,
        url: body.url,
        tag: body.tag,
      });
      res.json(result);
    } catch (err: unknown) {
      if (err instanceof AnalyzeDocError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[send-push]', err);
      res.status(500).json({ error: 'Failed to dispatch push notifications.' });
    }
  });

  app.post('/api/analyze-vehicle-doc', withIdempotencyGuard, async (req, res) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);
      const body = (req.body || {}) as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };
      const parsed = await analyzeVehicleDocImage({
        imageBase64: body.imageBase64,
        mimeType: body.mimeType,
      });
      res.json(parsed);
    } catch (err: unknown) {
      if (err instanceof AnalyzeDocError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[analyze-vehicle-doc]', err);
      res.status(500).json({ error: 'Failed to analyze vehicle document screenshot.' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('service-worker.js') ||
            filePath.endsWith('sw-notifications.js') ||
            filePath.endsWith('manifest.json') ||
            filePath.endsWith('version.json')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Apna360 server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
