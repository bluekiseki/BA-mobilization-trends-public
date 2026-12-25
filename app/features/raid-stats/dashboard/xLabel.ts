import { useSyncExternalStore } from 'react';

export type XLabelKind = 'score' | 'time';

// One text line per selected part (score, then time), preceded by the difficulty name on a tier's first tick.
// Stacking lines keeps every label short enough to stay horizontal, so no axis margin has to grow for it.
export const xLabelLines = (kinds: ReadonlySet<XLabelKind>, score: string, time: string, prefix?: string, timeDecimals = 0): string[] => {
  const lines: string[] = [];
  if (prefix) lines.push(prefix);
  if (kinds.has('score')) lines.push(score);
  // Fractions of a second are noise unless the labels need them; the tooltip still has the exact range.
  if (kinds.has('time')) lines.push(time.replace(/\.\d+$/, (fraction) => (timeDecimals > 0 ? fraction.slice(0, timeDecimals + 1) : '')));
  return lines;
};

export const formatScoreInMillions = (score: number, precision = 3): string => `${(score / 1_000_000).toFixed(precision)}M`;

// Decimals needed to tell apart two labels that are `step` points of score away from each other.
export const scorePrecision = (step: number): number => Math.max(3, 6 - Math.floor(Math.log10(Math.max(1, step))));

// Same for clear times that are `step` seconds away from each other: whole seconds are enough from one second up.
export const timePrecision = (step: number): number => (step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step))));

const NARROW_QUERY = '(max-width: 639px)';

const subscribeNarrow = (onChange: () => void) => {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

// Horizontal labels are wider than angled ones, so narrow screens get fewer ticks to avoid overlap.
// Re-evaluates when the viewport crosses the breakpoint (resize, rotation).
export const useXTickCount = (): number =>
  useSyncExternalStore(
    subscribeNarrow,
    () => (window.matchMedia(NARROW_QUERY).matches ? 5 : 10),
    () => 10,
  );

// Room for the stacked label lines (difficulty name, score, time) below the plot.
export const X_AXIS_HEIGHT = 56;
