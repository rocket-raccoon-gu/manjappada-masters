import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { api } from '../api';

/** Match day starts 11 Dec 2026 00:00 Asia/Qatar — live score polling resumes then. */
export const MATCH_DAY_START_MS = Date.parse('2026-12-11T00:00:00+03:00');

const POLL_MS = 2500;
const CHANNEL = 'mmfl-bracket-updated';
const STORAGE_KEY = 'mmfl_bracket_updated_at';
/** Legacy slim cache (logos stripped) — remove on read so refreshes don't paint initials. */
const LEGACY_LS_KEY = 'mmfl_bracket_cache_v1';
const IDB_NAME = 'mmfl-bracket-cache';
const IDB_STORE = 'entries';
/** Bump when public bracket display must ignore stale offline cache (e.g. team renames). */
const IDB_KEY = 'bracket_v6';
/** Quiet background revalidation at most this often before match day (per tab visit still does one). */
const PRE_MATCH_REVALIDATE_TTL_MS = 6 * 60 * 60 * 1000;

let bundledSnapshotPromise = null;

function loadBundledSnapshot() {
  if (!bundledSnapshotPromise) {
    bundledSnapshotPromise = import('../data/bracketSnapshot.json')
      .then((mod) => mod.default || mod)
      .catch(() => null);
  }
  return bundledSnapshotPromise;
}

function softErrorMessage(err) {
  const raw = String(err?.message || err || '');
  if (/D1_ERROR|exceeded D1|free tier|row write|row read|temporarily|503|unavailable/i.test(raw)) {
    return null; // keep UI clean when we already have cached/snapshot fixtures
  }
  return raw || null;
}

async function applyBundledSnapshot() {
  const snap = await loadBundledSnapshot();
  if (!snap?.matches?.length) return false;
  return applyCachedEntry({
    data: snap,
    fingerprint: bracketFingerprint(snap),
    version: bracketVersionFromData(snap),
    savedAt: 0,
  });
}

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
    m.pen_a ?? null,
    m.pen_b ?? null,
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

function openBracketDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
  });
}

async function readIdbCache() {
  try {
    const db = await openBracketDb();
    const entry = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (!entry?.data?.matches?.length) return null;
    return entry;
  } catch {
    return null;
  }
}

async function writeIdbCache(data) {
  if (!data?.matches?.length) return;
  const entry = {
    savedAt: Date.now(),
    version: bracketVersionFromData(data),
    fingerprint: bracketFingerprint(data),
    data,
  };
  try {
    const db = await openBracketDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(IDB_STORE).put(entry, IDB_KEY);
    });
  } catch {
    /* private mode / quota — ignore */
  }
}

function clearLegacyLocalStorageCache() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LEGACY_LS_KEY);
  } catch {
    /* ignore */
  }
}

async function clearIdbCache() {
  clearLegacyLocalStorageCache();
  try {
    const db = await openBracketDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
    });
  } catch {
    /* ignore */
  }
}

function clearLocalCache() {
  clearLegacyLocalStorageCache();
  // Fire-and-forget IDB clear
  clearIdbCache();
}

/**
 * Notify other tabs/windows that bracket data changed.
 * Optional `optimistic` match patch is applied immediately in listeners.
 * Also invalidates this tab's cache and force-refetches the shared store.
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

// Do not sync-boot from legacy logo-stripped localStorage (causes initials-only flash).
if (typeof window !== 'undefined') {
  clearLegacyLocalStorageCache();
}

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
let visitRevalidated = false;
let lastQuietRevalidateAt = 0;

function emit() {
  listeners.forEach((listener) => listener());
}

function setStore(partial) {
  store = { ...store, ...partial };
  emit();
}

function applyCachedEntry(entry) {
  if (!entry?.data?.matches?.length) return false;
  setStore({
    data: entry.data,
    fingerprint: entry.fingerprint || bracketFingerprint(entry.data),
    version: entry.version || bracketVersionFromData(entry.data),
    loading: false,
    error: null,
  });
  lastQuietRevalidateAt = entry.savedAt || Date.now();
  return true;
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
        writeIdbCache(seeded);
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
  writeIdbCache(seeded);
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
    writeIdbCache(result);
    if (nextFp !== store.fingerprint || !store.data) {
      setStore({
        data: result,
        fingerprint: nextFp,
        version: nextVer,
        error: null,
        loading: false,
      });
    } else {
      // Same pairings — still replace so logos from network win over any partial cache.
      setStore({
        data: result,
        fingerprint: nextFp,
        version: nextVer,
        error: null,
        loading: false,
      });
    }
  } catch (err) {
    // Prefer any known good fixtures over raw API / D1 quota errors.
    if (!store.data?.matches?.length) {
      const usedSnap = await applyBundledSnapshot();
      if (usedSnap) {
        setStore({ error: null, loading: false });
      } else {
        const soft = softErrorMessage(err);
        setStore({
          error: soft || 'Fixtures are temporarily unavailable. Please refresh shortly.',
          loading: false,
        });
      }
    } else {
      // Keep showing cached/snapshot data; never paint D1_ERROR for visitors.
      setStore({ error: null, loading: false });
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

  // Hydrate full bracket (with logos) from IndexedDB → bundled snapshot, then quiet revalidate.
  (async () => {
    const cached = await readIdbCache();
    if (cached) {
      applyCachedEntry(cached);
    } else {
      await applyBundledSnapshot();
    }
    if (store.data) {
      if (shouldQuietRevalidate()) {
        visitRevalidated = true;
        fetchBracket({ silent: true, force: false });
      }
    } else {
      visitRevalidated = true;
      await fetchBracket({ silent: false, force: false });
    }
  })();

  ensureLivePolling();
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
 * Before match day: IndexedDB SWR (keeps crest logos), no 2.5s polling,
 * at most one quiet revalidate per visit/TTL.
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
