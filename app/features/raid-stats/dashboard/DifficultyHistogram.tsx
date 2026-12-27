import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { BarShapeProps } from 'recharts';
import type { DifficultyName } from '~/utils/difficultyPolicy';
import type { DifficultyBin } from './difficultyBins';
import BinSizeControls, { type BinSizeControlsProps } from './BinSizeControls';
import { DIFFICULTY_COLORS } from '~/data/raidInfo';
import { computeDifficultyGroupTicks } from '~/features/raid-stats/dashboard/difficultyHistogramTicks';
import DifficultyLegend from './DifficultyLegend';
import { DistributionTooltip } from './DistributionTooltip';
import ChartOptions from './ChartOptions';
import { RecordLine } from './RecordLine';
import StackedTick from './StackedTick';
import { formatScoreInMillions, scorePrecision, timePrecision, useXTickCount, X_AXIS_HEIGHT, xLabelLines } from './xLabel';
import type { XLabelKind } from './xLabel';
import { plotValues, yAxisConfig } from './yScale';
import type { YScale } from './yScale';

/** A score drawn as a vertical line over the bucket that contains it (hidden when no bucket does). */
export interface ScoreMarker {
  score: number;
  color: string;
  dashed?: boolean;
  /** Short text drawn at the top of the line. */
  label?: string;
}

interface DifficultyHistogramProps {
  chartData: DifficultyBin[];
  controls: BinSizeControlsProps;
  markers?: (ScoreMarker & { difficulty: DifficultyName })[];
  height?: number;
  overview?: boolean;
  /** A looked-up record: a line points at the bar that contains it (none when no bar does). */
  record?: { rank: number; score: number; difficulty: DifficultyName };
}

