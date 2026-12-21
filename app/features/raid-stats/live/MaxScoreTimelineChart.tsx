// app/components/live/MaxScoreTimelineChart.tsx
import { LineChart, Line, XAxis, YAxis, Label, Tooltip, ResponsiveContainer, Legend, ReferenceLine, type TooltipContentProps } from 'recharts';
import { type FC, useEffect, useMemo, useState, useRef } from 'react';
import type { ERaidTimelinePoint, RaidTimelinePoint, TimelineData } from '~/features/raid-stats/live/livetype';
import { getDifficultyFromScoreAndBoss } from '~/components/raid/Difficulty';
import { calculateTimeFromScore } from '~/utils/calculateTimeFromScore';
import { formatTimeToTimestamp } from '~/utils/time';
import type { GameServer, RaidInfo } from '~/types/data';
import { DIFFICULTY_COLORS } from '~/data/raidInfo';
import type { ReportEntry } from '../../../types/raidReport';
import { type_translation_tab } from '../../../components/raid/raidToString';
import { useTranslation } from 'react-i18next';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { formatDateToDayString } from './formatDateToDayString';
import { useIsDarkState } from '~/store/isDarkState';

import { findMaxScoresByDifficulty, findMaxTotalScore } from './maxScoreTimeline';
import { DateRangeSlider } from './DateRangeSlider';
import { DifficultySelector } from './DifficultySelector';
import { useTierDashboardStore, resolveDateRange } from '~/features/raid-stats/live/tierDashboardStore';
import { getGmt9ResetTimestamps } from './getGmt9ResetTimestamps';
import React from 'react';
import { useChartDensity } from './useChartDensity';
import { createSharedState } from './sharedState';
import { BossTabButton, TabbedTitle, tabTrackClass, useBossTabName } from './bossTabs';

interface MaxScoreTimelineChartProps {
  readonly isRaid: boolean;
  // Raw (unfiltered) timeline — abnormal records are NOT stripped here so difficulty
  // boundary pairs stay intact; `hideAbnormal` controls how flagged records are treated.
  readonly timelineData: TimelineData;
  readonly hideAbnormal: boolean;
  readonly raidInfos: RaidInfo[];
  readonly server: GameServer;
  readonly compact?: boolean;
}

type BossTab = 'boss1' | 'boss2' | 'boss3' | 'total';

// Follows the page text color (neutral), so it stays readable in both light and dark themes.
const TOTAL_LINE_COLOR = 'currentColor';

const useMaxBoss = createSharedState<BossTab>('boss1');
/** Max-score card title with the selected tab (total / boss) appended. */
export const MaxScoreTitle: FC<{ title: string; isRaid: boolean; raidInfos: RaidInfo[] }> = ({ title, isRaid, raidInfos }) => {
  const { t: t_ui } = useTranslation('ui');
  const [boss] = useMaxBoss();
  const bossName = useBossTabName(raidInfos);
  return <TabbedTitle title={title} isRaid={isRaid} selectedName={boss === 'total' ? t_ui('totalScore') : bossName(Number(boss.slice(-1)) - 1)} />;
};

export const useMaxAxis = createSharedState<'score' | 'time'>('time');

