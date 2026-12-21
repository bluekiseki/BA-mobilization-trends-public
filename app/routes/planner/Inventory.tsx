import { INVENTORY_HORIZONS, readInventoryPreferences, type InventoryView } from '~/features/inventory/logic/viewPreferences';
import { useInventoryPreferences } from '~/features/inventory/components/useInventoryPreferences';
// app/routes/planner/Inventory.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '~/components/common/ConfirmDialog';
import { useTranslation } from 'react-i18next';
import { data, Link, useLocation, useSearchParams, type LoaderFunctionArgs } from 'react-router';
import { FaChevronLeft, FaTimes } from 'react-icons/fa';
import { localeLink } from '~/utils/localeLink';
import { getInstance } from '~/middleware/i18next';
import { createLinkHreflang, createMetaDescriptor } from '~/components/shell/head';
import { CACHE_CONTROL_CONFIG } from '~/utils/cacheControl';
import { PageHeader } from '~/components/common/PageHeader';
import { cdn } from '~/utils/cdn';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useEventPlanStore } from '~/store/planner/useEventPlanStore';
import { useGachaResultStore } from '~/store/planner/useGachaResultStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { useRaidPlanStore } from '~/store/planner/useRaidPlanStore';
import { contentTodayGmt9Date, dailyResetGmt9Date, todayGmt9Date } from '~/features/inventory/logic/plannerDate';
import { findRaidPlanPeriod, getRaidPlanPhase, gmt9Today, raiseGrowthPlansToRaidGoals, type RaidPeriodOf } from '~/utils/raidPlanGoals';
import { useTargetGoalsWithRaidPlans } from '~/hooks/useRaidPlanTargetGoals';
import { useResourceProjection } from '~/features/inventory/components/useResourceProjection';
import ResourceTimelinePanel from '~/features/inventory/components/ResourceTimelinePanel';
import { NON_BLUEPRINT_EQUIPMENT_KEYS } from '~/utils/groupMaterialNeeds';
import { equipmentId, UW_MATERIAL_SERIES } from '~/data/growthData';
import { BD_NOTE_GRADE_LABEL, BD_NOTE_SCHOOLS, getBdNoteItemKey, type BdNoteGrade } from '~/features/inventory/logic/bdNoteSchool';
import { getOpartItemKey, listOpartSeriesBases, OPART_TIERS, type OpartTier } from '~/features/inventory/logic/opartSeries';
import { buildResourceEntries, buildStudentResourceGroups, MATRIX_CAPABLE_TYPES } from '~/features/inventory/logic/inventoryDashboard';
import { splitItemKey, type ItemType } from '~/utils/itemType';
import { getItemDescription, getItemName } from '~/utils/locale';
import { ItemIcon } from '~/components/item/Icon';
import { buildUwDemandFromPlans } from '~/utils/uwMaterialXp';
import { useSearchMatcher } from '~/hooks/useSearchMatcher';
import type { CampaignData, EventData, IconData, IconInfos, StudentData } from '~/types/plannerData';
import type { Route } from './+types/Inventory';
import { GroupedSections } from '~/components/common/GroupedSections';
import { SheetIcon } from '~/components/common/SheetIcon';
import { InventoryFilterBar } from '~/features/inventory/components/InventoryFilterBar';
import { GoalSummaryRow } from '~/features/inventory/components/GoalSummaryRow';
import { ResourceSheetTable, type SheetSection } from '~/features/inventory/components/ResourceSheetTable';
import { ResourceGrid } from '~/features/inventory/components/ResourceGrid';
import { ResourceMatrix, type MatrixAxisEntry } from '~/features/inventory/components/ResourceMatrix';
import { QuantityEditSheet } from '~/features/inventory/components/QuantityEditSheet';
import { useResourceIconSize } from '~/features/inventory/components/ResourceIconButton';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { getItemTitle } from '~/utils/scheduleDisplay';
import { buildContentItems } from '~/features/students/logic/contentItems';
import { TrackedItemsBar } from '~/features/inventory/components/TrackedItemsBar';
import { ItemIncomeSection } from '~/features/inventory/components/ItemIncomeSection';
import { findAutoBuyShops, ShopAutoBuyToggle } from '~/features/inventory/components/ShopAutoBuyToggle';
import { buildOptionalRange, coinShopOffers, monthsThrough, type IncomeByKey } from '~/utils/itemOutlook';
import { farmedHardRuns, farmingIncome, useSupplyOutlook } from '~/hooks/useSupplyOutlook';
import { useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { hardStageOffers } from '~/features/inventory/logic/supplyOutlook';
import { isoAddDays } from '~/utils/dateUtils';
import { MultifloorFloorInput } from '~/features/inventory/components/MultifloorFloorInput';
import { MULTIFLOOR_WB_KEYS } from '~/features/inventory/logic/resourceEventAdapters';
import { useStaticData } from '~/hooks/useStaticData';
import { loadCoinShopMonthly, loadMultifloorRewards } from '~/utils/itemSourceData';
import { useEventItemSources } from '~/hooks/useAutoEventIncome';
import { openLotteryBoxes } from '~/features/event-planner/logic/lotteryBoxes';
import { ItemDropList } from '~/features/inventory/components/ItemDropList';
import { IncomeSettingsButton, IncomeSettingsDialog } from '~/features/inventory/components/IncomeSettings';
import { AutoEventIncomeDialog } from '~/features/inventory/components/AutoEventIncomeDialog';
import { SupplyOutlookPanel, outlookSourceName } from '~/features/inventory/components/SupplyOutlookPanel';
import type { DungeonData } from '~/utils/dungeonFarming';
import { StudentGoalsTab } from '~/features/inventory/components/StudentGoalsTab';
import { ScheduleSection } from '~/features/inventory/components/ScheduleSection';
import { GoalStatusSummary } from '~/features/inventory/components/GoalStatusSummary';
import { useCalendarSources } from '~/features/inventory/components/useCalendarSources';
import { COIN_SHOP_BY_COIN_KEY, COIN_SHOP_DEFS } from '~/data/elephSources';
import { buildNavigableKeys } from '~/features/inventory/logic/navigation';
import { buildInlinePanelFilterTypes, filterPanelEntries, buildScheduleBarItems, filterScheduleBarItems } from '~/features/inventory/logic/panelView';
import {
  buildSchoolOptions,
  buildShopCategoryOptions,
  buildTagOptions,
  buildRarityOptions,
  summarizeFacets,
  applyEntryFilters,
  listFilteredEntries,
  type EntryFilterState,
} from '~/features/inventory/logic/entryFilters';
import {
  buildEditingGiftMap,
  listEditingGiftStudents,
  calcEditingPerStudentNeeds,
  listEditingAllUsers,
  studentsByNumericId,
  selectRaidConfigItems,
  selectJfdConfigItems,
} from '~/features/inventory/logic/editingItem';
import { addToInventory, buildDisplayInventory, calcNeeded, calcFungiblePoolData, calcFungibleOwnedByKey, sumIncomeByKey } from '~/features/inventory/logic/inventoryView';
import { buildFirstPickupByStudent, findAvailableStages, buildPanelEntryList } from '~/features/inventory/logic/purchasePanel';
import type { TimelineAnnotation } from '~/features/inventory/logic/resourceTimeline';
import { type ProjectionSchedule, EQUIP_CATEGORIES, getProjectionSchedule, cachedProjectionSchedule } from '~/features/inventory/logic/inventoryPageLogic';
import { studentSheetPreloadLinks } from '~/utils/iconSheet';
import type { AppHandle } from '~/types/link';
const BD_NOTE_GRADES: BdNoteGrade[] = [0, 1, 2, 3];
const EMPTY_SCHEDULE_ITEMS: ScheduleItemV2[] = [];
const EMPTY_INCOME_TOTALS: Record<string, number> = {};
const EMPTY_INCOME: IncomeByKey = {};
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

// ─── Income-section helpers (moved from the old planner/resources route) ─────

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

// Student elephs (Item_10000–29999): the Hard stage drops the range counts.
const isElephKey = (key: string) => /^Item_[12]\d{4}$/.test(key);

const emptyInventoryFilters = readInventoryPreferences(null).filters;

export default function InventoryPage({ loaderData }: Route.ComponentProps) {
  const { locale } = loaderData;
  const [schedule, setSchedule] = useState<ProjectionSchedule | null>(cachedProjectionSchedule);
  const { t: t_club } = useTranslation('club', { keyPrefix: 'short' });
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

  const [students, setStudents] = useState<StudentData>({});
  const [iconData, setIconData] = useState<IconData>({});
  const [iconInfos, setIconInfos] = useState<IconInfos | null>(null);
  const [campaigns, setCampaigns] = useState<{ jp: CampaignData; kr: CampaignData } | null>(null);
  const [dungeonData, setDungeonData] = useState<{ jp: DungeonData; kr: DungeonData } | null>(null);
  const { mode: autoIncomeMode, dungeons: dungeonModes } = useAutoIncomeSettings();
  // Bounty and scrimmage runs count as income on their own, whether or not the event estimate is on.
  const dungeonCounted = dungeonModes.bounty !== 'off' || dungeonModes.scrimmage !== 'off';
  const [loading, setLoading] = useState(true);

  // Only assets required by the catalog block its first render.
  useEffect(() => {
    const fetchCriticalData = async () => {
      try {
        const [studentsRes, iconImgRes, iconInfoRes] = await Promise.all([
          fetch(cdn(`/schaledb.com/${getLocaleShortName(locale)}.students.min.json`)),
          fetch(cdn('/ew/icon_img.json')),
          fetch(cdn('/ew/icon_info.json')),
        ]);
        const [studentData, imageData, infoData] = (await Promise.all([studentsRes.json(), iconImgRes.json(), iconInfoRes.json()])) as [StudentData, IconData, IconInfos];
        setStudents(studentData);
        setIconData(imageData);
        setIconInfos(infoData);
      } catch (error) {
        console.error('Failed to fetch inventory data:', error);
      } finally {
        setLoading(false);
      }
    };
    void fetchCriticalData();
  }, [locale]);

  const { growthPlans, materialInventory, updateMaterialInventory, ownedGifts, updateOwnedGifts, togglePlanSelection, selectAllPlans } = useGlobalStore();
  const { plans: eventPlans } = useEventPlanStore();
  const { result: gachaResult } = useGachaResultStore();
  const {
    server,
    setServer,
    gachaEligmaPercentile,
    gachaEligmaUseMean,
    setGachaEligmaPercentile,
    setGachaEligmaUseMean,
    purchaseEvents,
    dailySourceAmounts,
    contentEventYields,
    targetGoals,
    addTargetGoal,
    updateTargetGoal,
    removeTargetGoal,
    stageFarmingPlans,
    removeStageFarmingPlan,
    setStageFarmingRunsRange,
    pvpAverageRank,
    pvpDailyDefenseWins,
    pvpExtraWeeklyIncome,
    raidGlobalConfig,
    eraidGlobalConfig,
    raidDetailConfigs,
    setRaidDetailConfig,
    jfdDefaultDailyCoins,
    jfdPerPeriodCoins,
    multifloorDefaultMaxFloor,
    multifloorMaxFloors,
    expertPermitMode,
    expertPermitWeeklyMax,
    expertPermitDailyAmounts,
    autoBuyShopItems,
    update: updatePlanStore,
  } = useResourcePlanStore();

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
  const [outlookNow, setOutlookNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setOutlookNow(Date.now());
    const timer = window.setInterval(refresh, 5 * 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  const contentToday = contentTodayGmt9Date(outlookNow);

  const [showAutoIncome, setShowAutoIncome] = useState(false);
  const [showIncomeSettings, setShowIncomeSettings] = useState(false);
  // The auto estimate dialog narrowed to one event (schedule id), when opened from its outlook row.
  const [autoIncomeFocus, setAutoIncomeFocus] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const selectedTypes = useMemo(() => new Set(filters.types), [filters.types]);
  const selectedSchools = useMemo(() => new Set(filters.schools), [filters.schools]);
  const selectedRoles = useMemo(() => new Set(filters.roles), [filters.roles]);
  const selectedSquads = useMemo(() => new Set(filters.squads), [filters.squads]);
  const selectedShopCategories = useMemo(() => new Set(filters.shopCategories), [filters.shopCategories]);
  const selectedTags = useMemo(() => new Set(filters.tags), [filters.tags]);
  const selectedRarities = useMemo(() => new Set(filters.rarities), [filters.rarities]);
  const [searchQuery, setSearchQuery] = useState('');

  const [draftInventory, setDraftInventory] = useState<Record<string, number>>({});

  // Wide overlay state — income/schedule setup (tied to the currently edited item) and the
  // student-goals browser (standalone, not tied to a single catalog item).
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [showStudentGoals, setShowStudentGoals] = useState(false);
  // The material table lists expected income per item, which needs the schedule and projection as well.
  const detailOpen = editingKey !== null || expandedOpen || showStudentGoals || view === 'table';
  // Expected income in the grid and the auto event estimate read the event schedule too, without the projection.
  const needsSchedule = detailOpen || (showTarget && includeIncome) || showAutoIncome || view === 'outlook';
  const { krEvents, jpEvents, krRaid, jpRaid, krMultifloor, jpMultifloor, krCampaign, jpCampaign, krPickup, jpPickup } = schedule ?? EMPTY_PROJECTION_SCHEDULE;
  // Party plan goals are built on read from the loaded schedule; the goals tab keeps showing only the user's own
  const raidPlanPeriodOf = useMemo<RaidPeriodOf | null>(
    () => (schedule ? (plan) => findRaidPlanPeriod(plan, plan.server === 'jp' ? [...jpRaid, ...jpMultifloor] : [...krRaid, ...krMultifloor]) : null),
    [schedule, krRaid, jpRaid, krMultifloor, jpMultifloor],
  );
  const goalsWithPlans = useTargetGoalsWithRaidPlans(raidPlanPeriodOf);
  // Party plans of this server that are not over, and how many of them count
  const raidPlans = useRaidPlanStore((state) => state.plans);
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

  useEffect(() => {
    // The outlook farms the campaign (income while the estimate is on); the open item and the sheet range Hard stage drops.
    if ((!editingKey && view !== 'outlook' && view !== 'table' && autoIncomeMode === 'off') || campaigns) return;
    let cancelled = false;
    void Promise.all([fetch(cdn('/w/jp/campaigns.json')), fetch(cdn('/w/kr/campaigns.json'))])
      .then(async ([jp, kr]) => ({ jp: await jp.json<CampaignData>(), kr: await kr.json<CampaignData>() }))
      .then((value) => {
        if (!cancelled) setCampaigns(value);
      })
      .catch((error: unknown) => console.error('Failed to fetch campaign data:', error));
    return () => {
      cancelled = true;
    };
  }, [editingKey, view, campaigns, autoIncomeMode]);

  // Bounty and scrimmage drops per ticket, for the outlook's daily ticket runs.
  const outlookActive = view === 'outlook' || autoIncomeMode !== 'off' || dungeonCounted;
  useEffect(() => {
    if (!outlookActive || dungeonData) return;
    let cancelled = false;
    void Promise.all([fetch(cdn('/w/jp/dungeons.json')), fetch(cdn('/w/kr/dungeons.json'))])
      .then(async ([jp, kr]) => ({ jp: await jp.json<DungeonData>(), kr: await kr.json<DungeonData>() }))
      .then((value) => {
        if (!cancelled) setDungeonData(value);
      })
      .catch((error: unknown) => console.error('Failed to fetch dungeon data:', error));
    return () => {
      cancelled = true;
    };
  }, [outlookActive, dungeonData]);

  // Resources-only UI state, used only while the expanded overlay is open.
  const [itemSearchExtraKeys, setItemSearchExtraKeys] = useState<Set<string>>(new Set());
  const [selectedCalendarKey, setSelectedCalendarKey] = useState('');
  const [selectedPurchaseDate, setSelectedPurchaseDate] = useState<string | null>(null);
  const [selectedRangeMin, setSelectedRangeMin] = useState<string | null>(null);
  const [selectedRangeMax, setSelectedRangeMax] = useState<string | null>(null);
  const [showPurchasePanel, setShowPurchasePanel] = useState(true);
  const [scheduleFilters, setScheduleFilters] = useState({ event: true, raid: true, multifloor: true, campaign: true });
  const [inlinePanelHiddenTypes, setInlinePanelHiddenTypes] = useState<Set<string>>(new Set());

  // Per-key debounce timers and pending values — multiple keys can be mid-edit at once
  // (the main QuantityEditSheet field and the ResourceTimelinePanel "starting inventory"
  // field can target different items), so these must not share a single slot.
  const debounceTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingCommitsRef = useRef<Map<string, number>>(new Map());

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

  // Commits one key's pending edit to the store and clears its draft, so `materialInventory`
  // becomes the source of truth again (otherwise a stale draft would shadow it forever, e.g.
  // if the value later changes from cross-device sync).
  const commitInventoryKey = useCallback(
    (key: string) => {
      const timer = debounceTimersRef.current.get(key);
      if (timer) {
        clearTimeout(timer);
        debounceTimersRef.current.delete(key);
      }
      const value = pendingCommitsRef.current.get(key);
      if (value === undefined) return;
      pendingCommitsRef.current.delete(key);
      const parts = splitItemKey(key);
      const isGift = parts?.[0] === 'Item' && iconInfos?.Item?.[parts[1]]?.ItemCategory === 6;
      if (isGift && parts) {
        updateOwnedGifts(parts[1], value);
      } else {
        updateMaterialInventory(key, value);
      }
      setDraftInventory((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    },
    [updateMaterialInventory, updateOwnedGifts, iconInfos],
  );

  const scheduleInventoryCommit = useCallback(
    (key: string, value: number) => {
      setDraftInventory((prev) => ({ ...prev, [key]: value }));
      pendingCommitsRef.current.set(key, value);
      const existingTimer = debounceTimersRef.current.get(key);
      if (existingTimer) clearTimeout(existingTimer);
      debounceTimersRef.current.set(
        key,
        setTimeout(() => commitInventoryKey(key), 350),
      );
    },
    [commitInventoryKey],
  );

  const flushAllPendingInventoryCommits = useCallback(() => {
    for (const key of [...pendingCommitsRef.current.keys()]) commitInventoryKey(key);
  }, [commitInventoryKey]);

  useEffect(() => {
    return () => {
      for (const timer of debounceTimersRef.current.values()) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (editingKey) {
      return () => flushAllPendingInventoryCommits();
    }
  }, [editingKey, flushAllPendingInventoryCommits]);

  const handleToggleShowTarget = (showTarget: boolean) => {
    setLinkedShowTarget(null);
    updatePreferences(showTarget ? { showTarget } : { showTarget, displayMode: 'owned', groupByStudent: false });
  };

  const handleChangeView = (view: InventoryView) => {
    updatePreferences(view === 'matrix' ? { view, groupByStudent: false } : { view });
  };

  const handleChangeTypes = (types: Set<ItemType>) => {
    const matrixAvailable = types.size === 1 && [...types].some((type) => MATRIX_CAPABLE_TYPES.has(type));
    if (matrixAvailable && view === 'grid') setFilter('types', [...types], { view: 'matrix', groupByStudent: false });
    else if (!matrixAvailable && view === 'matrix') setFilter('types', [...types], { view: 'grid' });
    else setFilter('types', [...types]);
  };

  const EQUIP_LABELS: Record<(typeof EQUIP_CATEGORIES)[number], string> = {
    Hat: t_game('equipments.hat'),
    Gloves: t_game('equipments.gloves'),
    Shoes: t_game('equipments.shoes'),
    Bag: t_game('equipments.bag'),
    Badge: t_game('equipments.badge'),
    Hairpin: t_game('equipments.hairpin'),
    Charm: t_game('equipments.charm'),
    Watch: t_game('equipments.watch'),
    Necklace: t_game('equipments.necklace'),
  };

  // Matrix view only makes sense when narrowed to exactly one matrix-capable type.
  const singleMatrixType = selectedTypes.size === 1 ? [...selectedTypes].find((t) => MATRIX_CAPABLE_TYPES.has(t)) : undefined;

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
  const displayInventory = useMemo(() => buildDisplayInventory({ materialInventory, ownedGifts, draftInventory, iconInfos }), [materialInventory, ownedGifts, draftInventory, iconInfos]);
  // Tickets spent on what the goals lack aim at the goals whatever the grid's goal toggle says.
  const dungeonShortage = dungeonModes.bounty === 'shortage' || dungeonModes.scrimmage === 'shortage';
  const goalNeeds = useMemo(() => (dungeonShortage ? calcNeeded({ showTarget: true, growthPlans: neededPlans, students }) : EMPTY_INCOME_TOTALS), [dungeonShortage, neededPlans, students]);

  // Build a balance projection for the selected item and any additional search keys.
  const getScheduleTitle = useCallback((item: ScheduleItemV2) => getItemTitle(item, locale, i18n), [locale, i18n]);
  // The outlook's campaign farming of the AP events leave counts as income while the estimate is on, like the estimate;
  // its bounty and scrimmage runs count whenever they are on.
  const outlook = useSupplyOutlook({
    server,
    events: server === 'kr' ? krEvents : jpEvents,
    raidItems: server === 'kr' ? krRaid : jpRaid,
    multifloorItems: server === 'kr' ? krMultifloor : jpMultifloor,
    campaignItems: server === 'kr' ? krCampaign : jpCampaign,
    today: contentToday,
    ticketDay: dailyResetGmt9Date(outlookNow),
    now: outlookNow,
    getTitle: getScheduleTitle,
    campaigns: campaigns?.[server] ?? null,
    icons: iconInfos,
    dungeons: dungeonData,
    goalNeeds,
    owned: displayInventory,
    // With the estimate and the dungeon runs off only the outlook view shows the weeks; nothing else counts them.
    active: outlookActive,
  });
  const farmCounted = outlook.mode !== 'off';
  const farmIncome = useMemo(
    () => (farmCounted || dungeonCounted ? farmingIncome(outlook.rows, (source, row) => outlookSourceName(source, row, dungeonModes, t_planner), farmCounted) : EMPTY_INCOME),
    [farmCounted, dungeonCounted, outlook.rows, dungeonModes, t_planner],
  );
  // Hard clears the counted farming takes leave the optional Hard range.
  const farmedHard = useMemo(() => (farmCounted ? farmedHardRuns(outlook.rows) : {}), [farmCounted, outlook.rows]);

  const projection = useResourceProjection({
    enabled: detailOpen && schedule !== null,
    extraIncome: farmIncome,
    startDate: gameToday,
    autoIncomeToday: contentToday,
    autoIncomeNow: outlookNow,
    days: planDays,
    server,
    krEvents,
    jpEvents,
    krRaid,
    jpRaid,
    krMultifloor,
    jpMultifloor,
    krCampaign,
    jpCampaign,
    krPickup,
    jpPickup,
    campaigns,
    studentsRecord: students,
    studentData: students,
    itemIconInfo: iconInfos,
    growthPlans: neededPlans,
    // Gifts and unsaved edits live outside `materialInventory`; the projection must start from what this page shows.
    materialInventory: displayInventory,
    eventPlans,
    gachaResult,
    purchaseEvents,
    dailySourceAmounts,
    contentEventYields,
    targetGoals: goalsWithPlans,
    stageFarmingPlans,
    pvpAverageRank,
    pvpDailyDefenseWins,
    pvpExtraWeeklyIncome,
    raidGlobalConfig,
    eraidGlobalConfig,
    raidDetailConfigs,
    jfdDefaultDailyCoins,
    jfdPerPeriodCoins,
    multifloorDefaultMaxFloor,
    multifloorMaxFloors,
    expertPermitMode,
    expertPermitWeeklyMax,
    expertPermitDailyAmounts,
    gachaEligmaPercentile,
    gachaEligmaUseMean,
    selectedItemKey: editingKey,
    itemSearchExtraKeys,
    locale,
  });

  const coinShopMonthly = useStaticData(loadCoinShopMonthly, null);
  const multifloorRewards = useStaticData(loadMultifloorRewards, null);
  const isMultifloorKey = editingKey !== null && (MULTIFLOOR_WB_KEYS as readonly string[]).includes(editingKey);
  const multifloorFloorCap = Math.max(97, ...Object.values(multifloorRewards ?? {}).flatMap((floors) => Object.keys(floors).map(Number)));
  const autoBuyShops = editingKey ? findAutoBuyShops(coinShopMonthly, editingKey) : [];
  // What one might still get but has not planned (coin shop goods without a planned purchase, unticked auto-buys, Hard
  // stage elephs beyond the farming plans), shown as a range rather than counted. `until` limits it to the coins, monthly
  // limits and days in by that date (the chart's band); without it, the whole planning period.
  const { extraCoinEvents, expectedIncome } = projection;
  const optionalRangeAt = useMemo(() => {
    if (!coinShopMonthly) return null;
    const horizonEnd = isoAddDays(gameToday, planDays - 1);
    const campaign = campaigns?.[server];
    const planned = purchaseEvents.filter((event) => event.date >= gameToday);
    const eventAmount = (event: (typeof extraCoinEvents)[number]) => event.delta ?? event.band?.p50 ?? event.dist?.getMean?.() ?? 0;
    const plannedKeys = new Set(planned.map((event) => event.gainItemKey));
    return (onlyKey?: string) => {
      const monthly = onlyKey ? Object.fromEntries(Object.entries(coinShopMonthly).flatMap(([coin, items]) => (items[onlyKey] ? [[coin, { [onlyKey]: items[onlyKey] }]] : []))) : coinShopMonthly;
      const relevantCoins = new Set(Object.keys(monthly));
      const coinSpends = planned.filter((event) => event.spendItemKey && relevantCoins.has(event.spendItemKey));
      const coinEvents = extraCoinEvents.filter((event) => relevantCoins.has(event.itemKey));
      const hardCampaign = onlyKey
        ? isElephKey(onlyKey) && campaign && campaigns
          ? Object.fromEntries(
              findAvailableStages({ editingKey: onlyKey, campaigns, server })
                .filter(({ stage }) => stage.Type === 'Hard')
                .map(({ stageId, stage }) => [stageId, stage]),
            )
          : null
        : campaign;
      return (until?: string) => {
        const by = (date: string | undefined) => until === undefined || !date || date <= until;
        const budgets = new Map<string, number>();
        const budget = (coinKey: string) => {
          const cached = budgets.get(coinKey);
          if (cached !== undefined) return cached;
          const available =
            (displayInventory[coinKey] ?? 0) -
            coinSpends.reduce((sum, event) => (event.spendItemKey === coinKey && by(event.date) ? sum + (event.spendAmount ?? 0) : sum), 0) +
            coinEvents.reduce((sum, event) => (event.itemKey === coinKey && by(event.date) ? sum + eventAmount(event) : sum), 0) +
            (expectedIncome[coinKey] ?? []).reduce((sum, income) => (by(income.date) ? sum + income.amount : sum), 0);
          budgets.set(coinKey, available);
          return available;
        };
        // Monthly limits count only through the month the last planned raid (or other coin income) pays out.
        const lastIncome = (coinKey: string) =>
          [
            ...coinEvents.flatMap((event) => (event.itemKey === coinKey && event.date && by(event.date) && eventAmount(event) > 0 ? [event.date] : [])),
            ...(expectedIncome[coinKey] ?? []).flatMap((income) => (income.amount > 0 && by(income.date) ? [income.date] : [])),
          ].reduce((last, date) => (date > last ? date : last), '');
        const months = (coinKey: string) => {
          const last = lastIncome(coinKey);
          return last ? monthsThrough(gameToday, last) : 0;
        };
        const hard = hardCampaign ? hardStageOffers(hardCampaign, stageFarmingPlans, server, gameToday, until ?? horizonEnd, onlyKey ? (key) => key === onlyKey : isElephKey, farmedHard) : [];
        const optional = buildOptionalRange([...coinShopOffers(monthly, autoBuyShopItems ?? {}, months), ...hard], budget);
        // A purchase planned in the purchase panel is counted, so its item leaves the range.
        for (const key of plannedKeys) if (key) delete optional[key];
        return optional;
      };
    };
  }, [coinShopMonthly, extraCoinEvents, expectedIncome, displayInventory, autoBuyShopItems, purchaseEvents, gameToday, planDays, campaigns, server, stageFarmingPlans, farmedHard]);
  const optionalRange = useMemo(() => optionalRangeAt?.()() ?? {}, [optionalRangeAt]);
  // The open item's optional purchases by chart date, drawn as a band over its timeline.
  const optionalPurchase = useMemo(() => {
    const timeline = editingKey ? projection.timelines[editingKey] : undefined;
    if (!editingKey || !timeline || !optionalRangeAt || !optionalRange[editingKey]) return undefined;
    // Coin-only items reuse the previous amount between changes to the coins that can buy them.
    // Hard-stage offers retain the existing chart dates because their free clears accrue over time.
    const shopCoins = new Set(Object.keys(coinShopMonthly ?? {}).filter((key) => coinShopMonthly?.[key]?.[editingKey] !== undefined));
    const trackAllDates = isElephKey(editingKey);
    const includesCoin = (key: string | undefined) => trackAllDates || (key !== undefined && shopCoins.has(key));
    const changeDates = [
      ...new Set([
        ...purchaseEvents.filter((event) => includesCoin(event.spendItemKey)).map((event) => event.date),
        ...extraCoinEvents.filter((event) => includesCoin(event.itemKey)).map((event) => event.date),
        ...Object.entries(expectedIncome).flatMap(([key, incomes]) => (includesCoin(key) ? incomes.map((income) => income.date) : [])),
      ]),
    ]
      .filter((date): date is string => !!date)
      .sort();
    // Name the coins whose shops sell the item; without one, the range comes from Hard stage clears.
    const buyCoins = new Set([...shopCoins, ...COIN_SHOP_DEFS.filter((def) => def.items.some((item) => item.gainItemKey === editingKey)).map((def) => def.coinKey)]);
    const coinNames = [...buyCoins].map((key) => getItemName(key, iconInfos, locale)).join(', ');
    const stepLabel = coinNames ? { labelKey: 'planner:materialTable.optionalBuyStep', labelParams: { item: coinNames } } : { labelKey: 'planner:materialTable.optionalBuyStepHard' };
    const itemRangeAt = optionalRangeAt(editingKey);
    const byChange = new Map<number, number>();
    const byDate: Record<string, number> = {};
    // Each change of the range is also a chart event, so it reaches the event list like every other source.
    const steps: Record<string, TimelineAnnotation[]> = {};
    let previous = 0;
    for (const point of timeline) {
      // Number of change dates on or before the point: the stretch it falls in.
      let lo = 0;
      let hi = changeDates.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (changeDates[mid] <= point.date) lo = mid + 1;
        else hi = mid;
      }
      let value = byChange.get(lo);
      if (value === undefined) byChange.set(lo, (value = itemRangeAt(point.date)[editingKey] ?? 0));
      byDate[point.date] = value;
      // Only growth of the reachable amount; it may or may not be bought, so it shows as a 0..N range.
      if (Math.round(value - previous) > 0) steps[point.date] = [{ label: 'optional-buy', ...stepLabel, delta: 0, range: [0, value - previous], source: 'shop' }];
      previous = value;
    }
    return { byDate, steps };
  }, [editingKey, projection.timelines, extraCoinEvents, expectedIncome, purchaseEvents, optionalRangeAt, optionalRange, coinShopMonthly, iconInfos, locale]);
  // The open item's chart annotations plus its optional-purchase steps.
  const timelineProjection = useMemo(() => {
    if (!editingKey || !optionalPurchase) return projection;
    const perDate: Record<string, TimelineAnnotation[]> = { ...projection.annotations[editingKey] };
    for (const [date, list] of Object.entries(optionalPurchase.steps)) perDate[date] = [...(perDate[date] ?? []), ...list];
    return { ...projection, annotations: { ...projection.annotations, [editingKey]: perDate } };
  }, [projection, editingKey, optionalPurchase]);
  const isModeledKey = editingKey != null && (projection.trackingItems.some((it) => it.key === editingKey) || !!projection.timelines[editingKey]);

  // The sheet always compares with the goals (its shortage and obtainable columns), whatever the grid's toggle says.
  // The sheet compares with the goals and the outlook picks out what the goals lack, so both need them without the toggle.
  const targetActive = showTarget || view === 'table' || view === 'outlook';
  const needed = useMemo(() => calcNeeded({ showTarget: targetActive, growthPlans: neededPlans, students }), [targetActive, neededPlans, students]);

  // "Include expected income": owned + every expected future income is what gets compared against `needed`.
  // The real owned count stays in `displayInventory` (owned mode, edit sheet, carry-up).
  // The sheet shows income in its own columns, so its shortage stays against what is owned.
  const eventData: EventData | null = useMemo(() => {
    if (!iconInfos) return null;
    return {
      season: { Name: '', EventContentOpenTime: '', EventContentCloseTime: '', ExtensionTime: '', EventContentTypeStr: [] },
      icons: iconInfos,
    };
  }, [iconInfos]);
  // Every expected income summed, with lottery boxes (e.g. the universal blueprint box an event plan saves as its own
  // item) opened into their expected contents, so the goal comparison counts what the boxes give.
  const openedIncomeTotals = useCallback(() => {
    const totals = sumIncomeByKey(projection.expectedIncome);
    return eventData ? openLotteryBoxes(totals, eventData) : totals;
  }, [projection.expectedIncome, eventData]);
  const incomeTotals = useMemo(
    () => (showTarget && includeIncome && (view === 'grid' || view === 'matrix') ? openedIncomeTotals() : EMPTY_INCOME_TOTALS),
    [showTarget, includeIncome, view, openedIncomeTotals],
  );
  const comparisonInventory = useMemo(() => addToInventory(displayInventory, incomeTotals), [displayInventory, incomeTotals]);

  // Fungible-pool accounting shared by the goal-comparison summary row, the individual item
  // grid's deficit/diff numbers + status dot, and the "show 1 or more" pool-visibility filter.
  // Computed once here so all three always agree with each other.
  const fungiblePoolData = useMemo(
    () => calcFungiblePoolData({ showTarget: targetActive, displayInventory: comparisonInventory, needed, growthPlans: neededPlans, students }),
    [targetActive, comparisonInventory, needed, neededPlans, students],
  );
  const { fungibleDeficitByKey, fungibleDiffByKey, poolVisibleKeys, goalSummaryPools, blueprintSpentByKey } = fungiblePoolData;

  // Goals without a date never enter the timeline, so the graph draws them as a level to reach. A student's Eleph and
  // Eligma: the student goals without a deadline (Eligma as if every missing Eleph were bought with it). Any other item:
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

  // Applies every active filter except `exclude`, so each filter's option list only hides
  // zero-match values under the *other* filters, not its own selection.
  const filterState: EntryFilterState = {
    selectedTypes,
    selectedSchools,
    selectedRoles,
    selectedSquads,
    selectedShopCategories,
    selectedTags,
    selectedRarities,
    onlyNonZero,
    displayMode,
    searchQuery,
    matcher,
    poolVisibleKeys,
  };

  const filterDeps = [
    entries,
    selectedTypes,
    selectedSchools,
    selectedRoles,
    selectedSquads,
    selectedShopCategories,
    selectedTags,
    selectedRarities,
    onlyNonZero,
    displayMode,
    searchQuery,
    matcher,
    poolVisibleKeys,
  ] as const;

  const schoolOptions = useMemo(() => buildSchoolOptions(entries, filterState, t_club), filterDeps);

  // Only show ShopCategory/Tag/rarity values that actually appear under the other active
  // filters — no fixed option list exists to fall back to.
  const shopCategoryOptions = useMemo(() => buildShopCategoryOptions(entries, filterState), filterDeps);

  const tagOptions = useMemo(() => buildTagOptions(entries, filterState), filterDeps);

  // Rarity is 0-based here (item/equipment rarity tier, distinct from the 1-5 student star scale).
  const rarityOptions = useMemo(() => buildRarityOptions(entries, filterState), filterDeps);
  const facets = useMemo(() => summarizeFacets(entries, filterState), filterDeps);
  // The outlook lists income, so the owned-only toggle does not apply; items outside the entries always show.
  const outlookKeys = useMemo(() => (view === 'outlook' ? new Set(applyEntryFilters(entries, null, { ...filterState, onlyNonZero: false }).map((e) => e.key)) : null), [...filterDeps, view]);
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
  // Universal blueprints have no goal of their own: what the gear goals take of them counts as needed.
  const neededKeys = useMemo(
    () => new Set(entries.filter((e) => e.needed > 0 || (blueprintSpentByKey[e.key] ?? 0) > 0 || (fungibleDeficitByKey[e.key] ?? 0) > 0).map((e) => e.key)),
    [entries, blueprintSpentByKey, fungibleDeficitByKey],
  );
  const [showAllConfirm, setShowAllConfirm] = useState(false);
  const requestShowAll = useCallback(() => setShowAllConfirm(true), []);
  // With no goals nothing is needed, so the choice would only empty the page.
  const neededOnlyApplicable = neededKeys.size > 0 && (view === 'outlook' || (!groupByStudent && (view === 'table' || (view === 'grid' && showTarget))));
  const neededFilter = neededOnly && neededOnlyApplicable;
  const isOutlookKeyVisible = useCallback((key: string) => !outlookKeys || !entryKeys.has(key) || outlookKeys.has(key), [outlookKeys, entryKeys]);
  // Items outside the entries always show, as above.
  const isOutlookKeyNeeded = useMemo(() => (neededFilter ? (key: string) => !entryKeys.has(key) || neededKeys.has(key) : null), [neededFilter, entryKeys, neededKeys]);

  const filteredEntries = useMemo(() => listFilteredEntries(entries, filterState, sortBy, fungibleDeficitByKey), [...filterDeps, sortBy, fungibleDeficitByKey]);
  const shownEntries = useMemo(() => (neededFilter ? filteredEntries.filter((e) => neededKeys.has(e.key)) : filteredEntries), [neededFilter, filteredEntries, neededKeys]);
  const hiddenEntries = useMemo(() => ({ count: filteredEntries.length - shownEntries.length, onShowAll: requestShowAll }), [filteredEntries, shownEntries, requestShowAll]);

  const gridKey = [
    sortBy,
    displayMode,
    onlyNonZero,
    searchQuery,
    [...selectedTypes].sort().join(','),
    [...selectedSchools].sort().join(','),
    [...selectedRoles].sort().join(','),
    [...selectedSquads].sort().join(','),
    [...selectedShopCategories].sort().join(','),
    [...selectedTags].sort().join(','),
    [...selectedRarities].sort().join(','),
  ].join('|');

  // Same filtered list, split into one section per student — only meaningful with target data,
  // and scoped to the plans checked so it matches the aggregate `needed` above.
  const studentGroups = useMemo(() => {
    if (!targetActive || !groupByStudent) return [];
    const selectedPlans = neededPlans.filter((p) => p.isSelected);
    return buildStudentResourceGroups(selectedPlans, students, filteredEntries, comparisonInventory);
  }, [targetActive, groupByStudent, neededPlans, students, filteredEntries, comparisonInventory]);

  interface MatrixConfig {
    rows: MatrixAxisEntry[];
    cols: MatrixAxisEntry[];
    getItemKey: (rowKey: string, colKey: string) => string | null;
  }

  const getMatrixConfig = (itemType: ItemType): MatrixConfig | null => {
    if (itemType === 'Equipment') {
      const tiers = Array.from({ length: 10 }, (_, i) => i + 1);
      return {
        rows: EQUIP_CATEGORIES.map((cat) => ({ key: cat, label: EQUIP_LABELS[cat] })),
        cols: tiers.map((tier) => ({ key: String(tier), label: `T${tier}` })),
        getItemKey: (rowKey, colKey) => {
          const ids = equipmentId[rowKey as keyof typeof equipmentId];
          const id = ids?.[Number(colKey) - 1];
          return id ? `Equipment_${id}` : null;
        },
      };
    }
    if (itemType === 'TacticalBD' || itemType === 'TechNote') {
      const base = itemType === 'TacticalBD' ? 3000 : 4000;
      return {
        rows: BD_NOTE_SCHOOLS.map(({ school, index }) => ({ key: String(index), label: t_club(school) })),
        cols: BD_NOTE_GRADES.map((grade) => ({ key: String(grade), label: BD_NOTE_GRADE_LABEL[grade] })),
        getItemKey: (rowKey, colKey) => getBdNoteItemKey(base, Number(rowKey), Number(colKey) as BdNoteGrade),
      };
    }
    if (itemType === 'Opart') {
      const opartEntries = entries.filter((e) => e.itemType === 'Opart');
      const entryByKey = new Map(opartEntries.map((e) => [e.key, e]));
      const bases = listOpartSeriesBases(opartEntries.map((e) => Number(e.id)));
      return {
        // Label each series by its top-tier item name (falls back to the lowest tier).
        rows: bases.map((base) => ({ key: String(base), label: (entryByKey.get(getOpartItemKey(base, 3)) ?? entryByKey.get(getOpartItemKey(base, 0)))?.name ?? String(base) })),
        cols: OPART_TIERS.map((tier) => ({ key: String(tier), label: `T${tier + 1}` })),
        getItemKey: (rowKey, colKey) => {
          const key = getOpartItemKey(Number(rowKey), Number(colKey) as OpartTier);
          return entryByKey.has(key) ? key : null;
        },
      };
    }
    return null;
  };

  const renderMatrix = (itemType: ItemType) => {
    if (!eventData) return null;
    const config = getMatrixConfig(itemType);
    if (!config) return null;
    return (
      <ResourceMatrix
        rows={config.rows}
        cols={config.cols}
        getItemKey={config.getItemKey}
        inventory={displayInventory}
        needed={needed}
        incoming={incomeTotals}
        deficitByKey={fungibleDeficitByKey}
        diffByKey={fungibleDiffByKey}
        eventData={eventData}
        iconData={iconData}
        locale={locale}
        showTarget={showTarget}
        displayMode={displayMode}
        activeKey={editingKey}
        onEditItem={setEditingKey}
      />
    );
  };

  // The list currently being browsed — Tab / prev-next buttons cycle through this, whichever view
  // is active (matrix cells in row-major order, or the flat sorted/filtered grid).
  const navigableKeys = useMemo(
    () => buildNavigableKeys({ groupByStudent, studentGroups, showMatrix: view === 'matrix', singleMatrixType, filteredEntries: shownEntries, getMatrixConfig }),
    [groupByStudent, studentGroups, view, singleMatrixType, shownEntries, entries, t_club],
  );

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
  // Reserve the sheet width and a gap, minus the margin outside the centered page.
  const sheetClearance = editingKey ? (sheetWide ? 'sm:pr-[max(0px,calc(27rem-max(0px,(100vw-80rem)/2)))]' : 'sm:pr-[max(0px,calc(21rem-max(0px,(100vw-80rem)/2)))]') : undefined;

  const raidConfigItems = useMemo(() => selectRaidConfigItems(raidSchedule, gameToday), [raidSchedule, gameToday]);

  const jfdConfigItems = useMemo(() => selectJfdConfigItems(raidSchedule, gameToday), [raidSchedule, gameToday]);

  const contentItems = useMemo(() => buildContentItems(allScheduleItems, gameToday, locale, i18n), [allScheduleItems, gameToday, locale, i18n]);

  const firstPickupByStudent = useMemo(() => buildFirstPickupByStudent({ server, krPickup, jpPickup }), [server, krPickup, jpPickup]);

  const outlookIconSrc = useCallback(
    (itemKey: string) => {
      const i = itemKey.lastIndexOf('_');
      const src = i < 0 ? undefined : (iconData as Record<string, Record<string, string> | undefined>)[itemKey.slice(0, i)]?.[itemKey.slice(i + 1)];
      if (!src) return null;
      return src.startsWith('blob:') ? src : `data:image/webp;base64,${src}`;
    },
    [iconData],
  );
  const renderItemIcon = useCallback(
    (itemKey: string, size: number, amount: number | string) => {
      if (!iconData || !eventData) return null;
      const i = itemKey.lastIndexOf('_');
      if (i < 0) return null;
      // Amounts here are expected counts, so below 1 they read as decimals, not as a chance.
      return <ItemIcon type={itemKey.slice(0, i)} itemId={itemKey.slice(i + 1)} amount={amount} size={size} eventData={eventData} iconData={iconData} forceDecimal />;
    },
    [iconData, eventData],
  );

  // The sheet lists the items with a goal (or a pooled shortage), or every filtered item, as the user picks.
  const sheetSections = useMemo((): SheetSection[] => {
    if (view !== 'table') return [];
    const selectedPlans = neededPlans.filter((plan) => plan.isSelected);
    // Shortages again with all expected income owned, so gear the incoming universal blueprints (or other pool tiers)
    // make up reads as covered by income.
    const withIncome = addToInventory(displayInventory, openedIncomeTotals());
    const incomeDeficitByKey = calcFungiblePoolData({ showTarget: true, displayInventory: withIncome, needed, growthPlans: neededPlans, students }).fungibleDeficitByKey;
    if (groupByStudent) {
      // Every selected student's needs together, pool-corrected as the type view counts them.
      const combinedDeficitByKey: Record<string, number> = {};
      for (const key of new Set([...Object.keys(needed), ...Object.keys(fungibleDeficitByKey)])) {
        const deficit = key in fungibleDeficitByKey ? fungibleDeficitByKey[key] : Math.max((needed[key] ?? 0) - (displayInventory[key] ?? 0), 0);
        if (deficit > 0) combinedDeficitByKey[key] = deficit;
      }
      const combined = { deficitByKey: combinedDeficitByKey, incomeDeficitByKey };
      const incomeDeficits = new Map(buildStudentResourceGroups(selectedPlans, students, filteredEntries, withIncome).map((group) => [group.studentId, group.fungibleDeficitByKey]));
      return studentGroups.map((group) => ({
        key: String(group.studentId),
        title: (
          <>
            <SheetIcon sheet="student" id={group.studentId} alt={group.name} className="h-7 w-7 shrink-0 rounded" />
            {group.name}
          </>
        ),
        entries: group.entries,
        deficitByKey: group.fungibleDeficitByKey,
        incomeDeficitByKey: incomeDeficits.get(group.studentId),
        combined,
        // This student's unique weapon XP demand against the shared materials.
        uw: group.uwDemand
          ? {
              inventory: displayInventory,
              demand: buildUwDemandFromPlans(
                selectedPlans.filter((plan) => plan.studentId === group.studentId),
                students,
              ),
            }
          : undefined,
      }));
    }
    // Universal blueprints have no goal of their own: what the gear goals take of them stands in as their target.
    const entriesShown = shownEntries.map((entry) => (blueprintSpentByKey[entry.key] ? { ...entry, needed: blueprintSpentByKey[entry.key] } : entry));
    const uw = { inventory: displayInventory, demand: buildUwDemandFromPlans(selectedPlans, students) };
    const hidden = shownEntries.length < filteredEntries.length ? { entries: filteredEntries.filter((entry) => !neededKeys.has(entry.key)), onShowAll: requestShowAll } : undefined;
    return [{ key: 'all', entries: entriesShown, deficitByKey: fungibleDeficitByKey, incomeDeficitByKey, uw, hidden }];
  }, [
    view,
    groupByStudent,
    shownEntries,
    neededKeys,
    requestShowAll,
    needed,
    studentGroups,
    students,
    filteredEntries,
    fungibleDeficitByKey,
    blueprintSpentByKey,
    displayInventory,
    neededPlans,
    openedIncomeTotals,
  ]);

  const autoIncomeItemName = useCallback((itemKey: string) => (eventData ? getItemName(itemKey, eventData.icons, locale) : itemKey), [eventData, locale]);

  const { allCalendarSources } = useCalendarSources({
    trackingItems: projection.trackingItems,
    purchaseEvents,
    stageFarmingPlans,
    campaigns,
    server,
    selectedItemKey: editingKey,
    itemIconInfo: iconInfos,
    locale,
    setStageFarmingRunsRange,
    removeStageFarmingPlan,
    setSelectedPurchaseDate,
  });

  const handleSelectItem = useCallback(
    (key: string) => {
      setEditingKey(key);
      if (key in COIN_SHOP_BY_COIN_KEY) {
        setSelectedCalendarKey(`coin_panel_${key}`);
        return;
      }
      const first = allCalendarSources.find((s) => s.itemKey === key);
      if (first) setSelectedCalendarKey(first.key);
    },
    [allCalendarSources],
  );

  const handleCalendarSourceChange = useCallback(
    (key: string) => {
      setSelectedCalendarKey(key);
      const src = allCalendarSources.find((s) => s.key === key);
      if (src?.itemKey) setEditingKey(src.itemKey);
    },
    [allCalendarSources],
  );

  const handleSelectSearchResult = useCallback(
    (key: string) => {
      setItemSearchExtraKeys((prev) => new Set([...prev, key]));
      handleSelectItem(key);
    },
    [handleSelectItem],
  );

  const panelEntryList = useMemo(
    () =>
      buildPanelEntryList({
        server,
        editingKey,
        studentsById,
        growthPlans,
        firstPickupByStudent,
        iconInfos,
        locale,
        targetGoals: goalsWithPlans,
        materialInventory,
        trackingItems: projection.trackingItems,
      }),
    [server, editingKey, studentsById, growthPlans, firstPickupByStudent, iconInfos, locale, goalsWithPlans, materialInventory, projection.trackingItems],
  );

  const availableStages = useMemo(() => findAvailableStages({ editingKey, campaigns, server }), [editingKey, campaigns, server]);

  const inlinePanelFilterTypes = useMemo(() => buildInlinePanelFilterTypes({ availableStages, panelEntryList, iconInfos, t_planner }), [availableStages, panelEntryList, iconInfos, t_planner]);

  const filteredPanelEntries = useMemo(() => filterPanelEntries(panelEntryList, inlinePanelHiddenTypes, iconInfos), [panelEntryList, inlinePanelHiddenTypes, iconInfos]);

  const scheduleBarItems = useMemo(
    () => buildScheduleBarItems({ server, krEvents, jpEvents, raidSchedule, mfSchedule, krCampaign, jpCampaign, startDate: gameToday, getScheduleTitle }),
    [server, krEvents, jpEvents, raidSchedule, mfSchedule, krCampaign, jpCampaign, gameToday, getScheduleTitle],
  );

  const filteredScheduleBarItems = useMemo(() => filterScheduleBarItems(scheduleBarItems, scheduleFilters), [scheduleBarItems, scheduleFilters]);

  const scheduleSectionProps = {
    startDate: gameToday,
    allCalendarSources,
    selectedCalendarKey,
    onCalendarSourceChange: handleCalendarSourceChange,
    filteredScheduleBarItems,
    renderItemIcon,
    selectedRangeMin,
    selectedRangeMax,
    setSelectedRangeMin,
    setSelectedRangeMax,
    scheduleFilters,
    onScheduleFilterChange: (key: keyof typeof scheduleFilters, value: boolean) => setScheduleFilters((prev) => ({ ...prev, [key]: value })),
    selectedItemKey: editingKey,
    availableStages,
    panelEntryList,
    filteredPanelEntries,
    inlinePanelFilterTypes,
    inlinePanelHiddenTypes,
    onTogglePanelType: (id: string) =>
      setInlinePanelHiddenTypes((prev) => {
        const next = new Set(prev);
        if (prev.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    showPurchasePanel,
    onClosePurchasePanel: () => setShowPurchasePanel(false),
    selectedPurchaseDate,
    campaigns,
    server,
    stageFarmingPlans,
    iconInfoData: iconInfos,
  };

  useEffect(() => {
    setInlinePanelHiddenTypes(new Set());
  }, [editingKey]);
  useEffect(() => {
    setShowPurchasePanel(true);
  }, [selectedRangeMin, selectedRangeMax]);

  const canExpandIncome = availableStages.length > 0 || panelEntryList.length > 0;

  const openExpanded = () => {
    if (!editingKey) setEditingKey('Item_23');
    setExpandedOpen(true);
  };

  return (
    <div className="p-2 sm:p-4">
      {returnTo && (
        <Link to={returnTo} className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 mb-2">
          <FaChevronLeft size={10} /> {t_planner('itemScanner.backButton')}
        </Link>
      )}
      <PageHeader title={t_planner('inventory.title')} badge="BETA" description={t_planner('inventory.description')} />

      <div className="flex items-center gap-2 flex-wrap mb-3">
        <div className="flex rounded border border-neutral-200 dark:border-neutral-700 overflow-hidden">
          {(['kr', 'jp'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setServer(s)}
              className={`px-3 py-1 text-xs font-semibold transition-colors ${
                server === s ? 'bg-blue-600 text-white dark:bg-blue-500' : 'bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800'
              }`}
            >
              {s.toUpperCase()}
            </button>
          ))}
        </div>
        <select
          value={planDays}
          onChange={(e) => updatePreferences({ planDays: Number(e.target.value) })}
          className="px-2 py-1 text-sm ios-compact-12 rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-blue-400"
        >
          {INVENTORY_HORIZONS.map((days) => (
            <option key={days} value={days}>
              {horizonLabels[days]}
            </option>
          ))}
        </select>
        <button
          onClick={openExpanded}
          className="px-2.5 py-1.5 text-xs font-semibold rounded border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-300 transition-colors"
        >
          {t_resources('tabs.income')}
        </button>
        <button
          onClick={() => setShowStudentGoals(true)}
          className="px-2.5 py-1.5 text-xs font-semibold rounded border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-300 transition-colors"
        >
          {t_resources('tabs.students')}
        </button>
        <IncomeSettingsButton onOpen={() => setShowIncomeSettings(true)} />
      </div>

      {!preferencesReady || loading || !eventData ? (
        <p className="text-sm text-neutral-400 dark:text-neutral-500 py-10 text-center">{t_ui('loading')}</p>
      ) : (
        <>
          <InventoryFilterBar
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            selectedTypes={selectedTypes}
            onChangeTypes={handleChangeTypes}
            scannerLink={itemScannerLink}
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
            onOpenAutoIncome={() => setShowAutoIncome(true)}
            growthPlans={growthPlans}
            students={students}
            onTogglePlan={togglePlanSelection}
            onSelectAllPlans={selectAllPlans}
            matrixAvailable={singleMatrixType !== undefined}
            view={view === 'matrix' && singleMatrixType === undefined ? 'grid' : view}
            onChangeView={handleChangeView}
            groupByStudent={groupByStudent}
            onChangeGroupByStudent={(groupByStudent) => updatePreferences({ groupByStudent })}
            neededOnly={neededOnly}
            neededOnlyDisabled={!neededOnlyApplicable}
            onChangeNeededOnly={(neededOnly) => updatePreferences({ neededOnly })}
            schoolOptions={schoolOptions}
            selectedSchools={selectedSchools}
            onChangeSchools={(values) => setFilter('schools', [...values])}
            selectedRoles={selectedRoles}
            onChangeRoles={(values) => setFilter('roles', [...values])}
            selectedSquads={selectedSquads}
            onChangeSquads={(values) => setFilter('squads', [...values])}
            shopCategoryOptions={shopCategoryOptions}
            selectedShopCategories={selectedShopCategories}
            onChangeShopCategories={(values) => setFilter('shopCategories', [...values])}
            tagOptions={tagOptions}
            selectedTags={selectedTags}
            onChangeTags={(values) => setFilter('tags', [...values])}
            rarityOptions={rarityOptions}
            selectedRarities={selectedRarities}
            onChangeRarities={(values) => setFilter('rarities', [...values])}
            facets={facets}
            renderItemIcon={renderItemIcon}
          />

          {view !== 'outlook' && <GoalSummaryRow pools={goalSummaryPools} iconData={iconData} />}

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
                onOpenSettings={() => setShowIncomeSettings(true)}
                onOpenEvent={(id) => {
                  setAutoIncomeFocus(id);
                  setShowAutoIncome(true);
                }}
              />
            </div>
          ) : view === 'table' ? (
            <div className={sheetClearance}>
              <ResourceSheetTable
                sections={sheetSections}
                groupByType={!groupByStudent}
                showTarget={targetActive}
                incomeByKey={projection.expectedIncome}
                inventory={displayInventory}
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
                      iconData={iconData}
                      locale={locale}
                      showTarget={showTarget}
                      displayMode={displayMode}
                      activeKey={editingKey}
                      onEditItem={setEditingKey}
                      fungibleDeficitByKey={group.fungibleDeficitByKey}
                      fungibleDiffByKey={group.fungibleDiffByKey}
                      fungibleOwnedByKey={carryUp ? fungibleOwnedByKey : undefined}
                      alignStart
                    />
                  </div>
                ),
              }))}
            />
          ) : view === 'matrix' && singleMatrixType !== undefined ? (
            <>
              {renderMatrix(singleMatrixType)}
              {singleMatrixType === 'Equipment' && (
                // Show non-blueprint materials separately because they have no slot/tier coordinates.
                <div className="border-t border-neutral-200 dark:border-neutral-700 pt-3 mt-3">
                  <ResourceGrid
                    entries={filteredEntries.filter((e) => NON_BLUEPRINT_EQUIPMENT_KEYS.has(e.key))}
                    eventData={eventData}
                    iconData={iconData}
                    locale={locale}
                    showTarget={showTarget}
                    displayMode={displayMode}
                    activeKey={editingKey}
                    onEditItem={setEditingKey}
                    fungibleDeficitByKey={fungibleDeficitByKey}
                    fungibleDiffByKey={fungibleDiffByKey}
                    fungibleOwnedByKey={carryUp ? fungibleOwnedByKey : undefined}
                  />
                </div>
              )}
            </>
          ) : (
            <ResourceGrid
              key={gridKey}
              entries={shownEntries}
              hidden={hiddenEntries}
              eventData={eventData}
              iconData={iconData}
              locale={locale}
              showTarget={showTarget}
              displayMode={displayMode}
              activeKey={editingKey}
              onEditItem={setEditingKey}
              fungibleDeficitByKey={fungibleDeficitByKey}
              fungibleDiffByKey={fungibleDiffByKey}
              fungibleOwnedByKey={carryUp ? fungibleOwnedByKey : undefined}
            />
          )}

          {editingKey &&
            (() => {
              const parts = splitItemKey(editingKey);
              if (!parts) return null;
              const [category, id] = parts;
              return (
                <QuantityEditSheet
                  itemKey={editingKey}
                  label={getItemName(editingKey, eventData.icons, locale)}
                  description={getItemDescription(editingKey, eventData.icons, locale) ?? undefined}
                  helperText={showTarget && (needed[editingKey] ?? 0) > 0 ? t_planner('affectionTab.item.need', { counts: (needed[editingKey] ?? 0).toLocaleString() }) : undefined}
                  icon={<ItemIcon type={category} itemId={id} amount={''} size={iconSize} eventData={eventData} iconData={iconData} />}
                  value={displayInventory[editingKey] ?? 0}
                  onChange={(v) => scheduleInventoryCommit(editingKey, v)}
                  onClose={() => {
                    flushAllPendingInventoryCommits();
                    setEditingKey(null);
                    setExpandedOpen(false);
                  }}
                  onPrev={
                    navigableKeys.length > 1
                      ? () => {
                          flushAllPendingInventoryCommits();
                          navigate(-1);
                        }
                      : undefined
                  }
                  onNext={() => {
                    flushAllPendingInventoryCommits();
                    navigate(1);
                  }}
                  perStudentNeeds={editingPerStudentNeeds}
                  growthPlanLink={(uuid) => localeLink(locale, '/planner/students') + '?' + new URLSearchParams({ plan: uuid, fromItem: editingKey }).toString()}
                  onOpenGrowthPlan={flushAllPendingInventoryCommits}
                  onTogglePlan={togglePlanSelection}
                  allUsers={editingAllUsers}
                  giftStudents={editingGiftStudents}
                  projectionSection={
                    sheetWide ? (
                      // The timeline panel brings its own bottom spacing; the short blocks above it do not.
                      <div className={isModeledKey && iconInfos ? undefined : 'pb-3'}>
                        {itemSources.rows.length > 0 && (
                          <div className="px-4 pt-3">
                            <ItemDropList rows={itemSources.rows} pending={itemSources.pending} getTitle={getScheduleTitle} />
                          </div>
                        )}
                        {isMultifloorKey && (
                          <div className="px-4 pt-3">
                            <MultifloorFloorInput value={multifloorDefaultMaxFloor} max={multifloorFloorCap} onChange={(floor) => updatePlanStore({ multifloorDefaultMaxFloor: floor })} />
                          </div>
                        )}
                        {editingKey && autoBuyShops.length > 0 && (
                          <div className="px-4 pt-3">
                            <ShopAutoBuyToggle
                              checked={!!autoBuyShopItems?.[editingKey]}
                              onChange={(checked) => updatePlanStore({ autoBuyShopItems: { ...autoBuyShopItems, [editingKey]: checked } })}
                            />
                          </div>
                        )}
                        {isModeledKey && iconInfos && (
                          <>
                            <div className="px-4 pt-3">
                              <IncomeSettingsButton onOpen={() => setShowIncomeSettings(true)} />
                            </div>
                            <ResourceTimelinePanel
                              projection={timelineProjection}
                              selectedKey={editingKey}
                              gachaEligmaPercentile={gachaEligmaPercentile}
                              gachaEligmaUseMean={gachaEligmaUseMean}
                              onSetPercentile={setGachaEligmaPercentile}
                              onSetUseMean={setGachaEligmaUseMean}
                              iconInfos={iconInfos}
                              iconData={iconData}
                              locale={locale}
                              optionalByDate={optionalPurchase?.byDate}
                              goalLine={undatedGoalLine}
                            />
                          </>
                        )}
                      </div>
                    ) : undefined
                  }
                  expandedLabel={t_resources('tabs.income')}
                  expanded={expandedOpen}
                  onExpandChange={setExpandedOpen}
                  expandedContent={
                    canExpandIncome ? (
                      <div className="space-y-4 py-4">
                        {iconInfos && (
                          <div className="px-4">
                            <TrackedItemsBar
                              trackingItems={projection.trackingItems}
                              selectedItemKey={editingKey}
                              iconInfos={iconInfos}
                              studentsRecord={studentsById}
                              locale={locale}
                              onSelectSearchResult={handleSelectSearchResult}
                              onSelectItem={handleSelectItem}
                              renderItemIcon={renderItemIcon}
                            />
                          </div>
                        )}
                        <div className="px-4">
                          <ItemIncomeSection
                            selectedItemKey={editingKey}
                            pvp={{ pvpAverageRank, pvpDailyDefenseWins, pvpExtraWeeklyIncome, onUpdate: (p) => updatePlanStore(p) }}
                            jfd={{ jfdDefaultDailyCoins, jfdPerPeriodCoins, jfdConfigItems, onUpdate: (p) => updatePlanStore(p) }}
                            raid={{
                              isRaid: editingKey === 'Item_7' || editingKey === 'Item_9',
                              raidGlobalConfig,
                              eraidGlobalConfig,
                              raidDetailConfigs,
                              raidConfigItems,
                              setRaidDetailConfig,
                              onUpdate: (p) => updatePlanStore(p),
                            }}
                            expertPermit={{ expertPermitMode, expertPermitWeeklyMax, onUpdate: (p) => updatePlanStore(p) }}
                            wb={{ multifloorDefaultMaxFloor, multifloorMaxFloors, mfSchedule, rewards: multifloorRewards, server, onUpdate: (p) => updatePlanStore(p) }}
                          />
                        </div>
                        <ScheduleSection {...scheduleSectionProps} />
                      </div>
                    ) : undefined
                  }
                />
              );
            })()}

          {showIncomeSettings && (
            <IncomeSettingsDialog
              floorCap={multifloorFloorCap}
              onOpenEventBatch={() => {
                setShowIncomeSettings(false);
                setAutoIncomeFocus(null);
                setShowAutoIncome(true);
              }}
              onOpenAutoSettings={() => {
                setShowIncomeSettings(false);
                setShowAutoIncome(true);
              }}
              onClose={() => setShowIncomeSettings(false)}
            />
          )}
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
            <div className="fixed inset-0 z-[210] bg-black/30 flex items-center justify-center p-0 sm:p-4" onClick={() => setShowStudentGoals(false)}>
              <div
                className="relative w-full sm:max-w-5xl h-[95dvh] sm:h-[85dvh] bg-white dark:bg-neutral-900 border-t sm:border border-neutral-200 dark:border-neutral-700 rounded-t-xl sm:rounded-lg flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 p-4 pb-3 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
                  <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">{t_resources('tabs.students')}</h2>
                  <button
                    type="button"
                    onClick={() => setShowStudentGoals(false)}
                    className="flex size-11 shrink-0 items-center justify-center rounded text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    aria-label={t_ui('close')}
                  >
                    <FaTimes size={18} />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4">
                  <div className="border-b border-neutral-200 dark:border-neutral-700 pb-4 mb-4">
                    <GoalStatusSummary
                      statuses={projection.studentGoalStatuses}
                      tacticalCoinStatus={projection.tacticalCoinStatus}
                      studentsRecord={studentsById}
                      onSelectResource={(key) => {
                        setEditingKey(key);
                        setShowStudentGoals(false);
                      }}
                    />
                  </div>
                  <StudentGoalsTab
                    selectedItemKey={editingKey}
                    activePlans={projection.activePlans}
                    allGrowthPlans={growthPlans}
                    studentsRecord={studentsById}
                    targetGoals={targetGoals}
                    planGoals={goalsWithPlans}
                    contentItems={contentItems}
                    gachaStudentStats={gachaResult?.studentStats}
                    onSelectItem={(key) => {
                      setEditingKey(key);
                      setShowStudentGoals(false);
                    }}
                    onAddGoal={addTargetGoal}
                    onUpdateGoal={updateTargetGoal}
                    onRemoveGoal={removeTargetGoal}
                    onClearStudent={() => {
                      setEditingKey(null);
                      setSelectedCalendarKey('');
                      setSelectedPurchaseDate(null);
                    }}
                  />
                </div>
              </div>
            </div>
          )}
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
