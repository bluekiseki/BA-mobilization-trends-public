// app/routes/planner/Inventory.tsx
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FaChevronLeft } from 'react-icons/fa';
import { RiCharacterRecognitionLine } from 'react-icons/ri';
import { data, Link, useLocation, useSearchParams, type LoaderFunctionArgs } from 'react-router';
import { ConfirmDialog } from '~/components/ui/ConfirmDialog';
import { type_translation } from '~/components/raid/raidToString';
import { Button, buttonClass } from '~/components/ui/Button';
import { GroupedSections } from '~/components/ui/GroupedSections';
import { PageHeader } from '~/components/ui/PageHeader';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import { SheetIcon } from '~/components/common/SheetIcon';
import { ItemIcon } from '~/components/item/Icon';
import { ItemIconView } from '~/components/item/ItemIconView';
import { createLinkHreflang, createMetaDescriptor } from '~/components/shell/head';
import { UW_MATERIAL_SERIES } from '~/data/growthData';
import { openLotteryBoxes } from '~/features/event-planner/logic/lotteryBoxes';
import { GoalSummaryRow } from '~/features/inventory/components/GoalSummaryRow';
import { IncomeSettingsButton, IncomeSettingsDialog } from '~/features/inventory/components/IncomeSettings';
import { InventoryFilterBar, useTypeLabel } from '~/features/inventory/components/InventoryFilterBar';
import { InventorySkeleton } from '~/features/inventory/components/InventorySkeleton';
import { ItemProjectionSection } from '~/features/inventory/components/ItemProjectionSection';
import { QuantityEditSheet } from '~/features/inventory/components/QuantityEditSheet';
import { ResourceGrid } from '~/features/inventory/components/ResourceGrid';
import { useResourceIconSize } from '~/features/inventory/components/ResourceIconButton';
import { ResourceMatrix } from '~/features/inventory/components/ResourceMatrix';
import { ResourceSheetTable } from '~/features/inventory/components/ResourceSheetTable';
import { findAutoBuyShops } from '~/features/inventory/components/ShopAutoBuyToggle';
import { SupplyOutlookPanel, outlookSourceName } from '~/features/inventory/components/SupplyOutlookPanel';
import { useInventoryCatalog } from '~/features/inventory/components/useInventoryCatalog';
import { useInventoryDrafts } from '~/features/inventory/components/useInventoryDrafts';
import { useInventoryHistory } from '~/features/inventory/components/useInventoryHistory';
import { useInventoryPreferences } from '~/features/inventory/components/useInventoryPreferences';
import { useOptionalPurchases } from '~/features/inventory/components/useOptionalPurchases';
import { useRefreshingNow } from '~/features/inventory/components/useRefreshingNow';
import { useResourceProjection } from '~/features/inventory/components/useResourceProjection';
import { useScheduleSection } from '~/features/inventory/components/useScheduleSection';
import { useSheetSections } from '~/features/inventory/components/useSheetSections';
import { buildEditingGiftMap, listEditingGiftStudents, calcEditingPerStudentNeeds, listEditingAllUsers, studentsByNumericId } from '~/features/inventory/logic/editingItem';
import { summarizeFacets, applyEntryFilters, listFilteredEntries, type EntryFilterState, buildFilterOptions } from '~/features/inventory/logic/entryFilters';
import { buildResourceEntries, buildStudentResourceGroups, matrixTypesOf, searchStudentGroups } from '~/features/inventory/logic/inventoryDashboard';
import { type ProjectionSchedule, getProjectionSchedule, cachedProjectionSchedule } from '~/features/inventory/logic/inventoryPageLogic';
import { addToInventory, buildDisplayInventory, calcNeeded, calcFungiblePoolData, calcFungibleOwnedByKey, sumIncomeByKey, withStandInNeeded } from '~/features/inventory/logic/inventoryView';
import { buildMatrixSections, matrixItemKeys, type MatrixLabels } from '~/features/inventory/logic/matrixConfig';
import { buildNavigableKeys } from '~/features/inventory/logic/navigation';
import { contentTodayGmt9Date, dailyResetGmt9Date, todayGmt9Date } from '~/features/inventory/logic/plannerDate';
import { MULTIFLOOR_WB_KEYS } from '~/features/inventory/logic/resourceEventAdapters';
import { buildPastTimeline, sumTimelineIncome } from '~/features/inventory/logic/resourceTimeline';
import { INVENTORY_HORIZONS, readInventoryPreferences, type InventoryView } from '~/features/inventory/logic/viewPreferences';
import { buildContentItems } from '~/features/students/logic/contentItems';
import { useEventItemSources } from '~/hooks/useAutoEventIncome';
import { useTargetGoalsWithRaidPlans } from '~/hooks/useRaidPlanTargetGoals';
import { useSearchMatcher } from '~/hooks/useSearchMatcher';
import { useStaticData } from '~/hooks/useStaticData';
import { farmedHardRuns, farmingIncome, useSupplyOutlook } from '~/hooks/useSupplyOutlook';
import { getInstance } from '~/middleware/i18next';
import { useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { useEventPlanStore } from '~/store/planner/useEventPlanStore';
import { useGachaResultStore } from '~/store/planner/useGachaResultStore';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useRaidPlanStore } from '~/store/planner/useRaidPlanStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { AppHandle } from '~/types/link';
import { CACHE_CONTROL_CONFIG } from '~/utils/cacheControl';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import type { Locale } from '~/utils/i18n/config';
import { studentSheetPreloadLinks } from '~/utils/iconSheet';
import { loadCoinShopMonthly, loadMultifloorRewards, loadCampaigns, loadDungeons } from '~/utils/itemSourceData';
import { splitItemKey, type ItemType } from '~/utils/itemType';
import { getLocaleShortName } from '~/utils/i18n/config';
import { getItemDescription, getItemName } from '~/utils/locale';
import { localeLink } from '~/utils/localeLink';
import { findRaidPlanPeriod, getRaidPlanPhase, gmt9Today, raiseGrowthPlansToRaidGoals, type RaidPeriodOf } from '~/utils/raidPlanGoals';
import { getItemTitle } from '~/utils/scheduleDisplay';
import type { Route } from './+types/Inventory';
import { Select } from '~/components/ui/Select';

const EMPTY_SCHEDULE_ITEMS: ScheduleItemV2[] = [];
const EMPTY_INCOME_TOTALS: Record<string, number> = {};
const EMPTY_PROJECTION_SCHEDULE: ProjectionSchedule = {
  krEvents: EMPTY_SCHEDULE_ITEMS,
  jpEvents: EMPTY_SCHEDULE_ITEMS,
  krRaid: EMPTY_SCHEDULE_ITEMS,
  jpRaid: EMPTY_SCHEDULE_ITEMS,
  krMultifloor: EMPTY_SCHEDULE_ITEMS,
  jpMultifloor: EMPTY_SCHEDULE_ITEMS,
  krCampaign: EMPTY_SCHEDULE_ITEMS,
  jpCampaign: EMPTY_SCHEDULE_ITEMS,
  krPickup: EMPTY_SCHEDULE_ITEMS,
  jpPickup: EMPTY_SCHEDULE_ITEMS,
};

