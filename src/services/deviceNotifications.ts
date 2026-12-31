import { fetchWithTimeout } from '../utils/networkGuard';
import { createIdempotencyKey } from '../utils/idempotency';

const NOTIF_PREF_KEY = 'va_notif_pref_v1';
const NOTIF_SEEN_AT_KEY = 'va_notif_seen_at_v1';
const NOTIF_SENT_IDS_KEY = 'va_notif_sent_ids_v1';
const DAILY_ALERT_KEY = 'va_daily_alert_sent_v1';

export interface DeviceNotificationPrefs {
  enabled: boolean;
  sound: boolean;
}

export function isEmbeddedOrPreviewEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self !== window.top) return true;
  } catch {
    return true;
  }
  const host = (window.location?.hostname || '').toLowerCase();
  return (
    host.startsWith('ais-dev-') ||
    host.startsWith('ais-pre-') ||
    host.includes('ai.studio') ||
    host.includes('aistudio.google')
  );
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported() || isEmbeddedOrPreviewEnvironment()) return 'unsupported';
  return window.Notification.permission;
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function loadDeviceNotificationPrefs(): DeviceNotificationPrefs {
  try {
    const raw = localStorage.getItem(NOTIF_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeviceNotificationPrefs>;
      return {
        enabled: parsed.enabled !== false,
        sound: parsed.sound !== false,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { enabled: true, sound: true };
}

export function saveDeviceNotificationPrefs(prefs: DeviceNotificationPrefs): void {
  try {
    localStorage.setItem(NOTIF_PREF_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage write errors
  }
}

export function loadNotificationsSeenAt(): number {
  try {
    const val = Number(localStorage.getItem(NOTIF_SEEN_AT_KEY));
    if (Number.isFinite(val) && val > 0) return val;
  } catch {
    // Ignore storage errors
  }
  return 0;
}

export function saveNotificationsSeenAt(ts: number): void {
  try {
    localStorage.setItem(NOTIF_SEEN_AT_KEY, String(ts));
  } catch {
    // Ignore storage errors
  }
}

export function hasDispatchedNotifId(id: string): boolean {
  try {
    const raw = localStorage.getItem(NOTIF_SENT_IDS_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) && list.includes(id);
  } catch {
    return false;
  }
}

export function markDispatchedNotifId(id: string): void {
  try {
    const raw = localStorage.getItem(NOTIF_SENT_IDS_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    const next = Array.from(new Set([...(Array.isArray(list) ? list : []), id])).slice(-60);
    localStorage.setItem(NOTIF_SENT_IDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function shouldSendDailyReminder(key: string, todayStr: string): boolean {
  try {
    const raw = localStorage.getItem(DAILY_ALERT_KEY);
    const map: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return map[key] !== todayStr;
  } catch {
    return true;
  }
}

export function markDailyReminderSent(key: string, todayStr: string): void {
  try {
    const raw = localStorage.getItem(DAILY_ALERT_KEY);
    const map: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[key] = todayStr;
    localStorage.setItem(DAILY_ALERT_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export async function requestPhoneNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isNotificationSupported() || isEmbeddedOrPreviewEnvironment()) return 'unsupported';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return 'unsupported';
  }
}

function resolveAppUrl(relativeOrHashPath: string): string {
  const base = new URL('./', window.location.href);
  base.hash = '';
  base.search = '';
  try {
    const raw = (relativeOrHashPath || './').trim();
    if (!raw || raw.startsWith('//') || /^(javascript|data|vbscript|file|blob):/i.test(raw)) {
      return base.href;
    }
    const resolved = new URL(raw, base);
    if (resolved.origin !== base.origin) {
      return base.href;
    }
    return resolved.href;
  } catch {
    return base.href;
  }
}

export async function showDeviceNotification(params: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  privacyMode?: boolean;
}): Promise<boolean> {
  if (
    !isNotificationSupported() ||
    isEmbeddedOrPreviewEnvironment() ||
    window.Notification.permission !== 'granted'
  ) {
    return false;
  }

  const isPrivate = Boolean(params.privacyMode);
  const title = isPrivate ? 'Apna360' : params.title.trim() || 'Apna360';
  const body = isPrivate ? '' : params.body.trim();
  const logoUrl = resolveAppUrl('aa-icon-192.png?v=4');
  const rawUrl = params.url || './';
  const targetUrl = rawUrl.startsWith('#')
    ? resolveAppUrl(`./${rawUrl}`)
    : rawUrl.startsWith('/#')
      ? resolveAppUrl(`.${rawUrl}`)
      : resolveAppUrl(rawUrl);

  const options: NotificationOptions & { renotify?: boolean } = {
    body,
    icon: logoUrl,
    badge: logoUrl,
    tag: params.tag || `apna360-${Date.now()}`,
    renotify: true,
    data: { url: targetUrl },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1800)),
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall back to standard Notification constructor
  }

  try {
    new window.Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(660, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.11);
    gain1.gain.setValueAtTime(0.06, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.25);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 400);
  } catch {
    // Ignore audio context restrictions before user gesture
  }
}

export interface BrowserPushKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPublicConfig {
  configured: boolean;
  publicKey: string | null;
}

let cachedPushConfig: PushPublicConfig | null = null;
let pushConfigInFlight: Promise<PushPublicConfig> | null = null;

export function isPushSupported(): boolean {
  if (isEmbeddedOrPreviewEnvironment()) return false;
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isWebPushAvailable(): boolean {
  if (isEmbeddedOrPreviewEnvironment() || !isPushSupported()) return false;
  return cachedPushConfig?.configured === true;
}

export function detectDevicePlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  if (isIOSDevice()) return isStandalonePWA() ? 'iOS PWA' : 'iOS';
  if (/android/i.test(navigator.userAgent)) return 'Android';
  return 'Desktop';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export async function fetchPushConfig(): Promise<PushPublicConfig> {
  if (isEmbeddedOrPreviewEnvironment() || !isPushSupported()) {
    cachedPushConfig = { configured: false, publicKey: null };
    return cachedPushConfig;
  }
  if (cachedPushConfig !== null) return cachedPushConfig;
  if (pushConfigInFlight) return pushConfigInFlight;

  pushConfigInFlight = (async () => {
    try {
      const res = await fetchWithTimeout('/api/push-config', {
        method: 'GET',
        cache: 'no-store',
        timeoutMs: 4000,
        retries: 0,
      });
      if (!res.ok) {
        cachedPushConfig = { configured: false, publicKey: null };
        return cachedPushConfig;
      }
      const data = (await res.json()) as { configured?: unknown; publicKey?: unknown };
      const parsed: PushPublicConfig = {
        configured: Boolean(
          data.configured && typeof data.publicKey === 'string' && data.publicKey
        ),
        publicKey: typeof data.publicKey === 'string' && data.publicKey ? data.publicKey : null,
      };
      // Cache both positive and negative results to prevent retry loops when VAPID is unset.
      cachedPushConfig = parsed;
      return parsed;
    } catch {
      cachedPushConfig = { configured: false, publicKey: null };
      return cachedPushConfig;
    } finally {
      pushConfigInFlight = null;
    }
  })();

  return pushConfigInFlight;
}

export async function computePushSubId(uid: string, endpoint: string): Promise<string> {
  const raw = `${uid}|${endpoint}`;
  try {
    if (window.crypto?.subtle) {
      const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 24);
      return `sub_${hex}`;
    }
  } catch {
    // Fallback below
  }
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `sub_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export async function ensureBrowserPushSubscription(
  vapidPublicKey: string
): Promise<BrowserPushKeys | null> {
  if (!isPushSupported() || window.Notification.permission !== 'granted') return null;
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000)),
    ]);
    if (!reg || !('pushManager' in reg)) return null;

    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
    }

    const endpoint = subscription.endpoint;
    const p256dh = arrayBufferToBase64(subscription.getKey('p256dh'));
    const auth = arrayBufferToBase64(subscription.getKey('auth'));
    if (!endpoint || !p256dh || !auth) return null;
    return { endpoint, p256dh, auth };
  } catch {
    return null;
  }
}

export async function getActiveBrowserPushEndpoint(): Promise<string | null> {
  if (!isPushSupported()) return null;
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
    ]);
    if (!reg || !('pushManager' in reg)) return null;
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint || null;
  } catch {
    return null;
  }
}

export async function sendBackgroundWebPush(params: {
  idToken: string;
  subscriptions: Array<{
    id: string;
    uid: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    privacyMode: boolean;
  }>;
  title: string;
  body: string;
  url: string;
  tag?: string;
}): Promise<{ configured: boolean; expiredIds: string[] }> {
  if (
    isEmbeddedOrPreviewEnvironment() ||
    cachedPushConfig?.configured === false ||
    !params.idToken ||
    params.subscriptions.length === 0
  ) {
    return { configured: false, expiredIds: [] };
  }
  try {
    const idempotencyKey = createIdempotencyKey('push');
    const res = await fetchWithTimeout('/api/send-push', {
      method: 'POST',
      timeoutMs: 8000,
      retries: 0,
      idempotencyKey,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({
        subscriptions: params.subscriptions,
        title: params.title,
        body: params.body,
        url: params.url,
        tag: params.tag,
      }),
    });
    if (!res.ok) return { configured: false, expiredIds: [] };
    const data = (await res.json()) as { configured?: unknown; expiredIds?: unknown };
    return {
      configured: Boolean(data.configured),
      expiredIds: Array.isArray(data.expiredIds)
        ? data.expiredIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return { configured: false, expiredIds: [] };
  }
}
