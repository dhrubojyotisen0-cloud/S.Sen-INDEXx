const NOTIF_PREF_KEY = 'va_notif_pref_v1';
const NOTIF_SEEN_AT_KEY = 'va_notif_seen_at_v1';
const NOTIF_SENT_IDS_KEY = 'va_notif_sent_ids_v1';
const DAILY_ALERT_KEY = 'va_daily_alert_sent_v1';

export interface DeviceNotificationPrefs {
  enabled: boolean;
  sound: boolean;
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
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
  if (!isNotificationSupported()) return 'unsupported';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

function resolveAppUrl(relativeOrHashPath: string): string {
  try {
    const base = new URL('./', window.location.href);
    base.hash = '';
    base.search = '';
    return new URL(relativeOrHashPath, base).href;
  } catch {
    return relativeOrHashPath;
  }
}

export async function showDeviceNotification(params: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  privacyMode?: boolean;
}): Promise<boolean> {
  if (!isNotificationSupported() || window.Notification.permission !== 'granted') {
    return false;
  }

  const isPrivate = Boolean(params.privacyMode);
  const title = isPrivate ? 'APNA AUTO' : params.title.trim() || 'APNA AUTO';
  const body = isPrivate ? '' : params.body.trim();
  const logoUrl = resolveAppUrl('aa-icon-192.png');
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
    tag: params.tag || `apna-auto-${Date.now()}`,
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
