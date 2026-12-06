import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';

const POLL_MS = 7000;
const CHANNEL = 'mmfl-bracket-updated';
const STORAGE_KEY = 'mmfl_bracket_updated_at';

/** Stable fingerprint ignoring logos so polls don't thrash on large base64 fields. */
export function bracketFingerprint(data) {
  const matches = (data?.matches || []).map((m) => [
    m.id,
    m.round,
    m.position,
    m.team_a_id ?? null,
    m.team_b_id ?? null,
    m.score_a ?? null,
    m.score_b ?? null,
    m.winner_id ?? null,
    m.kickoff_at ?? null,
    m.venue ?? null,
    m.team_a?.name ?? null,
    m.team_b?.name ?? null,
    m.winner?.name ?? null,
  ]);
  return JSON.stringify(matches);
}

/** Notify other tabs/windows that bracket data changed (admin saves). */
export function notifyBracketUpdated() {
  const ts = String(Date.now());
  try {
    localStorage.setItem(STORAGE_KEY, ts);
  } catch {
    /* ignore */
  }
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ type: 'bracket-updated', ts });
    channel.close();
  } catch {
    /* BroadcastChannel unsupported */
  }
}

/**
 * Live bracket feed: initial fetch + poll while the tab is visible.
 * Pauses when hidden, refetches on focus / visibility / cross-tab notify.
 * Only updates React state when the fingerprint changes (no flicker).
 */
export default function useLiveBracket() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const fingerprintRef = useRef('');
  const inFlightRef = useRef(false);

  const applyResult = useCallback((result) => {
    const nextFp = bracketFingerprint(result);
    if (nextFp !== fingerprintRef.current) {
      fingerprintRef.current = nextFp;
      setData(result);
    }
  }, []);

  const fetchBracket = useCallback(
    async ({ silent = false } = {}) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const result = await api.bracket();
        applyResult(result);
        if (!silent) setError(null);
      } catch (err) {
        if (!silent) setError(err.message || 'Something went wrong');
      } finally {
        inFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [applyResult]
  );

  useEffect(() => {
    let cancelled = false;
    let timer = null;

    const safeFetch = (opts) => {
      if (cancelled) return;
      return fetchBracket(opts);
    };

    safeFetch({ silent: false });

    const poll = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      safeFetch({ silent: true });
    };

    timer = window.setInterval(poll, POLL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') poll();
    };
    const onFocus = () => poll();
    const onStorage = (event) => {
      if (event.key === STORAGE_KEY) poll();
    };

    let channel = null;
    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = () => poll();
    } catch {
      /* ignore */
    }

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
      if (channel) {
        try {
          channel.close();
        } catch {
          /* ignore */
        }
      }
    };
  }, [fetchBracket]);

  return {
    data,
    loading,
    error,
    refetch: () => fetchBracket({ silent: true }),
  };
}
