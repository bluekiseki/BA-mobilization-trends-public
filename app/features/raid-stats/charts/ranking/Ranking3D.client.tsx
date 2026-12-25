import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { raidToStringDated, useRaidDateSetting } from '~/components/raid/raidToString';
import { CombatStylePortrait } from '~/components/student/CombatStylePortrait';
import { useIsDarkState } from '~/store/isDarkState';
import type { Locale } from '~/utils/i18n/config';
import { BULLET_COLORS } from '~/utils/gameColors';
import { loadReadableStudentSheet, type ReadableSheet } from '~/utils/iconSheet';
import { HeatmapBarTooltipContent } from '../heatmap/HeatmapCellTooltip';
import { StackChart3D, type Stack3DBar } from '../StackChart3D.client';
import { drawPortrait } from './portraitCanvas';
import { buildRankingLayers, type ProcessRankingInput } from './processRankingData';
import type { RatingData } from './types';

interface Ranking3DProps {
  input: ProcessRankingInput;
  /** Students in ranking order */
  ranking: readonly RatingData[];
  onClose: () => void;
}

/** 3D view of the ranking: students in ranking order by raid, the newest raid at the front. */
export default function Ranking3D({ input, ranking, onClose }: Ranking3DProps) {
  const { t } = useTranslation('charts', { keyPrefix: 'heatmap.draw' });
  const { t: tRanking, i18n } = useTranslation('charts', { keyPrefix: 'ranking' });
  const theme = useIsDarkState((state) => state.isDark);
  const gmt9 = useRaidDateSetting();
  const locale = i18n.language as Locale;

  const { raids, rowWeights, layers } = useMemo(
    () =>
      buildRankingLayers(
        input,
        ranking.map(({ id }) => id),
      ),
    [input, ranking],
  );
  const columnLabels = useMemo(() => ranking.map(({ rank, name }) => `${rank}. ${name}`), [ranking]);
  const rowLabels = useMemo(() => raids.map((raid) => raidToStringDated(input.raidInfo[raid], locale, gmt9, true)), [raids, input.raidInfo, locale, gmt9]);

  // null until the sheet is ready; without it the view just keeps the names
  const [sheet, setSheet] = useState<ReadableSheet | null>(null);
  useEffect(() => {
    let alive = true;
    loadReadableStudentSheet().then(
      (loaded) => {
        if (alive) setSheet(loaded);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  const columnImages = useMemo(() => sheet && ranking.map(({ id, bullettype }) => drawPortrait(sheet, id, BULLET_COLORS[bullettype])), [sheet, ranking]);

  const average = input.displayMode === 'average';
  const studentTitle = (column: number, detail?: string) => (
    <span className="flex items-center gap-2">
      <span className="h-10 w-10 shrink-0 overflow-hidden rounded" style={{ backgroundColor: BULLET_COLORS[ranking[column].bullettype] }}>
        <CombatStylePortrait studentId={ranking[column].id} alt="" />
      </span>
      <span>
        {columnLabels[column]}
        {detail && <span className="block font-normal text-neutral-600 dark:text-neutral-300">{detail}</span>}
      </span>
    </span>
  );
  const renderTooltip = (bar: Stack3DBar) => {
    if (bar.kind === 'cell') {
      const cell = bar.row * ranking.length + bar.column;
      return (
        <HeatmapBarTooltipContent
          title={studentTitle(bar.column, rowLabels[bar.row])}
          percentUnit={average}
          totalLabel={t(average ? 'cellUsage' : 'totalCount')}
          values={layers.map(({ grade, heights }) => ({ grade, value: heights[cell] * (average ? 100 : 1) }))}
          activeGrade={bar.grade}
        />
      );
    }
    return (
      <HeatmapBarTooltipContent
        title={bar.kind === 'column' ? studentTitle(bar.column) : rowLabels[bar.row]}
        percentUnit={false}
        totalLabel={t('totalCount')}
        values={layers.map(({ grade, columnTotals, rowTotals }) => ({ grade, value: bar.kind === 'column' ? columnTotals[bar.column] : rowTotals[bar.row] }))}
        countDigits={average ? 2 : undefined}
        activeGrade={bar.grade}
      />
    );
  };

  return (
    <StackChart3D
      layers={layers}
      columnLabels={columnLabels}
      columnImages={columnImages}
      rowLabels={rowLabels}
      rowWeights={rowWeights}
      columnTotalsTitle={tRanking('title')}
      rowTotalsTitle={t('view3d.raidTotals')}
      columnHint={t('view3d.hintStudent')}
      startAt="left"
      theme={theme}
      renderTooltip={renderTooltip}
      onClose={onClose}
    />
  );
}
