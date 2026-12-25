import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import { ADMIN_EMAIL, auth, sheetsProvider } from '../firebase';
import { MONTHS, getTargetForMonth } from '../data/seed';
import type { AppState } from '../types/fleet';
import { fetchWithTimeout } from '../utils/networkGuard';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const META_STORAGE_PREFIX = 'va_gsheets_meta_v1_';
const INCOME_TAB_TITLE = 'Income Log';
const SUMMARY_TAB_TITLE = 'Monthly Summary';

export interface GoogleSheetsLinkMeta {
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
  ownerEmail: string;
  lastSyncedAt: number | null;
  lastSyncedRows: number;
  knownSyncKeys: string[];
}

export class SheetsAuthError extends Error {
  constructor(message = 'Google Sheets session expired. Please reconnect to sync.') {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

// Strict in-memory token cache (NEVER persisted to localStorage or sessionStorage)
let cachedSheetsAccessToken: string | null = null;
let authListenerBound = false;

function ensureAuthListener(): void {
  if (authListenerBound || typeof window === 'undefined') return;
  authListenerBound = true;
  onAuthStateChanged(auth, (user) => {
    if (!user || (user.email || '').toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      cachedSheetsAccessToken = null;
    }
  });
}

ensureAuthListener();

export function getSheetsAccessToken(): string | null {
  ensureAuthListener();
  return cachedSheetsAccessToken;
}

export function hasActiveSheetsSession(): boolean {
  return Boolean(getSheetsAccessToken());
}

export function clearSheetsAccessToken(): void {
  cachedSheetsAccessToken = null;
}

export async function connectGoogleSheetsAccount(): Promise<{
  accessToken: string;
  email: string;
}> {
  ensureAuthListener();
  const current = auth.currentUser;
  const result =
    current && (current.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()
      ? await reauthenticateWithPopup(current, sheetsProvider)
      : await signInWithPopup(auth, sheetsProvider);

  const signedEmail = (result.user?.email || '').trim().toLowerCase();
  if (signedEmail !== ADMIN_EMAIL.toLowerCase()) {
    cachedSheetsAccessToken = null;
    throw new Error(
      `Only the Admin Gmail (${ADMIN_EMAIL}) can connect the backup Google Sheet.`
    );
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error(
      'Could not obtain Google Sheets permission. Please allow Sheets access and try again.'
    );
  }

  cachedSheetsAccessToken = credential.accessToken;
  return {
    accessToken: credential.accessToken,
    email: signedEmail,
  };
}

function metaKey(uid: string): string {
  const safeUid = (uid || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
  return `${META_STORAGE_PREFIX}${safeUid}`;
}

export function loadSheetsLinkMeta(uid: string): GoogleSheetsLinkMeta | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(metaKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleSheetsLinkMeta>;
    if (
      !parsed ||
      typeof parsed.spreadsheetId !== 'string' ||
      !parsed.spreadsheetId.trim()
    ) {
      return null;
    }
    return {
      spreadsheetId: parsed.spreadsheetId.trim(),
      spreadsheetUrl:
        typeof parsed.spreadsheetUrl === 'string' && parsed.spreadsheetUrl.startsWith('https://')
          ? parsed.spreadsheetUrl
          : `https://docs.google.com/spreadsheets/d/${parsed.spreadsheetId.trim()}/edit`,
      spreadsheetTitle:
        typeof parsed.spreadsheetTitle === 'string' && parsed.spreadsheetTitle.trim()
          ? parsed.spreadsheetTitle.trim()
          : 'Apna360 — Income & Revenue Backup',
      ownerEmail:
        typeof parsed.ownerEmail === 'string' && parsed.ownerEmail.trim()
          ? parsed.ownerEmail.trim().toLowerCase()
          : ADMIN_EMAIL,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number' && Number.isFinite(parsed.lastSyncedAt)
          ? parsed.lastSyncedAt
          : null,
      lastSyncedRows:
        typeof parsed.lastSyncedRows === 'number' && Number.isFinite(parsed.lastSyncedRows)
          ? Math.max(0, Math.round(parsed.lastSyncedRows))
          : 0,
      knownSyncKeys: Array.isArray(parsed.knownSyncKeys)
        ? parsed.knownSyncKeys.filter((k): k is string => typeof k === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

export function saveSheetsLinkMeta(
  uid: string,
  meta: GoogleSheetsLinkMeta | null
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!meta) {
      window.localStorage.removeItem(metaKey(uid));
      return;
    }
    // Cap locally cached sync keys list to keep localStorage lightweight
    const trimmedKeys =
      meta.knownSyncKeys.length > 8000
        ? meta.knownSyncKeys.slice(-8000)
        : meta.knownSyncKeys;
    window.localStorage.setItem(
      metaKey(uid),
      JSON.stringify({
        spreadsheetId: meta.spreadsheetId,
        spreadsheetUrl: meta.spreadsheetUrl,
        spreadsheetTitle: meta.spreadsheetTitle,
        ownerEmail: meta.ownerEmail,
        lastSyncedAt: meta.lastSyncedAt,
        lastSyncedRows: meta.lastSyncedRows,
        knownSyncKeys: trimmedKeys,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const clean = input.trim();
  if (!clean) return null;
  const urlMatch = clean.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(clean)) return clean;
  return null;
}

export function buildIncomeSyncKey(
  ym: string,
  day: number,
  vehicle: string,
  amount: number
): string {
  return `${ym}|${day}|${vehicle.trim()}|${Math.round(amount * 100) / 100}`;
}

export function formatIstTimestamp(date: Date = new Date()): string {
  try {
    return date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return date.toISOString();
  }
}

export interface IncomeLogEntryRow {
  syncKey: string;
  ym: string;
  day: number;
  monthName: string;
  year: number;
  vehicle: string;
  amount: number;
  dateFormatted: string;
}

export function collectIncomeEntriesFromState(state: AppState): IncomeLogEntryRow[] {
  const out: IncomeLogEntryRow[] = [];
  for (const [ym, monthMap] of Object.entries(state.inc || {})) {
    if (!/^\d{4}-\d{2}$/.test(ym) || !monthMap) continue;
    const [yearNum, monthNum] = ym.split('-').map(Number);
    const monthName = MONTHS[(monthNum || 1) - 1] || ym;
    for (const [cellKey, rawVal] of Object.entries(monthMap)) {
      const amount = Number(rawVal);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const pipeIdx = cellKey.indexOf('|');
      if (pipeIdx <= 0) continue;
      const day = Number(cellKey.slice(0, pipeIdx));
      const vehicle = cellKey.slice(pipeIdx + 1).trim();
      if (!Number.isFinite(day) || day < 1 || day > 31 || !vehicle) continue;
      const dateFormatted = `${String(day).padStart(2, '0')}-${String(monthNum).padStart(2, '0')}-${yearNum}`;
      out.push({
        syncKey: buildIncomeSyncKey(ym, day, vehicle, amount),
        ym,
        day,
        monthName,
        year: yearNum,
        vehicle,
        amount,
        dateFormatted,
      });
    }
  }
  out.sort((a, b) => {
    if (a.ym !== b.ym) return a.ym.localeCompare(b.ym);
    if (a.day !== b.day) return a.day - b.day;
    return a.vehicle.localeCompare(b.vehicle);
  });
  return out;
}

export function countUnsyncedIncomeEntries(
  state: AppState,
  meta: GoogleSheetsLinkMeta | null
): number {
  const entries = collectIncomeEntriesFromState(state);
  if (!meta) return entries.length;
  const known = new Set(meta.knownSyncKeys);
  return entries.filter((e) => !known.has(e.syncKey)).length;
}

function toIncomeSheetRow(
  entry: IncomeLogEntryRow,
  status: 'Synced' | 'Updated',
  source: string,
  loggedAt: string
): Array<string | number> {
  return [
    entry.dateFormatted,
    entry.day,
    entry.monthName,
    entry.year,
    entry.vehicle,
    entry.amount,
    status,
    source,
    loggedAt,
    entry.syncKey,
  ];
}

function buildMonthlySummaryMatrix(state: AppState): Array<Array<string | number>> {
  const entries = collectIncomeEntriesFromState(state);
  const byMonth = new Map<string, { total: number; count: number }>();
  for (const e of entries) {
    const prev = byMonth.get(e.ym) || { total: 0, count: 0 };
    byMonth.set(e.ym, { total: prev.total + e.amount, count: prev.count + 1 });
  }
  const nowLabel = formatIstTimestamp();
  const rows: Array<Array<string | number>> = [
    [
      'Month Key',
      'Month',
      'Year',
      'Total Income (Rs)',
      'Monthly Target (Rs)',
      'Difference (Rs)',
      'Entries Count',
      'Last Synced (IST)',
    ],
  ];
  const sortedMonths = Array.from(byMonth.keys()).sort();
  for (const ym of sortedMonths) {
    const [yr, mo] = ym.split('-').map(Number);
    const agg = byMonth.get(ym)!;
    const target = getTargetForMonth(ym, state.target, state.targetHistory);
    rows.push([
      ym,
      MONTHS[(mo || 1) - 1] || ym,
      yr,
      agg.total,
      target,
      agg.total - target,
      agg.count,
      nowLabel,
    ]);
  }
  return rows;
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetchWithTimeout(url, {
    ...init,
    timeoutMs: 20_000,
    retries: 2,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    cachedSheetsAccessToken = null;
    throw new SheetsAuthError();
  }

  if (!res.ok) {
    let msg = `Google Sheets request failed (${res.status}).`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body?.error?.message) msg = body.error.message;
    } catch {
      // keep default msg
    }
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

const INCOME_HEADERS = [
  'Date',
  'Day',
  'Month',
  'Year',
  'Vehicle Number',
  'Amount (Rs)',
  'Status',
  'Source',
  'Logged At (IST)',
  'Sync Key',
];

const SUMMARY_HEADERS = [
  'Month Key',
  'Month',
  'Year',
  'Total Income (Rs)',
  'Monthly Target (Rs)',
  'Difference (Rs)',
  'Entries Count',
  'Last Synced (IST)',
];

function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function buildHeaderStyleRequests(sheetId: number, colCount: number) {
  return [
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.08, green: 0.32, blue: 0.18 },
            textFormat: {
              foregroundColor: { red: 1, green: 1, blue: 1 },
              bold: true,
              fontSize: 10,
            },
            verticalAlignment: 'MIDDLE',
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
      },
    },
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: { frozenRowCount: 1 },
        },
        fields: 'gridProperties.frozenRowCount',
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: 0,
          endIndex: 1,
        },
        properties: { pixelSize: 34 },
        fields: 'pixelSize',
      },
    },
  ];
}

export async function createIncomeBackupSheet(
  accessToken: string,
  ownerEmail: string
): Promise<GoogleSheetsLinkMeta> {
  const title = 'Apna360 — Income & Revenue Backup';
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title,
        locale: 'en_IN',
        timeZone: 'Asia/Kolkata',
      },
      sheets: [
        {
          properties: {
            title: INCOME_TAB_TITLE,
            gridProperties: { frozenRowCount: 1, columnCount: 10, rowCount: 500 },
          },
        },
        {
          properties: {
            title: SUMMARY_TAB_TITLE,
            gridProperties: { frozenRowCount: 1, columnCount: 8, rowCount: 100 },
          },
        },
      ],
    }),
  });

  const incomeSheetId =
    created.sheets?.find((s) => s.properties?.title === INCOME_TAB_TITLE)
      ?.properties?.sheetId ?? 0;
  const summarySheetId =
    created.sheets?.find((s) => s.properties?.title === SUMMARY_TAB_TITLE)
      ?.properties?.sheetId ?? 1;

  // Write headers + style headers nicely
  await sheetsFetch(
    `${SHEETS_API_BASE}/${created.spreadsheetId}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `${quoteSheetName(INCOME_TAB_TITLE)}!A1:J1`,
            values: [INCOME_HEADERS],
          },
          {
            range: `${quoteSheetName(SUMMARY_TAB_TITLE)}!A1:H1`,
            values: [SUMMARY_HEADERS],
          },
        ],
      }),
    }
  );

  await sheetsFetch(
    `${SHEETS_API_BASE}/${created.spreadsheetId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          ...buildHeaderStyleRequests(incomeSheetId, 10),
          ...buildHeaderStyleRequests(summarySheetId, 8),
        ],
      }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    spreadsheetTitle: created.properties?.title || title,
    ownerEmail: ownerEmail.toLowerCase(),
    lastSyncedAt: null,
    lastSyncedRows: 0,
    knownSyncKeys: [],
  };
}