// ─── Loader ────────────────────────────────────────────────────────────────

export function loader({ context }: LoaderFunctionArgs) {
  const i18n = getInstance(context);
  const locale = i18n.language as Locale;
  return data({
    locale,
    siteTitle: i18n.t('common:title'),
    title: i18n.t('planner:inventory.title'),
    description: i18n.t('planner:inventory.description'),
  });
}

export function meta({ loaderData }: Route.MetaArgs) {
  return createMetaDescriptor(loaderData.title + ' | ' + loaderData.siteTitle, loaderData.description, '/img/p.webp');
}

export function links() {
  return [...createLinkHreflang('/planner/inventory')];
}

export function headers({}: Route.HeadersArgs) {
  if (process.env.NODE_ENV === 'production') return { 'Cache-Control': CACHE_CONTROL_CONFIG };
}

// Each opens on demand, so its code (charts, calendar) stays out of the first load.
const ItemIncomePanel = lazy(() => import('~/features/inventory/components/ItemIncomePanel'));
const StudentGoalsDialog = lazy(() => import('~/features/inventory/components/StudentGoalsDialog'));
const AutoEventIncomeDialog = lazy(() => import('~/features/inventory/components/AutoEventIncomeDialog').then((module) => ({ default: module.AutoEventIncomeDialog })));

const emptyInventoryFilters = readInventoryPreferences(null).filters;

