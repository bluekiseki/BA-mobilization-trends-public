import { useCallback, useEffect, useRef, useState } from 'react';
import { cdn } from '~/utils/cdn';
import { findPrecomputed, runSimDef, type SimBundle, type SimDef, type SimRunResult } from '~/features/event-planner/sim/simDefs';
import { runAsync } from '~/utils/runAsync';

const bundles = new Map<number, Promise<SimBundle>>();

/** Precomputed simulation results of one event; an empty bundle when the file is missing or fails to load. */
export function loadSimBundle(eventId: number): Promise<SimBundle> {
  const cached = bundles.get(eventId);
  if (cached) return cached;
  const request = (async (): Promise<SimBundle> => {
    try {
      const response = await fetch(cdn(`/sim/${eventId}.json`));
      if (!response.ok) return {};
      return await response.json<SimBundle>();
    } catch {
      bundles.delete(eventId); // retry on the next call after a network error
      return {};
    }
  })();
  bundles.set(eventId, request);
  return request;
}

/** 'precomputed' reads the CDN bundle (falling back to a local run on a miss); 'local' always simulates `runs` times. */
export type SimMode = 'precomputed' | 'local';

export async function cachedSim<A, O>(def: SimDef<A, O>, args: A, runs: number, eventId: number, mode: SimMode): Promise<SimRunResult<O>> {
  if (mode === 'precomputed') {
    const entry = findPrecomputed(def, args, await loadSimBundle(eventId));
    if (entry) return { output: entry.output, runs: entry.runs, precomputed: true };
  }
  return runAsync(() => runSimDef(def, args, runs));
}

/** The event's precomputed bundle for synchronous lookups; undefined until it has loaded. */
export function useSimBundle(eventId: number): SimBundle | undefined {
  const [loaded, setLoaded] = useState<{ eventId: number; bundle: SimBundle } | null>(null);
  useEffect(() => {
    let alive = true;
    void loadSimBundle(eventId).then((bundle) => {
      if (alive) setLoaded({ eventId, bundle });
    });
    return () => {
      alive = false;
    };
  }, [eventId]);
  return loaded?.eventId === eventId ? loaded.bundle : undefined;
}

/**
 * Smallest run count among a planner's precomputed entries (one per round or map), or null when any is missing.
 * Pass findPrecomputed results; an empty list (nothing to simulate) is null as well.
 */
export function minPrecomputedRuns(entries: ({ runs: number } | null)[]): number | null {
  if (entries.length === 0) return null;
  let min = Infinity;
  for (const entry of entries) {
    if (!entry) return null;
    min = Math.min(min, entry.runs);
  }
  return min;
}

/** Where the shown result came from. */
export interface SimSourceInfo {
  mode: SimMode;
  runs: number;
}

/**
 * cachedSim for each of `argsList` in turn (one per round or map). The source is precomputed only when every entry
 * was, with the smallest run count among them.
 */
export async function cachedSimAll<A, O>(def: SimDef<A, O>, argsList: A[], runs: number, eventId: number, mode: SimMode): Promise<{ outputs: O[]; source: SimSourceInfo }> {
  const outputs: O[] = [];
  let precomputed = true;
  let minRuns = Infinity;
  for (const args of argsList) {
    const run = await cachedSim(def, args, runs, eventId, mode);
    outputs.push(run.output);
    precomputed &&= run.precomputed;
    minRuns = Math.min(minRuns, run.runs);
  }
  return { outputs, source: { mode: precomputed ? 'precomputed' : 'local', runs: Number.isFinite(minRuns) ? minRuns : 0 } };
}

interface MarkedSource {
  settingsKey: string;
  info: SimSourceInfo;
}

// Marked sources per planner scope, so a remounted planner (tab switch) still knows where its kept result came from.
// Module-level like the results it describes, which do not survive a reload either.
const markedSourceCache = new Map<string, MarkedSource>();

/**
 * Tracks where a planner's shown result came from, and applies the precomputed result without a click when the
 * current settings (`settingsKey`) have one and there is no result for them. `hasResult` must mean "a result for the
 * current settings" (a result kept for other settings counts as missing), so a result of unknown origin (edited by
 * hand, restored) or a local run is never replaced.
 * `scope` identifies the planner and event (e.g. `treasure:123`); its marked source survives remounts and follows a
 * scope change without one.
 *
 * Every run, including `applyPrecomputed`, goes through `runSim(task, apply)`: the settings key is captured when the
 * run starts, and `apply(value, isCurrent)` stores the value and returns its source. `isCurrent` is false when the
 * settings changed during the run; a planner that keeps a single result should then drop the value and return null.
 * The source of a stale run is never marked, so it cannot mislabel the newer settings' result.
 */
export function useSimSource({
  scope,
  settingsKey,
  precomputedAvailable,
  hasResult,
  applyPrecomputed,
}: {
  scope: string;
  settingsKey: string;
  precomputedAvailable: boolean;
  hasResult: boolean;
  applyPrecomputed: () => void;
}): {
  source: SimSourceInfo | null;
  isRunning: boolean;
  runSim: <T>(task: () => Promise<T>, apply: (value: T, isCurrent: boolean) => SimSourceInfo | null) => void;
  clearSource: () => void;
} {
  // The cache is the store; the counter only re-renders after a write. Reading it by the current scope means an
  // event switch without a remount never shows the previous event's source.
  const [, setMarkedVersion] = useState(0);
  const marked = markedSourceCache.get(scope) ?? null;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const setMarked = useCallback((forScope: string, next: MarkedSource | null) => {
    if (next) markedSourceCache.set(forScope, next);
    else markedSourceCache.delete(forScope);
    setMarkedVersion((v) => v + 1);
  }, []);
  const settingsKeyRef = useRef(settingsKey);
  settingsKeyRef.current = settingsKey;
  const applyRef = useRef(applyPrecomputed);
  applyRef.current = applyPrecomputed;
  // Scope and settings key of an auto-apply in flight, so re-renders before it lands do not start another one.
  // The scope is part of it: an apply still loading for another event must not block this event's apply.
  const pendingRef = useRef<string | null>(null);
  // Runs in flight; overlapping runs keep the planner busy until the last one ends.
  const [runningCount, setRunningCount] = useState(0);

  const runSim = useCallback(
    <T>(task: () => Promise<T>, apply: (value: T, isCurrent: boolean) => SimSourceInfo | null) => {
      const key = settingsKeyRef.current;
      const runScope = scopeRef.current;
      setRunningCount((n) => n + 1);
      void task()
        .then((value) => {
          const isCurrent = settingsKeyRef.current === key && scopeRef.current === runScope;
          const info = apply(value, isCurrent);
          if (isCurrent && info) setMarked(runScope, { settingsKey: key, info });
        })
        .finally(() => {
          if (pendingRef.current === `${runScope}|${key}`) pendingRef.current = null;
          setRunningCount((n) => n - 1);
        });
    },
    [setMarked],
  );

  // For results the user edited by hand: no longer tied to a source, so they are kept like a restored result.
  const clearSource = useCallback(() => setMarked(scopeRef.current, null), [setMarked]);

  useEffect(() => {
    const pendingKey = `${scope}|${settingsKey}`;
    if (!precomputedAvailable || hasResult || pendingRef.current === pendingKey) return;
    pendingRef.current = pendingKey;
    applyRef.current();
  }, [scope, settingsKey, precomputedAvailable, hasResult]);

  return { source: marked?.settingsKey === settingsKey ? marked.info : null, isRunning: runningCount > 0, runSim, clearSource };
}
