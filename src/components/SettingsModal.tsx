import { Modal } from './Modal';
import { Moon, Sun, ShieldCheck, LogOut, LogIn, User, Users } from 'lucide-react';
import type { AppSettings, PageView, UserRole } from '../types/fleet';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  userRole: UserRole;
  userName?: string | null;
  userEmail?: string | null;
  onToggleTheme: () => void;
  onChangeFontSize: (fs: 13 | 15 | 18) => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onNavigate: (page: PageView) => void;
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
  onToggleTheme,
  onChangeFontSize,
  onOpenLogin,
  onLogout,
  onNavigate,
}: SettingsModalProps) {
  const isAdmin = userRole === 'owner';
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
              {badge.text}
            </span>
          </div>
        )}

        <div>
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Appearance
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <span className="flex items-center gap-2.5">
              {settings.theme === 'dark' ? (
                <Moon className="h-4 w-4 text-lime-400" />
              ) : (
                <Sun className="h-4 w-4 text-amber-500" />
              )}
              <span>Color Theme</span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {settings.theme === 'dark' ? 'Dark → Light' : 'Light → Dark'}
            </span>
          </button>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Text Size
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { label: 'Small', value: 13 },
                { label: 'Normal', value: 15 },
                { label: 'Large', value: 18 },
              ] as const
            ).map((opt) => {
              const active = settings.fs === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeFontSize(opt.value)}
                  className={`py-2 px-3 rounded-lg text-sm font-semibold border transition-colors ${
                    active
                      ? 'border-lime-400 bg-lime-400 text-[#0c1206]'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Account &amp; Administration
          </span>
          {isAdmin ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate('users');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Users className="h-4 w-4 text-lime-500" />
                <span>Manage Users</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate('admin');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                <span>Open Admin Panel</span>
              </button>
            </>
          ) : (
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
