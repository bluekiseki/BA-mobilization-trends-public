import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useChartControlsStore } from '../chartControlsStore';
import type { RaidInfo } from '~/types/data';
import type { DifficultyName } from '~/utils/difficultyPolicy';
import { difficultiesInRankRange, raidDifficulties } from './DifficultyNames';
import { useIsDarkState } from '~/store/isDarkState';
import { HiChevronDown } from 'react-icons/hi2';
import { niceStep, PLOT_SIZE, useCoarsePointer, useTouchPress } from './heatmapLayout';
import { RankTotalsChart } from './RankTotalsChart';
import { ClientOnly } from '../../../../components/common/ClientOnly';
import { getBackgroundRatingColor } from '~/utils/raid/report';
import { barFieldings, formatHeatmapRank, HeatmapBarTooltip, HeatmapCellTooltip, type HeatmapBarSelection, type HeatmapCellSelection } from './HeatmapCellTooltip';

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

/**
 * Bar traces follow the heatmap trace, so curve number `n` maps to `barTraces[n - 1]`.
 * A trace without a grade is the transparent filler stacked above each bar so empty space is hoverable.
 */
type BarTrace = { axis: HeatmapBarSelection['axis']; grade?: number };
type Selection = { kind: 'cell'; cell: HeatmapCellSelection } | { kind: 'bar'; bar: HeatmapBarSelection };

interface HeatmapChartProps {
  isLoading: boolean;
  error: string | null;
  chart: HeatmapSeries | null;
  heatmapMode: 'percent' | 'absolute';
  histogramMode: 'percent' | 'absolute';
}

const PlotlyComponent = lazy(() => import('./PlotlyComponent.client'));
// Loaded only when opened; it fetches three.js from the CDN itself
const Heatmap3D = lazy(() => import('./Heatmap3D.client'));
/** Width of the max-w-7xl main element in root.tsx */
const MAX_PAGE_WIDTH = 1280;
/** Approximate width of the heatmap's rank tick labels (e.g. "-20,000") */
const RANK_LABEL_WIDTH = 56;

