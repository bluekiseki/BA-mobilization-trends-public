// app/components/heatmap/ChartControls.tsx

import { useState, memo, useId, useMemo } from 'react';
import StudentSearchDropdown from '../../../../components/student/StudentSearchDropdown';
import { StarRating } from '../../../../components/student/StarRating';
import { useChartControlsStore } from '../chartControlsStore';
import { useShallow } from 'zustand/react/shallow';

import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import type { GameServer, Student } from '~/types/data';
import { useTranslation } from 'react-i18next';
import { difficultyInfo } from '../../../../components/raid/Difficulty';
import { getBossTypeOptions, type BossTypeSelect } from '../bossType';
import { countRaidsByBossType, countRaidsByDifficulty } from '../raidFacetCounts';
import { CheckboxSelect, type CheckboxSelectOption } from '~/components/ui/CheckboxSelect';
import type { Locale } from '~/utils/i18n/config';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import StudentProfileCard from '../StudentProfileCard';
import { getCombatStyleGroupRosterIds, isCombatStyleMerged } from '~/utils/combatStyle';
import { SheetIcon } from '~/components/common/SheetIcon';
import type { UsageRankSelection } from '~/utils/studentUsageAssets';
import { Select } from '~/components/ui/Select';
import { Button } from '~/components/ui/Button';
import { ToggleButton } from '~/components/ui/ToggleButton';
import { Switch } from '~/components/ui/Switch';
import { LatestOnlyBasis } from '../LatestOnlyBasis';
import { groupSameBossTerrain } from '../raidKind';
import { RaidRangeSection } from '../RaidRangeSection';

const RANK_PRESETS = [100, 1000, 5000, 10000];

interface ChartControlsProps {
  server: GameServer;
  students: Record<number, Student>;
  // Hide the student picker and profile card when the host page already fixes the student
  hideStudentPicker?: boolean;
  rankFilter?: { value: UsageRankSelection; onChange: (value: UsageRankSelection) => void };
}

/** Widen a range that holds no season with records to the nearest such season. */
function snapRangeToData([start, end]: [number, number], seasons: readonly number[]): [number, number] {
  if (seasons.length === 0 || seasons.some((x) => x >= start && x <= end)) return [start, end];
  const after = seasons.find((x) => x > end);
  const before = seasons.findLast((x) => x < start);
  const nearest = after === undefined || (before !== undefined && start - before <= after - end) ? before : after;
  if (nearest === undefined) return [start, end];
  return [Math.min(start, nearest), Math.max(end, nearest)];
}

