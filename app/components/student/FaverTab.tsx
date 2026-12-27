// app/components/planner/StudentGrowth/FaverTab.tsx

import type { ReactNode } from 'react';
import React, { useState, useEffect, useMemo, useCallback, useId } from 'react';
import { HiChevronRight } from 'react-icons/hi2';
import { LockedValue } from './CurrentLockToggle';
import { EditableLevelDisplay } from './EditableLevelDisplay';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { useTranslation, Trans } from 'react-i18next';
import { FiFilter, FiRepeat, FiCoffee, FiCalendar, FiRotateCcw } from 'react-icons/fi';
import { RiCharacterRecognitionLine, RiKeyboardLine, RiInformationLine } from 'react-icons/ri';

import { affectionExpToNextLevel } from '~/data/growthData';
import { useGlobalStore, type GrowthPlan } from '~/store/planner/useGlobalStore';
import type { EventData, IconData, StudentData } from '~/types/plannerData';
// import { getGiftAffectionList } from '../../utils/student/giftAffectionList';
import { GiftStudentSheet, getPreferenceIcon, type GiftEntry } from './GiftStudentSheet';
import { buildGiftToStudentsMap, type GiftStudentEntry } from '../../utils/student/giftStudents';
import { CraftNodeRecommendations } from './CraftNodeRecommendations';
import { useCraftNodeTiers } from './useCraftNodeTiers';
import { Select } from '~/components/ui/Select';
import { BondStatGain } from './BondStatGain';

import { ItemIcon } from '../item/Icon';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import { NumberStepper } from '~/components/ui/NumberStepper';
import { isPreferredGift } from '../../utils/student/giftAffectionList';
import { CRAFT_CREDIT_COST, CRAFT_HOURS, CRAFT_STONE_COST, CRAFT_STONE_ITEM_KEY } from '../../utils/student/const';
import { formatCompactNumber } from '~/utils/formatCompactNumber';
import { getItemName } from '~/utils/locale';
import { SELECTION_BOX_ID, calculateAffection, getMaxPointsById, isGivenGift, type ConvertMode, type GiftRule } from '../../utils/student/affectionCalc';
import { useLocation } from 'react-router';
import { localeLink } from '~/utils/localeLink';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { ConfirmDialog } from '~/components/ui/ConfirmDialog';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import type { Locale } from '~/utils/i18n/config';
import { Button } from '~/components/ui/Button';
import { Kbd } from '~/components/ui/Kbd';

// --- Types ---

interface AffectionTabProps {
  plan: GrowthPlan;
  giftAffectionList: GiftEntry[];
  eventData: EventData;
  iconData: IconData;
  handlePlanChange: (field: string, value: number | string | boolean, isNumeric?: boolean) => void;
  allStudents?: StudentData;
  /** Unrecruited plan: `current` is fixed to the recruit baseline. */
  currentLocked?: boolean;
  /** The current state is locked against edits: the current rank and the owned gifts and stones stay visible but read-only. */
  currentReadOnly?: boolean;
  /** Shows the crafting nodes as a short, closed list (inside the growth editor) */
  compactCraftNodes?: boolean;
  /** Extra buttons after the scanner and reset buttons of the owned gifts, e.g. the lock toggle on the standalone page */
  giftActions?: ReactNode;
  /** Shown under the level controls, given the tab's gift options; the student planner passes the bond ranks of the character's other outfits here. */
  outfitBonds?: (options: AffectionGiftOptions) => ReactNode;
  /** Shows the stats the bond rank adds; off where `outfitBonds` already shows them with the other outfits included. */
  showStatGain?: boolean;
  /** Highest bond rank at the target star grade; a warning shows under a target above it */
  affectionLimit?: number;
}

/** The calculation options of the tab, for views that hand the same gifts out another way. */
export interface AffectionGiftOptions {
  giftRule: GiftRule;
  maxPointsById: Record<string, number>;
  convertMode: ConvertMode;
  stoneLimit: number | null;
}

// --- Sub-components ---