async function ensureRequiredTabs(
  spreadsheetId: string,
  accessToken: string
): Promise<{ title: string; url: string }> {
  const meta = await sheetsFetch<{
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(
    `${SHEETS_API_BASE}/${spreadsheetId}?fields=spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    accessToken
  );

  const existingTitles = new Set(
    (meta.sheets || []).map((s) => s.properties?.title || '')
  );
  const requests: Array<Record<string, unknown>> = [];

  if (!existingTitles.has(INCOME_TAB_TITLE)) {
    requests.push({
      addSheet: {
        properties: {
          title: INCOME_TAB_TITLE,
          gridProperties: { frozenRowCount: 1, columnCount: 10, rowCount: 500 },
        },
      },
    });
  }
  if (!existingTitles.has(SUMMARY_TAB_TITLE)) {
    requests.push({
      addSheet: {
        properties: {
          title: SUMMARY_TAB_TITLE,
          gridProperties: { frozenRowCount: 1, columnCount: 8, rowCount: 100 },
        },
      },
    });
  }

  if (requests.length > 0) {
    const added = await sheetsFetch<{
      replies?: Array<{
        addSheet?: { properties?: { sheetId?: number; title?: string } };
      }>;
    }>(`${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ requests }),
    });

    const valueData: Array<{ range: string; values: Array<Array<string>> }> = [];
    const styleReqs: Array<Record<string, unknown>> = [];
    for (const rep of added.replies || []) {
      const t = rep.addSheet?.properties?.title;
      const sid = rep.addSheet?.properties?.sheetId;
      if (t === INCOME_TAB_TITLE && typeof sid === 'number') {
        valueData.push({
          range: `${quoteSheetName(INCOME_TAB_TITLE)}!A1:J1`,
          values: [INCOME_HEADERS],
        });
        styleReqs.push(...buildHeaderStyleRequests(sid, 10));
      } else if (t === SUMMARY_TAB_TITLE && typeof sid === 'number') {
        valueData.push({
          range: `${quoteSheetName(SUMMARY_TAB_TITLE)}!A1:H1`,
          values: [SUMMARY_HEADERS],
        });
        styleReqs.push(...buildHeaderStyleRequests(sid, 8));
      }
    }

    if (valueData.length > 0) {
      await sheetsFetch(
        `${SHEETS_API_BASE}/${spreadsheetId}/values:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data: valueData }),
        }
      );
    }
    if (styleReqs.length > 0) {
      await sheetsFetch(
        `${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ requests: styleReqs }),
        }
      );
    }
  }

  return {
    title: meta.properties?.title || 'Apna360 — Income & Revenue Backup',
    url:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

export async function linkExistingBackupSheet(
  spreadsheetId: string,
  accessToken: string,
  ownerEmail: string
): Promise<GoogleSheetsLinkMeta> {
  const info = await ensureRequiredTabs(spreadsheetId, accessToken);
  const existingKeys = await readExistingSyncKeys(spreadsheetId, accessToken);
  return {
    spreadsheetId,
    spreadsheetUrl: info.url,
    spreadsheetTitle: info.title,
    ownerEmail: ownerEmail.toLowerCase(),
    lastSyncedAt: Date.now(),
    lastSyncedRows: existingKeys.size,
    knownSyncKeys: Array.from(existingKeys),
  };
}

async function readExistingSyncKeys(
  spreadsheetId: string,
  accessToken: string
): Promise<Set<string>> {
  const range = encodeURIComponent(`${quoteSheetName(INCOME_TAB_TITLE)}!J2:J`);
  const resp = await sheetsFetch<{ values?: Array<Array<string>> }>(
    `${SHEETS_API_BASE}/${spreadsheetId}/values/${range}`,
    accessToken
  );
  const keys = new Set<string>();
  for (const row of resp.values || []) {
    const k = String(row?.[0] || '').trim();
    if (k) keys.add(k);
  }
  return keys;
}

export async function syncAllIncomeToSheet(params: {
  uid: string;
  state: AppState;
  meta: GoogleSheetsLinkMeta;
  accessToken: string;
  sourceLabel?: string;
}): Promise<{
  appended: number;
  totalRowsInSheet: number;
  updatedMeta: GoogleSheetsLinkMeta;
}> {
  const { uid, state, meta, accessToken, sourceLabel = 'App Backup' } = params;
  await ensureRequiredTabs(meta.spreadsheetId, accessToken);

  const remoteKeys = await readExistingSyncKeys(meta.spreadsheetId, accessToken);
  const entries = collectIncomeEntriesFromState(state);
  const existingDayVehiclePrefixes = new Set<string>();
  remoteKeys.forEach((k) => {
    const parts = k.split('|');
    if (parts.length >= 3) {
      existingDayVehiclePrefixes.add(`${parts[0]}|${parts[1]}|${parts[2]}`);
    }
  });

  const loggedAt = formatIstTimestamp();
  const rowsToAppend: Array<Array<string | number>> = [];
  const nextKeys = new Set<string>(remoteKeys);

  for (const entry of entries) {
    if (remoteKeys.has(entry.syncKey)) continue;
    const prefix = `${entry.ym}|${entry.day}|${entry.vehicle}`;
    const isUpdate = existingDayVehiclePrefixes.has(prefix);
    rowsToAppend.push(
      toIncomeSheetRow(entry, isUpdate ? 'Updated' : 'Synced', sourceLabel, loggedAt)
    );
    nextKeys.add(entry.syncKey);
    existingDayVehiclePrefixes.add(prefix);
  }

  // Append-only: NEVER delete or modify existing rows in Income Log
  if (rowsToAppend.length > 0) {
    const range = encodeURIComponent(`${quoteSheetName(INCOME_TAB_TITLE)}!A:J`);
    await sheetsFetch(
      `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ values: rowsToAppend }),
      }
    );
  }

  // Update Monthly Summary revenue overview tab (safe derived totals)
  const summaryMatrix = buildMonthlySummaryMatrix(state);
  const summaryRange = encodeURIComponent(`${quoteSheetName(SUMMARY_TAB_TITLE)}!A1:H`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${summaryRange}:clear`,
    accessToken,
    { method: 'POST', body: JSON.stringify({}) }
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${encodeURIComponent(
      `${quoteSheetName(SUMMARY_TAB_TITLE)}!A1:H${summaryMatrix.length}`
    )}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: summaryMatrix }),
    }
  );

  const updatedMeta: GoogleSheetsLinkMeta = {
    ...meta,
    lastSyncedAt: Date.now(),
    lastSyncedRows: nextKeys.size,
    knownSyncKeys: Array.from(nextKeys),
  };
  saveSheetsLinkMeta(uid, updatedMeta);

  return {
    appended: rowsToAppend.length,
    totalRowsInSheet: nextKeys.size,
    updatedMeta,
  };
}

