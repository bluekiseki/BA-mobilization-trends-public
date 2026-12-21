import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Dispatch, ReactNode, Ref, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { Area, Bar, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MouseHandlerDataParam, XAxisTickContentProps } from 'recharts';
import { ToggleButtonGroup } from '~/components/common/ToggleButtonGroup';
import { useIsDarkState } from '~/store/isDarkState';
import { getBackgroundRatingColor } from '~/utils/raid/report';
import { barFieldings, FloatingTooltip, formatHeatmapRank, HeatmapBarTooltipContent } from './HeatmapCellTooltip';
import type { HeatmapSeries } from './HeatmapChart';
import { niceStep, RANK_CHART_HEIGHT, useCoarsePointer, useOutsideTapDismiss } from './heatmapLayout';

/** Stacked bars, a stacked area, or one unstacked line per grade. */
type RankChartStyle = 'bar' | 'area' | 'line';
const rankChartStyles: RankChartStyle[] = ['area', 'line', 'bar'];
type Row = { rank: string; index: number } & Record<string, number | string>;

const gradeKey = (grade: number) => `g${grade}`;
/** Pointer position in the viewport and the bin under it; `index` is null while the pointer is over the axes or margins. */
type Hover = { x: number; y: number; index: number | null };
type SetHover = Dispatch<SetStateAction<Hover | null>>;
const CHART_MARGIN = { top: 4, right: 8, bottom: 0, left: 0 };
const Y_AXIS_WIDTH = 48;

