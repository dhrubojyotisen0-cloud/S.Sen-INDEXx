/**
 * Normalizes and validates an external vehicle tracking URL (e.g. Google Find Hub or Google Maps).
 * Returns a safe http/https URL string, or empty string if missing or unsafe.
 */
export function normalizeSafeTrackingUrl(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Block dangerous schemes immediately
  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed)) {
    return '';
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    // Reject any other explicit unknown scheme (e.g. intent:, tel:, mailto:)
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      return '';
    }
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return '';
    }
    return parsed.toString().slice(0, 500);
  } catch {
    return '';
  }
}

export function sanitizeLinkedGmail(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 160);
}

export function isValidEmailHint(raw: string | undefined | null): boolean {
  const clean = sanitizeLinkedGmail(raw);
  return Boolean(clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean));
}

export const FIND_HUB_BASE_URL = 'https://www.google.com/android/find/';

/**
 * Direct Google Find Hub URL. On Android devices with the Google Find Hub app
 * installed, https://www.google.com/android/find/ triggers the native app via
 * Android App Links; on desktop/iOS it opens Find Hub in the browser.
 */
export function buildFindHubDirectUrl(gmail?: string | null): string {
  const clean = sanitizeLinkedGmail(gmail);
  if (isValidEmailHint(clean)) {
    return `${FIND_HUB_BASE_URL}?authuser=${encodeURIComponent(clean)}`;
  }
  return FIND_HUB_BASE_URL;
}

/**
 * Google AccountChooser URL pre-filled with the vehicle's individual Gmail that
 * redirects directly into Google Find Hub (or a specific shared tracking URL).
 */
export function buildFindHubAccountUrl(
  gmail: string,
  continueUrl: string = FIND_HUB_BASE_URL
): string {
  const clean = sanitizeLinkedGmail(gmail);
  if (!isValidEmailHint(clean)) {
    return continueUrl;
  }
  return `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(
    clean
  )}&continue=${encodeURIComponent(continueUrl)}`;
}

export interface ResolvedVehicleTracking {
  primaryUrl: string;
  accountUrl: string;
  gmail: string;
  mode: 'direct' | 'gmail';
}

export function resolveVehicleTrackingLink(vehicle: {
  linkedGmail?: string;
  trackingUrl?: string;
}): ResolvedVehicleTracking | null {
  const safeUrl = normalizeSafeTrackingUrl(vehicle.trackingUrl);
  const cleanGmail = sanitizeLinkedGmail(vehicle.linkedGmail);
  const validGmail = isValidEmailHint(cleanGmail);

  if (safeUrl) {
    return {
      primaryUrl: safeUrl,
      accountUrl: validGmail ? buildFindHubAccountUrl(cleanGmail, safeUrl) : '',
      gmail: cleanGmail,
      mode: 'direct',
    };
  }

  if (validGmail) {
    return {
      primaryUrl: buildFindHubDirectUrl(cleanGmail),
      accountUrl: buildFindHubAccountUrl(cleanGmail, FIND_HUB_BASE_URL),
      gmail: cleanGmail,
      mode: 'gmail',
    };
  }

  return null;
}
