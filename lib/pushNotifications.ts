import * as webpush from 'web-push';

export interface PushSubscriptionInput {
  id?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  privacyMode?: boolean;
  uid?: string;
}

export interface SendPushResult {
  configured: boolean;
  sent: number;
  failed: number;
  expiredIds: string[];
  expiredEndpoints: string[];
}

export class PushRouteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const MAX_SUBSCRIPTIONS_PER_BATCH = 50;
const ALLOWED_PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
  'push.samsung.com',
  'push.opera.com',
];

let configuredPairKey = '';

function isPlaceholderEnvValue(val: string): boolean {
  if (!val) return true;
  const upper = val.toUpperCase();
  return upper.startsWith('MY_') || upper.startsWith('YOUR_') || upper === 'REPLACE_ME';
}

function getVapidEnv() {
  if (
    process.env.DISABLE_WEB_PUSH === 'true' ||
    process.env.AI_STUDIO_PREVIEW === 'true'
  ) {
    return { publicKey: '', privateKey: '', subject: '' };
  }
  const rawPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const rawPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const rawSubject = (process.env.VAPID_SUBJECT || '').trim();
  const publicKey = isPlaceholderEnvValue(rawPublic) ? '' : rawPublic;
  const privateKey = isPlaceholderEnvValue(rawPrivate) ? '' : rawPrivate;
  const subject = isPlaceholderEnvValue(rawSubject)
    ? 'mailto:dhrubojyoti.sen2003@gmail.com'
    : rawSubject;
  return { publicKey, privateKey, subject };
}

export function getPushPublicConfig(): { configured: boolean; publicKey: string | null } {
  const { publicKey, privateKey } = getVapidEnv();
  if (!publicKey || !privateKey) {
    return { configured: false, publicKey: null };
  }
  return { configured: true, publicKey };
}

function ensureWebPushConfigured(): boolean {
  const { publicKey, privateKey, subject } = getVapidEnv();
  if (!publicKey || !privateKey) return false;
  const sig = `${publicKey}|${privateKey}|${subject}`;
  if (configuredPairKey !== sig) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      configuredPairKey = sig;
    } catch {
      return false;
    }
  }
  return true;
}

function isAllowedPushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_PUSH_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

function normalizeSubscriptions(rawList: unknown): PushSubscriptionInput[] {
  if (!Array.isArray(rawList)) return [];
  const cleaned: PushSubscriptionInput[] = [];
  for (const raw of rawList.slice(0, MAX_SUBSCRIPTIONS_PER_BATCH)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const endpoint = typeof item.endpoint === 'string' ? item.endpoint.trim() : '';
    const p256dh = typeof item.p256dh === 'string' ? item.p256dh.trim() : '';
    const auth = typeof item.auth === 'string' ? item.auth.trim() : '';
    if (!endpoint || !p256dh || !auth) continue;
    if (endpoint.length > 1000 || p256dh.length > 200 || auth.length > 100) continue;
    if (!isAllowedPushEndpoint(endpoint)) continue;
    cleaned.push({
      id: typeof item.id === 'string' ? item.id.trim().slice(0, 128) : undefined,
      endpoint,
      p256dh,
      auth,
      privacyMode: Boolean(item.privacyMode),
      uid: typeof item.uid === 'string' ? item.uid.trim().slice(0, 128) : undefined,
    });
  }
  return cleaned;
}

function sanitizeRelativePushUrl(raw: unknown): string {
  if (typeof raw !== 'string') return './#home';
  const trimmed = raw.trim().slice(0, 120);
  if (!trimmed) return './#home';
  if (trimmed.startsWith('//') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return './#home';
  }
  if (trimmed.startsWith('#')) return `./${trimmed}`;
  if (trimmed.startsWith('/#')) return `.${trimmed}`;
  if (trimmed.startsWith('./') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return './#home';
}

function cleanPushText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

export async function sendWebPushBatch(input: {
  senderUid: string;
  subscriptions: unknown;
  title: unknown;
  body: unknown;
  url: unknown;
  tag: unknown;
}): Promise<SendPushResult> {
  if (!ensureWebPushConfigured()) {
    return { configured: false, sent: 0, failed: 0, expiredIds: [], expiredEndpoints: [] };
  }

  const title = cleanPushText(input.title, 120, 'Apna360');
  const body = cleanPushText(input.body, 240, '');
  const url = sanitizeRelativePushUrl(input.url);
  const tag = cleanPushText(input.tag, 80, `apna360-${Date.now()}`);

  const targets = normalizeSubscriptions(input.subscriptions).filter(
    (sub) => !sub.uid || sub.uid !== input.senderUid
  );

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];
  const expiredEndpoints: string[] = [];

  await Promise.allSettled(
    targets.map(async (sub) => {
      const payloadJson = JSON.stringify(
        sub.privacyMode
          ? {
              privacyMode: true,
              title: 'Apna360',
              body: '',
              url: './#home',
              tag,
            }
          : {
              privacyMode: false,
              title,
              body,
              url,
              tag,
            }
      );

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          payloadJson,
          {
            TTL: 86400,
            urgency: 'high',
          }
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          if (sub.id) expiredIds.push(sub.id);
          expiredEndpoints.push(sub.endpoint);
        }
      }
    })
  );

  return { configured: true, sent, failed, expiredIds, expiredEndpoints };
}
