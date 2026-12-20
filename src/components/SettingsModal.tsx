import type React from 'react';
import { useEffect, useState } from 'react';
import { Modal } from './Modal';
import {
  Moon,
  Sun,
  LogOut,
  ArrowLeftRight,
  User,
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  DatabaseBackup,
  Share2,
  Check,
} from 'lucide-react';
import type { AppSettings, BackupSource, PageView, UserRole } from '../types/fleet';
import { PWAInstallButton } from './PWAInstallButton';

async function copyShareUrlSafely(url: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fallback below for restricted iframe or HTTP contexts
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, url.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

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
  onSwitchAccount: () => void;
  lastAccountRole?: UserRole | null;
  onLogout: () => void;
  onNavigate: (page: PageView, options?: { event?: React.SyntheticEvent }) => void;
  onNotice?: (msg: string) => void;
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
    text: 'General',
    cls: 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
};

function ToggleSwitch({
  checked,
  dataThemeSwitchTrack = false,
}: {
  checked: boolean;
  dataThemeSwitchTrack?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      {...(dataThemeSwitchTrack ? { 'data-theme-switch-track': '' } : {})}
      className={`box-border relative inline-flex h-[22px] w-[42px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-250 ease-out ${
        checked
          ? 'bg-emerald-500'
          : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`block h-[16px] w-[16px] rounded-full bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] will-change-transform ${
          checked ? 'translate-x-[20px]' : 'translate-x-0'
        }`}
      />
    </span>
  );
}

export function SettingsModal({
  open,
  onClose,
  settings,
  userRole,
  userName,
  userEmail,
  privacyMode,
  onTogglePrivacyMode,
  onOpenBackupManager: _onOpenBackupManager,
  backupSummary,
  onToggleAutoBackup2Am,
  onQuickBackupNow: _onQuickBackupNow,
  backupBusy: _backupBusy = false,
  notifEnabled,
  onToggleNotifEnabled,
  tapSoundEnabled,
  onToggleTapSound,
  onToggleTheme,
  onChangeFontSize,
  onOpenLogin: _onOpenLogin,
  onSwitchAccount,
  lastAccountRole = null,
  onLogout,
  onNavigate: _onNavigate,
  onNotice,
}: SettingsModalProps) {
  const badge = ROLE_LABELS[userRole];
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    if (!linkCopied) return undefined;
    const t = window.setTimeout(() => setLinkCopied(false), 2200);
    return () => window.clearTimeout(t);
  }, [linkCopied]);

  const handleShareCopyLink = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}`;
    const copied = await copyShareUrlSafely(shareUrl);
    if (copied) {
      setLinkCopied(true);
      onNotice?.('App link copied! Paste it on WhatsApp or anywhere to share.');
    } else {
      onNotice?.(`Copy link to share: ${shareUrl}`);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Account & Settings" maxWidthClass="max-w-sm">
      <div className="space-y-4">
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
              {badge.text}
            </span>
          </div>
        )}

        <div className="space-y-2.5">
          {/* Backup Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={backupSummary.autoBackup2Am}
            onClick={onToggleAutoBackup2Am}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <DatabaseBackup
                className={`h-4 w-4 ${
                  backupSummary.autoBackup2Am ? 'text-emerald-500' : 'text-slate-400'
                }`}
              />
              <span>Backup</span>
            </span>
            <ToggleSwitch checked={backupSummary.autoBackup2Am} />
          </button>

          {/* Notifications Toggle */}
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
            <span className="inline-flex items-center gap-2.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {notifEnabled ? 'On' : 'Off'}
              </span>
              <ToggleSwitch checked={notifEnabled} />
            </span>
          </button>

          {/* Tap Sounds Toggle */}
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
            <span className="inline-flex items-center gap-2.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {tapSoundEnabled ? 'On' : 'Off'}
              </span>
              <ToggleSwitch checked={tapSoundEnabled} />
            </span>
          </button>

          {/* Dark Mode Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={settings.theme === 'dark'}
            onClick={(e) => onToggleTheme(e)}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {settings.theme === 'dark' ? (
                <Moon className="h-4 w-4 text-emerald-500" />
              ) : (
                <Sun className="h-4 w-4 text-emerald-500" />
              )}
              <span>Dark Mode</span>
            </span>
            <span className="inline-flex items-center gap-2.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {settings.theme === 'dark' ? 'Dark' : 'Light'}
              </span>
              <ToggleSwitch checked={settings.theme === 'dark'} dataThemeSwitchTrack />
            </span>
          </button>

          {/* Privacy Mode Toggle (least used — placed at the bottom of the list) */}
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
              <span>Privacy Mode</span>
            </span>
            <ToggleSwitch checked={privacyMode} />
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
          <button
            type="button"
            onClick={() => {
              onLogout();
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/30 px-3.5 py-2.5 text-sm font-medium text-red-700 dark:text-red-400 hover:bg-red-100/70 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onSwitchAccount();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <ArrowLeftRight className="h-4 w-4 text-emerald-500" />
              <span>Switch Account</span>
            </span>
            {lastAccountRole && (
              <span
                className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md ${ROLE_LABELS[lastAccountRole].cls}`}
              >
                {ROLE_LABELS[lastAccountRole].text}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleShareCopyLink()}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {linkCopied ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Share2 className="h-4 w-4 text-emerald-500" />
              )}
              <span>{linkCopied ? 'Link Copied' : 'Share App'}</span>
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {linkCopied ? 'Ready to paste' : 'Copy Link'}
            </span>
          </button>
          <PWAInstallButton variant="full" />
        </div>
      </div>
    </Modal>
  );
}
