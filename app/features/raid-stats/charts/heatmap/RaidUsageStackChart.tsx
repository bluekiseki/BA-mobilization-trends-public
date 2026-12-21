import React, { useMemo, useState, useEffect } from 'react';
import { useScheduleDay } from '~/utils/displayTime';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList, ReferenceLine, useXAxisScale, useYAxisScale, type TooltipContentProps } from 'recharts';
import { useTranslation } from 'react-i18next';
import { createStore, useStore, type StoreApi } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { HiArrowsUpDown } from 'react-icons/hi2';

// Store
import { useChartControlsStore } from '~/features/raid-stats/charts/chartControlsStore';
import { useIsDarkState } from '~/store/isDarkState';

// Common & Utils
import { getBackgroundRatingColor } from '../../../../utils/raid/report';
import { gradeTooltipClassName, GradeTooltipRows, TooltipTotals } from './GradeTooltipRows';
import { DifficultyNames, raidDifficulties } from './DifficultyNames';
import { includedDifficulties } from '../chartDataProcessor';
import { useOutsideTapDismiss } from './heatmapLayout';
import { FaShield } from 'react-icons/fa6';
import { armorColors, raidArmors } from '~/components/raid/raidArmor';
import { RaidIndicators } from '~/components/raid/RaidIndicators';
import type { Terrain } from '~/components/raid/teran';
import { raidTerrains } from '~/features/students/logic/usageSummary';
import type { DifficultyName } from '~/utils/difficultyPolicy';
import type { RaidInfo as FullRaidInfo } from '~/types/data';

type RaidCnt = FullRaidInfo['Cnt'];
import { raidToString } from '../../../../components/raid/raidToString';
import type { Locale } from '~/utils/i18n/config';
import { difficultyInfo } from '../../../../components/raid/Difficulty';
import { type DifficultySelect } from '~/utils/difficultyPolicy';
import { CheckboxSelect, type CheckboxSelectOption } from '../../../../components/common/CheckboxSelect';
import { countRaidsByDifficulty } from '../raidFacetCounts';
import { formatLocations } from '~/utils/raidLocation';

interface RaidUsageData {
  raidId: string;
  displayName: string;
  bossName: string;
  teran: string;
  dateLabel: string;
  /** Armor types, shown as shields beside the label */
  armors: string[];
  terrains: Terrain[];
  /** Difficulties cleared in the raid, hardest first */
  difficulties: DifficultyName[];
  totalCount: number;
  breakdown: Record<number, number>;
  /** Fieldings behind the rates, for recruited students and assists */
  ownFieldings: number;
  assistFieldings: number;

  _anchor?: number;
}

type AssistantFilter = 'all' | 'own' | 'assist';

interface CustomYAxisTickProps {
  data: readonly RaidUsageData[];
  isMobile: boolean;
  secondaryColor: string;
  x?: number;
  y?: number;
  payload?: { value: string };
}

const CustomYAxisTick: React.FC<CustomYAxisTickProps> = ({ data, isMobile, secondaryColor, x = 0, y = 0, payload }) => {
  if (!payload) return null;
  const entry = data.find((d) => d.raidId === payload.value);
  if (!entry) return null;

  const hasBossName = !!entry.bossName;
  const limit = isMobile ? 12 : 20;
  const trunc = (str: string) => (str.length > limit ? str.substring(0, limit) + '..' : str);

  const line1 = hasBossName ? trunc(entry.bossName) : trunc(entry.displayName);
  const line2 = hasBossName ? trunc(entry.displayName) : '';

  // Shields trail the last line like characters, so the boss name keeps its place
  const fontSize = isMobile ? 10 : 11;
  const shieldSize = fontSize - 2;
  const shieldsWidth = entry.armors.length * (shieldSize + 1);
  const lastLineEnd = entry.armors.length ? -10 - shieldsWidth - 2 : -10;
  // Baselines: the first line sits 6px above the tick, the second 1.2em below it
  const lastBaseline = hasBossName ? -6 + fontSize * 1.2 : 4;
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={-10} y={0} textAnchor="end" fill={'currentColor'} className="text-neutral-700 dark:text-neutral-300 font-medium" style={{ fontSize: `${fontSize}px` }}>
        <tspan x={hasBossName ? -10 : lastLineEnd} dy={hasBossName ? -6 : 4}>
          {line1}
        </tspan>
        {hasBossName && (
          <tspan x={lastLineEnd} dy="1.2em" fill={secondaryColor} fontWeight="normal">
            {line2}
          </tspan>
        )}
      </text>
      {entry.armors.map((armor, index) => (
        <FaShield key={armor} aria-hidden x={-10 - shieldsWidth + index * (shieldSize + 1)} y={lastBaseline - shieldSize + 1} size={shieldSize} color={armorColors[armor]} />
      ))}
    </g>
  );
};

