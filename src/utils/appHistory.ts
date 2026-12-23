import type { PageView } from '../types/fleet';

export interface AppHistoryState {
  appPage: PageView;
  overlayId?: string;
}

interface OverlayEntry {
  id: string;
  onClose: () => void;
}

export const VALID_APP_PAGES: readonly PageView[] = [
  'home',
  'vehicle',
  'quick',
  'inc',
  'rev',
  'mt',
  'due',
  'docs',
  'tracking',
  'users',
  'admin',
];

export function isValidPage(val: string | null | undefined): val is PageView {
  return Boolean(val && (VALID_APP_PAGES as readonly string[]).includes(val));
}

export function getUrlForPage(targetPage: PageView): string {
  if (targetPage === 'tracking') return '/tracking';
  const rawPath = window.location.pathname || '/';
  const basePath = rawPath.replace(/\/+$/, '') === '/tracking' ? '/' : rawPath;
  const search = window.location.search || '';
  return targetPage === 'home'
    ? `${basePath}${search}`
    : `${basePath}${search}#${targetPage}`;
}

export function parsePageFromLocation(): PageView | null {
  try {
    const cleanPath = window.location.pathname.replace(/\/+$/, '');
    if (cleanPath === '/tracking') return 'tracking';
    const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
    if (isValidPage(rawHash)) return rawHash;
    if (!rawHash) return 'home';
  } catch {
    // Ignore location read errors
  }
  return null;
}

const overlayStack: OverlayEntry[] = [];
let overlaySeq = 0;
let programmaticBackPending = 0;
let currentPageRef: PageView = 'home';

export function setTrackedCurrentPage(page: PageView): void {
  currentPageRef = page;
}

export function initAppHistory(
  initialPage: PageView,
  onPopPage: (nextPage: PageView) => void
): () => void {
  currentPageRef = initialPage;

  try {
    const existing = window.history.state as Partial<AppHistoryState> | null;
    if (!existing?.appPage) {
      if (initialPage === 'home') {
        window.history.replaceState(
          { appPage: 'home' } satisfies AppHistoryState,
          '',
          getUrlForPage('home')
        );
      } else {
        // Seed Dashboard as the base entry so hardware/browser Back from a deep-linked
        // page (e.g. notification or /tracking) returns to Dashboard instead of closing.
        window.history.replaceState(
          { appPage: 'home' } satisfies AppHistoryState,
          '',
          getUrlForPage('home')
        );
        window.history.pushState(
          { appPage: initialPage } satisfies AppHistoryState,
          '',
          getUrlForPage(initialPage)
        );
      }
    }
  } catch {
    // Ignore history API errors in restricted environments
  }

  const handlePopState = (event: PopStateEvent) => {
    if (programmaticBackPending > 0) {
      programmaticBackPending--;
      return;
    }

    const nextState = event.state as Partial<AppHistoryState> | null;

    if (overlayStack.length > 0) {
      const topOverlay = overlayStack[overlayStack.length - 1];
      if (nextState?.overlayId !== topOverlay.id) {
        overlayStack.pop();
        topOverlay.onClose();
        if (nextState?.appPage && isValidPage(nextState.appPage) && nextState.appPage !== currentPageRef) {
          currentPageRef = nextState.appPage;
          onPopPage(nextState.appPage);
        }
        return;
      }
    }

    if (
      nextState?.overlayId &&
      !overlayStack.some((entry) => entry.id === nextState.overlayId)
    ) {
      try {
        window.history.back();
      } catch {
        // Ignore history back errors
      }
      return;
    }

    const targetPage =
      (nextState?.appPage && isValidPage(nextState.appPage) ? nextState.appPage : null) ||
      parsePageFromLocation() ||
      'home';

    currentPageRef = targetPage;
    onPopPage(targetPage);
  };

  const handleHashChange = () => {
    const locPage = parsePageFromLocation();
    if (!locPage || locPage === currentPageRef) return;

    currentPageRef = locPage;
    try {
      const existing = window.history.state as Partial<AppHistoryState> | null;
      if (existing?.appPage !== locPage) {
        window.history.replaceState(
          { appPage: locPage } satisfies AppHistoryState,
          '',
          getUrlForPage(locPage)
        );
      }
    } catch {
      // Ignore history API errors
    }
    onPopPage(locPage);
  };

  window.addEventListener('popstate', handlePopState);
  window.addEventListener('hashchange', handleHashChange);

  return () => {
    window.removeEventListener('popstate', handlePopState);
    window.removeEventListener('hashchange', handleHashChange);
  };
}

export function pushPageHistory(nextPage: PageView): void {
  currentPageRef = nextPage;
  try {
    const currentState = window.history.state as Partial<AppHistoryState> | null;
    if (overlayStack.length > 0 || currentState?.overlayId) {
      overlayStack.length = 0;
      window.history.replaceState(
        { appPage: nextPage } satisfies AppHistoryState,
        '',
        getUrlForPage(nextPage)
      );
    } else {
      window.history.pushState(
        { appPage: nextPage } satisfies AppHistoryState,
        '',
        getUrlForPage(nextPage)
      );
    }
  } catch {
    // Ignore history API errors
  }
}

export function replacePageHistory(nextPage: PageView): void {
  currentPageRef = nextPage;
  overlayStack.length = 0;
  try {
    window.history.replaceState(
      { appPage: nextPage } satisfies AppHistoryState,
      '',
      getUrlForPage(nextPage)
    );
  } catch {
    // Ignore history API errors
  }
}

function scheduleOrphanOverlayCleanup(): void {
  queueMicrotask(() => {
    try {
      const currentState = window.history.state as Partial<AppHistoryState> | null;
      if (
        currentState?.overlayId &&
        !overlayStack.some((entry) => entry.id === currentState.overlayId)
      ) {
        programmaticBackPending++;
        window.history.back();
      }
    } catch {
      programmaticBackPending = Math.max(0, programmaticBackPending - 1);
    }
  });
}

export function pushBackOverlay(onClose: () => void): () => void {
  const id = `ov_${++overlaySeq}`;

  try {
    const currentState = window.history.state as Partial<AppHistoryState> | null;
    const isOrphanedSlot =
      Boolean(currentState?.overlayId) &&
      !overlayStack.some((entry) => entry.id === currentState?.overlayId);

    overlayStack.push({ id, onClose });

    if (isOrphanedSlot) {
      window.history.replaceState(
        { appPage: currentPageRef, overlayId: id } satisfies AppHistoryState,
        '',
        window.location.href
      );
    } else {
      window.history.pushState(
        { appPage: currentPageRef, overlayId: id } satisfies AppHistoryState,
        '',
        window.location.href
      );
    }
  } catch {
    if (!overlayStack.some((entry) => entry.id === id)) {
      overlayStack.push({ id, onClose });
    }
  }

  return () => {
    const idx = overlayStack.findIndex((entry) => entry.id === id);
    if (idx === -1) return;
    overlayStack.splice(idx, 1);
    scheduleOrphanOverlayCleanup();
  };
}