const ChartControls = ({ server, students, hideStudentPicker = false, rankFilter }: ChartControlsProps) => {
  const { t, i18n } = useTranslation('charts', {
    keyPrefix: 'heatmap.control',
  });
  const { t: t_ui } = useTranslation('ui');
  const { t: t_ranking } = useTranslation('charts', { keyPrefix: 'ranking.control' });
  const { t: t_g } = useTranslation('game');
  const { t: t_raids } = useTranslation('raidInfo');
  const locale = i18n.language as Locale;
  const rankLimitId = useId();
  const [editingRank, setEditingRank] = useState(false);
  const customRank = editingRank || (typeof rankFilter?.value === 'number' && !RANK_PRESETS.includes(rankFilter.value));

  const {
    selectedStudentId,
    setSelectedStudentId,
    rankwidth,
    setRankWidth,
    selectedZValues,
    handleZSelectionChange,
    setSelectedZValues,
    heatmapMode,
    setHeatmapMode,
    histogramMode,
    setHistogramMode,
    hideXThreshold,
    setHideXThreshold,
    xRange,
    setXRange,
    fullXRange,
    seasonsWithData,
    availableZValueCounter,
    selectedDifficulties,
    setSelectedDifficulties,
    selectedBossTypes,
    setSelectedBossTypes,
    getFilteredRaidInfoByDifficulty,
    raidInfo,
    combatStyleViewMode,
    setCombatStyleViewMode,
    latestOnly,
    setLatestOnly,
  } = useChartControlsStore(
    useShallow((state) => ({
      selectedStudentId: state.selectedStudentId,
      setSelectedStudentId: state.setSelectedStudentId,
      setRankWidth: state.setRankWidth,
      rankwidth: state.rankWidth,
      selectedZValues: state.selectedZValues,
      handleZSelectionChange: state.handleZSelectionChange,
      setSelectedZValues: state.setSelectedZValues,
      heatmapMode: state.heatmapMode,
      setHeatmapMode: state.setHeatmapMode,
      histogramMode: state.histogramMode,
      setHistogramMode: state.setHistogramMode,
      hideXThreshold: state.hideXThreshold,
      setHideXThreshold: state.setHideXThreshold,
      xRange: state.xRange,
      setXRange: state.setXRange,
      fullXRange: state.fullXRange,
      seasonsWithData: state.seasonsWithData,
      availableZValueCounter: state.availableZValueCounter,
      selectedDifficulties: state.selectedDifficulties,
      setSelectedDifficulties: state.setSelectedDifficulties,
      selectedBossTypes: state.selectedBossTypes,
      setSelectedBossTypes: state.setSelectedBossTypes,
      getFilteredRaidInfoByDifficulty: state.getFilteredRaidInfoByDifficulty,
      raidInfo: state.raidInfo,
      combatStyleViewMode: state.combatStyleViewMode,
      setCombatStyleViewMode: state.setCombatStyleViewMode,
      latestOnly: state.latestOnly,
      setLatestOnly: state.setLatestOnly,
    })),
  );

  const difficultyCounts = useMemo(() => countRaidsByDifficulty(raidInfo, selectedBossTypes), [raidInfo, selectedBossTypes]);
  const bossTypeCounts = useMemo(() => countRaidsByBossType(raidInfo, selectedDifficulties), [raidInfo, selectedDifficulties]);
  const difficultyOptions = useMemo(
    () =>
      difficultyInfo
        .filter(({ name }) => name !== 'Extreme')
        .map(({ name }) => ({ value: name, label: t_raids(name), count: difficultyCounts.get(name) ?? 0 })) satisfies CheckboxSelectOption<string>[],
    [t_raids, difficultyCounts],
  );
  const bossTypeOptions = useMemo(() => getBossTypeOptions(locale).map((option) => ({ ...option, count: bossTypeCounts.get(option.value) ?? 0 })), [locale, bossTypeCounts]);

  const [tempRankWidth, setTempRankWidth] = useState<number>(rankwidth);
  const xLabels = getFilteredRaidInfoByDifficulty();
  const formRosterIds = selectedStudentId && isCombatStyleMerged(selectedStudentId) ? getCombatStyleGroupRosterIds(selectedStudentId) : [];

  // Mirror the processor: a range without records (e.g. kept from another student) shows every season
  const rangeHasData = seasonsWithData.length === 0 || seasonsWithData.some((x) => x >= xRange[0] && x <= xRange[1]);
  const shownRange: [number, number] = rangeHasData ? xRange : fullXRange;
  const rangeStart = Math.max(fullXRange[0], shownRange[0]);
  const rangeEnd = Math.min(fullXRange[1], shownRange[1]);
  // Only seasons with records can bound the range, so the picked range is never empty
  const selectable = seasonsWithData.length > 0 ? seasonsWithData : xLabels.map((_, position) => position);
  // Covering every season stores the open-ended default, which also holds for the next student
  const selectRange = (start: number, end: number) => {
    const coversAll = start <= (selectable[0] ?? 0) && end >= (selectable.at(-1) ?? 0);
    setXRange(coversAll ? [0, 999] : snapRangeToData([start, end], seasonsWithData));
  };

  // Every season in range, as the processor counts them
  const rangePositions = xLabels.flatMap((_, position) => (position >= rangeStart && position <= rangeEnd ? [position] : []));

  const handleSelectAllZValues = () => {
    setSelectedZValues(Array.from(availableZValueCounter.keys()));
  };

  // The two buttons light up for the state they describe, so an empty selection does not look like everything is picked
  const allZSelected = availableZValueCounter.size > 0 && [...availableZValueCounter.keys()].every((grade) => selectedZValues.has(grade));
  const noneZSelected = selectedZValues.size === 0;

  const handleDeselectAllZValues = () => {
    setSelectedZValues([]);
  };

  return (
    <div data-component-name="ChartControls">
      {(!hideStudentPicker || formRosterIds.length > 0) && <hr className="border-neutral-300 dark:border-neutral-700 my-3 transition-colors duration-300" />}
      {/* Student Search + Profile Card */}
      {!hideStudentPicker && (
        <div className="mb-2">
          <StudentSearchDropdown students={students} selectedStudentId={selectedStudentId} setSelectedStudentId={setSelectedStudentId} />
        </div>
      )}
      {!hideStudentPicker && selectedStudentId && <StudentProfileCard />}
      {selectedStudentId && isCombatStyleMerged(selectedStudentId) && (
        <div className="my-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-neutral-800 dark:text-neutral-100">
            {t('combatStyleView.title')} · {t('combatStyleView.mode')}
          </span>
          <SegmentedToggle
            options={(['combined', 'separate'] as const).map((mode) => ({
              value: mode,
              label: (
                <>
                  {t(`combatStyleView.${mode}`)}
                  <span className="flex items-center -space-x-1" aria-hidden="true">
                    {(mode === 'combined' ? formRosterIds : [selectedStudentId]).map((rosterId) => (
                      <SheetIcon
                        key={rosterId}
                        sheet="student"
                        id={rosterId}
                        alt=""
                        className="h-5 w-5 rounded-full"
                        fallback={<span className="h-5 w-5 rounded-full bg-neutral-300 dark:bg-neutral-600" />}
                      />
                    ))}
                  </span>
                </>
              ),
            }))}
            value={combatStyleViewMode}
            onChange={setCombatStyleViewMode}
          />
        </div>
      )}
      <hr className="border-neutral-300 dark:border-neutral-700 my-3 transition-colors duration-300" />

      {/* Main Controls Grid */}
      <div data-component-name="ChartControls_Main">
        <div>
          {/* Section 1: Display Options */}
          <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 mb-2">{t('displayOptions.title')}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <SegmentedToggle
              label={t('displayOptions.heatmap')}
              options={[
                { value: 'percent', label: t('heatmap_option_percent') },
                { value: 'absolute', label: t('heatmap_option_absolute') },
              ]}
              value={heatmapMode}
              onChange={setHeatmapMode}
            />
            <SegmentedToggle
              label={t('displayOptions.histograms')}
              options={[
                { value: 'percent', label: t('histogram_option_percent') },
                { value: 'absolute', label: t('histogram_option_absolute') },
              ]}
              value={histogramMode}
              onChange={setHistogramMode}
            />
            <div className="flex justify-between items-center">
              <label className="text-sm font-medium text-neutral-600 dark:text-neutral-400 transition-colors duration-300">{t('displayOptions.rankWidth')}</label>
              <div className="flex items-center gap-1">
                <PlainNumberInput
                  // type="number"
                  min={1}
                  value={tempRankWidth}
                  onChange={(e) => Number(e) && setTempRankWidth(Number(e))}
                  className="h-7 w-16 px-1 text-sm border-neutral-300 dark:border-neutral-600 dark:bg-neutral-900 dark:text-white border rounded"
                />
                <Button onClick={() => setRankWidth(tempRankWidth)} variant="primary" className="shrink-0">
                  {t_ui('settings')}
                </Button>
              </div>
            </div>
            {rankFilter && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={rankLimitId} className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
                  {t('displayOptions.rankLimit')}
                </label>
                <Select
                  id={rankLimitId}
                  value={customRank ? 'custom' : rankFilter.value}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setEditingRank(value === 'custom');
                    if (value !== 'custom') rankFilter.onChange(value === 'platinum' ? 'platinum' : Number(value));
                  }}
                >
                  <option value="platinum">{t('displayOptions.rankPlatinum')}</option>
                  {RANK_PRESETS.map((rank) => (
                    <option key={rank} value={rank}>
                      {t('displayOptions.rankTop', { rank: rank.toLocaleString(locale) })}
                    </option>
                  ))}
                  <option value="custom">{t('displayOptions.rankCustom')}</option>
                </Select>
                {customRank && (
                  <form
                    className="flex w-full justify-end gap-1"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const rank = Number(new FormData(event.currentTarget).get('rankLimit'));
                      if (Number.isSafeInteger(rank) && rank > 0) rankFilter.onChange(rank);
                    }}
                  >
                    <input
                      aria-label={t('displayOptions.rankLimit')}
                      name="rankLimit"
                      type="number"
                      min={1}
                      max={Number.MAX_SAFE_INTEGER}
                      step={1}
                      required
                      defaultValue={typeof rankFilter.value === 'number' ? rankFilter.value : ''}
                      className="h-7 w-24 rounded border border-neutral-300 px-2 text-sm tabular-nums dark:border-neutral-600 dark:bg-neutral-700"
                    />
                    <Button type="submit" variant="primary" className="shrink-0">
                      {t_ui('apply')}
                    </Button>
                  </form>
                )}
              </div>
            )}
            <div className="flex justify-between items-center">
              <label className="text-sm font-medium text-neutral-600 dark:text-neutral-400 transition-colors duration-300">{t('displayOptions.X-Threshold')}</label>
              <div className="flex items-center gap-1">
                <PlainNumberInput
                  // type="number"
                  min={0}
                  value={hideXThreshold}
                  onChange={(e) => setHideXThreshold(Number(e))}
                  className="h-7 w-16 px-1 text-sm border-neutral-300 dark:border-neutral-600 dark:bg-neutral-900 dark:text-white border rounded"
                />
                <Button onClick={() => setHideXThreshold(hideXThreshold)} variant="primary" className="shrink-0">
                  {t_ui('settings')}
                </Button>
              </div>
            </div>
            <div className="flex justify-between items-center">
              <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{t_g('difficulty')}</label>
              <CheckboxSelect
                ariaLabel={t_g('difficulty')}
                options={difficultyOptions}
                selectedValues={selectedDifficulties}
                onChange={(next) => setSelectedDifficulties(next.size === 0 ? new Set(['All']) : next)}
                allOption={{ value: 'All', label: t_ui('all'), count: difficultyCounts.get('All') ?? 0 }}
                className="w-32"
              />
            </div>
            <div className="flex justify-between items-center">
              <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{t_g('boss_armor_type')}</label>
              <CheckboxSelect<BossTypeSelect>
                ariaLabel={t_g('boss_armor_type')}
                options={bossTypeOptions}
                colorDotsInTrigger={false}
                selectedValues={selectedBossTypes}
                onChange={(next) => setSelectedBossTypes(next.size === 0 ? new Set(['All']) : next)}
                allOption={{ value: 'All', label: t_ui('all'), count: bossTypeCounts.get('All') ?? 0 }}
                className="w-32"
              />
            </div>
            <div className="flex justify-between items-center gap-2">
              <div className="flex flex-wrap items-center gap-x-1">
                <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{t_ranking('latest_only')}</span>
                {latestOnly && <LatestOnlyBasis raidInfo={xLabels} groups={groupSameBossTerrain(xLabels, rangePositions)} />}
              </div>
              <Switch checked={latestOnly} onChange={setLatestOnly} aria-label={t_ranking('latest_only')} />
            </div>
          </div>
        </div>

        <div>
          <hr className="border-neutral-300 dark:border-neutral-700 my-2 transition-colors duration-300" />
          <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 mb-2">{t('filterByStars.title')}</h3>
          <div className="flex gap-1 mb-2">
            <ToggleButton onClick={handleSelectAllZValues} active={allZSelected} className="w-full">
              {t('filterByStars.all')}
            </ToggleButton>
            <ToggleButton onClick={handleDeselectAllZValues} active={noneZSelected} className="w-full">
              {t('filterByStars.none')}
            </ToggleButton>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Array.from(availableZValueCounter.keys())
              .sort((a, b) => a - b)
              .sort((a, b) => {
                const f = (x: number) => (x >= 0 ? x : 10000 + -x);
                return f(a) - f(b);
              })
              .map((z) => {
                const isSelected = selectedZValues.has(z);
                return (
                  <button
                    key={z}
                    onClick={() => handleZSelectionChange(z)}
                    className={`flex place-items-center rounded-md h-6 border transition-all duration-200 px-0.5
                    ${
                      isSelected
                        ? 'bg-white border-neutral-600 shadow-inner dark:bg-neutral-700 dark:border-neutral-400 dark:shadow-none'
                        : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-100 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-600 dark:hover:bg-neutral-700'
                    }`}
                  >
                    <StarRating n={z} />{' '}
                    <span className="flex items-center relative pl-1 text-xs text-neutral-600 dark:text-neutral-400">
                      {' '}
                      {availableZValueCounter.get(z)?.toLocaleString()}
                      {t('filterByStars.count')}
                    </span>
                  </button>
                );
              })}
          </div>
          <hr className="border-neutral-300 dark:border-neutral-700 my-2 transition-colors duration-300" />
        </div>

        <div>
          <RaidRangeSection server={server} raids={xLabels} range={[rangeStart, rangeEnd]} bounds={fullXRange} selectable={selectable} onSelect={selectRange} />
          <hr className="border-neutral-300 dark:border-neutral-700 my-3 transition-colors duration-300" />
        </div>
      </div>
    </div>
  );
};

export default memo(ChartControls);
