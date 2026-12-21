import React, { useState, useMemo, useId } from 'react';
import { RankScatterPlot } from './RankScatterPlot';
import { computeStarGroups, StarDistribution, teamIds } from './starDistribution';
import { PartyCountChart, PARTY_COUNT_COLORS } from './partyCountChart';
import { useTranslation } from 'react-i18next';
import { getDifficultyFromScoreAndBoss } from '~/components/raid/Difficulty';
import { calculateScoreFromTime, calculateTimeFromScore } from '~/utils/calculateTimeFromScore';
import type { GameServer, RaidInfo } from '~/types/data';
import { getBackgroundRatingColor, getCharacterStarValue } from '../../../../utils/raid/report';
import type { Character, ReportEntryRank, ReportStudentData } from '../../../../types/raidReport';
import { formatTimeToTimestamp } from '~/utils/time';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import type { TooltipContentProps } from 'recharts';
import { useIsDarkState } from '~/store/isDarkState';
import { StudentIcon } from '../../../../components/student/studentIcon';
import { StarRating } from '~/components/student/StarRating';
import { IoChevronDown, IoClose } from 'react-icons/io5';
import { YouTubeSearchGenerator } from '../../common/YouTubeSearchGenerator';
import BinSizeControls from '../BinSizeControls';
import { integerBinWidth, MAX_HISTOGRAM_BINS, visibleBinIndices } from '../histogramGrid';
import ChartOptions from '../ChartOptions';
import { plotValues, yAxisConfig, type YScale } from '../yScale';
import StackedTick from '../StackedTick';
import { formatScoreInMillions, useXTickCount, X_AXIS_HEIGHT, xLabelLines, type XLabelKind } from '../xLabel';
import { ChartTooltipCard } from '../ChartTooltipCard';

interface BinEntry {
  count: number;
  min?: number;
  max?: number;
  scores?: { min: number; max: number };
  frames?: { min: number; max: number };
  [key: number]: number;
}

const TARGET_BIN_COUNT = 50;
const FRAMES_PER_SECOND = 30;

function timeFrame(score: number, boss: string, server: GameServer, id: string) {
  const seconds = calculateTimeFromScore(score, boss, server, id);
  return seconds !== undefined && seconds >= 0 ? Math.round(seconds * FRAMES_PER_SECOND) : undefined;
}

interface HistogramRange {
  kind: 'score' | 'time' | 'rank';
  min: number;
  max: number;
  frames?: BinEntry['frames'];
  scores?: BinEntry['scores'];
}

const ZERO_RUN_COLLAPSE = 50;

function scoreTime(score: number, boss: string, server: GameServer, id: string) {
  const seconds = calculateTimeFromScore(score, boss, server, id);
  return seconds !== undefined && seconds >= 0 ? formatTimeToTimestamp(seconds) : undefined;
}

