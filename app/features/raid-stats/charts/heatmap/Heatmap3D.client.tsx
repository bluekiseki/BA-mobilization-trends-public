import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StackChart3D, type Stack3DBar } from '../StackChart3D.client';
import { difficultiesInRankRange, raidDifficulties } from './DifficultyNames';
import { barFieldings, formatHeatmapRank, HeatmapBarTooltipContent, HeatmapCellTooltipContent } from './HeatmapCellTooltip';
import type { HeatmapSeries } from './heatmapSeries';

interface Heatmap3DProps {
  chart: HeatmapSeries;
  relative: boolean;
  histogramMode: 'percent' | 'absolute';
  theme: 'light' | 'dark' | null;
  onClose: () => void;
}

/** 3D view of a student's heatmap: raids by rank bin, rank 1 at the back. */
export default function Heatmap3D({ chart, relative, histogramMode, theme, onClose }: Heatmap3DProps) {
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'heatmap.draw' });
  const nx = chart.x.length;
  const ny = chart.y.length;

  // Per selected grade and cell, the share of the cell value: the heatmap value split by fielding counts
  const layers = useMemo(() => {
    const counts = new Map(chart.breakdowns.map(({ grade, counts }) => [grade, counts]));
    const grades = chart.bars.map(({ grade }) => grade);
    return chart.bars.map(({ grade, top, right }) => {
      const heights = new Float32Array(nx * ny);
      for (let row = 0; row < ny; row++) {
        for (let column = 0; column < nx; column++) {
          const value = chart.z[row][column];
          if (!value) continue;
          const selectedSum = grades.reduce((sum, g) => sum + (counts.get(g)?.[row][column] ?? 0), 0);
          if (selectedSum > 0) heights[row * nx + column] = (value * (counts.get(grade)?.[row][column] ?? 0)) / selectedSum;
        }
      }
      return { grade, heights, columnTotals: top, rowTotals: right };
    });
  }, [chart, nx, ny]);
  const rowLabels = useMemo(() => {
    const ranks = new Intl.NumberFormat(i18n.language);
    return chart.y.map((rank) => formatHeatmapRank(rank, ranks));
  }, [chart, i18n.language]);

  const percent = histogramMode === 'percent';
  const renderTooltip = (bar: Stack3DBar) => {
    const grades = chart.bars.map(({ grade }) => grade);
    if (bar.kind === 'row') {
      return (
        <HeatmapBarTooltipContent
          title={`${t('rank')} ${rowLabels[bar.row]}`}
          percentUnit={percent}
          totalLabel={t(percent ? 'selectedGradeShare' : 'totalCount')}
          values={chart.bars.map(({ grade, right }) => ({ grade, value: right[bar.row] ?? 0 }))}
          activeGrade={bar.grade}
          fieldings={barFieldings(chart.breakdowns, grades, 'right', bar.row)}
        />
      );
    }
    if (bar.kind === 'column') {
      return (
        <HeatmapBarTooltipContent
          title={chart.raidLabels[bar.column] ?? ''}
          difficulties={raidDifficulties(chart.raidCnts[bar.column], chart.includedDifficulties)}
          percentUnit
          totalLabel={t(percent ? 'selectedGradeShare' : 'selectedUsage')}
          values={chart.bars.map(({ grade, top }) => ({ grade, value: top[bar.column] ?? 0 }))}
          activeGrade={bar.grade}
          fieldings={barFieldings(chart.breakdowns, grades, 'top', bar.column)}
        />
      );
    }
    const value = chart.z[bar.row]?.[bar.column];
    if (value == null) return null;
    return (
      <HeatmapCellTooltipContent
        raid={chart.raidLabels[bar.column]}
        rank={chart.y[bar.row]}
        value={value}
        relative={relative}
        breakdown={chart.breakdowns.map(({ grade, counts }) => ({ grade, count: counts[bar.row]?.[bar.column] ?? 0 }))}
        selectedGrades={grades}
        difficulties={difficultiesInRankRange(chart.raidCnts[bar.column], chart.y[bar.row], chart.includedDifficulties)}
        activeGrade={bar.grade}
      />
    );
  };

  return (
    <StackChart3D
      layers={layers}
      columnLabels={chart.raidLabels}
      rowLabels={rowLabels}
      columnTotalsTitle={t('view3d.raidChart')}
      rowTotalsTitle={t('rankChartStyle.title')}
      columnHint={t('view3d.hintRaid')}
      startAt="right"
      theme={theme}
      renderTooltip={renderTooltip}
      onClose={onClose}
    />
  );
}
