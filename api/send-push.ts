import type { IncomingMessage, ServerResponse } from 'node:http';
import { AnalyzeDocError, verifyFirebaseBearerToken } from '../lib/analyzeVehicleDoc.js';
import { PushRouteError, sendWebPushBatch } from '../lib/pushNotifications.js';

interface VercelLikeRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse extends ServerResponse {
  status?: (code: number) => VercelLikeResponse;
  json?: (data: unknown) => void;
}

const MAX_BODY_BYTES = 256 * 1024;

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
      throw new PushRouteError(400, 'Invalid request payload.');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof PushRouteError) throw err;
    throw new PushRouteError(400, 'Invalid JSON request payload.');
  }
}

async function readBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      throw new PushRouteError(413, 'Payload too large.');
    }
    return parseJsonBody(req.body.trim());
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new PushRouteError(413, 'Payload too large.');
    }
    chunks.push(buf);
  }
  return parseJsonBody(Buffer.concat(chunks).toString('utf8').trim());
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const caller = await verifyFirebaseBearerToken(req.headers.authorization);
    const body = await readBody(req);
    const result = await sendWebPushBatch({
      senderUid: caller.uid,
      subscriptions: body.subscriptions,
      title: body.title,
      body: body.body,
      url: body.url,
      tag: body.tag,
    });
    sendJson(res, 200, result);
  } catch (err: unknown) {
    if (err instanceof AnalyzeDocError || err instanceof PushRouteError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    console.error('[vercel send-push]', err);
    sendJson(res, 500, { error: 'Failed to dispatch push notifications.' });
  }
}
