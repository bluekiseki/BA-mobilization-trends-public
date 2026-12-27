// app/utils/chartDataProcessor.ts

import { latestPerBossTerrain } from './raidKind';
import { raidToString } from '../../../components/raid/raidToString';
import { difficultyInfo, type DifficultyName } from '~/utils/difficultyPolicy';
import type { ChartData, GameServer, RaidInfoFiltered } from '~/types/data';
import { column, parseTable, type ColumnTable } from '../../../utils/columnTable';
import type { fetchCacheProcessor } from '../../../hooks/cache';
import type { Locale } from '../../../utils/i18n/config';
import { cdn } from '../../../utils/cdn';
import { getCombatStyleGroupRosterIds } from '../../../utils/combatStyle';
import { studentTablePath, usageRaidKey, type UsageRankLimit } from '~/utils/studentUsageAssets';

export interface ProcessChartDataParams {
  rankWidth: number;
  rankLimit?: UsageRankLimit;
  hideXThreshold: number;
  xRange: [number, number];
  latestOnly?: boolean;
  heatmapMode: 'absolute' | 'percent';
  histogramMode: 'absolute' | 'percent';
  selectedDifficulties: Set<string>;
  xLabels: RaidInfoFiltered[];
  /** Per-student tables (one per outfit when combined). Columns: x (season), y (rank), z (grade), d (difficulty index) */
  tables: ColumnTable[];
  locale: Locale;
}

export interface ProcessChartDataResult {
  chartDataByZ: Map<number, ChartData>;
  availableZValueCounter: Map<number, number>;
  fullXRange: [number, number];
  /** Seasons (xLabels indices, ascending) with records under the rank and difficulty filters, ignoring xRange */
  seasonsWithData: number[];
}

/** Difficulties counted under the difficulty filter: all but Extreme for "All". Tooltips use it to name what a bin covers. */
export function includedDifficulties(selected: ReadonlySet<string>): ReadonlySet<DifficultyName> {
  const all = selected.has('All');
  return new Set(difficultyInfo.filter(({ name }) => (all ? name !== 'Extreme' : selected.has(name))).map(({ name }) => name));
}

function countClearsInRankRange(raid: RaidInfoFiltered, difficulties: ReadonlySet<DifficultyName>, rankStart: number, rankEnd: number) {
  let count = 0;
  let precedingClears = 0;
  for (const { name } of difficultyInfo) {
    const lastRank = precedingClears + (raid.Cnt[name] ?? 0);
    if (difficulties.has(name)) {
      count += Math.max(0, Math.min(rankEnd, lastRank) - Math.max(rankStart, precedingClears + 1) + 1);
    }
    if (lastRank >= rankEnd) break;
    precedingClears = lastRank;
  }
  return count;
}

export const getStudentTable = (server: GameServer, selectedStudentId: number | null, fetchAndProcessWithCache: fetchCacheProcessor<ColumnTable>) =>
  fetchAndProcessWithCache(cdn(studentTablePath(server, selectedStudentId)), async (res) => parseTable(await res.arrayBuffer()));

export const getStudentTablesForCombatStyleView = async (
  server: GameServer,
  selectedStudentId: number | null,
  viewMode: 'separate' | 'combined',
  fetchAndProcessWithCache: fetchCacheProcessor<ColumnTable>,
) => {
  const groupIds = viewMode === 'combined' ? getCombatStyleGroupRosterIds(selectedStudentId ?? 0) : [selectedStudentId];
  return Promise.all(groupIds.map((id) => getStudentTable(server, id, fetchAndProcessWithCache)));
};

/**
 * Calculate chart data
 */
