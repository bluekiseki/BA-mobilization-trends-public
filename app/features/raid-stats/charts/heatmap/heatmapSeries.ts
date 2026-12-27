import type { RaidInfo } from '~/types/data';
import type { DifficultyName } from '~/utils/difficultyPolicy';

export interface HeatmapSeries {
  x: string[];
  y: string[];
  z: (number | null)[][];
  breakdowns: { grade: number; counts: number[][] }[];
  raidLabels: string[];
  /** Per selected grade, in stacking order. */
  bars: { grade: number; top: number[]; right: number[] }[];
  /** Per raid (column), its clear counts by difficulty; they place each rank bin within the difficulties. */
  raidCnts: (RaidInfo['Cnt'] | undefined)[];
  /** Difficulties the chart counts, under the difficulty filter */
  includedDifficulties: ReadonlySet<DifficultyName>;
}