/**
 * Silent append-only backup for a single newly saved/approved positive income entry.
 * Only runs when the Owner already connected Google Sheets in this browser session.
 * Never deletes or overwrites any existing row in the spreadsheet.
 */
export async function tryAutoAppendIncomeToSheet(params: {
  uid: string;
  ym: string;
  day: number;
  vehicle: string;
  amount: number | null;
  source: string;
}): Promise<'appended' | 'skipped' | 'auth_expired' | 'error'> {
  const { uid, ym, day, vehicle, amount, source } = params;
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return 'skipped';

  const token = getSheetsAccessToken();
  if (!token) return 'skipped';

  const meta = loadSheetsLinkMeta(uid);
  if (!meta?.spreadsheetId) return 'skipped';

  const [yearNum, monthNum] = ym.split('-').map(Number);
  if (!Number.isFinite(yearNum) || !Number.isFinite(monthNum)) return 'skipped';

  const syncKey = buildIncomeSyncKey(ym, day, vehicle, amount);
  if (meta.knownSyncKeys.includes(syncKey)) return 'skipped';

  const prefix = `${ym}|${day}|${vehicle.trim()}|`;
  const isUpdate = meta.knownSyncKeys.some((k) => k.startsWith(prefix));
  const entry: IncomeLogEntryRow = {
    syncKey,
    ym,
    day,
    monthName: MONTHS[(monthNum || 1) - 1] || ym,
    year: yearNum,
    vehicle: vehicle.trim(),
    amount,
    dateFormatted: `${String(day).padStart(2, '0')}-${String(monthNum).padStart(2, '0')}-${yearNum}`,
  };

  try {
    const range = encodeURIComponent(`${quoteSheetName(INCOME_TAB_TITLE)}!A:J`);
    await sheetsFetch(
      `${SHEETS_API_BASE}/${meta.spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          values: [
            toIncomeSheetRow(entry, isUpdate ? 'Updated' : 'Synced', source, formatIstTimestamp()),
          ],
        }),
      }
    );

    const nextKeys = [...meta.knownSyncKeys, syncKey];
    saveSheetsLinkMeta(uid, {
      ...meta,
      lastSyncedAt: Date.now(),
      lastSyncedRows: nextKeys.length,
      knownSyncKeys: nextKeys,
    });
    return 'appended';
  } catch (err) {
    if (err instanceof SheetsAuthError) return 'auth_expired';
    return 'error';
  }
}
