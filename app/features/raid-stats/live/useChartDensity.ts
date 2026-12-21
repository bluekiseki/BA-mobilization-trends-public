import { useSyncExternalStore } from 'react';

const NARROW_QUERY = '(max-width: 639px)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(NARROW_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function useIsNarrow(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}

export interface ChartDensity {
  readonly height: number;
  readonly margin: { top: number; right: number; bottom: number; left: number };
  readonly fontSize: number;
  readonly xTickCount: number;
  readonly yTickCount: number;
  readonly legendStyle: { fontSize: number };
}

/**
 * One shared look for every compact (card-sized) live chart: same margins, tick font, tick counts and
 * legend size, and a lower, sparser chart on narrow screens. Returns null for full-size charts, which
 * keep their own layout.
 *
 * `baseHeight` lets the hero chart (rank distribution) stay taller than the small supporting ones.
 */
export function useChartDensity(compact: boolean, baseHeight = 240): ChartDensity | null {
  const narrow = useIsNarrow();
  if (!compact) return null;
  return {
    height: narrow ? Math.round(baseHeight * 0.75) : baseHeight,
    margin: { top: 8, right: 8, bottom: 0, left: 0 },
    fontSize: 11,
    xTickCount: narrow ? 2 : 4,
    yTickCount: 3,
    legendStyle: { fontSize: 11 },
  };
}
