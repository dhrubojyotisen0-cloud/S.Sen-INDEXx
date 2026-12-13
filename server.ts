import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AnalyzeDocError,
  analyzeVehicleDocImage,
} from './lib/analyzeVehicleDoc.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.post('/api/analyze-vehicle-doc', async (req, res) => {
    try {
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
      const rawMessage =
        err instanceof Error
          ? err.message
          : 'Failed to analyze vehicle document screenshot.';
      console.error('[analyze-vehicle-doc]', err);
      res.status(500).json({ error: rawMessage });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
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
    console.log(`Vehicle Accounts server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