type HoveredGrade = { grade: number; raidId: string };

interface CustomTooltipProps extends Partial<TooltipContentProps<number, string>> {
  assistantFilter: AssistantFilter;
  hoverStore: StoreApi<HoveredGrade | undefined>;
}

const CustomTooltip = ({ active, payload, assistantFilter, hoverStore }: CustomTooltipProps) => {
  const hovered = useStore(hoverStore);
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'heatmap' });
  const { t: tGrades } = useTranslation('students', { keyPrefix: 'usageSummary' });
  const locale = i18n.language as Locale;
  if (!active || !payload?.length) return null;
  const dataRow = payload[0].payload as RaidUsageData | undefined;
  if (!dataRow) return null;
  const values = Object.entries(dataRow.breakdown).map(([grade, rate]) => ({ grade: Number(grade), share: rate / 100 }));
  const own = values.reduce((sum, { grade, share }) => sum + (grade >= 0 ? share : 0), 0);
  const assist = values.reduce((sum, { grade, share }) => sum + (grade < 0 ? share : 0), 0);
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 3 });
  const counts = new Intl.NumberFormat(locale);
  const fieldingLabel = (fieldings: number) => `${counts.format(fieldings)}${t('draw.unit.absolute')}`;

  return (
    <div role="tooltip" className={gradeTooltipClassName}>
      <p className="font-semibold">
        <RaidIndicators armors={dataRow.armors} terrains={dataRow.terrains} />
        {dataRow.bossName} {dataRow.teran}
      </p>
      <p className="flex flex-wrap gap-x-1.5 text-neutral-600 dark:text-neutral-300">
        <span>{[dataRow.dateLabel, dataRow.displayName].filter(Boolean).join(' · ')}</span>
        <DifficultyNames names={dataRow.difficulties} />
      </p>
      <div className="mt-1 border-t border-neutral-200 pt-1 dark:border-neutral-700">
        <GradeTooltipRows values={values} activeGrades={hovered?.raidId === dataRow.raidId ? [hovered.grade] : undefined} squareBars />
      </div>
      <TooltipTotals
        rows={[
          ...(assistantFilter === 'all'
            ? [
                { label: tGrades('statGradesOwn'), value: percent.format(own), count: fieldingLabel(dataRow.ownFieldings) },
                { label: tGrades('statGradesAssist'), value: percent.format(assist), count: fieldingLabel(dataRow.assistFieldings) },
              ]
            : []),
          { label: t('usage_total_pick'), value: percent.format(dataRow.totalCount / 100), count: fieldingLabel(dataRow.ownFieldings + dataRow.assistFieldings), total: true },
        ]}
      />
    </div>
  );
};

interface CustomLabelProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  value?: number;
}

const CustomLabel: React.FC<CustomLabelProps> = ({ x = 0, y = 0, width, height = 0, value }) => {
  if (!width || width < 50 || !value) return null;

  return (
    <text
      x={x + width / 2}
      y={y + height / 2}
      fill="#fff"
      textAnchor="middle"
      dominantBaseline="middle"
      fontSize={10}
      fontWeight="bold"
      style={{
        pointerEvents: 'none',
        textShadow: '0 1px 2px rgba(0,0,0,0.6)',
      }}
    >
      {value.toLocaleString()}%
    </text>
  );
};

const TotalCountLabels = ({ data, fill }: { data: readonly RaidUsageData[]; fill: string }) => {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();

  if (!xScale || !yScale) return null;

  return (
    <>
      {data.map((item) => {
        const xPos = xScale(item.totalCount);
        const yPos = yScale(item.displayName, { position: 'middle' });
        if (xPos == null || yPos == null) return null;

        return (
          <text key={item.raidId} x={xPos + 5} y={yPos} fill={fill} textAnchor="start" dominantBaseline="middle" fontSize={11} fontWeight="bold" style={{ pointerEvents: 'none' }}>
            {item.totalCount.toLocaleString()}%
          </text>
        );
      })}
    </>
  );
};

