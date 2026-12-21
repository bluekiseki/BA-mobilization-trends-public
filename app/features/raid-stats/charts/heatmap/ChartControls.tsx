// app/components/heatmap/ChartControls.tsx

import { useState, memo, useId, useMemo } from 'react';
import StudentSearchDropdown from '../../../../components/student/StudentSearchDropdown';
import { StarRating } from '../../../../components/student/StarRating';
import { useChartControlsStore } from '../chartControlsStore';
import { useShallow } from 'zustand/react/shallow';
import TooltipSlider from '../../../../components/common/HandleTooltip';
import 'rc-slider/assets/index.css';
import { raidToStringDated, raidToStringTsx, useRaidDateSetting } from '../../../../components/raid/raidToString';

import React from 'react';
import { ToggleButtonGroup } from '../../../../components/common/ToggleButtonGroup';
import type { Student } from '~/types/data';
import { useTranslation } from 'react-i18next';
import { difficultyInfo } from '../../../../components/raid/Difficulty';
import { getBossTypeOptions, type BossTypeSelect } from '../bossType';
import { countRaidsByBossType, countRaidsByDifficulty } from '../raidFacetCounts';
import { RaidPicker, type RaidPickerOption } from '../ranking/RaidPicker';
import { CheckboxSelect, type CheckboxSelectOption } from '../../../../components/common/CheckboxSelect';
import type { Locale } from '~/utils/i18n/config';
import { CustomNumberInput } from '../../../../components/common/CustomInput';
import StudentProfileCard from '../StudentProfileCard';
import { getCombatStyleGroupRosterIds, isCombatStyleMerged } from '~/utils/combatStyle';
import { SheetIcon } from '~/components/common/SheetIcon';
import type { UsageRankSelection } from '~/utils/studentUsageAssets';

const RANK_PRESETS = [100, 1000, 5000, 10000];

