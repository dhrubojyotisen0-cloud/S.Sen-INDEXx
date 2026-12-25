import { useEffect, useState } from 'react';

/**
 * Delays updating a value until the user stops typing for `delayMs` (default 350ms).
 * Prevents excessive Firestore queries or heavy table filtering on every keystroke.
 */
export function useDebouncedValue<T>(value: T, delayMs = 350): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
