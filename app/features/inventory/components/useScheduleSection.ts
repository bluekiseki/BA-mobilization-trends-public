import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { COIN_SHOP_BY_COIN_KEY } from '~/data/elephSources';
import { buildInlinePanelFilterTypes, buildScheduleBarItems, filterPanelEntries, filterScheduleBarItems } from '~/features/inventory/logic/panelView';
import type { ProjectionSchedule } from '~/features/inventory/logic/inventoryPageLogic';
import { buildFirstPickupByStudent, buildPanelEntryList, findAvailableStages } from '~/features/inventory/logic/purchasePanel';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { CampaignData, IconInfos, Student } from '~/types/plannerData';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import type { Locale } from '~/utils/i18n/config';
import type { PlanTargetGoal } from '~/utils/raidPlanGoals';
import { useCalendarSources } from './useCalendarSources';
import type { TrackingItem } from './useResourceProjection';

interface UseScheduleSectionOptions {
  editingKey: string | null;
  setEditingKey: (key: string) => void;
  schedule: ProjectionSchedule;
  raidSchedule: ScheduleItemV2[];
  mfSchedule: ScheduleItemV2[];
  startDate: string;
  trackingItems: TrackingItem[];
  campaigns: { jp: CampaignData; kr: CampaignData } | null;
  studentsById: Record<number, Student>;
  targetGoals: Record<number, PlanTargetGoal[]>;
  iconInfos: IconInfos | null;
  locale: Locale;
  getScheduleTitle: (item: ScheduleItemV2) => string;
  renderItemIcon: (itemKey: string, size: number, amount: number | string) => ReactNode;
}

/** State and data of the income calendar and purchase panel. The page keeps it, so a selected range survives closing the overlay. */
export function useScheduleSection({
  editingKey,
  setEditingKey,
  schedule,
  raidSchedule,
  mfSchedule,
  startDate,
  trackingItems,
  campaigns,
  studentsById,
  targetGoals,
  iconInfos,
  locale,
  getScheduleTitle,
  renderItemIcon,
}: UseScheduleSectionOptions) {
  const { t: t_planner } = useTranslation('planner');
  const growthPlans = useGlobalStore((s) => s.growthPlans);
  const materialInventory = useGlobalStore((s) => s.materialInventory);
  const server = useResourcePlanStore((s) => s.server);
  const purchaseEvents = useResourcePlanStore((s) => s.purchaseEvents);
  const stageFarmingPlans = useResourcePlanStore((s) => s.stageFarmingPlans);
  const setStageFarmingRunsRange = useResourcePlanStore((s) => s.setStageFarmingRunsRange);
  const removeStageFarmingPlan = useResourcePlanStore((s) => s.removeStageFarmingPlan);
  const { krEvents, jpEvents, krCampaign, jpCampaign, krPickup, jpPickup } = schedule;

  const [selectedCalendarKey, setSelectedCalendarKey] = useState('');
  const [selectedPurchaseDate, setSelectedPurchaseDate] = useState<string | null>(null);
  const [selectedRangeMin, setSelectedRangeMin] = useState<string | null>(null);
  const [selectedRangeMax, setSelectedRangeMax] = useState<string | null>(null);
  const [showPurchasePanel, setShowPurchasePanel] = useState(true);
  const [scheduleFilters, setScheduleFilters] = useState({ event: true, raid: true, multifloor: true, campaign: true });
  const [hiddenPanelTypes, setHiddenPanelTypes] = useState<Set<string>>(new Set());

  useEffect(() => {
    setHiddenPanelTypes(new Set());
  }, [editingKey]);
  useEffect(() => {
    setShowPurchasePanel(true);
  }, [selectedRangeMin, selectedRangeMax]);

  const { allCalendarSources } = useCalendarSources({
    trackingItems,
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

  const selectItem = useCallback(
    (key: string) => {
      setEditingKey(key);
      if (key in COIN_SHOP_BY_COIN_KEY) {
        setSelectedCalendarKey(`coin_panel_${key}`);
        return;
      }
      const first = allCalendarSources.find((source) => source.itemKey === key);
      if (first) setSelectedCalendarKey(first.key);
    },
    [allCalendarSources, setEditingKey],
  );

  const selectCalendarSource = (key: string) => {
    setSelectedCalendarKey(key);
    const source = allCalendarSources.find((candidate) => candidate.key === key);
    if (source?.itemKey) setEditingKey(source.itemKey);
  };

  const clearSelection = () => {
    setSelectedCalendarKey('');
    setSelectedPurchaseDate(null);
  };

  const firstPickupByStudent = useMemo(() => buildFirstPickupByStudent({ server, krPickup, jpPickup }), [server, krPickup, jpPickup]);
  const panelEntryList = useMemo(
    () => buildPanelEntryList({ server, editingKey, studentsById, growthPlans, firstPickupByStudent, iconInfos, locale, targetGoals, materialInventory, trackingItems }),
    [server, editingKey, studentsById, growthPlans, firstPickupByStudent, iconInfos, locale, targetGoals, materialInventory, trackingItems],
  );
  const availableStages = useMemo(() => findAvailableStages({ editingKey, campaigns, server }), [editingKey, campaigns, server]);
  const inlinePanelFilterTypes = useMemo(() => buildInlinePanelFilterTypes({ availableStages, panelEntryList, iconInfos, t_planner }), [availableStages, panelEntryList, iconInfos, t_planner]);
  const filteredPanelEntries = useMemo(() => filterPanelEntries(panelEntryList, hiddenPanelTypes, iconInfos), [panelEntryList, hiddenPanelTypes, iconInfos]);

  const scheduleBarItems = useMemo(
    () => buildScheduleBarItems({ server, krEvents, jpEvents, raidSchedule, mfSchedule, krCampaign, jpCampaign, startDate, getScheduleTitle }),
    [server, krEvents, jpEvents, raidSchedule, mfSchedule, krCampaign, jpCampaign, startDate, getScheduleTitle],
  );
  const filteredScheduleBarItems = useMemo(() => filterScheduleBarItems(scheduleBarItems, scheduleFilters), [scheduleBarItems, scheduleFilters]);

  return {
    /** The open item has a stage or a shop to plan income from. */
    canPlanIncome: availableStages.length > 0 || panelEntryList.length > 0,
    selectItem,
    clearSelection,
    sectionProps: {
      startDate,
      allCalendarSources,
      selectedCalendarKey,
      onCalendarSourceChange: selectCalendarSource,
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
      inlinePanelHiddenTypes: hiddenPanelTypes,
      onTogglePanelType: (id: string) =>
        setHiddenPanelTypes((prev) => {
          const next = new Set(prev);
          if (!next.delete(id)) next.add(id);
          return next;
        }),
      showPurchasePanel,
      onClosePurchasePanel: () => setShowPurchasePanel(false),
      selectedPurchaseDate,
      campaigns,
      server,
      stageFarmingPlans,
      iconInfoData: iconInfos,
    },
  };
}