// A slider of the current state stays visible while locked; it cannot move, and the wrapper explains why on hover or tap.
// The disabled input lets pointer events through to the wrapper, which a disabled element would otherwise swallow.
const LockedRange = ({ locked, className = '', children }: { locked: boolean; className?: string; children: React.ReactNode }) =>
  locked ? <LockedValue className={`block ${className}`}>{children}</LockedValue> : <div className={className}>{children}</div>;

// --- Inventory GiftItem ---

const GiftItem = React.memo(
  ({
    gift,
    ownedCount,
    deficitExp,
    eventData,
    iconData,
    onUpdate,
    onSelect,
    isSelected,
    skipLabel,
    readOnly = false,
  }: {
    gift: GiftEntry;
    ownedCount: number;
    deficitExp: number;
    eventData: EventData;
    iconData: IconData;
    onUpdate: (id: string, val: number) => void;
    onSelect?: () => void;
    isSelected?: boolean;
    /** Set when the gift rule withholds this gift; shown dimmed with this label. */
    skipLabel?: string;
    /** The owned count is shown but cannot be edited (the current state is locked) */
    readOnly?: boolean;
  }) => {
    const { t } = useTranslation('planner');
    const prefIcon = useMemo(() => getPreferenceIcon(gift.preferenceLevel, gift.rarity), [gift.preferenceLevel, gift.rarity]);
    const neededCount = deficitExp > 0 ? Math.ceil(deficitExp / gift.affectionPoints) : 0;
    const needLabel = neededCount > 0 ? t('affectionTab.item.need', { counts: neededCount }) : undefined;
    // Text under the icon; the last element above the input takes mb-auto so inputs line up across a row.
    const statusLabel = skipLabel ?? needLabel;

    return (
      <div className={`flex flex-col gap-1 w-full ${skipLabel ? 'opacity-50' : ''}`}>
        <button
          type="button"
          onClick={onSelect}
          disabled={!onSelect}
          tabIndex={-1}
          className={`relative w-14 mx-auto aspect-square [--item-icon-size:100%] ${statusLabel ? '' : 'mb-auto'} rounded-md overflow-hidden transition-opacity ${isSelected ? 'ring-2 ring-blue-500' : onSelect ? 'cursor-pointer hover:opacity-80' : ''}`}
        >
          <ItemIcon type="Item" itemId={gift.id} amount={0} size={13} eventData={eventData} iconData={iconData} />
          <span className="absolute top-0 left-0 bg-black/70 text-white px-1 py-px rounded-br-sm text-[10px] font-bold leading-none tabular-nums">+{gift.affectionPoints}</span>
          <img src={prefIcon} alt="Pref" className="absolute bottom-0.5 right-0.5 w-5 h-5 object-cover" />
        </button>
        {statusLabel && (
          <div className={`mb-auto text-right text-[10px] leading-3.5 tabular-nums truncate ${skipLabel ? 'text-neutral-500 dark:text-neutral-400' : 'text-red-500'}`} title={statusLabel}>
            {statusLabel}
          </div>
        )}
        <GiftCounter value={ownedCount} onChange={(val) => onUpdate(gift.id, val)} readOnly={readOnly} label={t('affectionTab.labels.ownedGifts')} />
      </div>
    );
  },
  (prev, next) =>
    prev.ownedCount === next.ownedCount &&
    prev.readOnly === next.readOnly &&
    prev.gift.id === next.gift.id &&
    prev.gift.affectionPoints === next.gift.affectionPoints &&
    prev.deficitExp === next.deficitExp &&
    prev.isSelected === next.isSelected &&
    prev.skipLabel === next.skipLabel,
);
GiftItem.displayName = 'GiftItem';

// An owned count under an item tile; while the current state is locked it is plain text with the lock hint
const GiftCounter = ({ value, onChange, readOnly, label }: { value: number; onChange: (value: number) => void; readOnly: boolean; label: string }) =>
  readOnly ? (
    <LockedValue className="flex h-7 items-center justify-center text-xs font-bold tabular-nums text-neutral-700 dark:text-neutral-200">{value}</LockedValue>
  ) : (
    <NumberStepper compact value={value} onChange={onChange} min={0} max={9999} aria-label={label} />
  );