export const MaxScoreTimelineChart: FC<MaxScoreTimelineChartProps> = ({ isRaid, timelineData, hideAbnormal, raidInfos, server, compact = false }) => {
  const density = useChartDensity(compact);
  // console.log('[MaxScoreTimelineChart]', { isRaid, timelineData, raidInfos, server });
  const { i18n } = useTranslation();
  const { t: t_ui } = useTranslation('ui');
  const { t: t_dash } = useTranslation('dashboard');
  const locale = i18n.language as Locale;
  const { isDark } = useIsDarkState();

  // Local State
  const [pickedBoss, setSelectedBoss] = useMaxBoss();
  // The shared pick can come from another raid; a single-boss raid only has boss1.
  const selectedBoss: BossTab = isRaid ? 'boss1' : pickedBoss;
  const [axisTypeChoice, setAxisType] = useMaxAxis();

  const isTotal = !isRaid && selectedBoss === 'total';
  // Combined scores cannot be converted to a clear time, so the total tab is score-only.
  const axisType = isTotal ? 'score' : axisTypeChoice;
  // Boss whose difficulty cuts drive the difficulty availability (unchanged while on the total tab).
  const bossKey = selectedBoss === 'total' ? 'boss1' : selectedBoss;

  // Store State
  const { selectedDiffs, setSelectedDiffs, dateRangeIndex } = useTierDashboardStore();

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const [isChartVisible, setIsChartVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsChartVisible(entry.isIntersecting);
      },
      { rootMargin: '200px 0px' }, // Load starts before 200px near Viewport
    );

    if (chartContainerRef.current) {
      observer.observe(chartContainerRef.current);
    }

    return () => observer.disconnect();
  }, []);

  const distinctDays = useMemo(() => {
    if (!timelineData) return [];
    const days = new Set<string>();
    timelineData.forEach((p) => {
      const dayStr = formatDateToDayString(new Date(p.time.replace(' ', 'T') + 'Z'), raidInfos[0]);
      days.add(dayStr);
    });
    return Array.from(days);
  }, [timelineData, raidInfos]);

  const prevFilteredDataRef = useRef<(RaidTimelinePoint | ERaidTimelinePoint)[]>([]);

  const filteredTimelineData = useMemo(() => {
    if (!isChartVisible && prevFilteredDataRef.current.length > 0) {
      return prevFilteredDataRef.current;
    }

    if (!timelineData || distinctDays.length === 0) return [];

    const [startIndex, endIndex] = resolveDateRange(dateRangeIndex, distinctDays.length);

    const result = timelineData.filter((p) => {
      const dayStr = formatDateToDayString(new Date(p.time.replace(' ', 'T') + 'Z'), raidInfos[0]);
      const dayIndex = distinctDays.indexOf(dayStr);
      return dayIndex >= startIndex && dayIndex <= endIndex;
    });

    prevFilteredDataRef.current = result;
    return result;
  }, [timelineData, distinctDays, dateRangeIndex, raidInfos, isChartVisible]);

  const prevDiffsRef = useRef<string[]>([]);

  const availableDifficulties = useMemo(() => {
    if (!isChartVisible && prevDiffsRef.current.length > 0) {
      return prevDiffsRef.current;
    }

    const difficulties = new Set<string>();
    const sourceData = filteredTimelineData.length > 0 ? filteredTimelineData : timelineData;

    if (!sourceData) return [];

    for (const timePoint of sourceData) {
      let bossData;
      if (isRaid) bossData = (timePoint as RaidTimelinePoint).data.boss.d as ReportEntry[];
      else bossData = (timePoint as ERaidTimelinePoint).data[bossKey]?.d as ReportEntry[];

      if (bossData) {
        for (const entry of bossData) {
          if (entry.r <= 2000 && (!hideAbnormal || !entry.h)) {
            difficulties.add(getDifficultyFromScoreAndBoss(entry.s, server, raidInfos[0].Id));
          }
        }
      }
    }

    const difficultyOrder = ['Lunatic', 'Torment', 'Insane', 'Extreme', 'Hardcore'];
    const result = difficultyOrder.filter((d) => difficulties.has(d));

    prevDiffsRef.current = result;
    return result;
  }, [filteredTimelineData, timelineData, bossKey, isRaid, server, raidInfos, isChartVisible, hideAbnormal]);

  // The store selection is shared with RankScatterChart, which also offers lower difficulties than this
  // chart does. Fall back locally instead of writing to the store so it doesn't clobber their pick.
  const activeDiffs = useMemo(() => {
    const valid = selectedDiffs.filter((d) => availableDifficulties.includes(d));
    return valid.length > 0 || availableDifficulties.length === 0 ? valid : [availableDifficulties[0]];
  }, [selectedDiffs, availableDifficulties]);

  interface ChartEntry {
    time: number;
    [key: string]: number | null;
  }

  // Dot renderer that marks only points where the value differs from the previous or next point.
  const makeChangeDot =
    (key: string, color: string, data: ChartEntry[]) =>
    ({ cx, cy, index }: { cx?: number; cy?: number; index?: number }): React.ReactElement => {
      const i = index ?? -1;
      const cur = data[i]?.[key];
      // Nearest non-null neighbours, since the line is drawn across null gaps (connectNulls)
      let prev: number | null | undefined;
      for (let j = i - 1; j >= 0 && prev == null; j--) prev = data[j]?.[key];
      let next: number | null | undefined;
      for (let j = i + 1; j < data.length && next == null; j++) next = data[j]?.[key];
      const isolated = prev == null && next == null;
      const changed = cur != null && (isolated || (prev != null && prev !== cur) || (next != null && next !== cur));
      if (!changed || cx == null || cy == null) return <g key={`dot-${key}-${i}`} />;
      return <circle key={`dot-${key}-${i}`} cx={cx} cy={cy} r={2} fill={color} stroke="none" />;
    };

  const prevChartDataRef = useRef<{
    chartData: ChartEntry[];
    resetTimestamps: number[];
  }>({ chartData: [], resetTimestamps: [] });

  const { chartData, resetTimestamps } = useMemo(() => {
    if (!isChartVisible && prevChartDataRef.current.chartData.length > 0) {
      return prevChartDataRef.current;
    }

    if (!filteredTimelineData || filteredTimelineData.length === 0) {
      return { chartData: [], resetTimestamps: [] };
    }

    const data: ChartEntry[] = filteredTimelineData.map((timePoint) => {
      const entry: ChartEntry = {
        time: new Date(timePoint.time.replace(' ', 'T') + 'Z').getTime(),
      };

      if (isTotal) {
        entry.total = findMaxTotalScore((timePoint as ERaidTimelinePoint).data.total, hideAbnormal);
        return entry;
      }

      let bossData: ReportEntry[];
      if (isRaid) bossData = (timePoint as RaidTimelinePoint).data.boss.d as ReportEntry[];
      else bossData = (timePoint as ERaidTimelinePoint).data[bossKey]?.d as ReportEntry[];

      const currentRaidInfo = isRaid ? raidInfos[0] : raidInfos[Number(bossKey.slice(-1)) - 1];
      const maxScores = findMaxScoresByDifficulty(bossData, currentRaidInfo, server, hideAbnormal);

      activeDiffs.forEach((diff) => {
        entry[diff] = maxScores[diff] || null;
      });

      return entry;
    });

    const startTime = data[0].time;
    const endTime = data[data.length - 1].time;
    const resets = getGmt9ResetTimestamps(startTime, endTime);

    const result = {
      chartData: data,
      resetTimestamps: resets,
    };
    prevChartDataRef.current = result; // Caching Results
    return result;
  }, [filteredTimelineData, bossKey, isTotal, activeDiffs, isRaid, raidInfos, server, isChartVisible, hideAbnormal]);

  return (
    <div ref={chartContainerRef} className="w-full">
      {/* Top Controller Area */}
      <div className={`flex flex-col ${compact ? 'gap-2 mb-2' : 'gap-4 mb-4'}`}>
        <div className={`flex flex-wrap justify-between items-center gap-2 ${compact ? '' : 'border-b border-neutral-200 dark:border-neutral-700 pb-3'} ${isRaid && compact ? 'hidden' : ''}`}>
          <nav className={`${tabTrackClass} ${isRaid && compact ? 'hidden' : ''}`}>
            {raidInfos.length > 1 &&
              raidInfos.map((info, i) => (
                <BossTabButton
                  key={`boss${i + 1}`}
                  active={selectedBoss === `boss${i + 1}`}
                  raidInfos={raidInfos}
                  id={`boss${i + 1}`}
                  name={type_translation_tab[info.Type ?? 'LightArmor'][getLocaleShortName(locale)]}
                  onClick={() => setSelectedBoss(`boss${i + 1}` as 'boss1' | 'boss2' | 'boss3')}
                />
              ))}
            {!isRaid && <BossTabButton active={selectedBoss === 'total'} raidInfos={raidInfos} id="total" name={t_ui('totalScore')} onClick={() => setSelectedBoss('total')} />}
          </nav>

          <div className="flex gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-700 p-1 ml-auto">
            <button
              onClick={() => setAxisType('score')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${axisType === 'score' ? 'bg-white dark:bg-neutral-900 shadow-sm' : ''}`}
            >
              {t_dash('byScore')}
            </button>
            <button
              onClick={() => setAxisType('time')}
              disabled={isTotal}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${axisType === 'time' ? 'bg-white dark:bg-neutral-900 shadow-sm' : ''}`}
            >
              {t_ui('time')}
            </button>
          </div>
        </div>

        {!compact && (
          <div className="bg-neutral-50 dark:bg-neutral-900/50 rounded-lg border border-neutral-200 dark:border-neutral-700 p-3">
            <div className="flex flex-col gap-4 lg:gap-8">
              <div className="flex-1 min-w-0">
                <DateRangeSlider distinctDays={distinctDays} />
              </div>
              {!isTotal && (
                <>
                  <div className=" w-full h-px bg-neutral-200 dark:bg-neutral-700"></div>
                  <div className="flex-1 min-w-0">
                    <DifficultySelector availableDifficulties={availableDifficulties} selectedDiffs={activeDiffs} setSelectedDiffs={setSelectedDiffs} />
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="text-neutral-900 dark:text-neutral-100">
        <ResponsiveContainer width="100%" height={density?.height ?? 500}>
          <LineChart data={chartData} margin={density?.margin ?? { top: 20, right: 20, bottom: 20, left: 20 }}>
            <XAxis
              type="number"
              dataKey="time"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(ts: number) => formatDateToDayString(new Date(ts), raidInfos[0])}
              fontSize={density?.fontSize ?? 12}
              tickCount={density?.xTickCount}
            />
            <YAxis
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(val: number) => (axisType === 'score' ? `${(val / 1e6).toFixed(2)}M` : formatTimeToTimestamp(val).split('.')[0])}
              reversed={axisType === 'time'}
              width={density ? (isTotal ? 44 : 36) : isTotal ? 56 : 40}
              fontSize={density?.fontSize ?? 12}
              tickCount={density?.yTickCount}
            >
              {!compact && <Label value={axisType === 'score' ? 'Max Score' : 'Min Time'} angle={-90} position="insideLeft" style={{ textAnchor: 'middle', fill: '#888' }} />}
            </YAxis>

            <Tooltip
              content={(props) => {
                const { active, payload, label } = props as Partial<TooltipContentProps<number, string>>;
                if (active && payload && payload.length && label) {
                  return (
                    <div className="p-2 bg-white/80 dark:bg-black/80 backdrop-blur-sm rounded-md border dark:border-neutral-700 text-sm">
                      <p className="font-bold mb-1">{formatDateToDayString(new Date(label), raidInfos[0])}</p>
                      {payload.map((p) => {
                        const color = p.color ?? '#000';
                        const value = Number(p.value ?? 0);
                        const name = String(p.name ?? '');
                        return (
                          <p key={name} style={{ color }}>
                            <strong>{name}:</strong> {axisType === 'score' ? value.toLocaleString() : formatTimeToTimestamp(value)}
                          </p>
                        );
                      })}
                    </div>
                  );
                }
                return null;
              }}
            />
            <Legend wrapperStyle={density?.legendStyle} />

            {resetTimestamps.map((ts) => (
              <ReferenceLine
                key={ts}
                x={ts}
                stroke={isDark ? '#555' : '#ccc'}
                strokeDasharray="3 3"
                label={{
                  value: 'Day Change',
                  position: 'insideTop',
                  fontSize: 10,
                  fill: '#888',
                }}
              />
            ))}

            {isTotal && (
              <Line
                key="total"
                type="linear"
                dataKey="total"
                name={t_ui('totalScore')}
                stroke={TOTAL_LINE_COLOR}
                strokeWidth={2}
                dot={makeChangeDot('total', TOTAL_LINE_COLOR, chartData)}
                connectNulls={true}
                isAnimationActive={false}
              />
            )}

            {(isTotal ? [] : activeDiffs).map((diff) => (
              <Line
                key={diff}
                type="linear"
                dataKey={
                  axisType === 'score'
                    ? diff
                    : (entry: ChartEntry) => {
                        const score = entry[diff];
                        const boss = isRaid ? raidInfos[0].Boss : raidInfos[Number(bossKey.slice(-1)) - 1].Boss;
                        const id = raidInfos[0].Id;
                        return score ? calculateTimeFromScore(score, boss, server, id) : null;
                      }
                }
                name={diff}
                stroke={DIFFICULTY_COLORS[diff]}
                strokeWidth={2}
                dot={makeChangeDot(diff, DIFFICULTY_COLORS[diff], chartData)}
                connectNulls={true}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default React.memo(MaxScoreTimelineChart);

/** Score/Time switch shown in a card header while the chart is small (raid only: no boss tabs). */
export const MaxAxisToggle: FC = () => {
  const { t: t_dash } = useTranslation('dashboard');
  const { t: t_ui } = useTranslation('ui');
  const [axisType, setAxisType] = useMaxAxis();
  return (
    <div className="flex gap-0.5 rounded-md bg-neutral-100 p-0.5 dark:bg-neutral-700">
      {(['score', 'time'] as const).map((type) => (
        <button key={type} type="button" onClick={() => setAxisType(type)} className={`rounded px-1.5 py-0.5 text-xs font-semibold ${axisType === type ? 'bg-white dark:bg-neutral-900' : ''}`}>
          {type === 'score' ? t_dash('byScore') : t_ui('time')}
        </button>
      ))}
    </div>
  );
};
