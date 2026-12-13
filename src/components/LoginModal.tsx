import React, { useState } from 'react';
import { Modal } from './Modal';
import { Lock } from 'lucide-react';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function LoginModal({ open, onClose, onSuccess }: LoginModalProps) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (userId === 'S.sen' && password === 'S.sen1111') {
      setError('');
      setUserId('');
      setPassword('');
      onSuccess();
    } else {
      setError('Incorrect User ID or password.');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Admin Login" maxWidthClass="max-w-sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
          <Lock className="h-4 w-4 text-blue-500 shrink-0" />
          <span>Sign in to edit locked entries, approve dues, and manage fleet settings.</span>
        </div>

        <div>
          <label
            htmlFor="admin-user-id"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
          >
            User ID
          </label>
          <input
            id="admin-user-id"
            type="text"
            autoComplete="off"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="Enter admin ID"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="admin-password"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
          >
            Password
          </label>
          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {error && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
          >
            Login
          </button>
        </div>
      </form>
    </Modal>
  );
}
