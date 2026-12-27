import { useTranslation } from 'react-i18next';
import { useGameDay } from '~/hooks/useDisplayTime';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, ReferenceArea, ReferenceDot } from 'recharts';
import { formatAnnotationAmount, type ResourceBandPoint, type ResourcePastPoint, type TimelineAnnotation } from '~/features/inventory/logic/resourceTimeline';

// ---------------------------------------------------------------------------
// Source type metadata — i18n keys resolved by parent, colors used in chart
// ---------------------------------------------------------------------------

export interface SourceTypeMeta {
  color: string;
  i18nKey: string;
  /** English fallback shown when i18n key is not yet translated */
  fallback: string;
}

const SOURCE_TYPE_ENTRIES: { test: (s: string) => boolean; meta: SourceTypeMeta }[] = [
  {
    test: (s) => s.startsWith('gacha'),
    meta: { color: '#a78bfa', i18nKey: 'planner.resourceSource.gacha', fallback: 'Gacha' },
  },
  {
    test: (s) => s.startsWith('event'),
    meta: { color: '#4ade80', i18nKey: 'planner.resourceSource.event', fallback: 'Event reward' },
  },
  {
    test: (s) => s === 'growth_spend',
    meta: { color: '#f87171', i18nKey: 'planner.resourceSource.growthSpend', fallback: 'Growth spend' },
  },
  {
    test: (s) => s.includes('shop') || s.includes('exchange'),
    meta: { color: '#60a5fa', i18nKey: 'planner.resourceSource.purchase', fallback: 'Purchase / exchange' },
  },
  {
    test: (s) => s === 'hard_farm',
    meta: { color: '#4ade80', i18nKey: 'planner.resourceSource.hardFarm', fallback: 'Hard stage farm' },
  },
];

const FALLBACK_META: SourceTypeMeta = {
  color: '#f59e0b',
  i18nKey: 'planner.resourceSource.content',
  fallback: 'Content / farming',
};

export function getSourceMeta(source?: string): SourceTypeMeta {
  if (source) {
    for (const entry of SOURCE_TYPE_ENTRIES) {
      if (entry.test(source)) return entry.meta;
    }
  }
  return FALLBACK_META;
}

/** All distinct source type metas present in a set of annotations */
export function getDistinctSourceMetas(perDate: Record<string, TimelineAnnotation[]>): SourceTypeMeta[] {
  const seen = new Set<string>();
  const result: SourceTypeMeta[] = [];
  for (const evts of Object.values(perDate)) {
    for (const ev of evts) {
      const meta = getSourceMeta(ev.source);
      if (!seen.has(meta.i18nKey)) {
        seen.add(meta.i18nKey);
        result.push(meta);
      }
    }
  }
  return result;
}

// ---------------------------------------------------------------------------

interface Props {
  data: ResourceBandPoint[];
  weeklySpendLimit?: number;
  height?: number;
  annotations?: Record<string, TimelineAnnotation[]>;
  planningLine?: ResourceBandPoint[];
  planningLabel?: string;
  resolveItemLabel?: (key: string) => string;
  /** Optional coin shop purchases reachable by each date, shaded above the line as the range they could add. */
  optionalByDate?: Record<string, number>;
  /** A level to reach (e.g. goals without a deadline), drawn as a horizontal line with its label. */
  goalLine?: { value: number; label: string };
  /** Date (range) of the event-log row the user points at; drawn over the chart. */
  highlight?: { start: string; end: string; color: string };
  /** Past daily amounts up to the first day of `data`, drawn before the projection. */
  past?: ResourcePastPoint[];
}

const WEEKS_PER_MONTH = 365 / 12 / 7;
/** Smallest distance between two event lines, as a part of the chart's width; their amounts are written upright beside them. */
const LINE_GAP_SHARE = 0.05;
/** Smallest event that gets a line, as a part of the chart's height. */
const MIN_LINE_SHARE = 0.01;

