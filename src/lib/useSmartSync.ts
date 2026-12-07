import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

interface UseSmartSyncOptions<T> {
  fetcher: () => Promise<T>;
  onData: (nextData: T, isInitial: boolean) => void;
  onFatalError?: (err: unknown) => void;
  intervalMs?: number;
  maxBackoffMs?: number;
  enabled?: boolean;
  hasInitialData?: boolean;
}

/**
 * Lightweight, visibility-aware background synchronization hook.
 * - Compares serialized snapshots before calling `onData` so screens update ONLY when data changes.
 * - Handles transient network failures cleanly with capped exponential backoff and safe retry.
 * - Pauses when the browser tab is hidden and performs an immediate catch-up sync on focus/visibility.
 */
export function useSmartSync<T>({
  fetcher,
  onData,
  onFatalError,
  intervalMs = 4000,
  maxBackoffMs = 30000,
  enabled = true,
  hasInitialData = false,
}: UseSmartSyncOptions<T>) {
  const [initialLoading, setInitialLoading] = useState(!hasInitialData);
  const [syncRetrying, setSyncRetrying] = useState(false);

  const fetcherRef = useRef(fetcher);
  const onDataRef = useRef(onData);
  const onFatalErrorRef = useRef(onFatalError);
  fetcherRef.current = fetcher;
  onDataRef.current = onData;
  onFatalErrorRef.current = onFatalError;

  const lastSignatureRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const failureCountRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const disposedRef = useRef(false);

  const commitIfChanged = useCallback((nextData: T, isInitial: boolean) => {
    let nextSig: string;
    try {
      nextSig = JSON.stringify(nextData);
    } catch {
      nextSig = String(Date.now());
    }
    if (isInitial || nextSig !== lastSignatureRef.current) {
      lastSignatureRef.current = nextSig;
      onDataRef.current(nextData, isInitial);
    }
  }, []);

  const syncOnce = useCallback(
    async (isInitial = false): Promise<boolean> => {
      if (disposedRef.current || inFlightRef.current) return false;
      inFlightRef.current = true;
      try {
        const result = await fetcherRef.current();
        if (disposedRef.current) return false;
        failureCountRef.current = 0;
        setSyncRetrying(false);
        commitIfChanged(result, isInitial);
        return true;
      } catch (err) {
        if (disposedRef.current) return false;
        failureCountRef.current += 1;

        const isAuthOrNotFound =
          err instanceof ApiError &&
          (err.status === 401 || err.status === 403 || err.status === 404);

        if (isInitial || isAuthOrNotFound) {
          onFatalErrorRef.current?.(err);
        } else {
          setSyncRetrying(true);
        }
        return false;
      } finally {
        inFlightRef.current = false;
        if (isInitial && !disposedRef.current) {
          setInitialLoading(false);
        }
      }
    },
    [commitIfChanged]
  );

  const markLocalMutation = useCallback((nextData: T) => {
    try {
      lastSignatureRef.current = JSON.stringify(nextData);
    } catch {
      lastSignatureRef.current = null;
    }
    failureCountRef.current = 0;
    setSyncRetrying(false);
  }, []);

  const hasInitialRef = useRef(hasInitialData);
  hasInitialRef.current = hasInitialData;

  useEffect(() => {
    disposedRef.current = false;
    lastSignatureRef.current = null;
    failureCountRef.current = 0;
    setInitialLoading(!hasInitialRef.current);
    setSyncRetrying(false);

    if (!enabled) {
      setInitialLoading(false);
      return;
    }

    const scheduleNext = () => {
      if (disposedRef.current) return;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const failures = failureCountRef.current;
      const delay =
        failures === 0
          ? intervalMs
          : Math.min(maxBackoffMs, intervalMs * Math.pow(2, Math.min(failures, 4)));

      timerRef.current = window.setTimeout(async () => {
        await syncOnce(false);
        scheduleNext();
      }, delay);
    };

    const runInitialAndStart = async () => {
      await syncOnce(true);
      scheduleNext();
    };

    runInitialAndStart();

    const handleVisibilityOrFocus = () => {
      if (disposedRef.current) return;
      if (document.visibilityState === 'visible') {
        syncOnce(false).then(() => scheduleNext());
      } else if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const handleOnline = () => {
      if (!disposedRef.current) {
        failureCountRef.current = 0;
        syncOnce(false).then(() => scheduleNext());
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      disposedRef.current = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [enabled, intervalMs, maxBackoffMs, syncOnce]);

  return {
    initialLoading,
    syncRetrying,
    syncNow: () => syncOnce(false),
    markLocalMutation,
  };
}
