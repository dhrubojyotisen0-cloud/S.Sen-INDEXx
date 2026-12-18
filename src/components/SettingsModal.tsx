import type React from 'react';
import { Modal } from './Modal';
import {
  Moon,
  Sun,
  ShieldCheck,
  LogOut,
  LogIn,
  User,
  Users,
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  Cloud,
  HardDrive,
  Clock,
  DatabaseBackup,
} from 'lucide-react';
import type { AppSettings, BackupSource, PageView, UserRole } from '../types/fleet';
import { formatIstDateTime } from '../services/backupManager';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  userRole: UserRole;
  userName?: string | null;
  userEmail?: string | null;
  privacyMode: boolean;
  onTogglePrivacyMode: () => void;
  onOpenBackupManager: () => void;
  backupSummary: {
    latestBackupAt: number | null;
    latestUpdatedAt: number | null;
    latestSource: BackupSource | 'none';
    autoBackup2Am: boolean;
    missedScheduledRun: boolean;
  };
  onToggleAutoBackup2Am: () => void;
  onQuickBackupNow: () => void;
  backupBusy?: boolean;
  notifEnabled: boolean;
  onToggleNotifEnabled: () => void;
  tapSoundEnabled: boolean;
  onToggleTapSound: () => void;
  onToggleTheme: (event?: React.MouseEvent<HTMLButtonElement>) => void;
  onChangeFontSize: (fs: number) => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onNavigate: (page: PageView, options?: { event?: React.SyntheticEvent }) => void;
}

