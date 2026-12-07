import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { api } from '../api';

/** Match day starts 11 Dec 2026 00:00 Asia/Qatar — live score polling resumes then. */
export const MATCH_DAY_START_MS = Date.parse('2026-12-11T00:00:00+03:00');

const POLL_MS = 2500;
const CHANNEL = 'mmfl-bracket-updated';
const STORAGE_KEY = 'mmfl_bracket_updated_at';
const CACHE_KEY = 'mmfl_bracket_cache_v1';
/** Quiet background revalidation at most this often before match day (per tab visit still does one). */
const PRE_MATCH_REVALIDATE_TTL_MS = 6 * 60 * 60 * 1000;

export function isBracketLiveMode(now = Date.now()) {
  return now >= MATCH_DAY_START_MS;
}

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

function stripLogos(data) {
  if (!data || typeof data !== 'object') return data;
  return {
    ...data,
    matches: (data.matches || []).map((m) => {
      const next = { ...m };
      for (const key of ['team_a', 'team_b', 'winner']) {
        if (next[key] && typeof next[key] === 'object') {
          next[key] = { ...next[key], logo: null };
        }
      }
      return next;
    }),
  };
}

function readLocalCache() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.data?.matches) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalCache(data) {
  if (typeof window === 'undefined' || !data?.matches) return;
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        version: bracketVersionFromData(data),
        fingerprint: bracketFingerprint(data),
        data: stripLogos(data),
      })
    );
  } catch {
    /* quota / private mode — ignore */
  }
}

function clearLocalCache() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Notify other tabs/windows that bracket data changed.
 * Optional `optimistic` match patch is applied immediately in listeners.
 * Also invalidates this tab's localStorage cache and force-refetches the shared store.
 */
export function notifyBracketUpdated(optimistic) {
  clearLocalCache();
  if (optimistic?.id) {
    applyOptimisticBracketMatch(optimistic);
  }
  if (started) {
    fetchBracket({ silent: true, force: true });
  }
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

/* ── Module singleton so Home bracket + schedule share one loader ───────── */

const cachedBoot = typeof window !== 'undefined' ? readLocalCache() : null;

let store = {
  data: cachedBoot?.data || null,
  loading: !cachedBoot?.data,
  error: null,
  fingerprint: cachedBoot?.fingerprint || '',
  version: cachedBoot?.version || '',
};
const listeners = new Set();
let started = false;
let inFlight = false;
let timer = null;
let channel = null;
let visitRevalidated = false;
let lastQuietRevalidateAt = cachedBoot?.savedAt || 0;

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
    if (patch?.id) {
      const seeded = patchMatchInData(
        store.data || { rounds: ['R16', 'QF', 'SF', 'F'], matches: [], schedule_note: null },
        patch
      );
      if (store.data) {
        const nextFp = bracketFingerprint(seeded);
        setStore({
          data: seeded,
          fingerprint: nextFp,
          version: bracketVersionFromData(seeded),
          loading: false,
          error: null,
        });
        writeLocalCache(seeded);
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
  writeLocalCache(seeded);
}

async function fetchBracket({ silent = false, force = false } = {}) {
  if (inFlight) return;
  inFlight = true;
  if (!silent && !store.data) setStore({ loading: true, error: null });
  try {
    const result = await api.bracket({ force });
    const nextFp = bracketFingerprint(result);
    const nextVer = bracketVersionFromData(result);
    lastQuietRevalidateAt = Date.now();
    writeLocalCache(result);
    if (nextFp !== store.fingerprint || !store.data) {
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
      setStore({ error: null, version: nextVer, loading: false });
    }
  } catch (err) {
    if (!store.data) {
      setStore({ error: err.message || 'Something went wrong', loading: false });
    } else if (!silent) {
      setStore({ error: err.message || 'Something went wrong', loading: false });
    }
  } finally {
    inFlight = false;
  }
}

async function checkVersionThenFetch({ force = false } = {}) {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (inFlight) return;
  if (force) {
    clearLocalCache();
    await fetchBracket({ silent: true, force: true });
    return;
  }
  try {
    const remote = await api.bracketVersion();
    const remoteVer = remote?.version || remote?.v || '';
    if (!remoteVer || remoteVer !== store.version) {
      await fetchBracket({ silent: true, force: false });
    }
  } catch {
    await fetchBracket({ silent: true, force: false });
  }
}

function shouldQuietRevalidate() {
  if (isBracketLiveMode()) return true;
  if (!visitRevalidated) return true;
  return Date.now() - lastQuietRevalidateAt >= PRE_MATCH_REVALIDATE_TTL_MS;
}

function poll({ force = false } = {}) {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (force || isBracketLiveMode()) {
    checkVersionThenFetch({ force });
    return;
  }
  if (shouldQuietRevalidate()) {
    visitRevalidated = true;
    fetchBracket({ silent: true, force: false });
  }
}

function ensureLivePolling() {
  if (timer || typeof window === 'undefined') return;
  if (!isBracketLiveMode()) return;
  timer = window.setInterval(() => poll({ force: false }), POLL_MS);
}

function ensureStarted() {
  if (started || typeof window === 'undefined') return;
  started = true;

  // Stale-while-revalidate: cache already seeded into store; one quiet network pass.
  if (store.data) {
    setStore({ loading: false });
    if (shouldQuietRevalidate()) {
      visitRevalidated = true;
      fetchBracket({ silent: true, force: false });
    }
  } else {
    fetchBracket({ silent: false, force: false });
    visitRevalidated = true;
  }

  ensureLivePolling();
  // If page stays open past midnight into match day, start polling.
  if (!timer) {
    const delay = MATCH_DAY_START_MS - Date.now();
    if (delay > 0 && delay < 2147483647) {
      window.setTimeout(() => ensureLivePolling(), delay + 50);
    }
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') poll({ force: false });
  };
  const onFocus = () => poll({ force: false });
  const onStorage = (event) => {
    if (event.key === STORAGE_KEY) poll({ force: true });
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
      poll({ force: true });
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
 * Public bracket feed.
 * Before match day: localStorage SWR, no 2.5s polling, at most one quiet revalidate per visit/TTL.
 * Match day onward: version poll ~2.5s while visible for live scores.
 */
export default function useLiveBracket() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const refetch = useCallback(() => fetchBracket({ silent: true, force: true }), []);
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
