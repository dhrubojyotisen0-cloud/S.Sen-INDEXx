import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Modal } from './Modal';
import { ShieldCheck } from 'lucide-react';
import { ADMIN_EMAIL, auth, googleProvider, isVerifiedAdminUser } from '../firebase';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function LoginModal({ open, onClose, onSuccess }: LoginModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleAdminLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (isVerifiedAdminUser(cred.user)) {
        onSuccess();
      } else {
        setError(
          `Signed in as ${cred.user.email || 'operator'}. Owner Google account (${ADMIN_EMAIL}) is required for Admin Panel access.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Admin Sign-In" maxWidthClass="max-w-sm">
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <ShieldCheck className="h-4 w-4 text-lime-600 dark:text-lime-400 shrink-0 mt-0.5" />
          <span>
            Sign in with the verified owner Google account to edit locked entries, approve driver dues, delete mParivahan records, and manage fleet settings.
          </span>
        </div>

        {error && (
          <p
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleAdminLogin}
            className="glass-btn-accent px-4 py-2 text-sm font-semibold rounded-lg text-[#0c1206] disabled:opacity-60 transition-colors"
          >
            {loading ? 'Signing in…' : 'Switch to Owner Google'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
