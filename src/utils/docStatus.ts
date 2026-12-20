import type { VehicleDocRecord, VehicleDocumentItem } from '../types/fleet';

export type DocStatusKind = 'expired' | 'expiring' | 'valid' | 'lifetime' | 'unknown';

export interface DocStatusEval {
  kind: DocStatusKind;
  daysDiff: number;
  label: string;
  sublabel: string;
  formattedDate: string;
  sortWeight: number;
}

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Normalizes a vehicle plate for deduplication/merging (e.g. "WB 16 BG 9234" -> "WB16BG9234").
 */
export function normalizePlateKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/**
 * Returns true only for safe base64-encoded image data URLs.
 */
export function isSafeImageDataUrl(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  return /^data:image\/(png|jpe?g|webp|gif|heic|heif);base64,[A-Za-z0-9+/=]+$/i.test(
    trimmed
  );
}

/**
 * Returns the exact vehicle registration number cleanly trimmed and uppercased.
 */
export function formatVehiclePlate(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().toUpperCase();
}

export const MPARIVAHAN_STANDARD_DOCS = [
  { key: 'fitness', shortLabel: 'Fitness', fullLabel: 'Fitness Valid UpTo' },
  { key: 'tax', shortLabel: 'Tax', fullLabel: 'Tax Valid UpTo' },
  { key: 'insurance', shortLabel: 'Insurance', fullLabel: 'Insurance Valid UpTo' },
  { key: 'pucc', shortLabel: 'PUCC', fullLabel: 'PUCC Valid UpTo' },
  { key: 'permit', shortLabel: 'Permit', fullLabel: 'Permit Valid UpTo' },
] as const;

export function normalizeDocTypeKey(raw: string): string {
  const low = raw.trim().toLowerCase();
  if (low.includes('fit')) return 'fitness';
  if (low.includes('tax') || low.includes('mv')) return 'tax';
  if (low.includes('ins')) return 'insurance';
  if (low.includes('puc') || low.includes('pollut')) return 'pucc';
  if (low.includes('perm')) return 'permit';
  return low || 'document';
}

export function formatDocTypeFullLabel(raw: string): string {
  const key = normalizeDocTypeKey(raw);
  const found = MPARIVAHAN_STANDARD_DOCS.find((d) => d.key === key);
  return found ? found.fullLabel : raw.trim() || 'Document';
}