const HistogramTooltip = ({ active, payload: plotted }: Partial<TooltipContentProps<number, string>>) => {
  const { t, i18n } = useTranslation('dashboard');

  if (active && plotted?.length) {
    const data = plotted[0].payload as { raw: Record<string, number>; observed?: HistogramRange };
    const payload = plotted.map((point) => ({ ...point, value: data.raw[String(point.dataKey)] ?? 0 }));
    const { observed } = data;
    if (!observed) return null;
    const { min, max, kind, frames, scores } = observed;
    const separator = i18n.language.startsWith('ko') ? ' ~ ' : ' - ';
    const range = (a: string, b: string) => (a === b ? t('singleHistogramValue', { value: a }) : a + separator + b);
    const scoreLabel = scores && t('tooltipScore', { name: range(scores.min.toLocaleString(), scores.max.toLocaleString()) });
    const timeLabel =
      frames &&
      t('tooltipTime', {
        time: range(formatTimeToTimestamp(frames.min / FRAMES_PER_SECOND), formatTimeToTimestamp(frames.max / FRAMES_PER_SECOND)),
      });
    const heading = (
      <div className="space-y-1 text-left tabular-nums text-neutral-600 dark:text-neutral-300">
        {kind === 'rank' && (
          <p className="font-bold text-neutral-900 dark:text-neutral-100">
            {t('byRank')}: {min.toLocaleString()}
            {separator}
            {max.toLocaleString()}
          </p>
        )}
        {kind === 'time' && <p className="font-bold text-neutral-900 dark:text-neutral-100">{timeLabel}</p>}
        {scoreLabel && <p className={kind === 'score' ? 'font-bold text-neutral-900 dark:text-neutral-100' : undefined}>{scoreLabel}</p>}
        {kind !== 'time' && timeLabel && <p>{timeLabel}</p>}
      </div>
    );
    const firstKey = String(payload[0].dataKey ?? '');
    const isPartyCountMode = firstKey.startsWith('tc');
    const isPositionMode = firstKey.startsWith('pos');

    if (isPartyCountMode || isPositionMode) {
      const totalInBin = payload.reduce((sum: number, p) => sum + p.value, 0);
      if (totalInBin === 0) return null;
      return (
        <ChartTooltipCard className="space-y-1">
          {heading}
          {payload
            .filter((p) => p.value > 0)
            .map((p) => {
              const numValue = Number(String(p.dataKey).replace(isPartyCountMode ? 'tc' : 'pos', ''));
              let n = numValue;
              let m = n;
              if (isPositionMode) {
                m = Math.floor(numValue / 100000);
                n = numValue % 100000;
              }
              const label = isPartyCountMode ? t('nPartyCount', { n }) : t('nthPosition', { n, m });
              return (
                <div key={String(p.dataKey ?? '')} className="flex items-center gap-1.5">
                  <span className="block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.fill }}></span>
                  <span className="font-medium">{label}</span>
                  <span className="font-bold">{p.value.toLocaleString()}</span>
                  <span className="text-neutral-600 dark:text-neutral-400">{`(${((p.value / totalInBin) * 100).toFixed(1)}%)`}</span>
                </div>
              );
            })}
        </ChartTooltipCard>
      );
    }

    return (
      <ChartTooltipCard className="space-y-1">
        {heading}
        {data.raw.all !== undefined && <p className="text-left text-neutral-600 dark:text-neutral-300">{t('tooltipPlayers', { count: data.raw.all.toLocaleString() })}</p>}
        {data.raw.all === undefined &&
          (() => {
            const totalInBin = payload.reduce((sum: number, p) => sum + p.value, 0);
            if (totalInBin === 0) return null;

            return payload
              .filter((p) => p.value > 0)
              .map((p) => (
                <div key={String(p.dataKey ?? '')} className="flex items-center gap-1.5">
                  <span className="block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.fill }}></span>
                  <span>
                    <StarRating n={Number(p.dataKey)} />
                  </span>
                  <span className="font-bold">{p.value.toLocaleString()}</span>
                  <span className="text-neutral-600 dark:text-neutral-400">{`(${((p.value / totalInBin) * 100).toFixed(1)}%)`}</span>
                </div>
              ));
          })()}
      </ChartTooltipCard>
    );
  }
  return null;
};

const FORMATION_PAGE = 3;