const ROLE_LABELS: Record<UserRole, { text: string; cls: string }> = {
  owner: {
    text: 'Owner',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  manager: {
    text: 'Manager',
    cls: 'bg-lime-500/15 text-lime-800 dark:text-lime-200',
  },
  viewer: {
    text: 'View Only',
    cls: 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
};

export function SettingsModal({
  open,
  onClose,
  settings,
  userRole,
  userName,
  userEmail,
  privacyMode,
  onTogglePrivacyMode,
  onOpenBackupManager,
  backupSummary,
  onToggleAutoBackup2Am,
  onQuickBackupNow,
  backupBusy = false,
  notifEnabled,
  onToggleNotifEnabled,
  tapSoundEnabled,
  onToggleTapSound,
  onToggleTheme,
  onChangeFontSize,
  onOpenLogin,
  onLogout,
  onNavigate,
}: SettingsModalProps) {
  const realIsAdmin = userRole === 'owner';
  const effectiveIsAdmin = realIsAdmin && !privacyMode;
  const badge = ROLE_LABELS[userRole];

  return (
    <Modal open={open} onClose={onClose} title="Display & Account Settings" maxWidthClass="max-w-sm">
      <div className="space-y-5">
        {(userName || userEmail) && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                <User className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400 shrink-0" />
                <span className="truncate">{userName || 'Signed-in User'}</span>
              </div>
              {userEmail && (
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {userEmail}
                </p>
              )}
            </div>
            <span className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md ${badge.cls}`}>
              {privacyMode ? 'Public View' : badge.text}
            </span>
          </div>
        )}

        {/* Privacy Toggle */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            Privacy
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={privacyMode}
            onClick={onTogglePrivacyMode}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {privacyMode ? (
                <EyeOff className="h-4 w-4 text-amber-500" />
              ) : (
                <Eye className="h-4 w-4 text-emerald-500" />
              )}
              <span>Privacy Mode (Hide Figures)</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {privacyMode ? 'On' : 'Off'}
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  privacyMode ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                    privacyMode ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </span>
          </button>
        </div>

        {/* Backup & Data Safety */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <DatabaseBackup className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400" />
              <span>Backup &amp; Safety</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                backupSummary.latestSource === 'cloud'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : backupSummary.latestSource === 'local'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {backupSummary.latestSource === 'cloud' ? (
                <Cloud className="h-2.5 w-2.5" />
              ) : backupSummary.latestSource === 'local' ? (
                <HardDrive className="h-2.5 w-2.5" />
              ) : (
                <Clock className="h-2.5 w-2.5" />
              )}
              {backupSummary.latestSource === 'cloud'
                ? 'Cloud-synced'
                : backupSummary.latestSource === 'local'
                ? 'Local-only'
                : 'No backup yet'}
            </span>
          </div>

          <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            <p className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Last backup:</span>
              <span className="font-mono font-semibold truncate">
                {formatIstDateTime(backupSummary.latestBackupAt)}
              </span>
            </p>
            <p className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Last updated:</span>
              <span className="font-mono truncate">
                {formatIstDateTime(backupSummary.latestUpdatedAt)}
              </span>
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={backupSummary.autoBackup2Am}
            onClick={onToggleAutoBackup2Am}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span>Daily Auto-Backup at 2:00 AM</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors ${
                backupSummary.autoBackup2Am ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                  backupSummary.autoBackup2Am ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={onQuickBackupNow}
              className="rounded-lg glass-btn-accent px-2.5 py-1.5 text-xs font-semibold text-[#0c1206] disabled:opacity-60 cursor-pointer"
            >
              {backupBusy ? 'Saving…' : 'Backup Now'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBackupManager();
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Export / Restore
            </button>
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Notifications
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={notifEnabled}
            onClick={onToggleNotifEnabled}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {notifEnabled ? (
                <Bell className="h-4 w-4 text-emerald-500" />
              ) : (
                <BellOff className="h-4 w-4 text-slate-400" />
              )}
              <span>Notifications</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {notifEnabled ? 'On' : 'Off'}
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  notifEnabled
                    ? 'bg-emerald-500'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                    notifEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </span>
          </button>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Sound Effects
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={tapSoundEnabled}
            onClick={onToggleTapSound}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {tapSoundEnabled ? (
                <Volume2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-400" />
              )}
              <span>Tap Sounds</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {tapSoundEnabled ? 'On' : 'Off'}
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  tapSoundEnabled
                    ? 'bg-emerald-500'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                    tapSoundEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </span>
          </button>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Appearance
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.theme === 'dark'}
            onClick={(e) => onToggleTheme(e)}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {settings.theme === 'dark' ? (
                <Moon className="h-4 w-4 text-lime-400" />
              ) : (
                <Sun className="h-4 w-4 text-amber-500" />
              )}
              <span>Dark Mode</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {settings.theme === 'dark' ? 'Dark' : 'Light'}
              </span>
              <span
                aria-hidden="true"
                data-theme-switch-track
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  settings.theme === 'dark'
                    ? 'bg-emerald-500'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                    settings.theme === 'dark' ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </span>
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="settings-text-size-slider"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Text Size
            </label>
            <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
              {settings.fs}px
            </span>
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5">
            <span
              aria-hidden="true"
              className="text-xs font-semibold text-slate-500 dark:text-slate-400 select-none"
            >
              A
            </span>
            <input
              id="settings-text-size-slider"
              type="range"
              min={12}
              max={20}
              step={0.5}
              value={settings.fs}
              aria-label="Text Size"
              onChange={(e) => onChangeFontSize(Number(e.target.value))}
              className="w-full h-1.5 rounded-full appearance-none bg-slate-300 dark:bg-slate-700 accent-lime-500 cursor-pointer"
            />
            <span
              aria-hidden="true"
              className="text-lg font-bold leading-none text-slate-800 dark:text-slate-100 select-none"
            >
              A
            </span>
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Account &amp; Administration
          </span>
          {effectiveIsAdmin ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  onClose();
                  onNavigate('users', { event: e });
                }}
                className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Users className="h-4 w-4 text-lime-500" />
                <span>Manage Users</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  onClose();
                  onNavigate('admin', { event: e });
                }}
                className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                <span>Open Admin Panel</span>
              </button>
            </>
          ) : !privacyMode ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLogin();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg glass-btn-accent px-3.5 py-2.5 text-sm font-semibold text-[#0c1206] transition-colors"
            >
              <LogIn className="h-4 w-4" />
              <span>Owner Switch / Login</span>
            </button>
          ) : (
            <p className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              Admin actions are hidden while Privacy Mode is active.
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              onLogout();
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/30 px-3.5 py-2.5 text-sm font-medium text-red-700 dark:text-red-400 hover:bg-red-100/70 dark:hover:bg-red-950/60 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
          <PWAInstallButton variant="full" />
        </div>
      </div>
    </Modal>
  );
}