function subscribeResize(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

const portlandGradient = 'linear-gradient(to right, rgb(12,51,131), rgb(10,136,186), rgb(242,211,56), rgb(242,143,56), rgb(217,30,30))';
const plotConfig: Partial<Plotly.Config> = { displaylogo: false };
// Touch screens have no hover to reveal the mode bar, and double-tap to reset is hard to discover: keep only reset, always shown
const touchPlotConfig: Partial<Plotly.Config> = {
  displaylogo: false,
  displayModeBar: true,
  modeBarButtonsToRemove: ['toImage', 'zoom2d', 'pan2d', 'select2d', 'lasso2d', 'zoomIn2d', 'zoomOut2d', 'autoScale2d'],
};
const plotStyle = { width: '100%', ...PLOT_SIZE };

interface HeatmapPlotProps {
  chart: HeatmapSeries;
  data: Plotly.Data[];
  layout: Partial<Plotly.Layout>;
  relative: boolean;
  histogramMode: 'percent' | 'absolute';
  barTraces: BarTrace[];
  touch: boolean;
}

function HeatmapPlot({ chart, data, layout, relative, histogramMode, barTraces, touch }: HeatmapPlotProps) {
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'heatmap.draw' });
  const [selection, setSelection] = useState<{ chart: HeatmapSeries; target: Selection } | null>(null);
  const target = selection?.chart === chart ? selection.target : null;
  const cell = target?.kind === 'cell' ? target.cell : null;
  const bar = target?.kind === 'bar' ? target.bar : null;
  const value = cell ? chart.z[cell.row]?.[cell.column] : null;
  const hasSelection = target !== null;
  const plotBoxRef = useRef<HTMLDivElement>(null);
  // A tap has no unhover, so a tap anywhere outside the plot closes the tooltip
  const clearOnOutsideTap = useCallback((inside: boolean) => {
    if (!inside) setSelection(null);
  }, []);
  useTouchPress(plotBoxRef, clearOnOutsideTap, hasSelection);

  useEffect(() => {
    if (!hasSelection) return;
    const clear = () => setSelection(null);
    window.addEventListener('scroll', clear, true);
    window.addEventListener('resize', clear);
    return () => {
      window.removeEventListener('scroll', clear, true);
      window.removeEventListener('resize', clear);
    };
  }, [hasSelection]);

  const showTooltip = ({ points, event }: Readonly<Plotly.PlotMouseEvent>) => {
    const point = points[0];
    const index: unknown = point?.pointNumber;
    if (!point || !event) {
      setSelection(null);
      return;
    }
    const barTrace = barTraces[point.curveNumber - 1];
    if (barTrace && typeof index === 'number') {
      setSelection({ chart, target: { kind: 'bar', bar: { ...barTrace, index, x: event.clientX, y: event.clientY } } });
      return;
    }
    // Plotly reports a heatmap pointNumber as a pair of row and column indices.
    if (point.curveNumber !== 0 || !Array.isArray(index)) {
      setSelection(null);
      return;
    }
    const [row, column] = index as [number, number];
    setSelection({ chart, target: { kind: 'cell', cell: { row, column, x: event.clientX, y: event.clientY } } });
  };

  const barValues = bar ? chart.bars.map(({ grade, top, right }) => ({ grade, value: (bar.axis === 'top' ? top : right)[bar.index] ?? 0 })) : [];
  const percentBar = histogramMode === 'percent' || bar?.axis === 'top';
  const barTitle = !bar ? '' : bar.axis === 'top' ? (chart.raidLabels[bar.index] ?? '') : `${t('rank')} ${formatHeatmapRank(chart.y[bar.index] ?? '', new Intl.NumberFormat(i18n.language))}`;
  const barTotalLabel = t(histogramMode === 'percent' ? 'selectedGradeShare' : bar?.axis === 'top' ? 'selectedUsage' : 'totalCount');

  return (
    <ClientOnly>
      <Suspense>
        <div ref={plotBoxRef}>
          <PlotlyComponent
            data={data}
            layout={layout}
            config={touch ? touchPlotConfig : plotConfig}
            style={plotStyle}
            onHover={showTooltip}
            onClick={showTooltip}
            onUnhover={() => setSelection(null)}
            useResizeHandler
          />
        </div>
        {cell && value != null && (
          <HeatmapCellTooltip
            cell={cell}
            raid={chart.raidLabels[cell.column]}
            rank={chart.y[cell.row]}
            value={value}
            relative={relative}
            breakdown={chart.breakdowns.map(({ grade, counts }) => ({ grade, count: counts[cell.row][cell.column] }))}
            selectedGrades={chart.bars.map(({ grade }) => grade)}
            difficulties={difficultiesInRankRange(chart.raidCnts[cell.column], chart.y[cell.row], chart.includedDifficulties)}
          />
        )}
        {bar && (
          <HeatmapBarTooltip
            bar={bar}
            title={barTitle}
            difficulties={bar.axis === 'top' ? raidDifficulties(chart.raidCnts[bar.index], chart.includedDifficulties) : undefined}
            percentUnit={percentBar}
            totalLabel={barTotalLabel}
            values={barValues}
            fieldings={barFieldings(
              chart.breakdowns,
              chart.bars.map(({ grade }) => grade),
              bar.axis,
              bar.index,
            )}
          />
        )}
      </Suspense>
    </ClientOnly>
  );
}

