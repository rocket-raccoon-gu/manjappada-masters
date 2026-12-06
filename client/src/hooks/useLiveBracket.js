import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
    m.slot_min ?? null,
    m.match_no ?? null,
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

/* ── Module singleton so Home bracket + schedule share one poller ───────── */

let store = {
  data: null,
  loading: true,
  error: null,
  fingerprint: '',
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

async function fetchBracket({ silent = false } = {}) {
  if (inFlight) return;
  inFlight = true;
  if (!silent) setStore({ loading: true, error: null });
  try {
    const result = await api.bracket();
    const nextFp = bracketFingerprint(result);
    if (nextFp !== store.fingerprint) {
      setStore({ data: result, fingerprint: nextFp, error: null, loading: false });
    } else if (!silent) {
      setStore({ loading: false, error: null });
    } else {
      setStore({ error: null });
    }
  } catch (err) {
    if (!silent) setStore({ error: err.message || 'Something went wrong', loading: false });
  } finally {
    inFlight = false;
  }
}

function poll() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  fetchBracket({ silent: true });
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
    channel.onmessage = () => poll();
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
 * Live bracket feed: shared poller (~7s) while the tab is visible.
 * Pauses when hidden, refetches on focus / cross-tab notify.
 * Only updates when fingerprint changes (no flicker).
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
