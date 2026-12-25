import { useMemo, type ComponentProps } from 'react';
import { selectJfdConfigItems, selectRaidConfigItems } from '~/features/inventory/logic/editingItem';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import type { MultifloorRewards } from '~/utils/itemOutlook';
import { ItemIncomeSection } from './ItemIncomeSection';
import { ScheduleSection } from './ScheduleSection';
import { TrackedItemsBar } from './TrackedItemsBar';

interface ItemIncomePanelProps {
  itemKey: string;
  trackedItems: ComponentProps<typeof TrackedItemsBar>;
  raidSchedule: ScheduleItemV2[];
  mfSchedule: ScheduleItemV2[];
  multifloorRewards: MultifloorRewards | null;
  today: string;
  scheduleSection: ComponentProps<typeof ScheduleSection>;
}

/** The wide income setup of one item: the tracked items, the item's income settings and the purchase calendar. */
export default function ItemIncomePanel({ itemKey, trackedItems, raidSchedule, mfSchedule, multifloorRewards, today, scheduleSection }: ItemIncomePanelProps) {
  const plan = useResourcePlanStore();
  const onUpdate = plan.update;
  const raidConfigItems = useMemo(() => selectRaidConfigItems(raidSchedule, today), [raidSchedule, today]);
  const jfdConfigItems = useMemo(() => selectJfdConfigItems(raidSchedule, today), [raidSchedule, today]);
  return (
    <div className="space-y-4 py-4">
      <div className="px-4">
        <TrackedItemsBar {...trackedItems} />
      </div>
      <div className="px-4">
        <ItemIncomeSection
          selectedItemKey={itemKey}
          pvp={{ pvpAverageRank: plan.pvpAverageRank, pvpDailyDefenseWins: plan.pvpDailyDefenseWins, pvpExtraWeeklyIncome: plan.pvpExtraWeeklyIncome, onUpdate }}
          jfd={{ jfdDefaultDailyCoins: plan.jfdDefaultDailyCoins, jfdPerPeriodCoins: plan.jfdPerPeriodCoins, jfdConfigItems, onUpdate }}
          raid={{
            isRaid: itemKey === 'Item_7' || itemKey === 'Item_9',
            raidGlobalConfig: plan.raidGlobalConfig,
            eraidGlobalConfig: plan.eraidGlobalConfig,
            raidDetailConfigs: plan.raidDetailConfigs,
            raidConfigItems,
            setRaidDetailConfig: plan.setRaidDetailConfig,
            onUpdate,
          }}
          expertPermit={{ expertPermitMode: plan.expertPermitMode, expertPermitWeeklyMax: plan.expertPermitWeeklyMax, onUpdate }}
          wb={{
            multifloorDefaultMaxFloor: plan.multifloorDefaultMaxFloor,
            multifloorMaxFloors: plan.multifloorMaxFloors,
            mfSchedule,
            rewards: multifloorRewards,
            server: plan.server,
            onUpdate,
          }}
        />
      </div>
      <ScheduleSection {...scheduleSection} />
    </div>
  );
}
