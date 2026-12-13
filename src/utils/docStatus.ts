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
 * Returns the exact vehicle registration number cleanly trimmed and uppercased.
 */
export function formatVehiclePlate(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().toUpperCase();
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
  return `${dd} ${mon} ${parsed.getFullYear()}`;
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
      label: 'Active',
      sublabel: 'LTT',
      formattedDate: 'LTT',
      sortWeight: 3,
    };
  }

  const target = parseIsoDateLocal(clean);
  if (!target) {
    return {
      kind: 'unknown',
      daysDiff: 99999,
      label: 'Please Check',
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
      label: 'Date Expired',
      sublabel: `${overdue} day${overdue === 1 ? '' : 's'} ago`,
      formattedDate,
      sortWeight: 0,
    };
  }

  if (daysDiff === 0) {
    return {
      kind: 'expiring',
      daysDiff: 0,
      label: 'Please Check',
      sublabel: 'Expires today',
      formattedDate,
      sortWeight: 1,
    };
  }

  // Yellow warning when 1–2 weeks (up to 14 days) remaining
  if (daysDiff <= 14) {
    return {
      kind: 'expiring',
      daysDiff,
      label: 'Please Check',
      sublabel: `${daysDiff} day${daysDiff === 1 ? '' : 's'} left`,
      formattedDate,
      sortWeight: 1,
    };
  }

  return {
    kind: 'valid',
    daysDiff,
    label: 'Active',
    sublabel: `${daysDiff} days left`,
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

  const renderScaled = (maxWidth: number, quality: number) =>
    new Promise<string>((resolve, reject) => {
      let settled = false;
      const img = new Image();
      const url = URL.createObjectURL(file);

      const finishWithFallback = () => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        readAsDataUrl().then(resolve).catch(reject);
      };

      const timer = window.setTimeout(finishWithFallback, 4500);

      img.onload = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        try {
          const scale = Math.min(1, maxWidth / Math.max(1, img.width));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            readAsDataUrl().then(resolve).catch(reject);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const qualities = [quality, 0.62, 0.48, 0.36];
          let out = canvas.toDataURL('image/jpeg', qualities[0]);
          if (maxWidth <= 800 && out.length > 165000) {
            for (let i = 1; i < qualities.length; i++) {
              out = canvas.toDataURL('image/jpeg', qualities[i]);
              if (out.length <= 165000) break;
            }
          }
          URL.revokeObjectURL(url);
          resolve(out);
        } catch {
          URL.revokeObjectURL(url);
          readAsDataUrl().then(resolve).catch(reject);
        }
      };

      img.onerror = () => {
        window.clearTimeout(timer);
        finishWithFallback();
      };

      img.src = url;
    });

  const [ocrDataUrl, thumbDataUrl] = await Promise.all([
    renderScaled(960, 0.8),
    renderScaled(720, 0.72),
  ]);

  return { ocrDataUrl, thumbDataUrl };
}
