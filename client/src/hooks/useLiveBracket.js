import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { api } from '../api';

const POLL_MS = 2500;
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
    m.slot_min ?? null,
    m.match_no ?? null,
    m.venue ?? null,
    m.team_a?.name ?? null,
    m.team_b?.name ?? null,
    m.winner?.name ?? null,
  ]);
  return JSON.stringify(matches);
}

/** Compact version string for cheap cross-device change detection. */
export function bracketVersionFromData(data) {
  return (data?.matches || [])
    .map(
      (m) =>
        `${m.id}:${m.team_a_id ?? ''}:${m.team_b_id ?? ''}:${m.score_a ?? ''}:${m.score_b ?? ''}:${m.winner_id ?? ''}`
    )
    .join('|');
}

/**
 * Notify other tabs/windows that bracket data changed.
 * Optional `optimistic` match patch is applied immediately in listeners.
 */
export function notifyBracketUpdated(optimistic) {
  const ts = String(Date.now());
  try {
    localStorage.setItem(STORAGE_KEY, ts);
  } catch {
    /* ignore */
  }
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ type: 'bracket-updated', ts, optimistic: optimistic || null });
    channel.close();
  } catch {
    /* BroadcastChannel unsupported */
  }
}

function patchMatchInData(data, patch) {
  if (!data?.matches || !patch?.id) return data;
  const matches = data.matches.map((m) => {
    if (m.id !== patch.id) return m;
    const next = { ...m, ...patch };
    return next;
  });
  return { ...data, matches };
}

/* ── Module singleton so Home bracket + schedule share one poller ───────── */

let store = {
  data: null,
  loading: true,
  error: null,
  fingerprint: '',
  version: '',
};
const listeners = new Set();
let started = false;
let inFlight = false;
let timer = null;
let channel = null;

function emit() {
  listeners.forEach((listener) => listener());
}

function setStore(partial) {
  store = { ...store, ...partial };
  emit();
}

/** Apply an optimistic match patch into the shared live store (instant UI). */
export function applyOptimisticBracketMatch(patch) {
  if (!patch?.id || !store.data) {
    // Still seed a minimal structure if we have no data yet
    if (patch?.id) {
      const seeded = patchMatchInData(
        store.data || { rounds: ['R16', 'QF', 'SF', 'F'], matches: [], schedule_note: null },
        patch
      );
      // If matches empty, don't invent full bracket — wait for fetch
      if (store.data) {
        const nextFp = bracketFingerprint(seeded);
        setStore({
          data: seeded,
          fingerprint: nextFp,
          version: bracketVersionFromData(seeded),
          loading: false,
          error: null,
        });
      }
    }
    return;
  }
  const seeded = patchMatchInData(store.data, patch);
  const nextFp = bracketFingerprint(seeded);
  setStore({
    data: seeded,
    fingerprint: nextFp,
    version: bracketVersionFromData(seeded),
    loading: false,
    error: null,
  });
}

async function fetchBracket({ silent = false } = {}) {
  if (inFlight) return;
  inFlight = true;
  if (!silent) setStore({ loading: true, error: null });
  try {
    const result = await api.bracket();
    const nextFp = bracketFingerprint(result);
    const nextVer = bracketVersionFromData(result);
    if (nextFp !== store.fingerprint) {
      setStore({
        data: result,
        fingerprint: nextFp,
        version: nextVer,
        error: null,
        loading: false,
      });
    } else if (!silent) {
      setStore({ loading: false, error: null, version: nextVer });
    } else {
      setStore({ error: null, version: nextVer });
    }
  } catch (err) {
    if (!silent) setStore({ error: err.message || 'Something went wrong', loading: false });
  } finally {
    inFlight = false;
  }
}

async function checkVersionThenFetch() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (inFlight) return;
  try {
    const remote = await api.bracketVersion();
    const remoteVer = remote?.version || remote?.v || '';
    if (!remoteVer || remoteVer !== store.version) {
      await fetchBracket({ silent: true });
    }
  } catch {
    // Fall back to full poll if version endpoint unavailable
    await fetchBracket({ silent: true });
  }
}

function poll() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  checkVersionThenFetch();
}

function ensureStarted() {
  if (started || typeof window === 'undefined') return;
  started = true;
  fetchBracket({ silent: false });
  timer = window.setInterval(poll, POLL_MS);

  const onVisibility = () => {
    if (document.visibilityState === 'visible') poll();
  };
  const onFocus = () => poll();
  const onStorage = (event) => {
    if (event.key === STORAGE_KEY) poll();
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);
  window.addEventListener('storage', onStorage);

  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event) => {
      const optimistic = event?.data?.optimistic;
      if (optimistic?.id) {
        applyOptimisticBracketMatch(optimistic);
      }
      poll();
    };
  } catch {
    channel = null;
  }
}

function subscribe(listener) {
  ensureStarted();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return store;
}

/**
 * Live bracket feed: shared poller (~2.5s version check) while the tab is visible.
 * Pauses when hidden, refetches on focus / cross-tab notify.
 * Optimistic patches apply instantly via applyOptimisticBracketMatch / BroadcastChannel.
 */
export default function useLiveBracket() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const refetch = useCallback(() => fetchBracket({ silent: true }), []);
  const bootRef = useRef(false);
  useEffect(() => {
    if (!bootRef.current) {
      bootRef.current = true;
      ensureStarted();
    }
  }, []);
  return {
    data: snapshot.data,
    loading: snapshot.loading,
    error: snapshot.error,
    refetch,
  };
}
