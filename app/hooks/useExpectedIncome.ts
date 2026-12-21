import { useEffect, useMemo, useState } from 'react';
import { useEventPlanStore } from '~/store/planner/useEventPlanStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { useAutoEventIncome } from '~/hooks/useAutoEventIncome';
import { buildExpectedIncome, mergeIncome, type CoinShopMonthly, type IncomeByKey, type MultifloorRewards, type RaidSeasonRewards, type RewardServer } from '~/utils/itemOutlook';
import { loadCoinShopMonthly, loadMultifloorRewards, loadRaidSeasonRewards } from '~/utils/itemSourceData';

interface UseExpectedIncomeOptions {
  server: RewardServer;
  events: ScheduleItemV2[];
  raidItems: ScheduleItemV2[];
  multifloorItems: ScheduleItemV2[];
  today: string;
  /** The current moment: content whose end time has passed no longer counts. Without it, content counts through its end day. */
  now?: number;
  autoToday?: string;
  autoNow?: number;
  getTitle: (item: ScheduleItemV2) => string;
  skipKeys?: ReadonlySet<string>;
}

/** Future income from saved event plans and the sources the user assumes in full; read-only. */
export function useExpectedIncome(options: UseExpectedIncomeOptions): IncomeByKey {
  return useExpectedIncomeWithAuto(options).income;
}

/** useExpectedIncome along with the event estimates it used, for callers that also need those rows (the outlook). */
export function useExpectedIncomeWithAuto({ server, events, raidItems, multifloorItems, today, now, autoToday = today, autoNow = now, getTitle, skipKeys }: UseExpectedIncomeOptions): {
  income: IncomeByKey;
  autoIncome: ReturnType<typeof useAutoEventIncome>;
} {
  const eventPlans = useEventPlanStore((s) => s.plans);
  const assumptions = useResourcePlanStore((s) => s.assumeAllIncome);
  const maxFloors = useResourcePlanStore((s) => s.multifloorMaxFloors);
  const defaultMaxFloor = useResourcePlanStore((s) => s.multifloorDefaultMaxFloor);
  const [multifloorRewards, setMultifloorRewards] = useState<MultifloorRewards | null>(null);
  const autoBuy = useResourcePlanStore((s) => s.autoBuyShopItems);
  const [coinShopMonthly, setCoinShopMonthly] = useState<CoinShopMonthly | null>(null);
  const [raidRewards, setRaidRewards] = useState<RaidSeasonRewards | null>(null);
  // Trial: events estimated with the resource efficiency model. Saved plans of picked events are left out (the "all"
  // mode picks them by default).
  const autoIncome = useAutoEventIncome({ events, today: autoToday, now: autoNow, getTitle });
  const raidGlobalConfig = useResourcePlanStore((s) => s.raidGlobalConfig);
  const eraidGlobalConfig = useResourcePlanStore((s) => s.eraidGlobalConfig);
  const raidDetailConfigs = useResourcePlanStore((s) => s.raidDetailConfigs);
  const jfdDefaultDailyCoins = useResourcePlanStore((s) => s.jfdDefaultDailyCoins);
  const jfdPerPeriodCoins = useResourcePlanStore((s) => s.jfdPerPeriodCoins);

  useEffect(() => {
    let active = true;
    void Promise.all([loadRaidSeasonRewards(), loadMultifloorRewards(), loadCoinShopMonthly()]).then(([raid, multifloor, coinShop]) => {
      if (!active) return;
      setRaidRewards(raid);
      setMultifloorRewards(multifloor);
      setCoinShopMonthly(coinShop);
    });
    return () => {
      active = false;
    };
  }, []);

  return useMemo(() => {
    const autoOn = autoIncome.mode !== 'off';
    // A saved plan gives way to the estimate when its event is picked for it.
    const estimated = new Set(autoIncome.rows.flatMap((row) => (row.hasPlan && !row.planned ? [String(row.eventId)] : [])));
    const keptPlans = estimated.size > 0 ? Object.fromEntries(Object.entries(eventPlans).filter(([id]) => !estimated.has(id))) : eventPlans;
    const income = buildExpectedIncome({
      eventPlans: keptPlans,
      events,
      raidItems,
      multifloorItems,
      multifloor: { rewards: multifloorRewards, maxFloors, defaultMaxFloor },
      coinShop: { monthly: coinShopMonthly, autoBuy: autoBuy ?? {} },
      raidRewards,
      server,
      assumptions,
      today,
      now,
      getTitle,
      skipKeys,
      raidSettings: { raidGlobalConfig, eraidGlobalConfig, raidDetailConfigs, jfdDefaultDailyCoins, jfdPerPeriodCoins },
    });
    return { income: autoOn ? mergeIncome(income, autoIncome.income) : income, autoIncome };
  }, [
    eventPlans,
    events,
    raidItems,
    multifloorItems,
    multifloorRewards,
    maxFloors,
    defaultMaxFloor,
    coinShopMonthly,
    autoBuy,
    raidRewards,
    server,
    assumptions,
    today,
    now,
    getTitle,
    skipKeys,
    autoIncome,
    raidGlobalConfig,
    eraidGlobalConfig,
    raidDetailConfigs,
    jfdDefaultDailyCoins,
    jfdPerPeriodCoins,
  ]);
}
