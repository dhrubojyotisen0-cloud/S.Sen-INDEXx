import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  pendingSyncCount?: number;
  syncing?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  pendingSyncCount = 0,
  syncing = false,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && pendingSyncCount <= 0 && !syncing) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition-colors ${
        !isOnline ? 'bg-amber-600/95' : 'bg-emerald-600/95'
      }`}
    >
      {!isOnline ? (
        <>
          <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
          <span>
            Offline Mode ·{' '}
            {pendingSyncCount > 0
              ? `${pendingSyncCount} ${pendingSyncCount === 1 ? 'entry' : 'entries'} held (auto-syncs when online)`
              : 'All data cached & ready'}
          </span>
        </>
      ) : (
        <>
          <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>
            Syncing {pendingSyncCount} offline {pendingSyncCount === 1 ? 'entry' : 'entries'}…
          </span>
        </>
      )}
    </div>
  );
};