// --- Main Component ---

export const AffectionTab = ({
  plan,
  giftAffectionList,
  eventData,
  iconData,
  handlePlanChange,
  allStudents,
  currentLocked = false,
  currentReadOnly = false,
  giftActions,
  compactCraftNodes = false,
  outfitBonds,
  showStatGain = true,
  affectionLimit,
}: AffectionTabProps) => {
  const { t, i18n } = useTranslation('planner');
  const { t: t_ui } = useTranslation('ui');
  const locale = i18n.language as Locale;
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search}${location.hash}`;
  const itemScannerLink = `${localeLink(locale, '/scanner/item')}?returnTo=${encodeURIComponent(returnTo)}`;
  const ownedGifts = useGlobalStore((state) => state.ownedGifts);
  const updateOwnedGifts = useGlobalStore((state) => state.updateOwnedGifts);
  const materialInventory = useGlobalStore((state) => state.materialInventory);
  const updateMaterialInventory = useGlobalStore((state) => state.updateMaterialInventory);

  const [giftRule, setGiftRule] = useState<GiftRule>('all');
  // Display-only filter; it does not change the calculation (that is what the gift rule is for).
  const [hideNonPreferred, setHideNonPreferred] = useState(true);
  const [convertMode, setConvertMode] = useState<ConvertMode>('off');
  // 'owned' limits crafts to the stone count in the real inventory (0 stones means no crafts).
  const [stoneMode, setStoneMode] = useState<'unlimited' | 'owned'>('unlimited');
  const ownedStones = materialInventory[CRAFT_STONE_ITEM_KEY] ?? 0;
  const stoneLimit = stoneMode === 'owned' ? ownedStones : null;
  const stoneName = getItemName(CRAFT_STONE_ITEM_KEY, eventData.icons, locale);
  const [selectionBoxCount, setSelectionBoxCount] = useState(0);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsId = useId();
  const [selectedGiftId, setSelectedGiftId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (ownedGifts[SELECTION_BOX_ID] !== undefined) {
      setSelectionBoxCount(ownedGifts[SELECTION_BOX_ID]);
    }
  }, [ownedGifts]);

  const handleUpdateGift = useCallback((id: string, val: number) => updateOwnedGifts(id, val), [updateOwnedGifts]);

  const handleUpdateSelectionBox = (val: number) => {
    setSelectionBoxCount(val);
    updateOwnedGifts(String(SELECTION_BOX_ID), val);
  };

  // Gift reset function
  const handleResetGifts = useCallback(() => {
    // 1. Reset selection options
    setSelectionBoxCount(0);
    updateOwnedGifts(String(SELECTION_BOX_ID), 0);

    // 2. Initialize all potentially displayable gifts to 0
    giftAffectionList.forEach((gift) => {
      if (ownedGifts[gift.id]) {
        updateOwnedGifts(gift.id, 0);
      }
    });
  }, [giftAffectionList, ownedGifts, updateOwnedGifts]);

  // --- Gift → Students map (for Gift Index view) ---
  const giftToStudentsMap = useMemo<Record<string, GiftStudentEntry[]>>(() => {
    return buildGiftToStudentsMap(allStudents, eventData);
  }, [allStudents, eventData]);

  const maxPointsById = useMemo(() => getMaxPointsById(giftToStudentsMap), [giftToStudentsMap]);

  // --- Core Calculation ---
  const result = useMemo(
    () =>
      calculateAffection({
        currentLevel: plan.current.affection,
        currentExp: plan.current.affectionExp,
        targetLevel: plan.target.affection,
        gifts: giftAffectionList,
        inventory: { ...ownedGifts, [SELECTION_BOX_ID]: selectionBoxCount },
        giftRule,
        maxPointsById,
        convertMode,
        stoneLimit,
      }),
    [plan, ownedGifts, giftAffectionList, selectionBoxCount, giftRule, maxPointsById, convertMode, stoneLimit],
  );

  // Crafts up to one stage that would cover the deficit, at the best-pick average of all its stages for this student
  const selfGiftLists = useMemo(() => [giftAffectionList], [giftAffectionList]);
  const { byTier } = useCraftNodeTiers(selfGiftLists, convertMode !== 'off', giftRule, maxPointsById);
  const [craftTier, setCraftTier] = useState(3);
  // An earlier stage still counts when the chosen one has no node worth listing
  const tierExp = byTier.findLast(([tier]) => tier <= craftTier)?.[1].cumulativeExpected ?? 0;

  // Gifts the rule withholds stay visible (dimmed) so entered counts never seem to vanish.
  const skippedIds = useMemo(() => new Set(giftAffectionList.filter((g) => !isGivenGift(g, giftRule, maxPointsById)).map((g) => g.id)), [giftAffectionList, giftRule, maxPointsById]);
  const displayedGifts = useMemo(() => (hideNonPreferred ? giftAffectionList.filter(isPreferredGift) : giftAffectionList), [giftAffectionList, hideNonPreferred]);
  const skipLabel = convertMode === 'off' ? t('affectionTab.rules.excluded') : t('affectionTab.rules.material');
  const simulateCrafting = convertMode !== 'off';
  const giftRuleOptions: { value: GiftRule; label: string }[] = [
    { value: 'all', label: t('affectionTab.rules.all') },
    { value: 'preferred', label: t('affectionTab.rules.preferred') },
    { value: 'maxOnly', label: t('affectionTab.rules.maxOnly') },
  ];
  const convertOptions: { value: ConvertMode; label: string }[] = [
    { value: 'off', label: t('affectionTab.rules.convertOff') },
    { value: 'toTarget', label: t('affectionTab.rules.convertToTarget') },
    { value: 'all', label: t('affectionTab.rules.all') },
  ];
  // What the folded options are set to, so a changed setting is visible without opening them
  const optionsSummary = [
    `${t('affectionTab.rules.giftRule')}: ${giftRuleOptions.find((option) => option.value === giftRule)?.label ?? ''}`,
    `${t('affectionTab.actions.craftingFill')}: ${convertOptions.find((option) => option.value === convertMode)?.label ?? ''}`,
  ].join(' · ');

  return (
    <div className="font-sans text-neutral-700 dark:text-neutral-200 flex flex-col gap-5">
      <div className="flex flex-col lg:flex-row gap-4">
        {/* --- LEFT: Result + Level Controls --- */}
        <div className="w-full lg:w-64 shrink-0 flex flex-col gap-3">
          {/* Result Card */}
          <div className="bg-neutral-50 dark:bg-neutral-800 rounded-lg p-3.5 flex flex-col gap-3">
            {/* Achievable level + Progress bar */}
            <div>
              <div className="flex items-end gap-2 mb-2">
                <span className="text-3xl font-black tabular-nums leading-none text-neutral-800 dark:text-neutral-100">{result.achievableLevel}</span>
                <span className="text-sm text-neutral-400 leading-none mb-0.5">/ {plan.target.affection}</span>
                <span className={`text-[11px] font-bold tabular-nums ml-auto leading-none mb-0.5 ${result.status === 'success' ? 'text-green-500' : 'text-red-400'}`}>
                  {result.status === 'success' ? `+${result.surplusExp.toLocaleString()}` : `−${result.deficitExp.toLocaleString()}`} EXP
                </span>
              </div>
              <div className="relative h-2 w-full bg-neutral-200 dark:bg-neutral-700 rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all duration-700 ${result.status === 'success' ? 'bg-green-400' : 'bg-red-400'}`} style={{ width: `${result.percentage}%` }} />
              </div>
              <div className="flex justify-between text-[10px] text-neutral-400 mt-0.5">
                <span>Lv.{plan.current.affection}</span>
                <span>Lv.{plan.target.affection}</span>
              </div>
            </div>

            {/* Stats the bond rank adds from the current to the target rank */}
            {showStatGain && allStudents && plan.studentId !== null && (
              <div className="flex flex-col gap-1 border-t border-neutral-200 pt-2.5 dark:border-neutral-700">
                <p className="text-[10px] text-neutral-400">{t('affectionTab.result.statGain')}</p>
                <BondStatGain raw={allStudents[String(getCombatStylePlanGroupId(plan.studentId))]} from={plan.current.affection} to={plan.target.affection} />
              </div>
            )}

            {/* Means to supplement deficit (only when deficit exists) */}
            {result.status === 'deficit' && (
              <div className="flex flex-col gap-1.5 border-t border-neutral-200 dark:border-neutral-700 pt-2.5">
                <p className="text-[10px] text-neutral-400">{t('affectionTab.result.toFillDeficit')}</p>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                    <FiCoffee size={11} />
                    {t('affectionTab.result.cafe')}
                    <span className="text-neutral-300 dark:text-neutral-600">+15</span>
                  </span>
                  <span className="text-sm font-bold tabular-nums">
                    {result.cafeTouchCount.toLocaleString()}
                    <span className="text-[10px] font-normal text-neutral-400 ml-0.5">{t('affectionTab.units.taps')}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                    <FiCalendar size={11} />
                    {t('affectionTab.result.schedule')}
                    <span className="text-neutral-300 dark:text-neutral-600">+25</span>
                  </span>
                  <span className="text-sm font-bold tabular-nums">
                    {result.scheduleCount.toLocaleString()}
                    <span className="text-[10px] font-normal text-neutral-400 ml-0.5">{t_ui('runsUnit')}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {t('affectionTab.craftNodes.craft')}
                    <Select size="xs" value={craftTier} onChange={(e) => setCraftTier(Number(e.target.value))} aria-label={t('affectionTab.craftNodes.title')}>
                      {[1, 2, 3].map((tier) => (
                        <option key={tier} value={tier}>
                          {t('affectionTab.craftNodes.tierOption', { tier })}
                        </option>
                      ))}
                    </Select>
                    {tierExp > 0 && <span className="whitespace-nowrap tabular-nums text-neutral-300 dark:text-neutral-600">+{tierExp.toFixed(1)}</span>}
                  </span>
                  <span className="text-sm font-bold tabular-nums">
                    {tierExp > 0 ? Math.ceil(result.deficitExp / tierExp).toLocaleString() : '-'}
                    <span className="text-[10px] font-normal text-neutral-400 ml-0.5">{t('affectionTab.units.times')}</span>
                  </span>
                </div>
              </div>
            )}

            {/* Crafting information (Optional) */}
            {simulateCrafting && result.craftingRequiredCount > 0 && (
              <div className="flex flex-col gap-2 border-t border-amber-200 dark:border-amber-800/40 pt-2">
                <div className="flex items-center gap-2">
                  <FiRepeat size={11} className="text-amber-500 shrink-0" />
                  <span className="text-[11px] text-amber-600 dark:text-amber-400 flex-1">{t('affectionTab.result.craftingNeeded')}</span>
                  <span className="text-sm font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    {result.craftingRequiredCount.toLocaleString()}
                    <span className="text-[10px] font-normal ml-0.5">{t('affectionTab.units.times')}</span>
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px] text-neutral-500 dark:text-neutral-400">
                  <div className="flex flex-col min-w-0">
                    <span className="truncate" title={stoneName}>
                      {stoneName}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-neutral-700 dark:text-neutral-200">{(result.craftingRequiredCount * CRAFT_STONE_COST).toLocaleString()}</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="truncate" title={t('affectionTab.cost.credit')}>
                      {t('affectionTab.cost.credit')}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-neutral-700 dark:text-neutral-200">{formatCompactNumber(result.craftingRequiredCount * CRAFT_CREDIT_COST)}</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="truncate" title={t('affectionTab.cost.time')}>
                      {t('affectionTab.cost.time')}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-neutral-700 dark:text-neutral-200">
                      {t('affectionTab.cost.hours', { hours: (result.craftingRequiredCount * CRAFT_HOURS).toLocaleString() })}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Level Controls */}
          <div className="flex flex-col gap-3 px-1">
            {/* Current / Target 2-column layout */}
            <div className="flex gap-3">
              {/* Current */}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-neutral-500 mb-1">{t('affectionTab.labels.current')}</p>
                <EditableLevelDisplay
                  wide
                  value={plan.current.affection}
                  max={100}
                  min={1}
                  prefix="Lv."
                  disabled={currentLocked}
                  readOnly={currentReadOnly}
                  onChange={(val) => handlePlanChange('current.affection', val, true)}
                  textClassName="text-neutral-800 dark:text-white"
                />
                {!currentLocked && (
                  <LockedRange locked={currentReadOnly}>
                    <input
                      type="range"
                      min="1"
                      max="100"
                      value={plan.current.affection}
                      disabled={currentReadOnly}
                      onChange={(e) => handlePlanChange('current.affection', Number(e.target.value), true)}
                      className="w-full h-1 mt-1 bg-neutral-200 rounded-lg appearance-none cursor-pointer disabled:pointer-events-none disabled:opacity-50 dark:bg-neutral-700 accent-neutral-600"
                    />
                  </LockedRange>
                )}
              </div>
              {/* Target */}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-blue-500 mb-1">{t('affectionTab.labels.target')}</p>
                <EditableLevelDisplay
                  wide
                  value={plan.target.affection}
                  max={100}
                  min={1}
                  prefix="Lv."
                  onChange={(val) => handlePlanChange('target.affection', val, true)}
                  textClassName="text-blue-600 dark:text-blue-400"
                />
                <input
                  type="range"
                  min="1"
                  max="100"
                  value={plan.target.affection}
                  onChange={(e) => handlePlanChange('target.affection', Number(e.target.value), true)}
                  className="w-full h-1 mt-1 bg-blue-100 rounded-lg appearance-none cursor-pointer dark:bg-blue-900/30 accent-blue-500"
                />
                {/* Only a target above the star grade's cap is worth a line; the star grade itself is on screen */}
                {affectionLimit !== undefined && plan.target.affection > affectionLimit && (
                  <p className="mt-1 text-[10px] leading-3 font-medium text-amber-600 dark:text-amber-400">{t('basicStatsTab.affectionWarning', { limit: affectionLimit })}</p>
                )}
              </div>
            </div>

            {/* Current EXP */}
            {!currentLocked && (
              <div className="flex items-center gap-2">
                <div className="flex items-center text-[10px] font-bold text-neutral-400 whitespace-nowrap gap-1">
                  <span className="text-xs font-bold text-neutral-500">{t('common.exp')}</span>
                  <EditableLevelDisplay
                    wide
                    value={plan.current.affectionExp}
                    max={affectionExpToNextLevel[plan.current.affection] || 0}
                    min={0}
                    readOnly={currentReadOnly}
                    onChange={(val) => handlePlanChange('current.affectionExp', val, true)}
                    textClassName="text-neutral-500 dark:text-neutral-300"
                  />
                  <span>/ {affectionExpToNextLevel[plan.current.affection] || 0}</span>
                </div>
                <LockedRange locked={currentReadOnly} className="flex-1 min-w-0">
                  <input
                    type="range"
                    min="0"
                    max={affectionExpToNextLevel[plan.current.affection] || 100}
                    value={plan.current.affectionExp}
                    disabled={currentReadOnly}
                    onChange={(e) => handlePlanChange('current.affectionExp', Number(e.target.value), true)}
                    className="w-full h-1 bg-neutral-100 rounded-lg appearance-none cursor-pointer disabled:pointer-events-none disabled:opacity-50 dark:bg-neutral-800 accent-neutral-400"
                  />
                </LockedRange>
              </div>
            )}
          </div>
          {outfitBonds?.({ giftRule, maxPointsById, convertMode, stoneLimit })}
        </div>

        {/* --- RIGHT: Inventory --- */}
        <div className="flex-1 min-w-0 flex flex-col gap-3">
          {/* Owned gifts: what a visitor fills in first, with the scanner as the quick way to fill it */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h3 className="text-sm font-semibold text-neutral-600 dark:text-neutral-300">{t('affectionTab.labels.ownedGifts')}</h3>
            <label className="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer select-none">
              <input type="checkbox" checked={hideNonPreferred} onChange={(e) => setHideNonPreferred(e.target.checked)} className="accent-neutral-700 dark:accent-neutral-300" />
              {t('affectionTab.actions.showPreferredOnly')}
            </label>
            <div className="ml-auto flex items-center gap-1.5">
              {/* Scanning is a deliberate step, so it stays available under the lock, which only guards against slips */}
              <Button onClick={() => window.location.assign(itemScannerLink)} title={t('page.description.itemScanner')} aria-label={t('itemScanner.title')}>
                <RiCharacterRecognitionLine size={13} aria-hidden />
                <span className="hidden sm:inline">{t('itemScanner.title')}</span>
              </Button>
              {currentReadOnly ? (
                <LockedValue>
                  <Button disabled aria-label={t_ui('reset')}>
                    <FiRotateCcw size={12} aria-hidden />
                    <span className="hidden sm:inline">{t_ui('reset')}</span>
                  </Button>
                </LockedValue>
              ) : (
                <Button onClick={() => setConfirmReset(true)} aria-label={t_ui('reset')} title={t_ui('reset')}>
                  <FiRotateCcw size={12} aria-hidden />
                  <span className="hidden sm:inline">{t_ui('reset')}</span>
                </Button>
              )}
              {giftActions}
            </div>
          </div>
          {/* Calculation options sit above the grid, which can run long, and stay folded: the defaults suit most visitors */}
          <div>
            <button
              type="button"
              aria-expanded={optionsOpen}
              aria-controls={optionsId}
              onClick={() => setOptionsOpen(!optionsOpen)}
              className="flex min-h-7 max-w-full items-center gap-1.5 rounded text-xs text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-neutral-100"
            >
              <HiChevronRight className={`h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform ${optionsOpen ? 'rotate-90' : ''}`} aria-hidden />
              <span className="shrink-0 font-semibold">{t('affectionTab.labels.calcOptions')}</span>
              {!optionsOpen && <span className="truncate text-neutral-400 dark:text-neutral-500">{optionsSummary}</span>}
            </button>
            {/* Phones stack each label over its control; from sm up the labels get their own column. Either way the stone settings that
                appear with conversion only lengthen their own row. */}
            {optionsOpen && (
              <div id={optionsId} className="mt-1 flex flex-col gap-1 sm:grid sm:grid-cols-[auto_1fr] sm:items-start sm:gap-x-3 sm:gap-y-2 sm:pl-5">
                <div className="contents">
                  <span className="text-xs text-neutral-500 sm:leading-7 dark:text-neutral-400">{t('affectionTab.rules.giftRule')}</span>
                  <div className="flex items-center gap-1">
                    <SegmentedToggle options={giftRuleOptions} value={giftRule} onChange={setGiftRule} fill className="sm:w-fit" />
                    {/* Always shown, so picking an option never shifts the buttons */}
                    <Tooltip placement="top" trigger={['hover', 'click']} overlay={<span className="text-xs">{t('affectionTab.rules.maxOnlyHelp')}</span>}>
                      <button
                        type="button"
                        aria-label={t('affectionTab.rules.maxOnlyHelp')}
                        className="flex h-7 w-7 shrink-0 items-center justify-center text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                      >
                        <RiInformationLine size={14} />
                      </button>
                    </Tooltip>
                  </div>
                </div>
                <div className="contents">
                  <span className="mt-2 text-xs text-neutral-500 sm:mt-0 sm:leading-7 dark:text-neutral-400">{t('affectionTab.actions.craftingFill')}</span>
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
                    <SegmentedToggle options={convertOptions} value={convertMode} onChange={setConvertMode} fill className="sm:w-fit" />
                    {simulateCrafting && (
                      <div className="flex items-center gap-2">
                        <span className="flex min-w-0 items-center gap-1 text-xs text-neutral-500">
                          <ItemIcon type="Item" itemId={CRAFT_STONE_ITEM_KEY.slice(CRAFT_STONE_ITEM_KEY.indexOf('_') + 1)} amount={0} size={6} eventData={eventData} iconData={iconData} />
                          <span className="truncate" title={stoneName}>
                            {stoneName}
                          </span>
                        </span>
                        <SegmentedToggle
                          value={stoneMode}
                          onChange={setStoneMode}
                          options={[
                            { value: 'unlimited', label: t('affectionTab.rules.unlimited') },
                            { value: 'owned', label: t('affectionTab.rules.stoneOwnedMode') },
                          ]}
                        />
                        {stoneMode === 'owned' && currentReadOnly && <LockedValue className="text-sm font-bold tabular-nums">{ownedStones.toLocaleString()}</LockedValue>}
                        {stoneMode === 'owned' && !currentReadOnly && (
                          <PlainNumberInput
                            value={ownedStones}
                            onChange={(val) => updateMaterialInventory(CRAFT_STONE_ITEM_KEY, val ?? 0)}
                            min={0}
                            max={9999999}
                            className="w-20 shrink-0 h-7 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded text-center font-bold text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent"
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
          {/* Gift grid */}
          <div>
            <div className="grid grid-cols-[repeat(auto-fill,4.5rem)] justify-between gap-x-2 gap-y-5">
              {/* The selection box is owned stock like the gifts, so it is entered in the same grid */}
              <div className="flex w-full flex-col gap-1">
                <div className="relative mx-auto mb-auto aspect-square w-14 overflow-hidden rounded-md [--item-icon-size:100%]">
                  <ItemIcon type="Item" itemId={String(SELECTION_BOX_ID)} amount={0} size={13} eventData={eventData} iconData={iconData} />
                </div>
                <GiftCounter value={selectionBoxCount} onChange={handleUpdateSelectionBox} readOnly={currentReadOnly} label={t('affectionTab.labels.choiceBox')} />
              </div>
              {displayedGifts.map((gift) => (
                <GiftItem
                  key={gift.id}
                  gift={gift}
                  ownedCount={ownedGifts[gift.id] || 0}
                  deficitExp={result.deficitExp}
                  eventData={eventData}
                  iconData={iconData}
                  onUpdate={handleUpdateGift}
                  onSelect={allStudents ? () => setSelectedGiftId(selectedGiftId === gift.id ? null : gift.id) : undefined}
                  isSelected={selectedGiftId === gift.id}
                  skipLabel={skippedIds.has(gift.id) ? skipLabel : undefined}
                  readOnly={currentReadOnly}
                />
              ))}
            </div>
            {displayedGifts.length === 0 && (
              <div className="h-48 flex flex-col items-center justify-center text-neutral-300 dark:text-neutral-600">
                <FiFilter size={32} className="mb-2 opacity-20" />
                <p className="text-sm font-medium">{t('affectionTab.messages.noItems')}</p>
              </div>
            )}
          </div>
          <div className="hidden justify-end text-[10px] text-neutral-400 dark:text-neutral-500 select-none sm:flex">
            <span className="flex items-center gap-1">
              <RiKeyboardLine className="shrink-0" />
              <Trans
                i18nKey="planner:common.tabNavTip"
                components={{
                  kbd: <Kbd />,
                }}
              />
            </span>
          </div>
        </div>

        {/* --- STUDENT LIST SHEET (shared) --- */}
        {selectedGiftId &&
          (() => {
            const gift = giftAffectionList.find((g) => g.id === selectedGiftId);
            if (!gift) return null;
            return <GiftStudentSheet gift={gift} students={giftToStudentsMap[selectedGiftId] ?? []} eventData={eventData} iconData={iconData} onClose={() => setSelectedGiftId(null)} />;
          })()}
      </div>

      <ConfirmDialog
        open={confirmReset}
        message={t('affectionTab.actions.resetConfirm')}
        confirmLabel={t('affectionTab.actions.reset')}
        danger
        onConfirm={() => {
          handleResetGifts();
          setConfirmReset(false);
        }}
        onCancel={() => setConfirmReset(false)}
      />

      <CraftNodeRecommendations
        giftRule={giftRule}
        maxPointsById={maxPointsById}
        settingsLabel={optionsSummary}
        giftAffectionList={giftAffectionList}
        studentId={plan.studentId}
        allStudents={allStudents}
        eventData={eventData}
        iconData={iconData}
        locale={locale}
        simulateCrafting={simulateCrafting}
        compact={compactCraftNodes}
      />
    </div>
  );
};
