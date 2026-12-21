import type { IncomingMessage, ServerResponse } from 'node:http';
import { getPushPublicConfig } from '../lib/pushNotifications.js';

interface VercelLikeRequest extends IncomingMessage {
  method?: string;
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

export default function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  sendJson(res, 200, getPushPublicConfig());
}
