import { useMemo } from 'react';
import { COIN_SHOP_DEFS } from '~/data/elephSources';
import { isStudentElephKey } from '~/features/inventory/logic/inventoryDashboard';
import { findAvailableStages } from '~/features/inventory/logic/purchasePanel';
import type { TimelineAnnotation } from '~/features/inventory/logic/resourceTimeline';
import { hardStageOffers, type HardRunsByDay } from '~/features/inventory/logic/supplyOutlook';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import type { CampaignData, IconInfos } from '~/types/plannerData';
import { isoAddDays } from '~/utils/dateUtils';
import type { Locale } from '~/utils/i18n/config';
import { buildOptionalRange, coinShopOffers, monthsThrough, type CoinShopMonthly } from '~/utils/itemOutlook';
import { getItemName } from '~/utils/locale';
import type { ResourceProjection } from './useResourceProjection';

interface UseOptionalPurchasesOptions {
  /** False while no view shows the ranges. */
  enabled: boolean;
  projection: ResourceProjection;
  coinShopMonthly: CoinShopMonthly | null;
  campaigns: { jp: CampaignData; kr: CampaignData } | null;
  inventory: Record<string, number>;
  /** Hard clears the counted farming already takes. */
  farmedHard: HardRunsByDay;
  today: string;
  days: number;
  editingKey: string | null;
  iconInfos: IconInfos | null;
  locale: Locale;
}

/** What unspent coins and free Hard clears could still add, per item and (for the open item) by chart date. */
export function useOptionalPurchases({ enabled, projection, coinShopMonthly, campaigns, inventory, farmedHard, today, days, editingKey, iconInfos, locale }: UseOptionalPurchasesOptions) {
  const server = useResourcePlanStore((s) => s.server);
  const purchaseEvents = useResourcePlanStore((s) => s.purchaseEvents);
  const stageFarmingPlans = useResourcePlanStore((s) => s.stageFarmingPlans);
  const autoBuyShopItems = useResourcePlanStore((s) => s.autoBuyShopItems);
  // What one might still get but has not planned (coin shop goods without a planned purchase, unticked auto-buys, Hard
  // stage elephs beyond the farming plans), shown as a range rather than counted. `until` limits it to the coins, monthly
  // limits and days in by that date (the chart's band); without it, the whole planning period.
  const { extraCoinEvents, expectedIncome } = projection;
  const optionalRangeAt = useMemo(() => {
    if (!enabled || !coinShopMonthly) return null;
    const horizonEnd = isoAddDays(today, days - 1);
    const campaign = campaigns?.[server];
    const planned = purchaseEvents.filter((event) => event.date >= today);
    const eventAmount = (event: (typeof extraCoinEvents)[number]) => event.delta ?? event.band?.p50 ?? event.dist?.getMean?.() ?? 0;
    const plannedKeys = new Set(planned.map((event) => event.gainItemKey));
    return (onlyKey?: string) => {
      const monthly = onlyKey ? Object.fromEntries(Object.entries(coinShopMonthly).flatMap(([coin, items]) => (items[onlyKey] ? [[coin, { [onlyKey]: items[onlyKey] }]] : []))) : coinShopMonthly;
      const relevantCoins = new Set(Object.keys(monthly));
      const coinSpends = planned.filter((event) => event.spendItemKey && relevantCoins.has(event.spendItemKey));
      const coinEvents = extraCoinEvents.filter((event) => relevantCoins.has(event.itemKey));
      const hardCampaign = onlyKey
        ? isStudentElephKey(onlyKey) && campaign && campaigns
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
            (inventory[coinKey] ?? 0) -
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
          return last ? monthsThrough(today, last) : 0;
        };
        const hard = hardCampaign ? hardStageOffers(hardCampaign, stageFarmingPlans, server, today, until ?? horizonEnd, onlyKey ? (key) => key === onlyKey : isStudentElephKey, farmedHard) : [];
        const optional = buildOptionalRange([...coinShopOffers(monthly, autoBuyShopItems ?? {}, months), ...hard], budget);
        // A purchase planned in the purchase panel is counted, so its item leaves the range.
        for (const key of plannedKeys) if (key) delete optional[key];
        return optional;
      };
    };
  }, [enabled, coinShopMonthly, extraCoinEvents, expectedIncome, inventory, autoBuyShopItems, purchaseEvents, today, days, campaigns, server, stageFarmingPlans, farmedHard]);
  const optionalRange = useMemo(() => optionalRangeAt?.()() ?? {}, [optionalRangeAt]);
  // The open item's optional purchases by chart date, drawn as a band over its timeline.
  const optionalPurchase = useMemo(() => {
    const timeline = editingKey ? projection.timelines[editingKey] : undefined;
    if (!editingKey || !timeline || !optionalRangeAt || !optionalRange[editingKey]) return undefined;
    // Coin-only items reuse the previous amount between changes to the coins that can buy them.
    // Hard-stage offers retain the existing chart dates because their free clears accrue over time.
    const shopCoins = new Set(Object.keys(coinShopMonthly ?? {}).filter((key) => coinShopMonthly?.[key]?.[editingKey] !== undefined));
    const trackAllDates = isStudentElephKey(editingKey);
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
  return { optionalRange, optionalByDate: optionalPurchase?.byDate, timelineProjection };
}