export default function InventoryPage({ loaderData }: Route.ComponentProps) {
  const { locale } = loaderData;
  const [schedule, setSchedule] = useState<ProjectionSchedule | null>(cachedProjectionSchedule);
  const { t: t_club } = useTranslation('club', { keyPrefix: 'short' });
  const typeLabel = useTypeLabel();
  const { t: t_game } = useTranslation('game');
  const { t: t_ui } = useTranslation('ui');
  const { t: t_planner } = useTranslation('planner');
  const { t: t_resources } = useTranslation('resources');
  const { i18n } = useTranslation();
  useTranslation('calendar');
  const iconSize = useResourceIconSize();
  const matcher = useSearchMatcher(locale);
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const returnToRaw = searchParams.get('returnTo');
  const returnTo = returnToRaw && returnToRaw.startsWith('/') && !returnToRaw.startsWith('//') ? returnToRaw : null;

  const returnToSelf = `${location.pathname}${location.search}${location.hash}`;
  const itemScannerLink = `${localeLink(locale, '/scanner/item')}?returnTo=${encodeURIComponent(returnToSelf)}`;

  const { students, iconInfos, iconData, eventData, failed: catalogFailed, retry: retryCatalog } = useInventoryCatalog(locale);
  const { dungeons: dungeonModes, relay: relaySettings } = useAutoIncomeSettings();

  const { growthPlans, materialInventory, updateMaterialInventory, ownedGifts, updateOwnedGifts, togglePlanSelection, selectAllPlans } = useGlobalStore();
  const eventPlans = useEventPlanStore((s) => s.plans);
  const gachaResult = useGachaResultStore((s) => s.result);
  const plan = useResourcePlanStore();
  const { server, setServer, giftRule } = plan;

  const { preferences, ready: preferencesReady, update: updatePreferences, setFilter: setSavedFilter } = useInventoryPreferences();
  // A `?item=` deep link must show its item, so the saved filters are ignored (not erased) until the user changes one.
  const [filtersBypassed, setFiltersBypassed] = useState(() => searchParams.has('item'));
  const setFilter: typeof setSavedFilter = (key, values, patch) => {
    setFiltersBypassed(false);
    setSavedFilter(key, values, patch);
  };
  const { planDays, sortBy, onlyNonZero, carryUp, view, groupByStudent, displayMode, includeIncome } = preferences;
  const filters = filtersBypassed ? emptyInventoryFilters : preferences.filters;
  const neededOnly = filtersBypassed ? false : preferences.neededOnly;
  const [linkedShowTarget, setLinkedShowTarget] = useState<boolean | null>(null);
  const showTarget = linkedShowTarget ?? preferences.showTarget;
  // Today on the game's clock (KST). Events start at the same moment worldwide and their times are stored in KST, so
  // every comparison with schedule data (running, upcoming, days in, weeks) uses this, never the viewer's local date.
  const gameToday = useMemo(() => todayGmt9Date(), []);
  // The schedule week views (outlook, event estimates) keep the running week until content turns over at 11:00 KST.
  const outlookNow = useRefreshingNow();
  const contentToday = contentTodayGmt9Date(outlookNow);

  const [showAutoIncome, setShowAutoIncome] = useState(false);
  const [showIncomeSettings, setShowIncomeSettings] = useState(false);
  // The auto estimate dialog narrowed to one event (schedule id), when opened from its outlook row.
  const [autoIncomeFocus, setAutoIncomeFocus] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const selected = useMemo(
    () => ({
      selectedTypes: new Set(filters.types),
      selectedSchools: new Set(filters.schools),
      selectedRoles: new Set(filters.roles),
      selectedSquads: new Set(filters.squads),
      selectedShopCategories: new Set(filters.shopCategories),
      selectedTags: new Set(filters.tags),
      selectedRarities: new Set(filters.rarities),
    }),
    [filters],
  );
  const { selectedTypes } = selected;
  const [searchQuery, setSearchQuery] = useState('');
  // The lists follow the typed text at a lower priority, so typing never waits for them.
  const listedQuery = useDeferredValue(searchQuery);

  // Wide overlay state — income/schedule setup (tied to the currently edited item) and the
  // student-goals browser (standalone, not tied to a single catalog item).
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [showStudentGoals, setShowStudentGoals] = useState(false);
  // The material table lists expected income per item, which needs the schedule and projection as well.
  const detailOpen = editingKey !== null || expandedOpen || showStudentGoals || view === 'table';
  // Expected income in the grid and the auto event estimate read the event schedule too, without the projection.
  const needsIncome = detailOpen || (showTarget && includeIncome) || showAutoIncome || view === 'outlook';
  // Once asked for, the income stays calculated, so opening the next item does not start over.
  const [incomeWanted, setIncomeWanted] = useState(needsIncome);
  if (needsIncome && !incomeWanted) setIncomeWanted(true);
  const raidPlans = useRaidPlanStore((state) => state.plans);
  // Party plans raise the needed materials in every view, and the schedule tells which of them are over.
  const needsSchedule = incomeWanted || raidPlans.length > 0;
  const { krEvents, jpEvents, krRaid, jpRaid, krMultifloor, jpMultifloor } = schedule ?? EMPTY_PROJECTION_SCHEDULE;
  const incomeSchedule = (incomeWanted && schedule) || EMPTY_PROJECTION_SCHEDULE;
  // Party plan goals are built on read from the loaded schedule; the goals tab keeps showing only the user's own
  const raidPlanPeriodOf = useMemo<RaidPeriodOf | null>(
    () => (schedule ? (plan) => findRaidPlanPeriod(plan, plan.server === 'jp' ? [...jpRaid, ...jpMultifloor] : [...krRaid, ...krMultifloor]) : null),
    [schedule, krRaid, jpRaid, krMultifloor, jpMultifloor],
  );
  const goalsWithPlans = useTargetGoalsWithRaidPlans(raidPlanPeriodOf);
  // Party plans of this server that are not over, and how many of them count
  const raidPlanCount = useMemo(() => {
    if (!raidPlanPeriodOf) return { included: 0, total: 0 };
    const today = gmt9Today();
    const live = raidPlans.filter((plan) => plan.server === server && getRaidPlanPhase(raidPlanPeriodOf(plan), today) !== 'ended');
    return { included: live.filter((plan) => plan.included !== false && plan.parties.some((party) => party.included)).length, total: live.length };
  }, [raidPlans, raidPlanPeriodOf, server]);
  // Needed materials count what the party plans ask for on top of each student's own target
  const neededPlans = useMemo(() => raiseGrowthPlansToRaidGoals(growthPlans, goalsWithPlans, students), [growthPlans, goalsWithPlans, students]);

  useEffect(() => {
    if (!needsSchedule || schedule) return;
    let cancelled = false;
    void getProjectionSchedule()
      .then((value) => {
        if (!cancelled) setSchedule(value);
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error('Failed to load inventory schedule:', error);
      });
    return () => {
      cancelled = true;
    };
  }, [needsSchedule, schedule]);

  // The outlook's weeks count as income, so every view that shows income needs them.
  const outlookActive = view === 'outlook' || incomeWanted;
  // Opening another item or view tries a failed file again.
  const staticRetryKey = `${view}|${editingKey}`;
  const campaigns = useStaticData(loadCampaigns, null, detailOpen || outlookActive, staticRetryKey);
  const dungeonData = useStaticData(loadDungeons, null, outlookActive, staticRetryKey);

  const [itemSearchExtraKeys, setItemSearchExtraKeys] = useState<Set<string>>(new Set());

  // Apply `?item=`/`?showTarget=1` deep-link params once (e.g. arriving from the Student planner
  // or an old `/planner/resources?item=...` link redirected here).
  const appliedDeepLinkRef = useRef(false);
  useEffect(() => {
    if (appliedDeepLinkRef.current) return;
    appliedDeepLinkRef.current = true;
    const itemParam = searchParams.get('item');
    if (itemParam) setEditingKey(itemParam);
    setLinkedShowTarget(searchParams.get('showTarget') === '1' ? true : null);
  }, [searchParams]);

  // Gifts are kept apart from the other materials, shared with the affection planner.
  const saveQuantity = useCallback(
    (key: string, value: number) => {
      const parts = splitItemKey(key);
      if (parts?.[0] === 'Item' && iconInfos?.Item?.[parts[1]]?.ItemCategory === 6) updateOwnedGifts(parts[1], value);
      else updateMaterialInventory(key, value);
    },
    [updateMaterialInventory, updateOwnedGifts, iconInfos],
  );
  const { drafts, edit: editQuantity, flush: flushDrafts } = useInventoryDrafts(saveQuantity);
  // Moving to another item or closing the sheet saves the edit at once.
  useEffect(() => {
    if (editingKey) return flushDrafts;
  }, [editingKey, flushDrafts]);

  const handleToggleShowTarget = (showTarget: boolean) => {
    setLinkedShowTarget(null);
    updatePreferences(showTarget ? { showTarget } : { showTarget, displayMode: 'owned', groupByStudent: false });
  };

  const handleChangeView = (view: InventoryView) => {
    updatePreferences(view === 'matrix' ? { view, groupByStudent: false } : { view });
  };

  const handleChangeTypes = (types: Set<ItemType>) => {
    const matrixCount = matrixTypesOf(types).length;
    // Narrowing to one matrix type opens its matrix; more types can join it, and clearing the filter goes back to the grid.
    if (types.size === 1 && matrixCount === 1 && view === 'grid') setFilter('types', [...types], { view: 'matrix', groupByStudent: false });
    else if ((types.size === 0 || matrixCount === 0) && view === 'matrix') setFilter('types', [...types], { view: 'grid' });
    else setFilter('types', [...types]);
  };

  const matrixTypes = useMemo(() => matrixTypesOf(selectedTypes), [selectedTypes]);

  const horizonLabels: Record<number, string> = {
    31: t_resources('horizon.oneMonth'),
    92: t_resources('horizon.threeMonths'),
    122: t_resources('horizon.fourMonths'),
    183: t_resources('horizon.sixMonths'),
    365: t_resources('horizon.oneYear'),
  };

  // Overlays in-flight (not-yet-debounced) edits on top of the committed store value, so both
  // numeric inputs display what was typed instantly without waiting for the store commit.
  // Gift items (ItemCategory 6) are tracked in the separate `ownedGifts` slice (shared with the
  // Affection tab's gift calculator), not `materialInventory` — overlay it here so this page reads
  // the same numbers.
  const editedInventory = useMemo(() => buildDisplayInventory({ materialInventory, ownedGifts, draftInventory: drafts, iconInfos }), [materialInventory, ownedGifts, drafts, iconInfos]);
  // The sheet's input shows an edit at once; everything calculated from the inventory follows at a lower priority.
  const displayInventory = useDeferredValue(editedInventory);
  // Tickets spent on what the goals lack aim at the goals whatever the grid's goal toggle says.
  const dungeonShortage = dungeonModes.bounty === 'shortage' || dungeonModes.scrimmage === 'shortage' || relaySettings.mode === 'shortage';
  const goalNeeds = useMemo(() => (dungeonShortage ? calcNeeded({ showTarget: true, growthPlans: neededPlans, students }) : EMPTY_INCOME_TOTALS), [dungeonShortage, neededPlans, students]);

  // Build a balance projection for the selected item and any additional search keys.
  const getScheduleTitle = useCallback((item: ScheduleItemV2) => getItemTitle(item, locale, i18n), [locale, i18n]);
  // What the outlook farms (the AP events leave, bounties, scrimmages) counts as income whether or not the event estimate
  // is on, so the other views agree with it.
  const outlook = useSupplyOutlook({
    server,
    events: incomeSchedule[`${server}Events`],
    raidItems: incomeSchedule[`${server}Raid`],
    multifloorItems: incomeSchedule[`${server}Multifloor`],
    campaignItems: incomeSchedule[`${server}Campaign`],
    today: contentToday,
    ticketDay: dailyResetGmt9Date(outlookNow),
    now: outlookNow,
    getTitle: getScheduleTitle,
    campaigns: campaigns?.[server] ?? null,
    icons: iconInfos,
    dungeons: dungeonData,
    goalNeeds,
    owned: displayInventory,
    active: outlookActive,
  });
  const farmIncome = useMemo(() => farmingIncome(outlook.rows, (source, row) => outlookSourceName(source, row, dungeonModes, t_planner)), [outlook.rows, dungeonModes, t_planner]);
  // Hard clears the counted farming takes leave the optional Hard range.
  const farmedHard = useMemo(() => farmedHardRuns(outlook.rows), [outlook.rows]);

  const projection = useResourceProjection({
    // The income and goal settings of the plan; the values below take precedence.
    ...plan,
    enabled: detailOpen && schedule !== null,
    extraIncome: farmIncome,
    startDate: gameToday,
    autoIncomeToday: contentToday,
    autoIncomeNow: outlookNow,
    days: planDays,
    ...incomeSchedule,
    campaigns,
    studentsRecord: students,
    studentData: students,
    itemIconInfo: iconInfos,
    growthPlans: neededPlans,
    // Gifts and unsaved edits live outside `materialInventory`; the projection must start from what this page shows.
    materialInventory: displayInventory,
    eventPlans,
    gachaResult,
    targetGoals: goalsWithPlans,
    selectedItemKey: editingKey,
    itemSearchExtraKeys,
    locale,
  });

  const coinShopMonthly = useStaticData(loadCoinShopMonthly, null);
  const multifloorRewards = useStaticData(loadMultifloorRewards, null);
  const isMultifloorKey = editingKey !== null && (MULTIFLOOR_WB_KEYS as readonly string[]).includes(editingKey);
  const multifloorFloorCap = Math.max(97, ...Object.values(multifloorRewards ?? {}).flatMap((floors) => Object.keys(floors).map(Number)));
  const autoBuyShops = editingKey ? findAutoBuyShops(coinShopMonthly, editingKey) : [];
  const { optionalRange, optionalByDate, timelineProjection } = useOptionalPurchases({
    enabled: view === 'table' || editingKey !== null,
    projection,
    coinShopMonthly,
    campaigns,
    inventory: displayInventory,
    farmedHard,
    today: gameToday,
    days: planDays,
    editingKey,
    iconInfos,
    locale,
  });
  // The graph reaches as far back as it looks ahead.
  const inventoryHistory = useInventoryHistory(editingKey !== null, iconInfos);
  const past = useMemo(
    () => (editingKey ? buildPastTimeline(inventoryHistory, editingKey, gameToday, planDays, displayInventory[editingKey] ?? 0) : undefined),
    [inventoryHistory, editingKey, gameToday, planDays, displayInventory],
  );
  const isModeledKey = editingKey != null && (projection.trackingItems.some((it) => it.key === editingKey) || !!projection.timelines[editingKey]);

  // The sheet compares with the goals and the outlook picks out what the goals lack, so both need them without the toggle.
  const targetActive = showTarget || view === 'table' || view === 'outlook';
  const needed = useMemo(() => calcNeeded({ showTarget: targetActive, growthPlans: neededPlans, students }), [targetActive, neededPlans, students]);

  // What the affection goals may use: the gift data and the gift rule.
  const gifts = useMemo(() => ({ eventData, giftRule }), [eventData, giftRule]);
  // Every expected income summed, with lottery boxes (e.g. the universal blueprint box an event plan saves as its own
  // item) opened into their expected contents, so the goal comparison counts what the boxes give.
  const openedIncomeTotals = useCallback(() => {
    const totals = sumIncomeByKey(projection.expectedIncome);
    return eventData ? openLotteryBoxes(totals, eventData) : totals;
  }, [projection.expectedIncome, eventData]);
  // "Include expected income": owned + every expected future income is what gets compared against `needed`.
  // The real owned count stays in `displayInventory` (owned mode, edit sheet, carry-up).
  // The sheet shows income in its own columns, so its shortage stays against what is owned.
  const incomeTotals = useMemo(
    () => (showTarget && includeIncome && (view === 'grid' || view === 'matrix') ? openedIncomeTotals() : EMPTY_INCOME_TOTALS),
    [showTarget, includeIncome, view, openedIncomeTotals],
  );
  const comparisonInventory = useMemo(() => addToInventory(displayInventory, incomeTotals), [displayInventory, incomeTotals]);

  // Fungible-pool accounting shared by the goal-comparison summary row, the individual item
  // grid's deficit/diff numbers + status dot, and the "show 1 or more" pool-visibility filter.
  // Computed once here so all three always agree with each other.
  const fungiblePoolData = useMemo(
    () => calcFungiblePoolData({ showTarget: targetActive, displayInventory: comparisonInventory, needed, growthPlans: neededPlans, students, ...gifts }),
    [targetActive, comparisonInventory, needed, neededPlans, students, gifts],
  );
  const { fungibleDeficitByKey, fungibleDiffByKey, fungibleNeededByKey, poolVisibleKeys, goalSummaryPools, standInNeededByKey } = fungiblePoolData;
  // What the item sheet states as needed. The sheet lists each student's need whether or not the page compares with the
  // goals, so its total does not depend on that either.
  const sheetNeeds = useMemo(() => {
    if (editingKey === null) return EMPTY_INCOME_TOTALS;
    if (targetActive) return { ...needed, ...standInNeededByKey };
    const goals = calcNeeded({ showTarget: true, growthPlans: neededPlans, students });
    return { ...goals, ...calcFungiblePoolData({ showTarget: true, displayInventory, needed: goals, growthPlans: neededPlans, students, ...gifts }).standInNeededByKey };
  }, [editingKey, targetActive, needed, standInNeededByKey, neededPlans, students, displayInventory, gifts]);
  // All income on the open item's graph, so the total and the graph below it always agree; null until the graph is ready.
  const editingIncome = useMemo(() => {
    const lastDate = editingKey ? projection.timelines[editingKey]?.at(-1)?.date : undefined;
    return editingKey && lastDate ? sumTimelineIncome(projection.annotations[editingKey] ?? {}, lastDate) : null;
  }, [editingKey, projection.timelines, projection.annotations]);
  const incomeLabel = t_planner('inventory.expectedIncomeWithin', { period: horizonLabels[planDays] });
  // Goals without a date never enter the timeline, so the graph draws them as a level to reach. A student's Eleph and
  // Eligma: the student goals without a deadline (Eligma for the missing Eleph of plans that use it). Any other item:
  // its growth-plan target, which has no date at all.
  const undatedGoalLine = useMemo(() => {
    if (!editingKey) return undefined;
    const undated = projection.studentGoalStatuses.filter((status) => status.status === 'no_deadline');
    const isStudentEleph = editingKey.startsWith('Item_') && !!students[Number(editingKey.slice('Item_'.length))];
    if (editingKey === 'Item_23' || isStudentEleph) {
      const value =
        editingKey === 'Item_23'
          ? undated.reduce((sum, status) => sum + status.eligmaCost, 0)
          : undated.reduce((sum, status) => (`Item_${status.studentId}` === editingKey ? sum + status.requiredEleph : sum), 0);
      return value > 0 ? { value, label: `${t_resources('planStatus.noDeadlineDate')} ${t_ui('total')}` } : undefined;
    }
    // What the dated party plan goals spend is already on the graph; only the rest is a level without a date
    const target = (needed[editingKey] ?? 0) - (projection.datedMaterialSpend[editingKey] ?? 0);
    return target > 0 ? { value: target, label: t_ui('target') } : undefined;
  }, [editingKey, projection.studentGoalStatuses, projection.datedMaterialSpend, students, needed, t_resources, t_ui]);

  // Carry-up: every fungible pool's owned count, re-expressed as the fewest
  // highest-denomination items — same greedy allocation as FinalResultsDisplay's carry-up toggle
  // and the always-on carry-up in the Student page's NeedsGrid. A pure display transform of the
  // shared inventory (independent of any growth-plan target), so this applies uniformly whether
  // or not goal comparison is on, and is shared as-is across the main grid, every per-student
  // grid, and the matrix's supplementary grid.
  const fungibleOwnedByKey = useMemo(() => calcFungibleOwnedByKey(displayInventory), [displayInventory]);

  const entries = useMemo(() => {
    if (!iconInfos) return [];
    return buildResourceEntries(iconInfos, displayInventory, needed, students, locale, incomeTotals);
  }, [iconInfos, displayInventory, needed, students, locale, incomeTotals]);

  const filterState = useMemo(
    (): EntryFilterState => ({ ...selected, onlyNonZero, displayMode, searchQuery: listedQuery, matcher, poolVisibleKeys }),
    [selected, onlyNonZero, displayMode, listedQuery, matcher, poolVisibleKeys],
  );
  const facets = useMemo(() => summarizeFacets(entries, filterState), [entries, filterState]);
  const filterOptions = useMemo(() => buildFilterOptions(facets, filterState, t_club), [facets, filterState, t_club]);
  // The outlook lists income, so the owned-only toggle does not apply; items outside the entries always show.
  const outlookKeys = useMemo(() => (view === 'outlook' ? new Set(applyEntryFilters(entries, { ...filterState, onlyNonZero: false }).map((e) => e.key)) : null), [entries, filterState, view]);
  const entryKeys = useMemo(() => new Set(entries.map((e) => e.key)), [entries]);
  const outlookDeficits = useMemo(() => {
    const byKey = new Map<string, number>();
    if (view !== 'outlook') return byKey;
    for (const e of entries) {
      const deficit = e.key in fungibleDeficitByKey ? fungibleDeficitByKey[e.key] : Math.max(e.needed - e.owned, 0);
      if (deficit > 0) byKey.set(e.key, deficit);
    }
    return byKey;
  }, [view, entries, fungibleDeficitByKey]);
  const outlookDeficitOf = useCallback((key: string) => outlookDeficits.get(key) ?? 0, [outlookDeficits]);
  // "Needed only" applies wherever items list flat against the goals: the grid while comparing, the type table and the
  // outlook. Student sections and the matrix keep their own layout.
  // Universal blueprints and gifts have no goal of their own: their share of the goals counts as needed.
  const neededKeys = useMemo(
    () =>
      new Set(
        entries
          .filter(
            (e) =>
              e.needed > 0 ||
              (standInNeededByKey[e.key] ?? 0) > 0 ||
              (fungibleDeficitByKey[e.key] ?? 0) > 0 ||
              // The grid shows carried-up goals, which can land on a tier with no goal of its own.
              (view === 'grid' && carryUp && (fungibleNeededByKey[e.key] ?? 0) > 0),
          )
          .map((e) => e.key),
      ),
    [entries, standInNeededByKey, fungibleDeficitByKey, fungibleNeededByKey, view, carryUp],
  );
  const [showAllConfirm, setShowAllConfirm] = useState(false);
  const requestShowAll = useCallback(() => setShowAllConfirm(true), []);
  // With no goals nothing is needed, so the choice would only empty the page.
  const neededOnlyApplicable = neededKeys.size > 0 && (view === 'outlook' || (!groupByStudent && (view === 'table' || (view === 'grid' && showTarget))));
  const neededFilter = neededOnly && neededOnlyApplicable;
  const isOutlookKeyVisible = useCallback((key: string) => !outlookKeys || !entryKeys.has(key) || outlookKeys.has(key), [outlookKeys, entryKeys]);
  // Items outside the entries always show, as above.
  const isOutlookKeyNeeded = useMemo(() => (neededFilter ? (key: string) => !entryKeys.has(key) || neededKeys.has(key) : null), [neededFilter, entryKeys, neededKeys]);

  const filteredEntries = useMemo(() => listFilteredEntries(entries, filterState, sortBy, fungibleDeficitByKey), [entries, filterState, sortBy, fungibleDeficitByKey]);
  const shownEntries = useMemo(() => (neededFilter ? filteredEntries.filter((e) => neededKeys.has(e.key)) : filteredEntries), [neededFilter, filteredEntries, neededKeys]);
  const hiddenEntries = useMemo(() => ({ count: filteredEntries.length - shownEntries.length, onShowAll: requestShowAll }), [filteredEntries, shownEntries, requestShowAll]);
  // Universal blueprints and gifts have no goal of their own: their share of the goals stands in as their target.
  const shownEntriesWithStandIn = useMemo(() => shownEntries.map((entry) => withStandInNeeded(entry, standInNeededByKey)), [shownEntries, standInNeededByKey]);

  const gridResetKey = JSON.stringify([sortBy, displayMode, onlyNonZero, listedQuery, filters]);

  // Same filtered list, split into one section per student — only meaningful with target data,
  // and scoped to the plans checked so it matches the aggregate `needed` above.
  const studentGroups = useMemo(() => {
    if (!targetActive || !groupByStudent) return [];
    const selectedPlans = neededPlans.filter((p) => p.isSelected);
    // The search finds students by name too, so the groups start from the items without it and the search applies per group.
    const unsearched = listFilteredEntries(entries, { ...filterState, searchQuery: '' }, sortBy, fungibleDeficitByKey);
    return searchStudentGroups(buildStudentResourceGroups(selectedPlans, students, unsearched, comparisonInventory, gifts), listedQuery, matcher);
  }, [targetActive, groupByStudent, neededPlans, students, comparisonInventory, gifts, entries, filterState, listedQuery, matcher, sortBy, fungibleDeficitByKey]);

  // The matrices of every listed type, shown one after another
  const { matrices, matrixEntries, matrixKeys } = useMemo(() => {
    const matrixEntries = new Map(view === 'matrix' ? entries.map((entry) => [entry.key, withStandInNeeded(entry, standInNeededByKey)]) : []);
    const labels: MatrixLabels = {
      type: typeLabel,
      uwMaterial: t_planner('label.uwEnh'),
      engrave: t_game('engrave'),
      etc: t_ui('etc'),
      enhancementStone: t_game('equipEnh'),
      report: t_game('report'),
      universalBlueprint: t_planner('equipment.universalBlueprint'),
      school: (school) => t_club(school),
      bulletType: (bulletType) => type_translation[bulletType][getLocaleShortName(locale)],
      equipment: {
        Hat: t_game('equipments.hat'),
        Gloves: t_game('equipments.gloves'),
        Shoes: t_game('equipments.shoes'),
        Bag: t_game('equipments.bag'),
        Badge: t_game('equipments.badge'),
        Hairpin: t_game('equipments.hairpin'),
        Charm: t_game('equipments.charm'),
        Watch: t_game('equipments.watch'),
        Necklace: t_game('equipments.necklace'),
      },
    };
    const matrices = view === 'matrix' ? buildMatrixSections(matrixTypes, matrixEntries, labels) : [];
    return { matrices, matrixEntries, matrixKeys: matrices.flatMap(matrixItemKeys).filter((key) => matrixEntries.has(key)) };
  }, [view, matrixTypes, entries, standInNeededByKey, typeLabel, locale, t_club, t_game, t_planner, t_ui]);
  // Below the matrices: the listed items without a cell, such as enhancement stones or the types that have no matrix
  const listedEntries = useMemo(() => {
    if (matrixKeys.length === 0) return shownEntriesWithStandIn;
    const inMatrix = new Set(matrixKeys);
    return shownEntriesWithStandIn.filter((entry) => !inMatrix.has(entry.key));
  }, [matrixKeys, shownEntriesWithStandIn]);

  // The list currently being browsed — Tab / prev-next buttons cycle through this, whichever view
  // is active (matrix cells in row-major order, then the flat sorted/filtered grid).
  const navigableKeys = useMemo(() => buildNavigableKeys({ groupByStudent, studentGroups, matrixKeys, listedEntries }), [groupByStudent, studentGroups, matrixKeys, listedEntries]);

  const navigate = (direction: 1 | -1) => {
    if (!editingKey) return;
    const idx = navigableKeys.indexOf(editingKey);
    if (idx === -1) return;
    const nextIdx = (idx + direction + navigableKeys.length) % navigableKeys.length;
    setEditingKey(navigableKeys[nextIdx]);
    setExpandedOpen(false);
  };

  // Gift affection lookup only needs the full item catalog (see giftAffectionList.ts) — our
  // `eventData` already carries that, so this reuses the exact same logic as the rest of the app.
  const giftToStudentsMap = useMemo(() => buildEditingGiftMap({ editingKey, students, eventData }), [editingKey, students, eventData]);

  // undefined when the item isn't a gift at all — distinct from an empty array (a gift nobody likes)
  const editingGiftStudents = useMemo(() => listEditingGiftStudents({ editingKey, eventData, giftToStudentsMap }), [editingKey, eventData, giftToStudentsMap]);

  const editingPerStudentNeeds = useMemo(
    () =>
      calcEditingPerStudentNeeds({ editingKey, editingGiftStudents, giftToStudentsMap, growthPlans: neededPlans, students }).map((need) => ({
        ...need,
        dated: editingKey ? projection.datedMaterialByStudent[editingKey]?.[need.studentId] : undefined,
      })),
    [editingKey, editingGiftStudents, giftToStudentsMap, neededPlans, students, projection.datedMaterialByStudent],
  );

  // ALL students who use this material, regardless of active growth plan — only shown for Opart
  // and Eleph (deterministic 1:1 mapping). undefined = not applicable, hides the section.
  const editingAllUsers = useMemo(() => listEditingAllUsers({ editingKey, editingGiftStudents, entries, students }), [editingKey, editingGiftStudents, entries, students]);

  // ─── Merged for the pieces migrated from planner/resources ────────────────
  // Those components (data.ts `Student`) expect numeric keys; the catalog logic above keeps
  // using the raw `students` state untouched.
  const studentsById = useMemo(() => studentsByNumericId({ detailOpen, students }), [detailOpen, students]);

  const raidSchedule = useMemo(() => (server === 'kr' ? krRaid : jpRaid), [server, krRaid, jpRaid]);
  const mfSchedule = useMemo(() => (server === 'kr' ? krMultifloor : jpMultifloor), [server, krMultifloor, jpMultifloor]);
  const allScheduleItems = useMemo(() => [...raidSchedule, ...mfSchedule], [raidSchedule, mfSchedule]);
  const itemSources = useEventItemSources(editingKey, server === 'kr' ? krEvents : jpEvents, gameToday);
  // The item sheet widens to hold its income timeline (QuantityEditSheet's sm:w-104, else sm:w-80).
  const sheetWide = itemSources.rows.length > 0 || autoBuyShops.length > 0 || isMultifloorKey || (isModeledKey && !!iconInfos);
  // Dragged width of the docked sheet, kept while the page is open; unset uses the default for its content (26rem wide, else 20rem).
  const [sheetWidthOverride, setSheetWidthOverride] = useState<number | null>(null);
  const sheetWidthPx = sheetWidthOverride ?? (sheetWide ? 416 : 320);
  // Reserve the sheet width and a 1rem gap, minus the margin outside the centered page.
  // The outlook, the sheet and the grids all open items in the docked sheet.
  const sheetClearance = editingKey ? 'sm:pr-[max(0px,calc(var(--sheet-w)+1rem-max(0px,(100vw-80rem)/2)))]' : undefined;
  // The sheet and the page padding read the width from this root variable, so a drag can move both without a React render.
  useEffect(() => {
    document.documentElement.style.setProperty('--sheet-w', `${sheetWidthPx}px`);
    return () => {
      document.documentElement.style.removeProperty('--sheet-w');
    };
  }, [sheetWidthPx]);

  const contentItems = useMemo(() => buildContentItems(allScheduleItems, gameToday, locale, i18n), [allScheduleItems, gameToday, locale, i18n]);

  const outlookIconSrc = useCallback(
    (itemKey: string) => {
      const parts = splitItemKey(itemKey);
      return parts && ((iconData as Record<string, Record<string, string> | undefined>)[parts[0]]?.[parts[1]] ?? null);
    },
    [iconData],
  );
  const renderItemIcon = useCallback(
    (itemKey: string, size: number, amount: number | string) => {
      if (!eventData) return null;
      const parts = splitItemKey(itemKey);
      if (!parts) return null;
      // Amounts here are expected counts, so below 1 they read as decimals, not as a chance.
      return <ItemIconView type={parts[0]} itemId={parts[1]} amount={amount} size={size} eventData={eventData} iconData={iconData} forceDecimal />;
    },
    [iconData, eventData],
  );

  // The sheet lists the items with a goal (or a pooled shortage), or every filtered item, as the user picks.
  const sheetSections = useSheetSections({
    enabled: view === 'table',
    groupByStudent,
    studentGroups,
    filteredEntries,
    shownEntries,
    neededKeys,
    onShowAll: requestShowAll,
    needed,
    inventory: displayInventory,
    openedIncomeTotals,
    poolData: fungiblePoolData,
    neededPlans,
    students,
    gifts,
  });

  const autoIncomeItemName = useCallback((itemKey: string) => (eventData ? getItemName(itemKey, eventData.icons, locale) : itemKey), [eventData, locale]);

  const scheduleSection = useScheduleSection({
    editingKey,
    setEditingKey,
    schedule: schedule ?? EMPTY_PROJECTION_SCHEDULE,
    raidSchedule,
    mfSchedule,
    startDate: gameToday,
    trackingItems: projection.trackingItems,
    campaigns,
    studentsById,
    targetGoals: goalsWithPlans,
    iconInfos,
    locale,
    getScheduleTitle,
    renderItemIcon,
  });

  const openIncomeSettings = useCallback(() => setShowIncomeSettings(true), []);
  const openEventIncome = useCallback((id: string | null) => {
    setShowIncomeSettings(false);
    setAutoIncomeFocus(id);
    setShowAutoIncome(true);
  }, []);
  const editingParts = editingKey ? splitItemKey(editingKey) : null;
  const closeItem = useCallback(() => {
    setEditingKey(null);
    setExpandedOpen(false);
  }, []);
  const openExpanded = () => {
    if (!editingKey) setEditingKey('Item_23');
    setExpandedOpen(true);
  };

  // Shared by every ResourceGrid; the per-student grids replace the pool amounts with the student's own.
  const gridProps = {
    iconData,
    showTarget,
    displayMode,
    activeKey: editingKey,
    onEditItem: setEditingKey,
    carryUp,
    fungibleDeficitByKey,
    fungibleDiffByKey,
    fungibleOwnedByKey,
    fungibleNeededByKey,
  };

  return (
    <div className="p-2 sm:p-4">
      {returnTo && (
        <Link to={returnTo} className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 mb-2">
          <FaChevronLeft size={10} /> {t_planner('itemScanner.backButton')}
        </Link>
      )}
      <PageHeader title={t_planner('inventory.title')} badge="BETA" description={t_planner('inventory.description')} className="mb-3! px-0!" />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SegmentedToggle
          options={[
            { value: 'kr', label: 'KR' },
            { value: 'jp', label: 'JP' },
          ]}
          value={server}
          onChange={setServer}
        />
        <Select value={planDays} onChange={(e) => updatePreferences({ planDays: Number(e.target.value) })} className="ios-compact-12">
          {INVENTORY_HORIZONS.map((days) => (
            <option key={days} value={days}>
              {horizonLabels[days]}
            </option>
          ))}
        </Select>
        {/* Takes what is left of the line and cuts its summary short before it wraps. */}
        <div className="min-w-0 flex-1 basis-48">
          <IncomeSettingsButton onOpen={openIncomeSettings} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={openExpanded}>{t_resources('tabs.income')}</Button>
          <Button onClick={() => setShowStudentGoals(true)}>{t_resources('tabs.students')}</Button>
          <Link to={itemScannerLink} reloadDocument className={buttonClass()}>
            <RiCharacterRecognitionLine className="h-3.5 w-3.5" aria-hidden />
            {t_planner('itemScanner.title')}
          </Link>
        </div>
      </div>

      {catalogFailed && !eventData ? (
        <div role="alert" className="flex flex-col items-center gap-3 py-10 text-sm text-neutral-600 dark:text-neutral-300">
          {t_planner('error.studentDataLoadFailed')}
          <Button onClick={retryCatalog}>{t_ui('history.retry')}</Button>
        </div>
      ) : !preferencesReady || !eventData ? (
        <InventorySkeleton />
      ) : (
        <>
          <InventoryFilterBar
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            {...selected}
            onChangeTypes={handleChangeTypes}
            raidPlanCount={raidPlanCount}
            raidPlanLink={localeLink(locale, '/students?view=content')}
            sortBy={sortBy}
            onChangeSortBy={(sortBy) => updatePreferences({ sortBy })}
            showTarget={showTarget}
            onToggleShowTarget={handleToggleShowTarget}
            onlyNonZero={onlyNonZero}
            onToggleOnlyNonZero={(onlyNonZero) => updatePreferences({ onlyNonZero })}
            carryUp={carryUp}
            onToggleCarryUp={(carryUp) => updatePreferences({ carryUp })}
            displayMode={displayMode}
            onChangeDisplayMode={(displayMode) => updatePreferences({ displayMode })}
            includeIncome={includeIncome}
            onToggleIncludeIncome={(includeIncome) => updatePreferences({ includeIncome })}
            onOpenAutoIncome={() => openEventIncome(null)}
            growthPlans={growthPlans}
            students={students}
            onTogglePlan={togglePlanSelection}
            onSelectAllPlans={selectAllPlans}
            matrixAvailable={matrixTypes.length > 0}
            view={view === 'matrix' && matrixTypes.length === 0 ? 'grid' : view}
            onChangeView={handleChangeView}
            groupByStudent={groupByStudent}
            onChangeGroupByStudent={(groupByStudent) => updatePreferences({ groupByStudent })}
            neededOnly={neededOnly}
            neededOnlyDisabled={!neededOnlyApplicable}
            onChangeNeededOnly={(neededOnly) => updatePreferences({ neededOnly })}
            schoolOptions={filterOptions.schools}
            onChangeSchools={(values) => setFilter('schools', [...values])}
            onChangeRoles={(values) => setFilter('roles', [...values])}
            onChangeSquads={(values) => setFilter('squads', [...values])}
            shopCategoryOptions={filterOptions.shopCategories}
            onChangeShopCategories={(values) => setFilter('shopCategories', [...values])}
            tagOptions={filterOptions.tags}
            onChangeTags={(values) => setFilter('tags', [...values])}
            rarityOptions={filterOptions.rarities}
            onChangeRarities={(values) => setFilter('rarities', [...values])}
            facets={facets}
            renderItemIcon={renderItemIcon}
          />

          {view !== 'outlook' && <GoalSummaryRow pools={goalSummaryPools} iconData={iconData} withIncome={incomeTotals !== EMPTY_INCOME_TOTALS} />}

          {view === 'outlook' ? (
            <div className={sheetClearance}>
              <SupplyOutlookPanel
                outlook={outlook}
                iconInfos={iconInfos}
                eventData={eventData}
                renderItemIcon={renderItemIcon}
                itemName={autoIncomeItemName}
                isVisible={isOutlookKeyVisible}
                isNeeded={isOutlookKeyNeeded}
                onShowAll={requestShowAll}
                deficitOf={outlookDeficitOf}
                carryUp={carryUp}
                iconSrc={outlookIconSrc}
                floorCap={multifloorFloorCap}
                onOpenItem={setEditingKey}
                onOpenSettings={openIncomeSettings}
                onOpenEvent={openEventIncome}
              />
            </div>
          ) : view === 'table' ? (
            <div className={sheetClearance}>
              <ResourceSheetTable
                sections={sheetSections}
                groupByType={!groupByStudent}
                showTarget={targetActive}
                incomeByKey={projection.expectedIncome}
                optionalByKey={optionalRange}
                renderItemIcon={renderItemIcon}
                activeKey={editingKey}
                onOpenItem={setEditingKey}
                emptyMessage={groupByStudent || neededFilter ? t_planner('inventory.emptyMessage') : t_planner('inventory.noResourcesToShow')}
              />
            </div>
          ) : groupByStudent && showTarget ? (
            <GroupedSections
              emptyMessage={t_planner('inventory.emptyMessage')}
              sections={studentGroups.map((group) => ({
                key: String(group.studentId),
                header: (
                  <>
                    <SheetIcon sheet="student" id={group.studentId} alt={group.name} className="h-10 w-10 shrink-0 rounded" />
                    <span className="text-sm font-bold text-neutral-800 dark:text-neutral-100">{group.name}</span>
                  </>
                ),
                content: (
                  <div className="space-y-1.5">
                    {group.uwDemand && (
                      // The student's unique weapon XP demand and which material series (by its icon) grants its bonus.
                      <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                        <ItemIcon type="Equipment" itemId={String(UW_MATERIAL_SERIES[group.uwDemand.series].baseId)} amount={0} size={6} eventData={eventData} iconData={iconData} />
                        <span className="tabular-nums">{Math.ceil(group.uwDemand.requiredXp).toLocaleString()} XP</span>
                      </div>
                    )}
                    <ResourceGrid
                      entries={group.entries}
                      eventData={eventData}
                      {...gridProps}
                      fungibleDeficitByKey={group.fungibleDeficitByKey}
                      fungibleDiffByKey={group.fungibleDiffByKey}
                      fungibleNeededByKey={group.fungibleNeededByKey}
                    />
                  </div>
                ),
              }))}
            />
          ) : matrices.length > 0 ? (
            <div>
              <GroupedSections
                sections={matrices
                  .filter((matrix) => !matrix.compact)
                  .map((matrix) => ({
                    key: matrix.key,
                    header: <h2 className="text-sm font-bold text-neutral-800 dark:text-neutral-100">{matrix.label}</h2>,
                    content: <ResourceMatrix matrix={matrix} entriesByKey={matrixEntries} eventData={eventData} {...gridProps} />,
                  }))}
              />
              {matrices.some((matrix) => matrix.compact) && (
                <div className="flex flex-wrap gap-x-10 gap-y-3 not-first:mt-3 not-first:border-t not-first:border-neutral-200 not-first:pt-3 dark:not-first:border-neutral-700">
                  {matrices
                    .filter((matrix) => matrix.compact)
                    .map((matrix) => (
                      <section key={matrix.key} className="max-w-full space-y-2">
                        <h2 className="text-sm font-bold text-neutral-800 dark:text-neutral-100">{matrix.label}</h2>
                        <ResourceMatrix matrix={matrix} entriesByKey={matrixEntries} eventData={eventData} {...gridProps} />
                      </section>
                    ))}
                </div>
              )}
              {listedEntries.length > 0 && (
                <div className="border-t border-neutral-200 dark:border-neutral-700 pt-3 mt-3">
                  <ResourceGrid resetKey={gridResetKey} entries={listedEntries} eventData={eventData} {...gridProps} />
                </div>
              )}
            </div>
          ) : (
            <ResourceGrid resetKey={gridResetKey} entries={listedEntries} hidden={hiddenEntries} eventData={eventData} {...gridProps} />
          )}

          {editingKey && editingParts && (
            <QuantityEditSheet
              widthPx={sheetWidthPx}
              onWidthChange={setSheetWidthOverride}
              covered={showIncomeSettings || showAutoIncome || showStudentGoals}
              itemKey={editingKey}
              label={getItemName(editingKey, eventData.icons, locale)}
              description={getItemDescription(editingKey, eventData.icons, locale) ?? undefined}
              icon={<ItemIconView type={editingParts[0]} itemId={editingParts[1]} amount={''} size={iconSize} eventData={eventData} iconData={iconData} />}
              value={editedInventory[editingKey] ?? 0}
              needed={sheetNeeds[editingKey] ?? 0}
              expectedIncome={editingIncome}
              incomeLabel={incomeLabel}
              onChange={(value) => editQuantity(editingKey, value)}
              onClose={closeItem}
              onPrev={navigableKeys.length > 1 ? () => navigate(-1) : undefined}
              onNext={() => navigate(1)}
              perStudentNeeds={editingPerStudentNeeds}
              growthPlanLink={(uuid) => localeLink(locale, '/planner/students') + '?' + new URLSearchParams({ plan: uuid, fromItem: editingKey }).toString()}
              onOpenGrowthPlan={flushDrafts}
              onTogglePlan={togglePlanSelection}
              allUsers={editingAllUsers}
              giftStudents={editingGiftStudents}
              projectionSection={
                sheetWide ? (
                  <ItemProjectionSection
                    itemKey={editingKey}
                    sources={itemSources}
                    getTitle={getScheduleTitle}
                    floorCap={isMultifloorKey ? multifloorFloorCap : null}
                    autoBuyable={autoBuyShops.length > 0}
                    timeline={isModeledKey ? { projection: timelineProjection, iconInfos, locale, optionalByDate, goalLine: undatedGoalLine, past } : null}
                    onOpenSettings={openIncomeSettings}
                  />
                ) : undefined
              }
              expandedLabel={t_resources('tabs.income')}
              expanded={expandedOpen}
              onExpandChange={setExpandedOpen}
              expandedContent={
                scheduleSection.canPlanIncome ? (
                  <Suspense fallback={null}>
                    <ItemIncomePanel
                      itemKey={editingKey}
                      trackedItems={{
                        trackingItems: projection.trackingItems,
                        selectedItemKey: editingKey,
                        iconInfos,
                        studentsRecord: studentsById,
                        locale,
                        onSelectSearchResult: (key) => {
                          setItemSearchExtraKeys((prev) => new Set([...prev, key]));
                          scheduleSection.selectItem(key);
                        },
                        onSelectItem: scheduleSection.selectItem,
                        renderItemIcon,
                      }}
                      raidSchedule={raidSchedule}
                      mfSchedule={mfSchedule}
                      multifloorRewards={multifloorRewards}
                      today={gameToday}
                      scheduleSection={scheduleSection.sectionProps}
                    />
                  </Suspense>
                ) : undefined
              }
            />
          )}

          {showIncomeSettings && (
            <IncomeSettingsDialog
              floorCap={multifloorFloorCap}
              onOpenEventBatch={() => openEventIncome(null)}
              onOpenAutoSettings={() => openEventIncome(null)}
              onClose={() => setShowIncomeSettings(false)}
            />
          )}
          <Suspense fallback={null}>
            {showAutoIncome && (
              <AutoEventIncomeDialog
                events={server === 'kr' ? krEvents : jpEvents}
                today={contentToday}
                now={outlookNow}
                getTitle={getScheduleTitle}
                entries={entries}
                renderItemIcon={renderItemIcon}
                focusId={autoIncomeFocus}
                onClose={() => {
                  setShowAutoIncome(false);
                  setAutoIncomeFocus(null);
                }}
              />
            )}
            {showStudentGoals && (
              <StudentGoalsDialog
                projection={projection}
                selectedItemKey={editingKey}
                studentsRecord={studentsById}
                planGoals={goalsWithPlans}
                contentItems={contentItems}
                onSelectItem={(key) => {
                  setEditingKey(key);
                  setShowStudentGoals(false);
                }}
                onClearStudent={() => {
                  setEditingKey(null);
                  scheduleSection.clearSelection();
                }}
                onClose={() => setShowStudentGoals(false)}
              />
            )}
          </Suspense>
        </>
      )}
      <ConfirmDialog
        open={showAllConfirm}
        message={t_planner('ui.inventoryShowAllConfirm')}
        confirmLabel={t_planner('ui.inventoryFilterAll')}
        onCancel={() => setShowAllConfirm(false)}
        onConfirm={() => {
          setShowAllConfirm(false);
          updatePreferences({ neededOnly: false });
        }}
      />
    </div>
  );
}

export const handle: AppHandle = {
  preload: () => studentSheetPreloadLinks(),
};
