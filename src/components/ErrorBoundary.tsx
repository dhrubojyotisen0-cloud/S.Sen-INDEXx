import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  firestoreInfo: FirestoreErrorInfo | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      firestoreInfo: null,
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    let parsed: FirestoreErrorInfo | null = null;
    try {
      const candidate = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (candidate && typeof candidate.error === 'string' && candidate.operationType) {
        parsed = candidate as FirestoreErrorInfo;
      }
    } catch {
      parsed = null;
    }

    return {
      hasError: true,
      errorMessage: parsed?.error || raw || 'Something went wrong.',
      firestoreInfo: parsed,
    };
  }

  render() {
    if (this.state.hasError) {
      const { errorMessage, firestoreInfo } = this.state;
      const isQuota = errorMessage.toLowerCase().includes('quota exceeded');

      return (
        <div className="glass-canvas min-h-screen flex items-center justify-center p-4 text-slate-900 dark:text-slate-100">
          <div className="glass-panel max-w-md w-full rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  {isQuota ? 'Database Daily Limit Reached' : 'Sync Interrupted'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Vehicle Accounts
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {isQuota
                ? 'Firebase daily free quota has been reached and resets automatically at midnight Pacific time.'
                : errorMessage}
            </p>

            {firestoreInfo?.path && (
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                {firestoreInfo.operationType.toUpperCase()} · {firestoreInfo.path}
              </p>
            )}

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="glass-btn-blue inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
            >
              <RotateCw className="h-4 w-4" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