export const processChartData = ({
  rankWidth,
  rankLimit,
  hideXThreshold,
  xRange,
  latestOnly = false,
  heatmapMode,
  histogramMode,
  selectedDifficulties,
  xLabels,
  tables,
  locale,
}: ProcessChartDataParams): ProcessChartDataResult => {
  // Season x -> position in xLabels, -1 when the season is not listed
  let maxSeason = 0;
  for (const v of xLabels) maxSeason = Math.max(maxSeason, v.index);
  const xPos = new Int32Array(maxSeason + 1).fill(-1);
  xLabels.forEach((v, i) => {
    if (xPos[v.index] < 0) xPos[v.index] = i;
  });

  const lastRanks = xLabels.map((raid) => {
    if (rankLimit == null) return Infinity;
    if (typeof rankLimit === 'number') return rankLimit;
    return Math.min(raid.Cnt.All, rankLimit[usageRaidKey(raid)] ?? raid.Cnt.All);
  });
  const difficultiesToInclude = includedDifficulties(selectedDifficulties);
  const includeDifficulty = new Uint8Array(256);
  difficultyInfo.forEach((d, i) => {
    if (difficultiesToInclude.has(d.name)) includeDifficulty[i] = 1;
  });

  // 1st pass: find the unfiltered ranges (fullXRange, z values) and the number of rank bins
  const zSeen = new Set<number>();
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = 0;
  const hasRecord = new Uint8Array(xLabels.length);
  for (const table of tables) {
    const tx = column(table, 'x'),
      ty = column(table, 'y'),
      tz = column(table, 'z'),
      td = column(table, 'd');
    for (let i = 0; i < table.rows; i++) {
      const sx = tx[i];
      if (sx > maxSeason || xPos[sx] < 0) continue;
      const x = xPos[sx];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (ty[i] > lastRanks[x]) continue;
      if (ty[i] > maxY) maxY = ty[i];
      zSeen.add(tz[i]);
      if (includeDifficulty[td[i]]) hasRecord[x] = 1;
    }
  }
  const zValues = [...zSeen].sort((a, b) => a - b);
  const seasonsWithData: number[] = [];
  hasRecord.forEach((flag, x) => {
    if (flag) seasonsWithData.push(x);
  });
  // A range without any record (e.g. one kept from another student) falls back to every season
  const rangeHasData = seasonsWithData.some((x) => x >= xRange[0] && x <= xRange[1]);
  const [rangeStart, rangeEnd] = rangeHasData ? xRange : [0, Infinity];
  const hasData = minX !== Infinity;
  const fullXRange: [number, number] = [hasData ? minX : 0, Math.max(maxX, 0)];
  maxX = Math.max(maxX, 0);
  // The seasons that count, as on the ranking chart: those in range, thinned to the latest per boss and terrain
  // Bounded by the drawn span: a season past the last record has no column and must not replace an earlier one
  const inRange = xLabels.flatMap((_, x) => (x >= Math.max(rangeStart, fullXRange[0]) && x <= Math.min(rangeEnd, fullXRange[1]) ? [x] : []));
  const counted = latestOnly ? latestPerBossTerrain(xLabels, inRange) : new Set(inRange);
  const nx = maxX + 1;
  const nb = maxY > 0 ? Math.floor((maxY - 1) / rankWidth) + 1 : 0;

  // 2nd pass: counts per [x][bin], in total and per z
  const total = new Int32Array(nx * nb);
  const countByZ = new Map<number, Int32Array>(zValues.map((z) => [z, new Int32Array(nx * nb)]));
  for (const table of tables) {
    const tx = column(table, 'x'),
      ty = column(table, 'y'),
      tz = column(table, 'z'),
      td = column(table, 'd');
    for (let i = 0; i < table.rows; i++) {
      const sx = tx[i];
      if (sx > maxSeason || xPos[sx] < 0) continue;
      const x = xPos[sx];
      if (ty[i] > lastRanks[x] || !includeDifficulty[td[i]] || !counted.has(x)) continue;
      const cell = x * nb + Math.floor((ty[i] - 1) / rankWidth);
      total[cell]++;
      const zCount = countByZ.get(tz[i]);
      if (zCount) zCount[cell]++;
    }
  }

  const xOverTotals = new Float64Array(nx);
  const yOverTotals = new Float64Array(nb);
  for (let x = 0; x < nx; x++) {
    for (let b = 0; b < nb; b++) {
      const n = total[x * nb + b];
      xOverTotals[x] += n;
      yOverTotals[b] += n;
    }
  }

  const allX: number[] = [];
  for (let x = fullXRange[0]; x < nx; x++) {
    if (xOverTotals[x] >= hideXThreshold && counted.has(x)) allX.push(x);
  }
  const allBins: number[] = []; // Higher rank bins on top
  for (let b = nb - 1; b >= 0; b--) {
    if (yOverTotals[b] > 0) allBins.push(b);
  }
  // With every season hidden there is no last rank to clamp to, so the bins keep their full width
  const axisLastRank = allX.length ? allX.reduce((max, x) => Math.max(max, lastRanks[x]), -Infinity) : Infinity;
  const allYPrime = allBins.map((b) => `${b * rankWidth + 1}-${Math.min((b + 1) * rankWidth, axisLastRank)}`);

  const allXLabels = allX.map((x) => raidToString(xLabels[x], locale, false, false, false, true));
  const allXLabels_show = allX.map((x) => raidToString(xLabels[x], locale, true, true) || x.toString());

  const zValueCounter = new Map<number, number>();
  const finalDataByZ = new Map<number, ChartData>();

  for (const z of zValues) {
    const zCount = countByZ.get(z);
    if (!zCount) continue;
    const xTotals = new Float64Array(nx);
    const yTotals = new Float64Array(nb);
    for (let x = 0; x < nx; x++) {
      for (let b = 0; b < nb; b++) {
        const n = zCount[x * nb + b];
        xTotals[x] += n;
        yTotals[b] += n;
      }
    }
    const inAllX = allX.reduce((sum, x) => sum + xTotals[x], 0);
    if (inAllX > 0) zValueCounter.set(z, inAllX);

    const heatmapZ: (number | null)[][] = allBins.map((b) =>
      allX.map((x) => {
        const totalW = total[x * nb + b];
        if (totalW === 0) return null;
        const wSum = zCount[x * nb + b];
        if (heatmapMode === 'percent') return (wSum / totalW) * 100;
        const rankStart = b * rankWidth + 1;
        const rankEnd = Math.min((b + 1) * rankWidth, lastRanks[x]);
        const count = countClearsInRankRange(xLabels[x], difficultiesToInclude, rankStart, rankEnd);
        if (count === 0) return null;
        if (wSum / count > 2) {
          console.log('error, a/b>2', x, xLabels[x].Alias, [wSum, count], [rankStart, rankEnd], xLabels[x].Cnt, difficultiesToInclude, xLabels[x]);
        }
        return (100 * wSum) / count;
      }),
    );

    const topBarValues = allX.map((x) => {
      const numerator = xTotals[x];
      if (histogramMode === 'percent') {
        const denominator = xOverTotals[x] || 1;
        return (numerator / denominator) * 100;
      }
      const count = countClearsInRankRange(xLabels[x], difficultiesToInclude, 1, lastRanks[x]);
      return count > 0 ? (100 * numerator) / count : 0;
    });

    const rightBarValues = allBins.map((b) => {
      const numerator = yTotals[b];
      if (histogramMode === 'percent') {
        const denominator = yOverTotals[b] || 1;
        return (numerator / denominator) * 100;
      }
      return numerator;
    });

    finalDataByZ.set(z, {
      heatmap: {
        x: allXLabels,
        y: allYPrime,
        z: heatmapZ,
        x_show: allXLabels_show,
        counts: allBins.map((b) => allX.map((x) => zCount[x * nb + b])),
      },
      topBar: { x: allXLabels, values: topBarValues },
      rightBar: { y: allYPrime, values: rightBarValues },
    });
  }

  return {
    chartDataByZ: finalDataByZ,
    availableZValueCounter: zValueCounter,
    fullXRange,
    seasonsWithData,
  };
};