export function parseIsoDateLocal(iso: string): Date | null {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatDocDate(validUpto: string): string {
  const clean = validUpto.trim();
  if (!clean) return '—';
  if (/^(ltt|life\s*time|lifetime)$/i.test(clean)) return 'LTT (Lifetime)';
  const parsed = parseIsoDateLocal(clean);
  if (!parsed) return clean;
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS[parsed.getMonth()] || '';
  return `${dd}-${mon}-${parsed.getFullYear()}`;
}

export function computeVehicleAge(
  registrationDate?: string,
  referenceDate: Date = new Date()
): string {
  const clean = (registrationDate || '').trim();
  if (!clean) return '';
  const start = parseIsoDateLocal(clean);
  if (!start) return '';
  const end = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  if (end < start) return '0 Years & 0 months';

  let years = end.getFullYear() - start.getFullYear();
  let months = end.getMonth() - start.getMonth();
  if (end.getDate() < start.getDate()) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return '0 Years & 0 months';
  return `${years} Years & ${months} months`;
}

export function evaluateDocStatus(
  validUpto: string,
  referenceDate: Date = new Date()
): DocStatusEval {
  const clean = validUpto.trim();
  if (!clean) {
    return {
      kind: 'unknown',
      daysDiff: 99999,
      label: 'Unknown',
      sublabel: 'No date set',
      formattedDate: '—',
      sortWeight: 4,
    };
  }

  if (/^(ltt|life\s*time|lifetime)$/i.test(clean)) {
    return {
      kind: 'lifetime',
      daysDiff: 999999,
      label: 'Good Condition',
      sublabel: 'Good Condition (LTT)',
      formattedDate: 'LTT (Lifetime)',
      sortWeight: 3,
    };
  }

  const target = parseIsoDateLocal(clean);
  if (!target) {
    return {
      kind: 'unknown',
      daysDiff: 99999,
      label: 'Check Date',
      sublabel: clean,
      formattedDate: clean,
      sortWeight: 4,
    };
  }

  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const daysDiff = Math.round(
    (target.getTime() - todayMidnight.getTime()) / 86400000
  );
  const formattedDate = formatDocDate(clean);

  if (daysDiff < 0) {
    const overdue = Math.abs(daysDiff);
    return {
      kind: 'expired',
      daysDiff,
      label: 'Due · Expired',
      sublabel: `Expired ${overdue} day${overdue === 1 ? '' : 's'} ago · Due`,
      formattedDate,
      sortWeight: 0,
    };
  }

  if (daysDiff === 0) {
    return {
      kind: 'expiring',
      daysDiff: 0,
      label: 'Expiring Today',
      sublabel: 'Expires today · Due Soon',
      formattedDate,
      sortWeight: 1,
    };
  }

  // Yellow warning when expiring within 10 days (7–10 day window)
  if (daysDiff <= 10) {
    return {
      kind: 'expiring',
      daysDiff,
      label: 'Expiring Soon',
      sublabel: `Expiring in ${daysDiff} day${daysDiff === 1 ? '' : 's'}`,
      formattedDate,
      sortWeight: 1,
    };
  }

  return {
    kind: 'valid',
    daysDiff,
    label: 'Good Condition',
    sublabel: `Good Condition · ${daysDiff} days left`,
    formattedDate,
    sortWeight: 2,
  };
}

export interface FlattenedVehicleDoc {
  vehicle: string;
  detectedNumber?: string;
  item: VehicleDocumentItem;
  status: DocStatusEval;
}

export interface VehicleSummaryRow {
  key: string;
  displayVehicle: string;
  record: VehicleDocRecord;
  primaryItem: VehicleDocumentItem;
  primaryStatus: DocStatusEval;
  expiredCount: number;
  expiringCount: number;
  allEvaluated: Array<{ item: VehicleDocumentItem; status: DocStatusEval }>;
}

export function getVehicleSummaryRows(
  docs: Record<string, VehicleDocRecord> | undefined,
  referenceDate: Date = new Date()
): VehicleSummaryRow[] {
  if (!docs) return [];
  const rows: VehicleSummaryRow[] = [];

  for (const [key, record] of Object.entries(docs)) {
    if (!record || !Array.isArray(record.items) || record.items.length === 0) {
      continue;
    }

    const evaluated = record.items.map((item) => ({
      item,
      status: evaluateDocStatus(item.validUpto, referenceDate),
    }));

    evaluated.sort((a, b) => {
      if (a.status.sortWeight !== b.status.sortWeight) {
        return a.status.sortWeight - b.status.sortWeight;
      }
      return a.status.daysDiff - b.status.daysDiff;
    });

    const primary = evaluated[0];
    rows.push({
      key,
      displayVehicle: formatVehiclePlate(record.detectedNumber || record.vehicle || key),
      record,
      primaryItem: primary.item,
      primaryStatus: primary.status,
      expiredCount: evaluated.filter((x) => x.status.kind === 'expired').length,
      expiringCount: evaluated.filter((x) => x.status.kind === 'expiring').length,
      allEvaluated: evaluated,
    });
  }

  rows.sort((a, b) => {
    if (a.primaryStatus.sortWeight !== b.primaryStatus.sortWeight) {
      return a.primaryStatus.sortWeight - b.primaryStatus.sortWeight;
    }
    if (a.primaryStatus.daysDiff !== b.primaryStatus.daysDiff) {
      return a.primaryStatus.daysDiff - b.primaryStatus.daysDiff;
    }
    return a.displayVehicle.localeCompare(b.displayVehicle);
  });

  return rows;
}

export function getSortedVehicleDocAlerts(
  docs: Record<string, VehicleDocRecord> | undefined,
  referenceDate: Date = new Date()
) {
  const flat: FlattenedVehicleDoc[] = [];
  if (!docs) {
    return {
      items: flat,
      expiredCount: 0,
      expiringCount: 0,
      validCount: 0,
      lifetimeCount: 0,
      urgentItems: flat,
    };
  }

  for (const record of Object.values(docs)) {
    if (!record || !Array.isArray(record.items)) continue;
    const plate = formatVehiclePlate(record.detectedNumber || record.vehicle);
    for (const item of record.items) {
      flat.push({
        vehicle: plate,
        detectedNumber: record.detectedNumber,
        item,
        status: evaluateDocStatus(item.validUpto, referenceDate),
      });
    }
  }

  flat.sort((a, b) => {
    if (a.status.sortWeight !== b.status.sortWeight) {
      return a.status.sortWeight - b.status.sortWeight;
    }
    if (a.status.daysDiff !== b.status.daysDiff) {
      return a.status.daysDiff - b.status.daysDiff;
    }
    return a.vehicle.localeCompare(b.vehicle);
  });

  const expiredCount = flat.filter((x) => x.status.kind === 'expired').length;
  const expiringCount = flat.filter((x) => x.status.kind === 'expiring').length;
  const validCount = flat.filter((x) => x.status.kind === 'valid').length;
  const lifetimeCount = flat.filter((x) => x.status.kind === 'lifetime').length;
  const urgentItems = flat.filter(
    (x) => x.status.kind === 'expired' || x.status.kind === 'expiring'
  );

  return {
    items: flat,
    expiredCount,
    expiringCount,
    validCount,
    lifetimeCount,
    urgentItems,
  };
}

export async function prepareDocImages(file: File): Promise<{
  ocrDataUrl: string;
  thumbDataUrl: string;
}> {
  const readAsDataUrl = () =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Failed to read selected image'));
      };
      reader.onerror = () => reject(new Error('Failed to read selected image'));
      reader.readAsDataURL(file);
    });

  const drawAtWidth = (
    img: HTMLImageElement,
    maxWidth: number,
    mime: 'image/webp' | 'image/jpeg',
    qualities: number[],
    maxBytes?: number
  ): string => {
    const scale = Math.min(1, maxWidth / Math.max(1, img.width));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let out = canvas.toDataURL(mime, qualities[0]);
    // Verify browser actually encoded WebP (Safari older fallback returns PNG)
    if (mime === 'image/webp' && !out.startsWith('data:image/webp')) {
      return '';
    }
    if (maxBytes && out.length > maxBytes) {
      for (let i = 1; i < qualities.length; i++) {
        out = canvas.toDataURL(mime, qualities[i]);
        if (out.length <= maxBytes) break;
      }
    }
    return out;
  };

  const decodeImage = (): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      let settled = false;
      const img = new Image();
      const url = URL.createObjectURL(file);
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        resolve(null);
      }, 6000);

      img.onload = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });

  const raw = await readAsDataUrl();
  const img = await decodeImage();
  if (!img) {
    return {
      ocrDataUrl: raw,
      thumbDataUrl: raw.length <= 185000 ? raw : '',
    };
  }

  try {
    // High-clarity OCR payload
    const ocrDataUrl =
      drawAtWidth(img, 1080, 'image/webp', [0.86, 0.72]) ||
      drawAtWidth(img, 1080, 'image/jpeg', [0.84, 0.7]) ||
      raw;

    // 1. If the original screenshot already fits safely, store it byte-for-byte untouched (0 quality loss forever!)
    if (isSafeImageDataUrl(raw) && raw.length <= 185000) {
      return { ocrDataUrl, thumbDataUrl: raw };
    }

    // 2. Otherwise try crisp single-pass WebP (much smaller than PNG/JPEG at the same clarity)
    const candidates: string[] = [
      drawAtWidth(img, 1080, 'image/webp', [0.88, 0.8, 0.7, 0.58], 185000),
      drawAtWidth(img, 860, 'image/webp', [0.82, 0.7, 0.56, 0.44], 185000),
      drawAtWidth(img, 720, 'image/jpeg', [0.76, 0.64, 0.5, 0.38], 185000),
      drawAtWidth(img, 540, 'image/jpeg', [0.6, 0.48, 0.36], 185000),
    ];

    const best = candidates.find((c) => c && c.length <= 185000) || '';
    return {
      ocrDataUrl,
      thumbDataUrl: best,
    };
  } catch {
    return {
      ocrDataUrl: raw,
      thumbDataUrl: raw.length <= 185000 ? raw : '',
    };
  }
}
