import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AnalyzeDocError,
  analyzeVehicleDocImage,
} from '../lib/analyzeVehicleDoc.js';

interface VercelLikeRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse extends ServerResponse {
  status?: (code: number) => VercelLikeResponse;
  json?: (data: unknown) => void;
}

function sendJson(res: VercelLikeResponse, statusCode: number, data: unknown) {
  if (typeof res.status === 'function') {
    const reply = res.status(statusCode);
    if (typeof reply.json === 'function') {
      reply.json(data);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

async function readBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const body = await readBody(req);
    const result = await analyzeVehicleDocImage({
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
    });
    sendJson(res, 200, result);
  } catch (err: unknown) {
    if (err instanceof AnalyzeDocError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to analyze vehicle document screenshot.';
    console.error('[vercel analyze-vehicle-doc]', err);
    sendJson(res, 500, { error: message });
  }
}