/** Rank bins on the x axis, rank 1 on the left; the totals the heatmap's right-hand bars show, at full width. */
export function RankTotalsChart({ chart, histogramMode }: { chart: HeatmapSeries; histogramMode: 'percent' | 'absolute' }) {
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'heatmap.draw' });
  const theme = useIsDarkState((state) => state.isDark);
  const dark = theme === 'dark';
  const [style, setStyle] = useState<RankChartStyle>('area');
  // Grade under the pointer, emphasised in the tooltip (bars and areas only; lines cannot tell)
  const [hoverGrade, setHoverGrade] = useState<number | undefined>(undefined);
  const [chartWidth, setChartWidth] = useState(0);
  const touch = useCoarsePointer();
  const { ref: chartBoxRef, dismissed } = useOutsideTapDismiss<HTMLDivElement>();
  // The hover lives in RankTooltip, so moving the pointer re-renders only the tooltip and not the whole chart
  const tooltipRef = useRef<SetHover>(null);
  const setHover: SetHover = (update) => tooltipRef.current?.(update);
  // A tap is followed by emulated mouse events that Recharts reports as the first bin; they are ignored for a moment
  const lastTouch = useRef(0);
  // Over the axes and margins Recharts reports no bin, which hides the tooltip there
  const pick = ({ activeTooltipIndex }: MouseHandlerDataParam) => {
    if (Date.now() - lastTouch.current <= 800) return;
    const index = activeTooltipIndex == null ? null : Number(activeTooltipIndex);
    setHover((hover) => (hover && hover.index !== index ? { ...hover, index } : hover));
  };
  // Recharts reports no index for a tap, so touches map their x onto the rank bins themselves
  const track = (event: React.PointerEvent<HTMLDivElement>) => {
    const { clientX: x, clientY: y } = event;
    if (event.pointerType === 'mouse') {
      setHover((hover) => ({ x, y, index: hover?.index ?? null }));
      return;
    }
    if (rows.length === 0) return;
    lastTouch.current = Date.now();
    // A tap starts with no grade emphasised; tapping a series marks its grade again through onClick
    if (event.type === 'pointerdown') setHoverGrade(undefined);
    const box = event.currentTarget.getBoundingClientRect();
    const left = box.left + Y_AXIS_WIDTH + CHART_MARGIN.left;
    const width = box.width - Y_AXIS_WIDTH - CHART_MARGIN.left - CHART_MARGIN.right;
    setHover({ x, y, index: Math.max(0, Math.min(rows.length - 1, Math.floor(((x - left) / width) * rows.length))) });
  };

  const number = new Intl.NumberFormat(i18n.language);
  const percent = histogramMode === 'percent';
  const textColor = dark ? '#a3a3a3' : '#525252';
  const axisColor = dark ? '#525252' : '#d4d4d4';
  const gridColor = dark ? '#404040' : '#e5e5e5';

  // chart.y lists the lowest rank first, so walking it backwards puts rank 1 on the left
  const rows: Row[] = chart.y
    .map((rank, index) => {
      const row: Row = { rank, index };
      for (const { grade, right } of chart.bars) row[gradeKey(grade)] = right[index] ?? 0;
      return row;
    })
    .reverse();
  const totals = chart.y.map((_, index) => chart.bars.reduce((sum, { right }) => sum + (right[index] ?? 0), 0));
  const max = style === 'line' ? Math.max(...chart.bars.flatMap(({ right }) => right), 1) : Math.max(...totals, 1);
  const step = niceStep(max * 1.05, 4);
  const top = Math.ceil((max * 1.05) / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  // Round rank ticks (1,000, 2,000, …) spaced by the chart's width; each sits on the bin that contains it, after the first bin's full range
  const firstRank = rows[0]?.rank;
  const bounds = (rank: string) => rank.split('-').map(Number);
  const lastRank = bounds(rows.at(-1)?.rank ?? '0-0')[1] ?? 0;
  const rankStep = niceStep(lastRank, Math.max(3, Math.floor((chartWidth || 800) / 70)));
  const rankTicks = new Map<string, string>();
  if (firstRank) rankTicks.set(firstRank, formatHeatmapRank(firstRank, number));
  for (let rank = rankStep; rank <= lastRank; rank += rankStep) {
    const row = rows.find(({ rank: bin }) => {
      const [start, end] = bounds(bin);
      return start <= rank && rank <= end;
    });
    if (row && !rankTicks.has(row.rank)) rankTicks.set(row.rank, number.format(rank));
  }
  const nearEnd = new Set(rows.slice(-Math.max(1, Math.ceil(rows.length * 0.04))).map(({ rank }) => rank));

  const renderDetails = (row: Row) => (
    <HeatmapBarTooltipContent
      title={`${t('rank')} ${formatHeatmapRank(row.rank, number)}`}
      percentUnit={percent}
      totalLabel={t(percent ? 'selectedGradeShare' : 'totalCount')}
      values={chart.bars.map(({ grade, right }) => ({ grade, value: right[row.index] ?? 0 }))}
      activeGrade={hoverGrade}
      fieldings={barFieldings(
        chart.breakdowns,
        chart.bars.map(({ grade }) => grade),
        'right',
        row.index,
      )}
    />
  );

  const series = chart.bars.map(({ grade }) => {
    const color = getBackgroundRatingColor(grade, theme);
    // Touch has no mouse leave, so a tap marks the grade through onClick and the next tap clears it (see track)
    const hover = { onMouseEnter: () => setHoverGrade(grade), onMouseLeave: () => setHoverGrade(undefined), onClick: () => setHoverGrade(grade) };
    if (style === 'bar') return <Bar key={grade} dataKey={gradeKey(grade)} stackId="rank" fill={color} isAnimationActive={false} {...hover} />;
    if (style === 'area')
      return (
        <Area key={grade} dataKey={gradeKey(grade)} stackId="rank" type="linear" stroke={color} strokeWidth={0.5} fill={color} fillOpacity={1} isAnimationActive={false} activeDot={false} {...hover} />
      );
    return <Line key={grade} dataKey={gradeKey(grade)} type="linear" stroke={color} strokeWidth={1.5} dot={false} activeDot={false} isAnimationActive={false} />;
  });

  return (
    <section className="mt-10 border-t border-neutral-200 pt-8 dark:border-neutral-700">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h3 className="text-base font-semibold text-neutral-700 dark:text-neutral-200">{t('rankChartStyle.title')}</h3>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{t('rankChartStyle.desc')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleButtonGroup options={rankChartStyles.map((value) => ({ value, label: t(`rankChartStyle.${value}`) }))} selectedValue={style} onSelect={setStyle} />
        </div>
      </div>
      <div
        ref={chartBoxRef}
        onPointerDown={track}
        onPointerMove={track}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setHover(null);
        }}
      >
        <ResponsiveContainer width="100%" height={RANK_CHART_HEIGHT} onResize={(width) => setChartWidth(width)}>
          <ComposedChart data={rows} margin={CHART_MARGIN} barCategoryGap={1} onMouseMove={pick}>
            <XAxis
              dataKey="rank"
              ticks={[...rankTicks.keys()]}
              interval={0}
              // A label on one of the last bins is right-aligned so it ends at the plot's edge instead of being clipped
              tick={({ x, y, payload }: XAxisTickContentProps) => (
                <text x={x} y={y} dy={12} fill={textColor} fontSize={11} textAnchor={nearEnd.has(String(payload.value)) ? 'end' : 'middle'}>
                  {rankTicks.get(String(payload.value)) ?? ''}
                </text>
              )}
              stroke={axisColor}
              tickLine={false}
            />
            <YAxis
              domain={[0, top]}
              ticks={ticks}
              width={Y_AXIS_WIDTH}
              tick={{ fill: textColor, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value: number) => `${number.format(value)}${percent ? '%' : ''}`}
            />
            {series}
            {/* Drawn after the series so a filled area does not hide the grid */}
            {ticks.slice(1).map((y) => (
              <ReferenceLine key={y} y={y} stroke={gridColor} strokeWidth={1} />
            ))}
            <Tooltip
              content={() => null}
              active={touch ? false : undefined}
              cursor={{ fill: dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)', stroke: axisColor }}
              isAnimationActive={false}
              wrapperStyle={{ zIndex: 50 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <RankTooltip ref={tooltipRef} hidden={dismissed} render={(index) => rows[index] && renderDetails(rows[index])} />
    </section>
  );
}

/** Tooltip that follows the pointer. It owns the hover state, which the chart sets through `ref`. */
function RankTooltip({ ref, hidden, render }: { ref: Ref<SetHover>; hidden: boolean; render: (index: number) => ReactNode }) {
  const [hover, setHover] = useState<Hover | null>(null);
  useImperativeHandle(ref, () => setHover, []);
  const shown = hover !== null;
  useEffect(() => {
    if (!shown) return;
    // The tooltip is placed in the viewport, so it would drift away from the chart on scroll
    const clear = () => setHover(null);
    window.addEventListener('scroll', clear, true);
    return () => window.removeEventListener('scroll', clear, true);
  }, [shown]);
  if (!hover || hover.index === null || hidden) return null;
  return (
    <FloatingTooltip x={hover.x} y={hover.y}>
      {render(hover.index)}
    </FloatingTooltip>
  );
}