interface ChartControlsProps {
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

const SliderComponent = ({
  fullXRange,
  labelMap,
  xRange,
  onCommit,
}: {
  fullXRange: [number, number];
  labelMap: Record<number, React.ReactNode>;
  xRange: [number, number];
  onCommit: (range: [number, number]) => void;
}) => (
  // Commit on release so a range without records can be snapped before it is applied
  <TooltipSlider
    range
    showAllTipsWhileDragging
    min={fullXRange[0]}
    max={fullXRange[1]}
    step={1}
    labelMap={labelMap}
    defaultValue={xRange}
    tipProps={{ overlayInnerStyle: { minHeight: 'auto' } }}
    onChangeComplete={(value) => {
      if (Array.isArray(value)) onCommit([value[0], value[1]]);
    }}
  />
);

const ChartControls = ({ students, hideStudentPicker = false, rankFilter }: ChartControlsProps) => {
  const gmt9 = useRaidDateSetting();
  const { t, i18n } = useTranslation('charts', {
    keyPrefix: 'heatmap.control',
  });
  const { t: t_ui } = useTranslation('ui');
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
  // The slider is uncontrolled (defaultValue), so remount it when the range is set from a picker
  const [sliderKey, setSliderKey] = useState(0);
  const xLabels = getFilteredRaidInfoByDifficulty();
  const formRosterIds = selectedStudentId && isCombatStyleMerged(selectedStudentId) ? getCombatStyleGroupRosterIds(selectedStudentId) : [];

  const labelMap: Record<number, React.ReactNode> = xLabels.reduce<Record<number, React.ReactNode>>((map, raid, index) => {
    map[index] = raidToStringDated(raid, locale, gmt9);
    return map;
  }, {});

  // Only seasons with records can bound the range, so the picked range is never empty
  const seasonSet = new Set(seasonsWithData);
  const pickerOptions: RaidPickerOption[] = xLabels.flatMap((raid, index) =>
    seasonsWithData.length > 0 && !seasonSet.has(index)
      ? []
      : [
          {
            index,
            text: `${raid.Id} ${raidToStringDated(raid, locale, gmt9)}`,
            label: (
              <>
                <span className="font-bold text-blue-600 dark:text-blue-400">{raid.Id}</span> {raidToStringDated(raid, locale, gmt9)}
              </>
            ),
          },
        ],
  );
  // Mirror the processor: a range without records (e.g. kept from another student) shows every season
  const rangeHasData = seasonsWithData.length === 0 || seasonsWithData.some((x) => x >= xRange[0] && x <= xRange[1]);
  const shownRange: [number, number] = rangeHasData ? xRange : fullXRange;
  const rangeStart = Math.max(fullXRange[0], shownRange[0]);
  const rangeEnd = Math.min(fullXRange[1], shownRange[1]);
  // Keep the range ordered by moving the opposite handle when the handles would cross
  const pickRange = (start: number, end: number) => {
    setXRange([start, end]);
    setSliderKey((key) => key + 1);
  };
  const pickStart = (next: number) => pickRange(next, Math.max(next, rangeEnd));
  const pickEnd = (next: number) => pickRange(Math.min(next, rangeStart), next);

  const handleSelectAllZValues = () => {
    setSelectedZValues(Array.from(availableZValueCounter.keys()));
  };

  // The two buttons light up for the state they describe, so an empty selection does not look like everything is picked
  const allZSelected = availableZValueCounter.size > 0 && [...availableZValueCounter.keys()].every((grade) => selectedZValues.has(grade));
  const noneZSelected = selectedZValues.size === 0;
  const zButtonOn = 'text-black bg-ba-btn-blue hover:bg-sky-400 dark:hover:bg-sky-500';
  const zButtonOff = 'text-neutral-700 dark:text-neutral-300 bg-ba-btn-gray dark:bg-neutral-600 hover:bg-neutral-300 dark:hover:bg-neutral-500';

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
          <div className="flex items-center gap-1.5">
            {(['combined', 'separate'] as const).map((mode) => {
              const previewIds = mode === 'combined' ? formRosterIds : [selectedStudentId];
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCombatStyleViewMode(mode)}
                  className={`flex items-center gap-1.5 rounded-sm border px-2 py-1 text-xs font-medium transition-colors ${combatStyleViewMode === mode ? 'border-ba-btn-blue bg-ba-btn-blue text-black' : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'}`}
                >
                  <span>{t(`combatStyleView.${mode}`)}</span>
                  <span className="flex items-center -space-x-1" aria-hidden="true">
                    {previewIds.map((rosterId) => {
                      return (
                        <SheetIcon
                          key={rosterId}
                          sheet="student"
                          id={rosterId}
                          alt=""
                          className="h-5 w-5 rounded-full"
                          fallback={<span className="h-5 w-5 rounded-full bg-neutral-300 dark:bg-neutral-600" />}
                        />
                      );
                    })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <hr className="border-neutral-300 dark:border-neutral-700 my-3 transition-colors duration-300" />

      {/* Main Controls Grid */}
      <div data-component-name="ChartControls_Main">
        <div>
          {/* Section 1: Display Options */}
          <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 mb-2">{t('displayOptions.title')}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <ToggleButtonGroup
              label={t('displayOptions.heatmap')}
              options={[
                { value: 'percent', label: t('heatmap_option_percent') },
                { value: 'absolute', label: t('heatmap_option_absolute') },
              ]}
              selectedValue={heatmapMode}
              onSelect={(val) => setHeatmapMode(val as 'percent' | 'absolute')}
            />
            <ToggleButtonGroup
              label={t('displayOptions.histograms')}
              options={[
                { value: 'percent', label: t('histogram_option_percent') },
                { value: 'absolute', label: t('histogram_option_absolute') },
              ]}
              selectedValue={histogramMode}
              onSelect={(val) => setHistogramMode(val as 'percent' | 'absolute')}
            />
            <div className="flex justify-between items-center">
              <label className="text-sm font-medium text-neutral-600 dark:text-neutral-400 transition-colors duration-300">{t('displayOptions.rankWidth')}</label>
              <div className="flex items-center">
                <CustomNumberInput
                  // type="number"
                  min={1}
                  value={tempRankWidth}
                  onChange={(e) => Number(e) && setTempRankWidth(Number(e))}
                  className="w-16 px-1 py-0.5 text-sm border-neutral-300 dark:border-neutral-600 dark:bg-neutral-700 dark:text-white border rounded-l-md focus:outline-none focus:ring-1 focus:ring-green-500 focus:border-green-500 transition-colors duration-300"
                />
                <button
                  onClick={() => setRankWidth(tempRankWidth)}
                  className="px-3 py-1 bg-ba-btn-blue hover:bg-sky-400 transition-colors w-full shadow-ba text-black rounded-r-md text-xs font-semibold"
                >
                  {t_ui('settings')}
                </button>
              </div>
            </div>
            {rankFilter && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={rankLimitId} className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
                  {t('displayOptions.rankLimit')}
                </label>
                <select
                  id={rankLimitId}
                  value={customRank ? 'custom' : rankFilter.value}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setEditingRank(value === 'custom');
                    if (value !== 'custom') rankFilter.onChange(value === 'platinum' ? 'platinum' : Number(value));
                  }}
                  className="rounded-md border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-600 dark:bg-neutral-700"
                >
                  <option value="platinum">{t('displayOptions.rankPlatinum')}</option>
                  {RANK_PRESETS.map((rank) => (
                    <option key={rank} value={rank}>
                      {t('displayOptions.rankTop', { rank: rank.toLocaleString(locale) })}
                    </option>
                  ))}
                  <option value="custom">{t('displayOptions.rankCustom')}</option>
                </select>
                {customRank && (
                  <form
                    className="flex w-full justify-end"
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
                      className="w-24 rounded-l-md border border-neutral-300 px-2 py-0.5 text-sm tabular-nums dark:border-neutral-600 dark:bg-neutral-700"
                    />
                    <button type="submit" className="rounded-r-md bg-ba-btn-blue px-3 py-1 text-xs font-semibold text-neutral-900 hover:bg-ba-btn-blue-dark">
                      {t_ui('apply')}
                    </button>
                  </form>
                )}
              </div>
            )}
            <div className="flex justify-between items-center">
              <label className="text-sm font-medium text-neutral-600 dark:text-neutral-400 transition-colors duration-300">{t('displayOptions.X-Threshold')}</label>
              <div className="flex items-center">
                <CustomNumberInput
                  // type="number"
                  min={0}
                  value={hideXThreshold}
                  onChange={(e) => setHideXThreshold(Number(e))}
                  className="w-16 px-1 py-0.5 text-sm border-neutral-300 dark:border-neutral-600 dark:bg-neutral-700 dark:text-white border rounded-l-md focus:outline-none focus:ring-1 focus:ring-green-500 focus:border-green-500 transition-colors duration-300"
                />
                <button
                  onClick={() => setHideXThreshold(hideXThreshold)}
                  className="px-3 py-1.5 bg-ba-btn-blue hover:bg-sky-400 transition-colors w-full shadow-ba text-black rounded-r-md text-xs font-semibold"
                >
                  {t_ui('settings')}
                </button>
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
          </div>
        </div>

        <div>
          <hr className="border-neutral-300 dark:border-neutral-700 my-2 transition-colors duration-300" />
          <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 mb-2">{t('filterByStars.title')}</h3>
          <div className="flex gap-1 mb-2">
            <button
              onClick={handleSelectAllZValues}
              aria-pressed={allZSelected}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors w-full shadow-ba ${allZSelected ? zButtonOn : zButtonOff}`}
            >
              {t('filterByStars.all')}
            </button>
            <button
              onClick={handleDeselectAllZValues}
              aria-pressed={noneZSelected}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors w-full shadow-ba ${noneZSelected ? zButtonOn : zButtonOff}`}
            >
              {t('filterByStars.none')}
            </button>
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
          <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 mb-2">{t('raidRange.title')}</h3>
          <div className="w-full text-center text-sm text-neutral-700 dark:text-neutral-400 mb-2 transition-colors duration-300 flex flex-col sm:flex-row justify-center">
            <RaidPicker options={pickerOptions} value={rangeStart} otherValue={rangeEnd} onSelect={pickStart} align="left" ariaLabel={t_ui('start')}>
              {(chevron) => (
                <span>
                  <span className="font-semibold text-blue-600 dark:text-blue-400 transition-colors duration-300">{xLabels[rangeStart]?.Id}</span>
                  {chevron}
                  <span className="text-xs text-neutral-500 dark:text-neutral-400 ml-1 transition-colors duration-300">{raidToStringTsx(xLabels[rangeStart], locale, true, false, gmt9)}</span>
                </span>
              )}
            </RaidPicker>
            <span className="mx-2 font-medium">—</span>
            <RaidPicker options={pickerOptions} value={rangeEnd} otherValue={rangeStart} onSelect={pickEnd} align="right" ariaLabel={t_ui('end')}>
              {(chevron) => (
                <span>
                  <span className="font-semibold text-blue-600 dark:text-blue-400 transition-colors duration-300">{xLabels[rangeEnd]?.Id}</span>
                  {chevron}
                  <span className="text-xs text-neutral-500 dark:text-neutral-400 ml-1 transition-colors duration-300">{raidToStringTsx(xLabels[rangeEnd], locale, true, false, gmt9)}</span>
                </span>
              )}
            </RaidPicker>
          </div>
          <SliderComponent
            key={`${sliderKey}-${rangeHasData}`}
            fullXRange={fullXRange}
            labelMap={labelMap}
            xRange={shownRange}
            onCommit={(range) => {
              const snapped = snapRangeToData(range, seasonsWithData);
              if (snapped[0] !== range[0] || snapped[1] !== range[1]) setSliderKey((key) => key + 1);
              setXRange(snapped);
            }}
          />
          <hr className="border-neutral-300 dark:border-neutral-700 my-3 transition-colors duration-300" />
        </div>
      </div>
    </div>
  );
};

export default memo(ChartControls);
