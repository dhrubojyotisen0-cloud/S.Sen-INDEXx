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
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/push-config', (_req, res) => {
    res.json(getPushPublicConfig());
  });

  app.post('/api/send-push', async (req, res) => {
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

  app.post('/api/analyze-vehicle-doc', async (req, res) => {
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
    console.log(`APNA AUTO server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
