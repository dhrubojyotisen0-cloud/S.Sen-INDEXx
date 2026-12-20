import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { ADMIN_EMAIL } from '../firebase';
import type { AppState } from '../types/fleet';
import {
  SheetsAuthError,
  clearSheetsAccessToken,
  connectGoogleSheetsAccount,
  countUnsyncedIncomeEntries,
  createIncomeBackupSheet,
  extractSpreadsheetId,
  getSheetsAccessToken,
  linkExistingBackupSheet,
  loadSheetsLinkMeta,
  saveSheetsLinkMeta,
  syncAllIncomeToSheet,
  type GoogleSheetsLinkMeta,
} from '../services/googleSheetsBackup';
import { formatCompactDateTime } from '../utils/usageTracker';
import { lerpHex } from '../utils/targetPaceColor';

interface GoogleSheetsBackupPanelProps {
  state: AppState;
  uid: string;
  isOwner: boolean;
  paceMix?: number;
  onConfirm: (msg: string, action: () => void) => void;
  onNotice: (msg: string) => void;
}

function GoogleIcon() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

export function GoogleSheetsBackupPanel({
  state,
  uid,
  isOwner,
  paceMix = 0,
  onConfirm,
  onNotice,
}: GoogleSheetsBackupPanelProps) {
  const [meta, setMeta] = useState<GoogleSheetsLinkMeta | null>(() =>
    loadSheetsLinkMeta(uid)
  );
  const [sessionConnected, setSessionConnected] = useState<boolean>(() =>
    Boolean(getSheetsAccessToken())
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkInput, setLinkInput] = useState('');

  const unsyncedCount = useMemo(
    () => countUnsyncedIncomeEntries(state, meta),
    [state, meta]
  );

  if (!isOwner) return null;

  const ensureToken = async (): Promise<{ accessToken: string; email: string }> => {
    const existing = getSheetsAccessToken();
    if (existing) {
      setSessionConnected(true);
      return { accessToken: existing, email: ADMIN_EMAIL };
    }
    const conn = await connectGoogleSheetsAccount();
    setSessionConnected(true);
    return conn;
  };

  const handleCreateAndSync = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const { accessToken, email } = await ensureToken();
      const createdMeta = await createIncomeBackupSheet(accessToken, email);
      const syncResult = await syncAllIncomeToSheet({
        uid,
        state,
        meta: createdMeta,
        accessToken,
        sourceLabel: 'Initial Backup',
      });
      setMeta(syncResult.updatedMeta);
      setSessionConnected(true);
      onNotice(
        `Google Sheet created in ${email} with ${syncResult.appended} income rows synced.`
      );
    } catch (err: unknown) {
      if (err instanceof SheetsAuthError) {
        setSessionConnected(false);
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not create Google Sheet. Please allow pop-ups and try again.';
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = () => {
    if (!meta) return;
    const message =
      unsyncedCount > 0
        ? `Append ${unsyncedCount} new income entr${unsyncedCount === 1 ? 'y' : 'ies'} and refresh the Monthly Summary tab in "${meta.spreadsheetTitle}"? Existing rows in Income Log will NEVER be deleted.`
        : `Check "${meta.spreadsheetTitle}" for any missing rows and refresh the Monthly Summary revenue totals? Existing rows in Income Log will NEVER be deleted.`;

    onConfirm(message, async () => {
      setBusy(true);
      setErrorMsg(null);
      try {
        const { accessToken } = await ensureToken();
        const result = await syncAllIncomeToSheet({
          uid,
          state,
          meta,
          accessToken,
          sourceLabel: 'App Backup',
        });
        setMeta(result.updatedMeta);
        setSessionConnected(true);
        onNotice(
          result.appended > 0
            ? `Synced ${result.appended} new row${result.appended === 1 ? '' : 's'} to Google Sheets (${result.totalRowsInSheet} total saved).`
            : `Google Sheet is already up to date (${result.totalRowsInSheet} total saved).`
        );
      } catch (err: unknown) {
        if (err instanceof SheetsAuthError) {
          setSessionConnected(false);
        }
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to sync with Google Sheets.'
        );
      } finally {
        setBusy(false);
      }
    });
  };

  const handleReconnect = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await connectGoogleSheetsAccount();
      setSessionConnected(true);
      onNotice('Google Sheets connected for automatic append-only sync this session.');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not connect Google Sheets.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLinkExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(linkInput);
    if (!id) {
      setErrorMsg('Paste a valid Google Sheet link or Spreadsheet ID.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const { accessToken, email } = await ensureToken();
      const linked = await linkExistingBackupSheet(id, accessToken, email);
      saveSheetsLinkMeta(uid, linked);
      setMeta(linked);
      setLinkInput('');
      setShowLinkInput(false);
      onNotice(
        `Linked "${linked.spreadsheetTitle}" (${linked.lastSyncedRows} existing rows detected).`
      );
    } catch (err: unknown) {
      if (err instanceof SheetsAuthError) {
        setSessionConnected(false);
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not open that Google Sheet.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = () => {
    onConfirm(
      'Disconnect Google Sheets from this device? Your Google Sheet and all saved rows inside Google Drive will remain completely untouched.',
      () => {
        clearSheetsAccessToken();
        saveSheetsLinkMeta(uid, null);
        setMeta(null);
        setSessionConnected(false);
        onNotice('Google Sheets link removed from this device. Your Drive sheet is safe.');
      }
    );
  };

  const handleCopyLink = async () => {
    if (!meta?.spreadsheetUrl) return;
    try {
      await navigator.clipboard.writeText(meta.spreadsheetUrl);
      onNotice('Google Sheet link copied.');
    } catch {
      onNotice('Copy the link from your browser address bar after opening the Sheet.');
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl pace-tile-surface">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5"
              style={{ color: lerpHex('#10b981', '#f87171', paceMix) }}
              aria-hidden="true"
            >
              <rect x="4" y="3" width="16" height="18" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
              <line x1="4" y1="9" x2="20" y2="9" stroke="currentColor" strokeWidth="1.6" />
              <line x1="4" y1="14.5" x2="20" y2="14.5" stroke="currentColor" strokeWidth="1.6" />
              <line x1="10" y1="9" x2="10" y2="21" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Google Sheets Permanent Income Backup
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Admin-only (<span className="font-mono">{ADMIN_EMAIL}</span>) · Append-only ledger — deleting an entry in the app never removes it from your Sheet.
            </p>
          </div>
        </div>

        {meta && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
              sessionConnected
                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-300'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{sessionConnected ? 'Auto-Sync Active' : 'Reconnect to Sync'}</span>
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Not Linked Yet */}
      {!meta && (
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/45 p-4 space-y-3">
          <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <p>
              Creates two organized tabs in your Admin Google account:{' '}
              <strong className="text-slate-900 dark:text-white">Income Log</strong>{' '}
              (Date, Day, Month, Year, Vehicle Number, Amount) and{' '}
              <strong className="text-slate-900 dark:text-white">Monthly Summary</strong>{' '}
              (Total Income vs Target).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onConfirm(
                  `Create a new Google Sheet in ${ADMIN_EMAIL} and copy all current Income & Revenue records into it? Existing app data will not be modified.`,
                  () => {
                    void handleCreateAndSync();
                  }
                )
              }
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GoogleIcon />
              )}
              <span>Create &amp; Sync Google Sheet</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setShowLinkInput((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/80 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Link Existing Sheet</span>
            </button>
          </div>

          {showLinkInput && (
            <form onSubmit={handleLinkExisting} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                placeholder="Paste Google Sheet URL or ID"
                className="flex-1 min-w-[220px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg glass-btn-accent px-3.5 py-2 text-xs font-semibold text-[#0c1206] disabled:opacity-60 cursor-pointer"
              >
                Connect
              </button>
            </form>
          )}
        </div>
      )}

      {/* Linked State */}
      {meta && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/45 p-3.5 text-xs">
            <div className="min-w-0">
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Linked Sheet
              </span>
              <span className="block font-semibold text-slate-900 dark:text-white truncate">
                {meta.spreadsheetTitle}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Saved Rows
              </span>
              <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {meta.lastSyncedRows}
              </span>
              {unsyncedCount > 0 && (
                <span className="ml-2 text-[11px] font-mono tabular-nums text-amber-700 dark:text-amber-300">
                  ({unsyncedCount} new)
                </span>
              )}
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Last Synced
              </span>
              <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                {formatCompactDateTime(meta.lastSyncedAt)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={meta.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl glass-btn-accent px-3.5 py-2 text-xs font-semibold text-[#0c1206] whitespace-nowrap"
            >
              <span>Open Google Sheet</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>

            {!sessionConnected ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReconnect()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GoogleIcon />}
                <span>Reconnect &amp; Enable Auto-Sync</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleSyncNow}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/20 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Sync Now{unsyncedCount > 0 ? ` (${unsyncedCount})` : ''}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/80 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Link</span>
            </button>

            <button
              type="button"
              onClick={handleDisconnect}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              <Unlink className="h-3.5 w-3.5" />
              <span>Unlink</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