// Lists the full formations (all parties of a report) that contain the selected party
const IncludedFormations: React.FC<{
  entries: ReportEntryRank[];
  compKey: string;
  studentData: ReportStudentData;
  startRank: number;
  maxRank: number;
}> = ({ entries, compKey, studentData, startRank, maxRank }) => {
  const { t } = useTranslation('dashboard');
  const { t: t_ui } = useTranslation('ui');
  const [isExpanded, setIsExpanded] = useState(false);
  const [visible, setVisible] = useState(FORMATION_PAGE);
  const panelId = useId();

  const formations = useMemo(() => {
    const map = new Map<string, { teams: number[][]; count: number; ranks: number[] }>();
    for (const entry of entries) {
      const teams = entry.t.map(teamIds).filter((ids) => ids.length > 0);
      // Order-insensitive key so the same set of parties counts as one formation
      const key = teams
        .map((ids) => [...ids].sort((a, b) => a - b).join(','))
        .sort()
        .join('|');
      const rank = entry.typeRanking || entry.r;
      const found = map.get(key);
      if (found) {
        found.count += 1;
        found.ranks.push(rank);
      } else {
        map.set(key, { teams, count: 1, ranks: [rank] });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [entries]);

  if (formations.length === 0) return null;

  return (
    <div>
      <h4>
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={panelId}
          onClick={() => {
            setIsExpanded((expanded) => !expanded);
            setVisible(FORMATION_PAGE);
          }}
          className="flex min-h-11 w-full items-center gap-2 rounded-sm px-2 text-left text-sm font-semibold text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ba-btn-blue-dark dark:text-neutral-200 dark:hover:bg-neutral-700"
        >
          <span>{t('composition.included_formations')}</span>
          <span className="font-normal tabular-nums text-neutral-500 dark:text-neutral-400">({formations.length.toLocaleString()})</span>
          <IoChevronDown aria-hidden="true" className={`ml-auto shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
        </button>
      </h4>
      <div id={panelId} hidden={!isExpanded}>
        {isExpanded && (
          <>
            <div className="flex flex-col divide-y divide-neutral-200 dark:divide-neutral-700">
              {formations.slice(0, visible).map((f, i) => (
                <div key={i} className="flex flex-col md:flex-row md:items-start gap-4 py-3">
                  <div className="flex flex-col items-center md:items-start gap-2 shrink-0">
                    {f.teams.map((ids, tIdx) => {
                      const isSelf = [...ids].sort((a, b) => a - b).join(',') === compKey;
                      return (
                        <div key={tIdx} className={`grid grid-cols-6 gap-1 rounded-sm ${isSelf ? 'outline-2 outline-offset-2 outline-ba-btn-blue-dark' : ''}`}>
                          {ids.map((sid, idx) => (
                            <div key={idx} className="w-10">
                              <StudentIcon character={{ id: sid } as Character} student={studentData[sid]} />
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                  <div className="w-full flex-1 min-w-0">
                    <div className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-neutral-700 dark:text-neutral-100 text-sm font-bold">{((f.count / entries.length) * 100).toFixed(1)}%</span>
                      <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('composition.included_formations_count', { count: f.count })}</span>
                    </div>
                    <RankScatterPlot ranks={f.ranks} start_rank={startRank} max_rank={maxRank} />
                  </div>
                </div>
              ))}
            </div>
            {visible < formations.length && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setVisible((v) => v + FORMATION_PAGE);
                }}
                className="mt-2 w-full py-1.5 text-xs bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-700 dark:hover:bg-neutral-600 cursor-pointer"
              >
                {t_ui('loadMore')}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export const CompositionDetailView: React.FC<{
  comp: { ids: number[]; [key: string]: unknown };
  entries: ReportEntryRank[];
  studentData: ReportStudentData;
  raidInfo: RaidInfo;
  boss: string;
  server: GameServer;
  id: string;
  onClose: () => void;
  analysisUnit?: 'team' | 'report';
  // Student IDs per party of the most common arrangement (report mode)
  partyLayout?: number[][];
  // Rank range of the whole dataset, so the scatter plots line up with the main list
  rankRange?: { start: number; max: number };
}> = ({ comp, entries, studentData, raidInfo, boss, server, id, onClose, analysisUnit, partyLayout, rankRange }) => {
  const { t } = useTranslation('dashboard');
  const tickCount = useXTickCount();
  const [yScale, setYScale] = useState<YScale>('linear');
  const [xLabels, setXLabels] = useState<ReadonlySet<XLabelKind>>(() => new Set<XLabelKind>(['score', 'time']));
  const { t: t_ui } = useTranslation('ui');
  const [selectedStudentId, setSelectedStudentId] = useState<'all' | number>('all');
  const [binScale, setBinScale] = useState(1);
  const [dataType, setDataType] = useState<'score' | 'time' | 'rank'>('rank');
  const [partyCountView, setPartyCountView] = useState<'none' | 'totalCount' | 'position'>('none');
  // const [showCompPartyStats, setShowCompPartyStats] = useState(false);
  const { isDark } = useIsDarkState();

  if (entries.length == 0) return null;

  const uniqueIds = useMemo(() => [...new Set(comp.ids)], [comp.ids]);

  const { isTimeViewable, scoreRange, timeRange } = useMemo(() => {
    let minScore = entries[0].s,
      maxScore = entries[0].s;
    for (const e of entries) {
      if (e.s < minScore) minScore = e.s;
      if (e.s > maxScore) maxScore = e.s;
    }
    const fastest = timeFrame(maxScore, boss, server, id);
    const slowest = timeFrame(minScore, boss, server, id);
    return {
      isTimeViewable: fastest !== undefined && slowest !== undefined && getDifficultyFromScoreAndBoss(minScore, server, id) === getDifficultyFromScoreAndBoss(maxScore, server, id),
      scoreRange: maxScore - minScore,
      timeRange: fastest === undefined || slowest === undefined ? 0 : slowest - fastest,
    };
  }, [entries, boss, server, id]);

  const rankRangeSize = entries[entries.length - 1].typeRanking - entries[0].typeRanking;
  const range = dataType === 'score' ? scoreRange : dataType === 'time' ? timeRange : rankRangeSize;
  const rankWidth = rankRangeSize <= 0 ? 100 : Math.max(10, 10 ** (Math.floor(Math.log10(rankRangeSize)) - 1));
  const baseWidth = dataType === 'rank' ? rankWidth : Math.ceil((range + 1) / TARGET_BIN_COUNT);
  const binSize = integerBinWidth(baseWidth, binScale);
  const halfWidth = integerBinWidth(baseWidth, binScale / 2);

  // Best score / Best Calculator
  const { maxScore, minTime, maxDifficulty, bestRank } = useMemo(() => {
    const scores = entries.map((e) => e.s);
    const maxScore = Math.max(...scores);
    const minTime = calculateTimeFromScore(maxScore, boss, server, id);
    const maxDifficulty = getDifficultyFromScoreAndBoss(entries[0].s, server, id);
    const bestRank = Math.min(...entries.map((e) => e.typeRanking ?? e.r));
    return { maxScore, minTime, maxDifficulty, bestRank };
  }, [entries, isTimeViewable, boss, server, id]);

  // Calculate histogram and star distribution data
  const starGroups = useMemo(() => computeStarGroups(entries, comp.ids, studentData, analysisUnit, partyLayout), [entries, comp.ids, studentData, analysisUnit, partyLayout]);

  const { histogram, starRatings, teamCounts, partyPositions } = useMemo(() => {
    if (entries.length === 0) return { histogram: [], starRatings: [], teamCounts: [], partyPositions: [] };

    const availableStars = new Set<number>();
    const compKey = comp.ids.join(',');

    // 2. Initialize variable for data collection
    const bins = new Map<number, BinEntry>();
    const teamCountBins = new Map<number, Map<number, number>>();
    const positionBins = new Map<number, Map<number, number>>();
    const allTeamCounts = new Set<number>();
    const allPositions = new Set<number>();

    for (const entry of entries) {
      const value = (() => {
        if (dataType === 'score') return entry.s;
        if (dataType === 'time') return isTimeViewable ? timeFrame(entry.s, boss, server, id) : undefined;
        return entry.typeRanking; // 'rank'
      })();

      if (value === undefined) continue;
      const binIndex = Math.floor(value / binSize);
      const currentBin: BinEntry = bins.get(binIndex) ?? { count: 0 };

      if (selectedStudentId === 'all') {
        currentBin.count += 1; // For 'All', just count entries

        if (analysisUnit === 'team') {
          const tc = entry.t.length;
          allTeamCounts.add(tc);
          const tcMap = teamCountBins.get(binIndex) ?? new Map<number, number>();
          tcMap.set(tc, (tcMap.get(tc) ?? 0) + 1);
          teamCountBins.set(binIndex, tcMap);

          if (partyCountView === 'position') {
            let matched = false;
            for (let i = 0; i < entry.t.length; i++) {
              const team = entry.t[i];
              const teamKey = [...team.m, ...team.s]
                .filter((c): c is Character => !!(c && c.id))
                .map((c) => c.id)
                .sort((a, b) => a - b)
                .join(',');
              if (teamKey === compKey) {
                const pos = i + 1;
                const tc = entry.t.length;
                const posKey = tc * 100000 + pos;
                allPositions.add(posKey);
                const posMap = positionBins.get(binIndex) ?? new Map<number, number>();
                posMap.set(posKey, (posMap.get(posKey) ?? 0) + 1);
                positionBins.set(binIndex, posMap);
                matched = true;
                break;
              }
            }
            if (!matched) continue;
          }
        }
      } else {
        const studentChars = entry.t.flatMap((team) => [...team.m, ...team.s]).filter((c): c is Character => !!c && c.id === selectedStudentId);
        if (!studentChars.length) continue;
        studentChars.forEach((char) => {
          const star = getCharacterStarValue(char);
          availableStars.add(star);
          if (!currentBin[star]) currentBin[star] = 0;
          currentBin[star] += 1;
        });
      }
      currentBin.min = Math.min(currentBin.min ?? value, value);
      currentBin.max = Math.max(currentBin.max ?? value, value);
      const scores = (currentBin.scores ??= { min: entry.s, max: entry.s });
      scores.min = Math.min(scores.min, entry.s);
      scores.max = Math.max(scores.max, entry.s);
      // A rank bin can span difficulties with different score-to-time formulas.
      const frame = dataType === 'time' ? value : timeFrame(entry.s, boss, server, id);
      if (frame !== undefined) {
        const frames = (currentBin.frames ??= { min: frame, max: frame });
        frames.min = Math.min(frames.min, frame);
        frames.max = Math.max(frames.max, frame);
      }
      bins.set(binIndex, currentBin);
    }

    const dynamicStarRatings = Array.from(availableStars).sort((a, b) => a - b);
    const histogramData = visibleBinIndices(bins.keys(), ZERO_RUN_COLLAPSE - 1).map((binIndex) => {
      const starData: BinEntry = bins.get(binIndex) ?? { count: 0 };
      const start = binIndex * binSize;

      const row: Record<string, number> = {};
      if (selectedStudentId === 'all') {
        if (analysisUnit === 'team' && partyCountView === 'totalCount') {
          for (const [tc, count] of teamCountBins.get(binIndex) ?? []) row[`tc${tc}`] = count;
        } else if (analysisUnit === 'team' && partyCountView === 'position') {
          for (const [posKey, count] of positionBins.get(binIndex) ?? []) row[`pos${posKey}`] = count;
        } else {
          row.all = starData.count;
        }
      } else {
        for (const star of dynamicStarRatings) row[star] = starData[star] || 0;
      }

      const { min, max, scores, frames } = starData;
      const observed: HistogramRange | undefined = min === undefined || max === undefined ? undefined : { kind: dataType, min, max, scores, frames };
      const name = dataType === 'rank' ? `${start.toLocaleString()}-${(start + binSize - 1).toLocaleString()}` : String(start);
      return { raw: row, name, observed };
    });

    return {
      histogram: histogramData,
      starRatings: dynamicStarRatings,
      teamCounts: Array.from(allTeamCounts).sort((a, b) => a - b),
      partyPositions: Array.from(allPositions).sort((a, b) => a - b),
    };
  }, [entries, selectedStudentId, dataType, isTimeViewable, boss, server, id, analysisUnit, partyCountView, comp.ids, binSize]);

  const { plotData, yAxis } = useMemo(() => {
    const totals = histogram.map(({ raw }) => Object.values(raw).reduce((sum, count) => sum + count, 0));
    const heights = plotValues(totals, yScale);
    const keys = new Set(histogram.flatMap(({ raw }) => Object.keys(raw)));
    const rows = histogram.map((bin): typeof bin & { bars: Record<string, number> } => ({ ...bin, bars: {} }));
    for (const key of keys) {
      const series = histogram.map(({ raw }) => raw[key] ?? 0);
      const values = yScale === 'cdf' ? plotValues(series, yScale) : series;
      rows.forEach(({ bars }, index) => {
        // Scale the stack total once, preserving each segment's share.
        bars[key] = yScale === 'cdf' || !totals[index] ? values[index] : values[index] * (heights[index] / totals[index]);
      });
    }
    return { plotData: rows.map(({ bars, ...bin }) => ({ ...bin, ...bars })), yAxis: yAxisConfig(totals, yScale) };
  }, [histogram, yScale]);

  const hasLabelOptions = dataType !== 'rank';
  const labelCount = hasLabelOptions ? Math.min(histogram.length, tickCount) : 0;
  const tickStep = Math.max(1, (histogram.length - 1) / Math.max(1, labelCount - 1));
  const ticks = Array.from({ length: labelCount }, (_, index) => histogram[Math.round(index * tickStep)].name);
  const scoreAt = (value: number) => (dataType === 'time' ? calculateScoreFromTime(value / FRAMES_PER_SECOND, maxDifficulty, boss, server, id) : value);
  const scoreStep = Math.abs((scoreAt(0) ?? 0) - (scoreAt(binSize) ?? 0));
  const precision = Math.max(3, 6 - Math.floor(Math.log10(Math.max(1, scoreStep * Math.floor(tickStep)))));
  const getTickLines = (value: string) => {
    const score = scoreAt(Number(value));
    const time = dataType === 'time' ? formatTimeToTimestamp(Number(value) / FRAMES_PER_SECOND) : scoreTime(Number(value), boss, server, id);
    const label = score === undefined ? '' : formatScoreInMillions(score, precision);
    return xLabelLines(xLabels, label, time ?? '', undefined, dataType === 'time' || !xLabels.has('score'));
  };

  return (
    <div data-component-name="CompositionDetailView" className="w-full mt-2 p-2 sm:p-4 space-y-4">
      {/* <div className="flex justify-between items-center">
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <div className="text-xs">
            <span className="font-bold">{t('maxScore')}: </span> {maxDifficulty.toUpperCase()} {maxScore.toLocaleString()}
          </div>
          {minTime !== undefined && (
            <div className="text-xs">
              <span className="font-bold">{t('minTime')}: </span>
              {formatTimeToTimestamp(minTime)}
            </div>
          )}
          <div className="text-xs">
            <span className="font-bold">{t('bestRank')}: </span> {bestRank.toLocaleString()}
          </div>

          <div className="mt-3 flex justify-end">
            <YouTubeSearchGenerator
              raidInfo={raidInfo}
              showType={raidInfo.Type ? true : false}
              partyStudentIds={entries[0].t.map((team) => [...team.m, ...team.s].filter((c): c is NonNullable<typeof c> => !!c?.id).map((c) => c.id))}
            />
          </div>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="text-lg font-bold hover:text-red-500 transition-colors"
        >
          <IoClose />
        </button>
      </div> */}
      <div className="flex justify-between items-start gap-4">
        {/* Left: Main info and YouTube search (cleanly separated with vertical layout) */}
        <div className="flex flex-col gap-3">
          {/* 1. Text information area */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-700 dark:text-neutral-300">
            <div>
              <span className="font-semibold">{t('maxScore')}: </span>
              <span className="font-medium text-blue-600 dark:text-blue-400">{maxDifficulty.toUpperCase()}</span> {maxScore.toLocaleString()}
            </div>
            {minTime !== undefined && (
              <div>
                <span className="font-semibold">{t('minTime')}: </span>
                {formatTimeToTimestamp(minTime)}
              </div>
            )}
            <div>
              <span className="font-semibold">{t('bestRank')}: </span> {bestRank.toLocaleString()}
            </div>
          </div>

          {/* 2. YouTube Search Generator area (placed on a separate line for stability) */}
          {/* 2. YouTube Search Generator area */}
          <div className="flex items-center gap-2">
            {/* Guide text */}
            <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">{t('searchYouTube.title')}:</span>

            {/* YouTube search component */}
            <YouTubeSearchGenerator
              raidInfo={raidInfo}
              showType={raidInfo.Type ? true : false}
              partyStudentIds={entries[0].t.map((team) => [...team.m, ...team.s].filter((c): c is NonNullable<typeof c> => !!c?.id).map((c) => c.id))}
            />
          </div>
        </div>

        {/* Top Right: Close button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="text-xl p-1 text-neutral-400 hover:text-red-500 hover:bg-red-50 transition-all rounded-md shrink-0 flex-none"
          aria-label="Close"
        >
          <IoClose />
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 p-2 rounded-md bg-neutral-50 dark:bg-neutral-700/50">
        <div>
          <label className="text-xs font-bold">{t('viewByStudent')}</label>

          <div className="flex flex-wrap items-center gap-2 mt-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setSelectedStudentId('all');
              }}
              className={`px-2.5 py-1 text-xs rounded ${selectedStudentId === 'all' ? 'bg-sky-500 text-white font-bold' : 'bg-neutral-200 dark:bg-neutral-600'}`}
            >
              {t_ui('all')}
            </button>
            {uniqueIds.map((sid: number) => (
              <button
                key={sid}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedStudentId(sid);
                }}
                className={`w-10 rounded-full transition-all duration-200 ${selectedStudentId === sid ? 'ring-2 ring-sky-500 ring-offset-2 dark:ring-offset-neutral-800' : 'opacity-60 hover:opacity-100'}`}
                title={studentData[sid]?.Name}
              >
                <StudentIcon character={{ id: sid } as Character} student={studentData[sid]} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs font-bold">{t('dataType')}</label>
          <div className="flex gap-1 mt-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setBinScale(1);
                setDataType('rank');
              }}
              className={`px-2 py-0.5 text-xs rounded ${dataType === 'rank' ? 'bg-sky-500 text-white' : 'bg-neutral-200 dark:bg-neutral-600'}`}
            >
              {t('byRank')}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setBinScale(1);
                setDataType('score');
              }}
              className={`px-2 py-0.5 text-xs rounded ${dataType === 'score' ? 'bg-sky-500 text-white' : 'bg-neutral-200 dark:bg-neutral-600'}`}
            >
              {t('byScore')}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setBinScale(1);
                setDataType('time');
              }}
              className={`px-2 py-0.5 text-xs rounded disabled:opacity-50 ${dataType === 'time' ? 'bg-sky-500 text-white' : 'bg-neutral-200 dark:bg-neutral-600'}`}
              disabled={!isTimeViewable}
            >
              {t_ui('time')}
            </button>
          </div>
          {!isTimeViewable && <div className="text-xs text-yellow-600 dark:text-yellow-400 mt-1.5">{t('timeViewUnavailableNotice')}</div>}
        </div>
      </div>
      {/* Chart Area */}

      <div>
        <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <h4 className="col-start-2 row-start-1 text-center font-bold">{dataType === 'score' ? t('scoreDistribution') : dataType === 'time' ? t('timeDistribution') : t('rankDistribution')}</h4>
          {analysisUnit === 'team' && selectedStudentId === 'all' && (
            <div className="col-span-full row-start-2 flex flex-wrap items-center justify-center gap-1 text-xs">
              {(['none', 'totalCount', 'position'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPartyCountView(mode);
                  }}
                  className={`px-2 py-0.5 rounded transition-colors ${partyCountView === mode ? 'bg-sky-500 text-white' : 'bg-neutral-200 dark:bg-neutral-600 text-neutral-600 dark:text-neutral-300'}`}
                >
                  {mode === 'none' ? t_ui('default') : t(mode === 'totalCount' ? 'byTotalPartyCount' : 'byPartyPosition')}
                </button>
              ))}
            </div>
          )}
          <div className="col-start-3 row-start-1 flex items-center justify-self-end gap-1">
            <BinSizeControls
              canHalve={range > 0 && halfWidth < binSize && Math.ceil(range / halfWidth) + 1 <= MAX_HISTOGRAM_BINS}
              canDouble={histogram.length > 1 || binScale < 1}
              onScale={(factor) => setBinScale(binScale * factor)}
            />
            <ChartOptions yScale={yScale} onYScaleChange={setYScale} xLabels={hasLabelOptions ? xLabels : undefined} onXLabelsChange={setXLabels} />
          </div>
        </div>
        <ResponsiveContainer width="100%" height={250}>
          <BarChart data={plotData} barGap={0} barCategoryGap={dataType === 'score' ? '4%' : '10%'}>
            <CartesianGrid strokeDasharray="3 3" />
            {hasLabelOptions ? (
              <XAxis
                dataKey="name"
                ticks={ticks}
                height={X_AXIS_HEIGHT}
                interval="preserveStartEnd"
                tickFormatter={(value) => getTickLines(String(value)).reduce((a, b) => (a.length >= b.length ? a : b), '')}
                tick={(props) => <StackedTick {...props} getLines={getTickLines} />}
              />
            ) : (
              <XAxis dataKey="name" fontSize={10} />
            )}
            <YAxis allowDecimals={false} domain={yAxis.domain} ticks={yAxis.ticks} tickFormatter={yAxis.tickFormatter} />
            {analysisUnit === 'team' && selectedStudentId === 'all' && partyCountView === 'totalCount' ? (
              teamCounts.map((tc, i) => <Bar key={`tc${tc}`} dataKey={`tc${tc}`} stackId="a" fill={PARTY_COUNT_COLORS[i % PARTY_COUNT_COLORS.length]} isAnimationActive={false} />)
            ) : analysisUnit === 'team' && selectedStudentId === 'all' && partyCountView === 'position' ? (
              partyPositions.map((pos, i) => <Bar key={`pos${pos}`} dataKey={`pos${pos}`} stackId="a" fill={PARTY_COUNT_COLORS[i % PARTY_COUNT_COLORS.length]} isAnimationActive={false} />)
            ) : (
              <>
                {starRatings.map((star) => (
                  <Bar key={star} dataKey={star} stackId="a" fill={getBackgroundRatingColor(star, isDark) || '#ccc'} />
                ))}
                {selectedStudentId === 'all' && <Bar key={'all'} dataKey={'all'} stackId="a" fill={isDark == 'dark' ? '#ccc' : '#777'} />}
              </>
            )}
            <Tooltip content={<HistogramTooltip />} cursor={{ fill: 'rgba(150, 150, 150, 0.1)' }} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* Party count / position distribution (team mode only, lazy) */}
      {analysisUnit === 'team' && <PartyCountChart data={entries} />}

      {/* Formations containing this party (team mode only) */}
      {analysisUnit === 'team' && <IncludedFormations entries={entries} compKey={comp.ids.join(',')} studentData={studentData} startRank={rankRange?.start ?? 1} maxRank={rankRange?.max ?? 1} />}

      {/* Star distribution (one block per party when the composition spans several parties) */}
      <StarDistribution groups={starGroups} studentData={studentData} selectedStudentId={selectedStudentId} />
    </div>
  );
};