export const RaidUsageStackChart: React.FC = () => {
  const day = useScheduleDay();
  const { isDark } = useIsDarkState();
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'heatmap' });
  const locale = i18n.language as Locale;

  const { t: t_chart } = useTranslation('charts', {
    keyPrefix: 'ranking.control',
  });
  const { t: t_ui } = useTranslation('ui');
  const { t: t_raids } = useTranslation('raidInfo');
  const { chartDataByZ, getFilteredRaidInfoByDifficulty, selectedDifficulties, setSelectedDifficulties, raidInfo, selectedBossTypes } = useChartControlsStore(
    useShallow((state) => ({
      raidInfo: state.raidInfo,
      selectedBossTypes: state.selectedBossTypes,
      chartDataByZ: state.chartDataByZ,
      getFilteredRaidInfoByDifficulty: state.getFilteredRaidInfoByDifficulty,
      selectedDifficulties: state.selectedDifficulties,
      setSelectedDifficulties: state.setSelectedDifficulties,
    })),
  );

  const difficultyCounts = useMemo(() => countRaidsByDifficulty(raidInfo, selectedBossTypes), [raidInfo, selectedBossTypes]);
  const difficultyOptions = useMemo<CheckboxSelectOption<DifficultySelect>[]>(
    () => difficultyInfo.filter(({ name }) => name !== 'Extreme').map(({ name }) => ({ value: name, label: t_raids(name), count: difficultyCounts.get(name) ?? 0 })),
    [t_raids, difficultyCounts],
  );

  // --- Mobile Check ---
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // --- Controls ---
  const [assistantFilter, setAssistantFilter] = useState<AssistantFilter>('all');
  const [isReversed, setIsReversed] = useState(true);
  const { ref: chartBoxRef, dismissed: tooltipDismissed } = useOutsideTapDismiss<HTMLDivElement>();
  // Only the tooltip subscribes so a hover does not restart bar animations or hide their labels.
  const [hoverStore] = useState(() => createStore<HoveredGrade | undefined>(() => undefined));
  const setHovered = (hovered: HoveredGrade | undefined) => hoverStore.setState(hovered, true);

  // --- Data Processing ---
  const { processedData, starKeys } = useMemo(() => {
    if (!chartDataByZ || chartDataByZ.size === 0) {
      return { processedData: [], starKeys: [] };
    }

    const xLabels = getFilteredRaidInfoByDifficulty();
    type RaidInfo = Pick<FullRaidInfo, 'Id' | 'Type' | 'ArmorTypes' | 'Location'> & { Boss?: string; Date?: string; Cnt?: RaidCnt };
    const raidInfoMap = new Map<string, RaidInfo>();

    if (xLabels && xLabels.length > 0) {
      xLabels.forEach((info) => {
        const chartLabelKey = raidToString(info, locale, false, false, false, true);
        if (chartLabelKey) {
          raidInfoMap.set(chartLabelKey, info);
        }
      });
    }

    const firstChartData = chartDataByZ.values().next().value;
    if (!firstChartData) return { processedData: [], starKeys: [] };

    const raidLabels = firstChartData.topBar.x;
    const tempMap = new Map<string, RaidUsageData>();

    raidLabels.forEach((label: string) => {
      const matchedInfo = raidInfoMap.get(label);
      const bossName = matchedInfo?.Boss ?? '';
      const teran = formatLocations(matchedInfo?.Location);

      const dateLabel = matchedInfo?.Date ? day(matchedInfo.Date) : '';

      tempMap.set(label, {
        raidId: label,
        displayName: label,
        teran: teran,
        bossName: bossName,
        dateLabel: dateLabel,
        armors: matchedInfo ? raidArmors(matchedInfo) : [],
        terrains: matchedInfo ? raidTerrains(matchedInfo) : [],
        difficulties: raidDifficulties(matchedInfo?.Cnt, includedDifficulties(selectedDifficulties)),
        totalCount: 0,
        breakdown: {},
        ownFieldings: 0,
        assistFieldings: 0,
        _anchor: 0,
      });
    });

    const allStars = new Set<number>();

    chartDataByZ.forEach((data, zValue) => {
      const star = zValue;
      const isAssist = zValue < 0;

      if (assistantFilter === 'own' && isAssist) return;
      if (assistantFilter === 'assist' && !isAssist) return;

      data.topBar.values.forEach((val, index) => {
        const label = raidLabels[index];
        const entry = tempMap.get(label);

        if (entry && val > 0) {
          entry.breakdown[star] = (entry.breakdown[star] || 0) + val;
          entry.totalCount += val;
          allStars.add(star);
          // The heatmap counts share the bar's columns; summed over rank bins they give this grade's fieldings in the raid
          const fieldings = data.heatmap.counts.reduce((sum, row) => sum + (row[index] ?? 0), 0);
          if (isAssist) entry.assistFieldings += fieldings;
          else entry.ownFieldings += fieldings;
        }
      });
    });

    let processed = Array.from(tempMap.values()).filter((row) => row.totalCount > 0);

    if (isReversed) {
      processed = processed.reverse();
    }

    const flattenedData = processed.map((row) => {
      const newRow: RaidUsageData & Record<number, number> = { ...row };
      Object.entries(row.breakdown).forEach(([s, val]) => {
        const starKey = Number(s);
        newRow[starKey] = val;
      });

      newRow._anchor = 0;
      return newRow;
    });

    return {
      processedData: flattenedData,
      starKeys: Array.from(allStars).sort((a, b) => b - a),
    };
  }, [chartDataByZ, assistantFilter, getFilteredRaidInfoByDifficulty, selectedDifficulties, locale, t, isReversed, day]);

  if (processedData.length === 0) return null;

  const BAR_HEIGHT = 45;
  const PADDING = 60;
  const chartHeight = Math.max(processedData.length * BAR_HEIGHT + PADDING, 300);

  return (
    <div data-component-name="RaidUsageStackChart" className="w-full animate-fade-in-up">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h3 className="text-base font-semibold text-neutral-700 dark:text-neutral-200 flex items-center gap-2">{t('usage_statistics')}</h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{t('usage_desc')}</p>
        </div>

        <div className="flex items-center gap-2 self-end">
          <button
            onClick={() => setIsReversed(!isReversed)}
            className="p-1.5 rounded-md bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors"
            title={isReversed ? 'Oldest First' : 'Newest First'}
          >
            <HiArrowsUpDown className="w-4 h-4" />
          </button>

          <div className="flex rounded-md bg-neutral-100 dark:bg-neutral-700 p-1">
            {(['all', 'own', 'assist'] as AssistantFilter[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setAssistantFilter(mode)}
                className={`whitespace-nowrap px-3 py-1.5 text-xs font-medium rounded transition-all ${assistantFilter === mode ? 'bg-white dark:bg-neutral-600 shadow-sm text-blue-600 dark:text-blue-300' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}
              >
                {mode === 'all' ? t_ui('all') : mode === 'own' ? t_chart('rank_normal') : t_chart('rank_assist')}
              </button>
            ))}
          </div>

          <CheckboxSelect<DifficultySelect>
            ariaLabel={t_raids('allDifficulties')}
            options={difficultyOptions}
            selectedValues={selectedDifficulties}
            onChange={(next) => setSelectedDifficulties(next.size === 0 ? new Set(['All']) : next)}
            allOption={{ value: 'All', label: t_ui('all'), count: difficultyCounts.get('All') ?? 0 }}
            className="w-32"
          />
        </div>
      </div>

      <div ref={chartBoxRef}>
        <ResponsiveContainer width="100%" height={chartHeight} className="[&>svg]:overflow-visible">
          <BarChart layout="vertical" data={processedData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }} barCategoryGap={8}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={isDark ? '#404040' : '#e5e5e5'} />

            <XAxis type="number" domain={[0, 'auto']} tickFormatter={(val) => `${val}%`} stroke="#94a3b8" fontSize={11} />

            <YAxis
              dataKey="displayName"
              type="category"
              width={isMobile ? 80 : 130}
              tick={<CustomYAxisTick data={processedData} isMobile={isMobile} secondaryColor={isDark ? '#9ca3af' : '#64748b'} />}
              interval={0}
            />

            <Tooltip
              isAnimationActive={false}
              content={<CustomTooltip assistantFilter={assistantFilter} hoverStore={hoverStore} />}
              cursor={{ fill: 'rgba(0,0,0,0.05)' }}
              active={tooltipDismissed ? false : undefined}
            />

            {starKeys.map((star) => (
              <Bar
                key={star}
                dataKey={star}
                stackId="a"
                fill={getBackgroundRatingColor(star, isDark) || '#8884d8'}
                animationDuration={500}
                onMouseEnter={(_, index) => setHovered({ grade: star, raidId: processedData[index]?.raidId ?? '' })}
                onMouseLeave={() => setHovered(undefined)}
                onClick={(_, index) => setHovered({ grade: star, raidId: processedData[index]?.raidId ?? '' })}
              >
                <LabelList dataKey={star} content={<CustomLabel />} />
              </Bar>
            ))}

            <ReferenceLine x={100} stroke={isDark == 'dark' ? 'white' : 'black'} strokeDasharray="3 3" />

            <TotalCountLabels data={processedData} fill={isDark === 'light' ? '#404040' : '#d4d4d4'} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