const HeatmapChart = ({ isLoading, error, chart, heatmapMode, histogramMode }: HeatmapChartProps) => {
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'heatmap' });
  const theme = useIsDarkState((state) => state.isDark);
  const show3d = useChartControlsStore((state) => state.show3d);
  const setShow3d = useChartControlsStore((state) => state.setShow3d);
  const close3d = useCallback(() => setShow3d(false), [setShow3d]);
  // On touch screens the plot takes over drags meant for scrolling the page, so it starts folded there
  const touch = useCoarsePointer();
  const [expanded, setExpanded] = useState(false);
  const folded = touch && !expanded;
  // The 3D flag lives in the shared store; close it when this chart goes away (route or student change) so it never reopens on its own
  useEffect(() => () => setShow3d(false), [setShow3d]);
  const viewportWidth = useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth,
    () => MAX_PAGE_WIDTH,
  );
  const dark = theme === 'dark';
  if (error) return <p className="py-4 text-sm text-red-700 dark:text-red-400">{error}</p>;
  if (isLoading && !chart) return <p className="py-4 text-sm text-neutral-600 dark:text-neutral-400">{t('processingMessage')}</p>;
  if (!chart) return <p className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">{t('noDataMessage')}</p>;

  let min = Infinity;
  let max = -Infinity;
  for (const row of chart.z) {
    for (const value of row) {
      if (value === null) continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
  }
  const relative = heatmapMode === 'percent';
  const zmin = relative || !Number.isFinite(min) ? 0 : min;
  const zmax = relative ? 100 : Number.isFinite(max) ? max : 0;
  const textColor = dark ? '#d4d4d4' : '#404040';
  const axisColor = dark ? '#525252' : '#d4d4d4';
  const gridColor = dark ? '#262626' : '#e5e5e5';
  const category = { type: 'category', categoryorder: 'array', showgrid: false, zeroline: false } as const;
  const percentage = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 1 });
  const number = new Intl.NumberFormat(i18n.language);
  const rankLabels = chart.y.filter((_, index) => index % Math.ceil(chart.y.length / 10) === 0 || index === chart.y.length - 1);
  const totals = {
    top: chart.x.map((_, i) => chart.bars.reduce((sum, { top }) => sum + (top[i] ?? 0), 0)),
    right: chart.y.map((_, i) => chart.bars.reduce((sum, { right }) => sum + (right[i] ?? 0), 0)),
  };
  // Fixed value-axis ranges let the filler traces reach exactly to the plot edge.
  const barRange = { top: Math.max(...totals.top, 1) * 1.05, right: Math.max(...totals.right, 1) * 1.05 };
  const barTraces: BarTrace[] = (['top', 'right'] as const).flatMap((axis) => [...chart.bars.map(({ grade }) => ({ axis, grade })), { axis }]);
  const barData: Plotly.Data[] = barTraces.map(({ axis, grade }) => {
    const values = grade === undefined ? totals[axis].map((total) => barRange[axis] - total) : (chart.bars.find((entry) => entry.grade === grade)?.[axis] ?? []);
    // The right-hand bars only catch the hover; a stacked area is drawn there instead, since thin bars break apart
    const color = grade === undefined || axis === 'right' ? 'rgba(0,0,0,0)' : getBackgroundRatingColor(grade, theme);
    const common = { type: 'bar', hoverinfo: 'none', marker: { color, line: { width: 0 } } } as const;
    if (axis === 'top') return { ...common, x: chart.x, y: values, xaxis: 'x2', yaxis: 'y2' };
    return { ...common, x: values, y: chart.y, orientation: 'h', xaxis: 'x3', yaxis: 'y3', width: 1 };
  });
  const rankAreas: Plotly.Data[] = chart.bars.map(({ grade, right }) => {
    const color = getBackgroundRatingColor(grade, theme);
    return { type: 'scatter', x: right, y: chart.y, mode: 'lines', line: { color, width: 0.5 }, stackgroup: 'rank', orientation: 'h', fillcolor: color, hoverinfo: 'skip', xaxis: 'x3', yaxis: 'y3' };
  });
  const rankStep = niceStep(barRange.right, 3);
  // Horizontal split between the heatmap and the small rank bars on its right (the full rank totals chart is drawn
  // below). Domains are fractions of the plot area, which is the page width (capped by the max-w-7xl main, minus
  // side gutters) minus the rank labels on the left and the right margin, so the pixel minimum is taken against it.
  const plotWidth = Math.min(viewportWidth, MAX_PAGE_WIDTH) - 32 - RANK_LABEL_WIDTH - 12;
  const rankShare = Math.max(0.16, 100 / plotWidth);
  const rankStart = 1 - rankShare;
  const heatmapEnd = rankStart - 0.04;
  const rankTicks = Array.from({ length: Math.floor(barRange.right / rankStep) }, (_, i) => (i + 1) * rankStep);
  const data: Plotly.Data[] = [
    {
      type: 'heatmap',
      x: chart.x,
      y: chart.y,
      z: chart.z,
      ...(relative ? { zmin, zmax } : {}),
      colorscale: 'Portland',
      xgap: chart.x.length < 100 ? 1 : 0,
      ygap: chart.y.length < 80 ? 1 : 0,
      hoverongaps: false,
      hoverinfo: 'none',
      showscale: false,
    },
    ...barData,
    // Drawn after the bars so curve numbers of the bar traces stay aligned with barTraces
    ...rankAreas,
  ];
  const layout: Partial<Plotly.Layout> = {
    autosize: true,
    paper_bgcolor: 'transparent',
    plot_bgcolor: 'transparent',
    font: { color: textColor, family: 'inherit', size: 11 },
    hoverlabel: { bgcolor: dark ? '#262626' : '#fafafa', bordercolor: axisColor, font: { color: textColor, size: 12 }, align: 'left' },
    hovermode: 'closest',
    barmode: 'stack',
    bargap: 0.15,
    showlegend: false,
    // A little bottom room: automargin can fall a few pixels short for the vertical raid labels
    margin: { l: 0, r: 12, t: 4, b: 8 },
    // Vertical grid under the cells as well, one line per raid, so empty seasons still read as columns
    xaxis: { ...category, categoryarray: chart.x, domain: [0, heatmapEnd], automargin: true, linecolor: axisColor, showline: true, tickangle: 90, showgrid: true, gridcolor: gridColor },
    yaxis: {
      ...category,
      categoryarray: chart.y,
      domain: [0, 0.78],
      automargin: true,
      linecolor: axisColor,
      showline: true,
      // A light grid under the cells, visible only where a season has no data
      showgrid: true,
      gridcolor: gridColor,
      tickmode: 'array',
      tickvals: rankLabels,
      ticktext: rankLabels.map((range, index) => {
        if (index === rankLabels.length - 1) return formatHeatmapRank(range, number);
        // Only the bin's last rank: a leading dash would read as a minus sign
        const end = range.slice(range.indexOf('-') + 1);
        return number.format(Number(end));
      }),
    },
    xaxis2: { ...category, domain: [0, heatmapEnd], anchor: 'y2', matches: 'x', showticklabels: false },
    yaxis2: { domain: [0.82, 1], anchor: 'x2', range: [0, barRange.top], gridcolor: axisColor, zeroline: false, automargin: true, nticks: 3, ticksuffix: '%' },
    // The grid is drawn as shapes above the traces, so the filled area does not hide it
    xaxis3: { domain: [rankStart, 1], anchor: 'y3', range: [0, barRange.right], showgrid: false, zeroline: false, automargin: true, tickmode: 'array', tickvals: rankTicks },
    yaxis3: { ...category, domain: [0, 0.78], anchor: 'x3', matches: 'y', showticklabels: false, showgrid: true, gridcolor: gridColor, tickmode: 'array', tickvals: rankLabels },
    shapes: [
      ...rankTicks.map((x) => ({
        type: 'line' as const,
        layer: 'above' as const,
        xref: 'x3' as const,
        yref: 'y3 domain' as const,
        x0: x,
        x1: x,
        y0: 0,
        y1: 1,
        line: { color: axisColor, width: 1 },
      })),
    ],
    uirevision: JSON.stringify([chart.x, chart.y]),
  };

  return (
    <>
      <figure className="min-w-0">
        {touch && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
            className="mb-2 inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 px-2.5 text-sm text-neutral-700 dark:border-neutral-700 dark:text-neutral-200"
          >
            {t(expanded ? 'draw.fold.hide' : 'draw.fold.show')}
            <HiChevronDown aria-hidden className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
        )}
        <figcaption hidden={folded} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className="text-xs text-neutral-600 dark:text-neutral-400">{t('draw.desp_chart')}</span>
          <div className="flex items-center gap-2 text-xs tabular-nums text-neutral-700 dark:text-neutral-300">
            <span>{t(heatmapMode === 'percent' ? 'draw.selectedGradeShare' : 'draw.selectedUsage')}</span>
            <span>{percentage.format(zmin / 100)}</span>
            <span aria-hidden className="h-2 w-16 rounded-full sm:w-24" style={{ background: zmin === zmax ? 'rgb(242,211,56)' : portlandGradient }} />
            {zmin !== zmax && <span>{percentage.format(zmax / 100)}</span>}
          </div>
        </figcaption>
        {!folded && <HeatmapPlot chart={chart} data={data} layout={layout} relative={relative} histogramMode={histogramMode} barTraces={barTraces} touch={touch} />}
        {show3d && (
          <ClientOnly>
            <Suspense fallback={null}>
              <Heatmap3D chart={chart} relative={relative} histogramMode={histogramMode} theme={theme} onClose={close3d} />
            </Suspense>
          </ClientOnly>
        )}
      </figure>
      <RankTotalsChart chart={chart} histogramMode={histogramMode} />
    </>
  );
};

export default HeatmapChart;