export default function ResourceTimelineChart({
  data,
  weeklySpendLimit,
  height = 280,
  annotations,
  planningLine,
  planningLabel,
  resolveItemLabel,
  optionalByDate,
  goalLine,
  highlight,
  past = [],
}: Props) {
  const { t, i18n } = useTranslation();
  const gameDay = useGameDay();
  const fmtDate = (d: string) => gameDay(d).slice(5).replace('-', '/');
  // i18next's strictly typed `t` rejects keys built at runtime.
  const tDynamic = t as unknown as (key: string, options?: Record<string, unknown>) => string;

  if (!data.length) return null;

  const hasBand = data.some((p) => p.probabilistic || p.p10 !== p.p90);

  const drops = data.reduce<number[]>((acc, pt, i) => {
    if (i === 0) return acc;
    const diff = pt.mean - data[i - 1].mean;
    if (diff < 0) acc.push(-diff);
    return acc;
  }, []);
  const largestDrop = drops.length ? Math.max(...drops) : 0;
  const weeklyRate = largestDrop / WEEKS_PER_MONTH;
  const limitExceeded = weeklySpendLimit !== undefined && weeklyRate > weeklySpendLimit;

  const planValues = planningLine?.map((p) => p.p50) ?? [];
  const hasOptional = !!optionalByDate && data.some((p) => (optionalByDate[p.date] ?? 0) > 0);
  const optionalTops = hasOptional ? data.map((p) => p.mean + (optionalByDate[p.date] ?? 0)) : [];
  const minY = Math.min(...data.map((p) => p.p10), ...planValues);
  const maxY = Math.max(...data.map((p) => p.p90), ...planValues, ...optionalTops, ...past.map((p) => p.amount), goalLine?.value ?? 0);
  const domainMax = Math.max(maxY * 1.05, 1);
  const hasNegative = minY < 0;

  const today = data[0].date;
  const pastDays = past.filter((p) => p.date < today);
  const chartDates = [...pastDays, ...data].map((p) => p.date);
  // The first day, today and the first of each month
  const monthlyTicks = chartDates.filter((date, index) => index === 0 || date === today || gameDay(date).slice(8) === '01');

  const lineColor = limitExceeded ? '#ef4444' : hasNegative ? '#f59e0b' : '#60a5fa';
  const bandFill = limitExceeded ? '#ef4444' : hasNegative ? '#f59e0b' : '#3b82f6';

  // Merge planningLine into chartData as _planLine
  const planMap = planningLine ? new Map(planningLine.map((p) => [p.date, p.p50])) : null;

  // For fill-between-p10-and-p90: stacked areas where invisible base (0→p10) + visible band (p10→p90)
  const ownedToday = past.find((p) => p.date === today)?.amount;
  const projectedDays = data.map((p) => ({
    ...p,
    // The past line runs up to today, where the projection takes over
    ...(p.date === today && ownedToday !== undefined ? { _past: ownedToday } : {}),
    ...(hasBand ? { _bandBase: p.p10, _bandSize: p.p90 - p.p10 } : {}),
    ...(planMap ? { _planLine: planMap.get(p.date) ?? p.mean } : {}),
    ...(hasOptional ? { _optionalBase: p.mean, _optionalSize: optionalByDate[p.date] ?? 0, _optionalTop: p.mean + (optionalByDate[p.date] ?? 0) } : {}),
  }));
  const chartData = [...pastDays.map((p) => ({ date: p.date, _past: p.amount })), ...projectedDays];

  // Auto-detect recurring sources: any source appearing on 2+ consecutive days → ReferenceArea.
  const recurringAreas: { source: string; color: string; start: string; end: string }[] = [];
  const recurringDateSet = new Set<string>(); // "source|date" pairs that belong to a consecutive run

  const chartStart = data[0]?.date ?? '';
  const chartEnd = data[data.length - 1]?.date ?? '';

  const sourceDates = new Map<string, string[]>();
  for (const [date, evts] of Object.entries(annotations ?? {})) {
    if (date < chartStart || date > chartEnd) continue;
    for (const a of evts) {
      const src = a.source ?? '__unknown__';
      const srcList = sourceDates.get(src) ?? [];
      srcList.push(date);
      sourceDates.set(src, srcList);
    }
  }

  for (const [src, dates] of sourceDates) {
    const sorted = [...new Set(dates)].sort();
    let runStart = sorted[0];
    let runEnd = sorted[0];
    let runLen = 1;

    const flushRun = () => {
      if (runLen < 3) return;
      const spansAll = runStart <= chartStart && runEnd >= chartEnd;
      const color = getSourceMeta(src === '__unknown__' ? undefined : src).color;
      let d = runStart;
      while (d <= runEnd) {
        recurringDateSet.add(`${src}|${d}`);
        const nd = new Date(d + 'T00:00:00Z');
        nd.setUTCDate(nd.getUTCDate() + 1);
        d = nd.toISOString().slice(0, 10);
      }
      if (!spansAll) recurringAreas.push({ source: src, color, start: runStart, end: runEnd });
    };

    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const nextDay = new Date(prev + 'T00:00:00Z');
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      const isConsec = nextDay.toISOString().slice(0, 10) === curr;
      if (!isConsec) {
        flushRun();
        runStart = curr;
        runEnd = curr;
        runLen = 1;
      } else {
        runEnd = curr;
        runLen++;
      }
    }
    flushRun();
  }

  // One-time events (not part of any consecutive run) → reference lines
  const annotationLines: { date: string; color: string; txt: string; net: number }[] = [];
  for (const [date, evts] of Object.entries(annotations ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    const oneTime = evts.filter((a) => !recurringDateSet.has(`${a.source ?? '__unknown__'}|${date}`));
    if (oneTime.length > 0) {
      const net = oneTime.reduce((s, a) => s + a.delta, 0);
      if (net !== 0) {
        const dominant = oneTime.reduce((a, b) => (Math.abs(a.delta) >= Math.abs(b.delta) ? a : b));
        const color = getSourceMeta(dominant.source).color;
        const abs = Math.abs(net);
        const txt =
          abs >= 1_000_000
            ? `${net > 0 ? '+' : ''}${(net / 1_000_000).toFixed(1)}M`
            : abs >= 10000
              ? `${net > 0 ? '+' : ''}${(net / 1000).toFixed(0)}k`
              : abs >= 1000
                ? `${net > 0 ? '+' : ''}${(net / 1000).toFixed(1)}k`
                : `${net > 0 ? '+' : ''}${Math.round(net)}`;
        annotationLines.push({ date, color, txt, net });
      }
    }
  }
  // Only the events that visibly move the balance get a line: from the largest down, each kept clear of the others so their
  // amounts do not overlap. The log below lists every event, and pointing at one marks it on the chart.
  const lineGap = Math.ceil(chartData.length * LINE_GAP_SHARE);
  const dayIndex = new Map(chartData.map((point, index) => [point.date, index]));
  const shownLines: typeof annotationLines = [];
  for (const line of [...annotationLines].sort((a, b) => Math.abs(b.net) - Math.abs(a.net))) {
    const day = dayIndex.get(line.date);
    if (day === undefined || Math.abs(line.net) < domainMax * MIN_LINE_SHARE) continue;
    if (shownLines.every((other) => Math.abs((dayIndex.get(other.date) ?? 0) - day) >= lineGap)) shownLines.push(line);
  }

  const highlightPoint = highlight ? data.find((p) => p.date === highlight.start) : undefined;

  return (
    <div className="space-y-1.5">
      {weeklySpendLimit !== undefined && largestDrop > 0 && (
        <div className={`px-4 text-right text-[10px] font-mono tabular-nums ${limitExceeded ? 'text-red-500 dark:text-red-400' : 'text-neutral-400 dark:text-neutral-500'}`}>
          ~{Math.round(weeklyRate).toLocaleString()}/wk
          {limitExceeded ? ` (limit ${weeklySpendLimit.toLocaleString()})` : ''}
        </div>
      )}
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={chartData} margin={{ top: 20, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.1)" vertical={false} />
          <XAxis dataKey="date" type="category" ticks={monthlyTicks} tick={{ fontSize: 9, fill: 'currentColor' }} tickFormatter={fmtDate} tickLine={false} axisLine={false} />
          <YAxis
            tick={{ fontSize: 9, fill: 'currentColor' }}
            tickLine={false}
            axisLine={false}
            width={44}
            tickFormatter={(v: number) => (v >= 10_000_000 ? `${(v / 1_000_000).toFixed(0)}M` : v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(Math.round(v)))}
            domain={[hasNegative ? Math.floor(minY * 1.1) : 0, Math.ceil(domainMax)]}
          />
          <Tooltip
            content={({ active, label: tooltipLabel, payload }) => {
              if (!active || !payload?.length) return null;
              const annots = annotations?.[String(tooltipLabel)] ?? [];
              const bandNames: Record<string, string> = {
                p90: 'P90',
                p50: 'P50',
                mean: 'Mean',
                p10: 'P10',
                _past: t('planner:inventory.displayMode.owned'),
                ...(planningLabel ? { _planLine: planningLabel } : {}),
              };
              const filteredPayload = payload.filter((p) => !String(p.dataKey).startsWith('_band') && !String(p.dataKey).startsWith('_optional'));
              const isEstimate = pastDays.some((p) => p.date === tooltipLabel && !p.entered);
              const optionalAmount = hasOptional ? (optionalByDate[String(tooltipLabel)] ?? 0) : 0;
              return (
                <div
                  style={{
                    background: 'rgba(23,23,23,0.95)',
                    border: '1px solid #404040',
                    borderRadius: 6,
                    padding: '6px 8px',
                    fontSize: 11,
                    color: '#fff',
                  }}
                >
                  <div style={{ color: '#a3a3a3', marginBottom: 4 }}>{gameDay(String(tooltipLabel))}</div>
                  {filteredPayload.map((p) => {
                    const key = String(p.dataKey);
                    const name = bandNames[key] ?? key;
                    const isPlan = key === '_planLine';
                    return (
                      <div key={key} style={{ display: 'flex', gap: 8, justifyContent: 'space-between', fontWeight: isPlan ? 700 : 400 }}>
                        <span style={{ color: isPlan ? '#fff' : '#a3a3a3' }}>{name}</span>
                        <span style={{ fontFamily: 'monospace' }}>{isEstimate ? `≈${Math.round(Number(p.value)).toLocaleString()}` : Number(p.value).toLocaleString()}</span>
                      </div>
                    );
                  })}
                  {optionalAmount > 0 && (
                    <div style={{ color: '#93c5fd', maxWidth: 220, whiteSpace: 'normal' }}>
                      {tDynamic('planner:materialTable.optionalBuy', { amount: Math.round(optionalAmount).toLocaleString() })}
                    </div>
                  )}
                  {annots.length > 0 && (
                    <div style={{ borderTop: '1px solid #404040', marginTop: 4, paddingTop: 4 }}>
                      {annots.map((a, i) => (
                        <div key={i} style={{ display: 'flex', gap: 8, justifyContent: 'space-between', color: '#d4d4d4' }}>
                          <span style={{ maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {a.labelKey
                              ? a.labelKey.includes(':')
                                ? tDynamic(
                                    a.labelKey,
                                    a.labelParams && resolveItemLabel && typeof a.labelParams.itemKey === 'string'
                                      ? { ...a.labelParams, item: resolveItemLabel(a.labelParams.itemKey), itemKey: undefined }
                                      : a.labelParams,
                                  )
                                : (resolveItemLabel?.(a.labelKey) ?? a.labelKey)
                              : a.label}
                          </span>
                          <span style={{ fontFamily: 'monospace', flexShrink: 0 }}>{formatAnnotationAmount(a.delta, a.range, 1, i18n.language)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }}
          />
          {hasNegative && <ReferenceLine y={0} stroke="#ef4444" strokeDasharray="3 2" strokeWidth={1.5} />}
          {/* Past amounts, dotted on the days they were entered, and the line where the projection starts */}
          {pastDays.length > 0 && (
            <Area
              type="linear"
              dataKey="_past"
              stroke="#737373"
              strokeWidth={1.5}
              fill="#737373"
              fillOpacity={0.08}
              dot={({ cx, cy, index }) => (pastDays[index]?.entered ? <circle key={index} cx={cx} cy={cy} r={2.5} fill="#737373" /> : <g key={index} />)}
              legendType="none"
              isAnimationActive={false}
            />
          )}
          {pastDays.length > 0 && <ReferenceLine x={today} stroke="#737373" strokeWidth={1} />}
          {goalLine && (
            <ReferenceLine
              y={goalLine.value}
              stroke="#a3a3a3"
              strokeDasharray="6 3"
              strokeWidth={1}
              label={{ value: `${goalLine.label} ${Math.round(goalLine.value).toLocaleString()}`, position: 'insideTopLeft', fontSize: 9, fill: '#a3a3a3' }}
            />
          )}
          {/* Daily recurring income — shaded area per contiguous run */}
          {recurringAreas.map(({ source, color, start, end }) => (
            <ReferenceArea key={`${source}-${start}`} x1={start} x2={end} fill={color} fillOpacity={0.07} stroke={color} strokeOpacity={0.2} strokeWidth={0} />
          ))}
          {/* One-time event markers */}
          {shownLines.map(({ date, color, txt }) => (
            <ReferenceLine
              key={date}
              x={date}
              stroke={color}
              strokeDasharray="3 2"
              strokeWidth={1}
              strokeOpacity={0.7}
              label={{ value: txt, position: 'insideTopRight', fontSize: 9, fill: color, angle: -90, offset: 7 }}
            />
          ))}
          {highlight &&
            (highlight.start === highlight.end ? (
              <ReferenceLine x={highlight.start} stroke={highlight.color} strokeWidth={3} strokeOpacity={0.9} />
            ) : (
              <ReferenceArea x1={highlight.start} x2={highlight.end} fill={highlight.color} fillOpacity={0.25} strokeWidth={0} />
            ))}
          {highlight && highlightPoint && <ReferenceDot x={highlightPoint.date} y={highlightPoint.mean} r={4} fill={highlight.color} stroke="#fff" strokeWidth={1.5} />}
          {hasBand && (
            <>
              {/* invisible base: 0 → p10 (not filled) */}
              <Area type="stepAfter" dataKey="_bandBase" stackId="band" fill="none" stroke="none" dot={false} legendType="none" />
              {/* visible fill: p10 → p90 only */}
              <Area type="stepAfter" dataKey="_bandSize" stackId="band" fill={bandFill} fillOpacity={0.08} stroke="none" dot={false} legendType="none" />
              {/* stroke lines at p10 and p90 */}
              <Area type="stepAfter" dataKey="p90" fill="none" stroke={bandFill} strokeWidth={0.5} dot={false} legendType="none" />
              <Area type="stepAfter" dataKey="p10" fill="none" stroke={bandFill} strokeWidth={0.5} dot={false} legendType="none" />
            </>
          )}
          {hasOptional && (
            <>
              {/* Optional coin shop purchases: a light band from the line up to what the coins could add. */}
              <Area type="stepAfter" dataKey="_optionalBase" stackId="optional" fill="none" stroke="none" dot={false} legendType="none" activeDot={false} isAnimationActive={false} />
              <Area
                type="stepAfter"
                dataKey="_optionalSize"
                stackId="optional"
                fill="#3b82f6"
                fillOpacity={0.12}
                stroke="none"
                dot={false}
                legendType="none"
                activeDot={false}
                isAnimationActive={false}
              />
              <Area
                type="stepAfter"
                dataKey="_optionalTop"
                fill="none"
                stroke="#3b82f6"
                strokeWidth={1}
                strokeDasharray="3 3"
                dot={false}
                legendType="none"
                activeDot={false}
                isAnimationActive={false}
              />
            </>
          )}
          {/* Mean balance: thin dashed reference when a planning line is active, otherwise the primary bold line */}
          <Area
            type="stepAfter"
            dataKey="mean"
            isAnimationActive={false}
            stroke={planMap ? bandFill : lineColor}
            strokeWidth={planMap ? 0.75 : 1.5}
            strokeDasharray={planMap ? '4 3' : undefined}
            fill={hasBand || planMap ? 'none' : lineColor}
            fillOpacity={hasBand || planMap ? 0 : 0.06}
            dot={false}
            legendType="none"
          />
          {/* Planning line at selected percentile — bold primary line */}
          {planMap && <Area type="stepAfter" dataKey="_planLine" stroke={lineColor} strokeWidth={1.5} fill="none" dot={false} legendType="none" isAnimationActive={false} />}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
