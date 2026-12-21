import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';

// Shared by the lazily loaded heatmap and its container, so the container can reserve the plot's space
// without pulling the chart module into the initial chunk.

/** Size of the Plotly heatmap figure. */
export const PLOT_SIZE = { height: '90vh', maxHeight: 1300, minHeight: 'min(1300px, max(85vh, 45vw, 600px))' } as const;

/** Plot height of the rank totals chart below the heatmap. */
export const RANK_CHART_HEIGHT = 280;

/**
 * The height the heatmap figure resolves to, plus its caption row, plus the rank totals section (top margin and
 * padding, heading row, plot).
 */
export const PLOT_AREA_MIN_HEIGHT = `calc(max(min(90vh, 1300px), min(1300px, max(85vh, 45vw, 600px))) + 2.5rem + ${RANK_CHART_HEIGHT}px + 7.5rem)`;

/** On touch screens the plot and its caption start folded: the fold button (2.5rem with its margin) plus the rank totals section. */
export const FOLDED_AREA_MIN_HEIGHT = `calc(2.5rem + ${RANK_CHART_HEIGHT}px + 7.5rem)`;

/** Round step (1, 2 or 5 × 10^n) that splits `max` into about `count` intervals. */
export function niceStep(max: number, count: number) {
  const raw = max / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

const COARSE_QUERY = '(pointer: coarse)';
function subscribeCoarse(onChange: () => void) {
  const query = window.matchMedia(COARSE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** True on touch screens; false while rendering on the server. */
export function useCoarsePointer() {
  return useSyncExternalStore(
    subscribeCoarse,
    () => window.matchMedia(COARSE_QUERY).matches,
    () => false,
  );
}

/**
 * Calls `onTouch` with whether a touch or pen press landed inside `ref`. Mouse presses are left out: hover and its leave
 * already show and hide tooltips for a mouse.
 */
export function useTouchPress(ref: RefObject<HTMLElement | null>, onTouch: (inside: boolean) => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      onTouch(event.target instanceof Node && !!ref.current?.contains(event.target));
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [ref, onTouch, enabled]);
}

/**
 * A tapped chart tooltip has no pointer leave to close it. Returns a ref for the chart and whether the last touch
 * landed outside it, so the tooltip can be hidden until the chart is touched again. Moving a mouse (touch-screen
 * laptops) brings hover tooltips back.
 */
export function useOutsideTapDismiss<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [dismissed, setDismissed] = useState(false);
  const onTouch = useCallback((inside: boolean) => setDismissed(!inside), []);
  useTouchPress(ref, onTouch);
  useEffect(() => {
    if (!dismissed) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') setDismissed(false);
    };
    document.addEventListener('pointermove', onMove, true);
    return () => document.removeEventListener('pointermove', onMove, true);
  }, [dismissed]);
  return { ref, dismissed };
}