export default function DifficultyHistogram({ chartData, controls, markers, height, overview = false, record }: DifficultyHistogramProps) {
  const { t: t_raidInfo } = useTranslation('raidInfo');
  const tickCount = useXTickCount();
  const [yScale, setYScale] = useState<YScale>('linear');
  const [xLabels, setXLabels] = useState<ReadonlySet<XLabelKind>>(() => new Set<XLabelKind>(['score', 'time']));

  const { groupStartNames, dividerNames, tickNames, distinctDifficulties } = useMemo(
    () =>
      computeDifficultyGroupTicks(
        chartData,
        (d) => d.difficulty,
        (d) => d.key,
        tickCount,
      ),
    [chartData, tickCount],
  );
  const pointByKey = useMemo(() => new Map(chartData.map((point) => [point.key, point])), [chartData]);

  const difficultyCounts = useMemo(() => {
    const result: Partial<Record<DifficultyName, number>> = {};
    for (const d of chartData) result[d.difficulty] = (result[d.difficulty] ?? 0) + d.count;
    return result;
  }, [chartData]);

  const counts = useMemo(() => chartData.map((d) => d.count), [chartData]);
  const plotData = useMemo(() => {
    const plots = plotValues(counts, yScale);
    return chartData.map((d, i) => ({ ...d, plot: plots[i] }));
  }, [chartData, counts, yScale]);
  const yAxis = useMemo(() => yAxisConfig(counts, yScale), [counts, yScale]);

  const markerKeys = useMemo(
    () =>
      (markers ?? []).flatMap((marker, order) => {
        const index = chartData.findIndex((d) => d.difficulty === marker.difficulty && d.minScore <= marker.score && marker.score <= d.maxScore);
        // Bars run high to low score, so a marker in the right half puts its label on the left of the line to stay inside the chart.
        // Each label gets its own line, so labels of nearby markers never overlap.
        return index < 0 ? [] : [{ ...marker, order, key: chartData[index].key, labelLeft: index > chartData.length / 2, labelDy: order * 14 }];
      }),
    [markers, chartData],
  );

  const recordIndex = record ? plotData.findIndex((d) => d.difficulty === record.difficulty && d.minScore <= record.score && record.score <= d.maxScore) : -1;
  const recordKey = plotData[recordIndex]?.key;

  const getTickLines = (value: string): string[] => {
    const entry = pointByKey.get(value);
    if (!entry) return [value];
    const tickStep = Math.max(1, Math.round(chartData.length / tickCount));
    const score = formatScoreInMillions(entry.axisScore, scorePrecision((entry.maxScore - entry.minScore + 1) * tickStep));
    return xLabelLines(xLabels, score, entry.axisTime, groupStartNames.has(value) ? t_raidInfo(entry.difficulty, entry.difficulty) : undefined, timePrecision(entry.seconds * tickStep));
  };

  return (
    <div className="space-y-2">
      <div className={overview ? 'flex justify-end px-4 sm:px-0' : 'flex flex-wrap items-center justify-between gap-2'}>
        {!overview && <DifficultyLegend difficulties={distinctDifficulties} counts={difficultyCounts} />}
        <div className="ml-auto flex items-center gap-1">
          <BinSizeControls {...controls} />
          <ChartOptions yScale={yScale} onYScaleChange={setYScale} xLabels={xLabels} onXLabelsChange={setXLabels} />
        </div>
      </div>
      <div className={markers ? 'overflow-x-auto' : undefined}>
        <ResponsiveContainer width="100%" minWidth={markers ? chartData.length * 2 + 70 : 0} height={height ?? 360}>
          <BarChart data={plotData} barCategoryGap={overview ? '8%' : '10%'} margin={overview ? { top: 10, right: 10, left: 4, bottom: 5 } : undefined}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="key"
              ticks={tickNames}
              interval="preserveStart"
              tickFormatter={(value) => getTickLines(String(value)).reduce((a, b) => (a.length >= b.length ? a : b), '')}
              height={X_AXIS_HEIGHT}
              tick={(props) => <StackedTick {...props} getLines={getTickLines} />}
            />
            <YAxis allowDecimals={false} width={overview ? 36 : 60} domain={yAxis.domain} ticks={yAxis.ticks} tickFormatter={yAxis.tickFormatter} />
            <Tooltip content={<DistributionTooltip />} cursor={{ fill: 'rgba(150, 150, 150, 0.1)' }} allowEscapeViewBox={{ x: false, y: true }} wrapperStyle={{ zIndex: 50 }} />
            {/* Marker lines sit below the bars (zIndex 300), so a bar is never cut by a line. */}
            {markerKeys.map((marker) => (
              <ReferenceLine key={`marker-${marker.order}`} x={marker.key} stroke={marker.color} strokeWidth={1} strokeOpacity={0.6} zIndex={250} strokeDasharray={marker.dashed ? '4 3' : undefined} />
            ))}
            {/* Labels get their own invisible line above the bars, so a tall bar never covers the text. */}
            {markerKeys.map((marker) =>
              marker.label ? (
                <ReferenceLine
                  key={`marker-label-${marker.order}`}
                  x={marker.key}
                  stroke="none"
                  label={{ value: marker.label, position: marker.labelLeft ? 'insideTopRight' : 'insideTopLeft', dy: marker.labelDy, fill: marker.color, fontSize: 10, fontWeight: 600 }}
                />
              ) : null,
            )}
            <Bar
              dataKey="plot"
              name="count"
              isAnimationActive={false}
              shape={(props: BarShapeProps) => {
                const entry = props.payload as DifficultyBin;
                // The marked bucket's bar takes the marker's color, so it reads the same whether the bar is tall or short.
                const marker = markerKeys.find((candidate) => candidate.key === entry.key);
                return <rect x={props.x} y={props.y} width={props.width} height={props.height} fill={marker?.color ?? DIFFICULTY_COLORS[entry.difficulty] ?? '#8884d8'} />;
              }}
            />
            {/* Drawn after the bars so the tier boundary stays visible on top of them. */}
            {dividerNames.map((key) => (
              <ReferenceLine key={key} x={key} stroke="#9ca3af" strokeOpacity={0.8} strokeDasharray="4 4" />
            ))}
            {record && recordKey !== undefined && <RecordLine x={recordKey} rank={record.rank} labelLeft={recordIndex > plotData.length / 2} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
