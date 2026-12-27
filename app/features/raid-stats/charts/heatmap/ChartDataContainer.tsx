// app/components/heatmap/ChartDataContainer.tsx

import { useMemo, useEffect, memo, lazy, Suspense } from 'react';
import type { CSSProperties } from 'react';
import { useShallow } from 'zustand/shallow';
import { useChartControlsStore } from '../chartControlsStore';
import { useDataCache } from '../../../../hooks/cache';
import type { ColumnTable } from '../../../../utils/columnTable';
import type { GameServer } from '~/types/data';
import { useTranslation } from 'react-i18next';
import type { Locale } from '~/utils/i18n/config';
import type { UsageRankLimit } from '~/utils/studentUsageAssets';
import { RaidUsageStackChart } from './RaidUsageStackChart';
import { raidToString, raidToStringDated, useRaidDateSetting } from '~/components/raid/raidToString';
import { includedDifficulties } from '../chartDataProcessor';
import { FOLDED_AREA_MIN_HEIGHT, PLOT_AREA_MIN_HEIGHT } from './heatmapLayout';

interface ChartDataContainerProps {
  server: GameServer;
  rankLimit?: UsageRankLimit;
  /** Keep the plot's height while it loads; for pages where the heatmap is drawn by default. */
  reserveHeight?: boolean;
}

const DynamicHeatmapChart = lazy(() => import('./HeatmapChart'));

const ChartDataContainer = ({ server, rankLimit, reserveHeight = false }: ChartDataContainerProps) => {
  const gmt9 = useRaidDateSetting();
  const { i18n } = useTranslation('charts');
  const locale = i18n.language as Locale;

  const { isLoading, error, chartDataByZ, heatmapMode, selectedZValues, fetchAndProcessChartData, histogramMode, raidInfo, getFilteredRaidInfoByDifficulty } = useChartControlsStore(
    useShallow((state) => ({
      raidInfo: state.raidInfo,
      getFilteredRaidInfoByDifficulty: state.getFilteredRaidInfoByDifficulty,
      isLoading: state.isLoading,
      error: state.error,
      chartDataByZ: state.chartDataByZ,
      heatmapMode: state.heatmapMode,
      selectedZValues: state.selectedZValues,
      fetchAndProcessChartData: state.fetchAndProcessChartData,
      histogramMode: state.histogramMode,
    })),
  );

  const processingParams = useChartControlsStore(
    useShallow((state) => ({
      selectedStudentId: state.selectedStudentId,
      rankWidth: state.rankWidth,
      hideXThreshold: state.hideXThreshold,
      xRange: state.xRange,
      latestOnly: state.latestOnly,
      histogramMode: state.histogramMode,
      heatmapMode: state.heatmapMode,
      selectedDifficulties: state.selectedDifficulties,
      selectedBossTypes: state.selectedBossTypes,
      combatStyleViewMode: state.combatStyleViewMode,
    })),
  );
  const fetchAndProcessWithCache = useDataCache<ColumnTable>();

  useEffect(() => {
    void fetchAndProcessChartData(server, fetchAndProcessWithCache, locale, rankLimit);
  }, [
    fetchAndProcessChartData,
    processingParams.selectedStudentId,
    processingParams.rankWidth,
    processingParams.hideXThreshold,
    processingParams.xRange,
    processingParams.latestOnly,
    processingParams.heatmapMode,
    processingParams.histogramMode,
    processingParams.selectedDifficulties,
    processingParams.selectedBossTypes,
    processingParams.combatStyleViewMode,
    fetchAndProcessWithCache,
    rankLimit,
    server,
    locale,
  ]);

  const chart = useMemo(() => {
    // Keep drawing the previous data while a new range or filter is processed, so the chart does not blink
    if (selectedZValues.size === 0 || chartDataByZ.size === 0) return null;
    const grades = Array.from(chartDataByZ.entries()).sort(([a], [b]) => Math.abs(a) - Math.abs(b) || b - a);
    const selectedGrades = grades.filter(([grade]) => selectedZValues.has(grade));
    const selected = selectedGrades.map(([, data]) => data);
    const base = selected[0];
    if (!base?.heatmap.x.length || !base.heatmap.y.length) return null;

    const { x, y } = base.heatmap;
    const breakdowns = grades.map(([grade, data]) => ({ grade, counts: data.heatmap.counts }));
    const z = base.heatmap.z.map((row, r) => row.map((value, c) => (value === null ? null : selected.reduce((sum, data) => sum + (data.heatmap.z[r][c] ?? 0), 0))));
    // Stack order matches the usage statistics chart: higher own grades first, then assists.
    const bars = selectedGrades.map(([grade, data]) => ({ grade, top: data.topBar.values, right: data.rightBar.values })).sort((a, b) => b.grade - a.grade);
    // Columns are keyed by the same label the processor gives each raid
    const raids = new Map(getFilteredRaidInfoByDifficulty().map((info) => [raidToString(info, locale, false, false, false, true), info]));
    const raidCnts = x.map((label) => raids.get(label)?.Cnt);
    // The dates in these labels follow the UTC+9 setting, so they are built here and not in the processed data: changing the setting only redraws the labels
    const raidLabels = x.map((label) => {
      const info = raids.get(label);
      return (info && raidToStringDated(info, locale, gmt9, true)) || label;
    });
    return { x, y, z, breakdowns, raidLabels, bars, raidCnts, includedDifficulties: includedDifficulties(processingParams.selectedDifficulties) };
    // raidInfo is listed because getFilteredRaidInfoByDifficulty reads it from the store
  }, [chartDataByZ, selectedZValues, getFilteredRaidInfoByDifficulty, raidInfo, locale, processingParams.selectedDifficulties, gmt9]);

  return (
    <div data-component-name="ChartDataContainer">
      {/*
        Reserve the plot's height while the chart module, the data and Plotly load, so content below does not jump.
        Touch screens start with the plot folded; a media query (not JS) picks that height so the server HTML already matches.
      */}
      <div
        className={reserveHeight && !error ? 'min-h-(--plot-area) [@media(pointer:coarse)]:min-h-(--folded-area)' : undefined}
        style={{ '--plot-area': PLOT_AREA_MIN_HEIGHT, '--folded-area': FOLDED_AREA_MIN_HEIGHT } as CSSProperties}
      >
        <Suspense fallback={null}>
          <DynamicHeatmapChart isLoading={isLoading} error={error} chart={chart} heatmapMode={heatmapMode} histogramMode={histogramMode} />
        </Suspense>
      </div>

      {processingParams.selectedStudentId && (
        <div className="mt-10 pt-8 border-t border-neutral-200 dark:border-neutral-700">
          <RaidUsageStackChart />
        </div>
      )}
    </div>
  );
};

export default memo(ChartDataContainer);
