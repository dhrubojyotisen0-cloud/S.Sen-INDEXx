import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AnalyzeDocError,
  analyzeVehicleDocImage,
  verifyFirebaseBearerToken,
} from '../lib/analyzeVehicleDoc.js';

interface VercelLikeRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse extends ServerResponse {
  status?: (code: number) => VercelLikeResponse;
  json?: (data: unknown) => void;
}

const MAX_BODY_BYTES = 12 * 1024 * 1024;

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

function parseJsonBody(raw: string): Record<string, unknown> {
  try {
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new AnalyzeDocError(400, 'Invalid request payload.');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof AnalyzeDocError) throw err;
    throw new AnalyzeDocError(400, 'Invalid JSON request payload.');
  }
}

async function readBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      throw new AnalyzeDocError(413, 'Image payload is too large.');
    }
    return parseJsonBody(req.body.trim());
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new AnalyzeDocError(413, 'Image payload is too large.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return parseJsonBody(raw);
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
    await verifyFirebaseBearerToken(req.headers.authorization);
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
    console.error('[vercel analyze-vehicle-doc]', err);
    sendJson(res, 500, { error: 'Failed to analyze vehicle document screenshot.' });
  }
}
