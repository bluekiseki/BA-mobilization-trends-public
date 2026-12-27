// Event income without a saved plan, on real event data (with the shared item catalog, as the worker loads it) fetched
// from the CDN once, up front.
import { readFile } from 'node:fs/promises';
import { describe, it, expect, vi } from 'vitest';
import type { EventData, IconInfos } from '~/types/plannerData';
import { DEFAULT_AUTO_INCOME_AP } from '~/store/planner/useAutoEventIncomeStore';
import { buildAutoIncomeModel, computeAutoIncome, summarizeItemSources, type AutoIncomeApSettings, type AutoIncomeJob, type AutoIncomeSettings } from '~/utils/eventPlanner/eventAutoIncome';
import { openLotteryBoxes } from '~/utils/eventPlanner/lotteryBoxes';
import type { SimBundle } from '~/utils/eventPlanner/sim/simDefs';
import { cdn } from '~/utils/cdn';
import { fetchEventWithCatalog } from '~/features/event-planner/logic/fetchEventData';
import { computeJointChart } from '~/features/event-planner/logic/jointChart';

vi.hoisted(() => vi.stubEnv('VITE_USE_CDN', 'true'));

const events = new Map(await Promise.all([856, 864, 863, 862, 10850, 10849, 10848].map(async (id) => [id, await fetchEventWithCatalog(id)] as const)));
const diceRaceSims = await (await fetch(cdn('/sim/10849.json'))).json<SimBundle>();
// Lottery box items (what they open into) and their GachaGroups are newer in the local catalog build than on the CDN.
const localCatalog = JSON.parse(await readFile('public/ew/icon_info.json', 'utf8')) as Partial<IconInfos>;
const withLocalCatalog = (event: EventData): EventData => ({
  ...event,
  icons: { ...event.icons, Item: { ...event.icons.Item, ...localCatalog.Item }, GachaGroup: { ...event.icons.GachaGroup, ...localCatalog.GachaGroup } },
});
const getLoadedEvent = (loaded: typeof events, id: number) => {
  const event = loaded.get(id);
  if (!event) throw new Error(`Event ${id} is not preloaded`);
  return event;
};

// Many refills give a window that covers the whole shop, so the repeat strategy has AP left to farm with.
const RICH_AP: AutoIncomeApSettings = { ...DEFAULT_AUTO_INCOME_AP, gemRefills: 20, pvpRefills: 4, hardStages: 0, apPackage: true };

// A two-week run as the schedule gives it (the event data's own dates are those of its first release).
const WINDOW = { open: '2027-01-05 11:00:00', close: '2027-01-19 10:59:59' };

const job = (eventId: number, settings: Partial<AutoIncomeSettings>, ap: AutoIncomeApSettings = DEFAULT_AUTO_INCOME_AP): AutoIncomeJob => ({
  eventId,
  window: WINDOW,
  settings: { strategy: 'fixedOnly', shopTypes: null, targetKey: null, highAreaFirst: false, ...settings },
  bonusStudentIds: [],
  ap,
});

describe('computeAutoIncome', () => {
  it('buys every limited shop good with the least AP and keeps the stage by-products', () => {
    const result = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, {}, RICH_AP));
    expect(result.apUsed).toBeLessThan(result.apBudget);
    // Limited shop goods.
    expect(result.totals.Item_3023).toBeGreaterThan(0);
    expect(result.totals.Item_4023).toBeGreaterThan(0);
    // Premium (SSR) gifts are their own kind, apart from ordinary gifts.
    expect(result.shopTypes).toEqual(expect.arrayContaining(['ExpGrowth', 'Equipment', 'TacticalBD', 'TechNote', 'Opart', 'Favor', 'FavorPremium', 'Furniture']));
  });

  it('buys nothing of unchecked item types', () => {
    const all = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, {}, RICH_AP));
    const noBd = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, { shopTypes: all.shopTypes.filter((type) => type !== 'TacticalBD') }, RICH_AP));
    expect(noBd.totals.Item_3023 ?? 0).toBeLessThan(all.totals.Item_3023);
    // Other types are still bought.
    expect(noBd.totals.Item_4023).toBeCloseTo(all.totals.Item_4023, 3);
    expect(noBd.apUsed).toBeLessThan(all.apUsed);
  });

  it('takes the AP window from the AP calculator settings', () => {
    const base = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, {}));
    const rich = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, {}, RICH_AP));
    expect(rich.apBudget).toBeGreaterThan(base.apBudget);
  });

  it('counts only what is left of an event already running', () => {
    const event = getLoadedEvent(events, 864);
    const whole = computeAutoIncome(event, null, job(864, {}));
    // First clears claimed: their one-time rewards (pyroxene, the event student) drop out, and the event currency they
    // gave has to be farmed instead.
    const claimed = computeAutoIncome(event, null, { ...job(864, {}), progress: { firstClaimed: true, bought: [], daysIn: 0 } });
    expect(claimed.apBudget).toBe(whole.apBudget);
    expect(claimed.totals.Currency_3 ?? 0).toBeLessThan(whole.totals.Currency_3);
    expect(claimed.totals.Character_26017 ?? 0).toBe(0);
    expect(whole.totals.Character_26017).toBe(1);
    // A kind bought out adds nothing more.
    const bought = computeAutoIncome(event, null, { ...job(864, {}), progress: { firstClaimed: false, bought: ['TacticalBD'], daysIn: 0 } });
    expect(bought.totals.Item_3023 ?? 0).toBeLessThan(whole.totals.Item_3023);
    // Days already gone give no AP.
    const late = computeAutoIncome(event, null, { ...job(864, {}), progress: { firstClaimed: false, bought: [], daysIn: 5 } });
    expect(late.apBudget).toBeLessThan(whole.apBudget);
  });

  it('repeats the minigame for the target and keeps every other reward of the same run', () => {
    const result = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, { strategy: 'repeat', targetKey: 'Item_3012' }, RICH_AP));
    expect(result.apUsed).toBeCloseTo(result.apBudget, 0);
    // The repeat drops of one tank race: every BD and tech note tier comes along with the targeted one.
    for (const key of ['Item_3010', 'Item_3011', 'Item_3012', 'Item_4010', 'Item_4011', 'Item_4012']) expect(result.totals[key]).toBeGreaterThan(0);
  });

  // The repeat strategy reads the resource efficiency tab's own plan: its target equals the tab chart at the same AP.
  it.each([
    [864, 'Item_3012', null],
    [10848, 'Item_26015', null],
    [10848, 'Item_26015', []],
  ] as const)('gives event %i the resource efficiency tab amount of %s (shops %j)', (eventId, targetKey, shopTypes) => {
    const event = getLoadedEvent(events, eventId);
    const base = job(eventId, { strategy: 'repeat', targetKey, shopTypes: shopTypes === null ? null : [...shopTypes] });
    const model = buildAutoIncomeModel(event, null, base);
    const chart = computeJointChart(model.index, { activeKey: targetKey, inventory: {}, cleared: [], stopAtGoals: false, baseMaxAp: 40000, elephThresholds: [] });
    const points = chart.curve.flatMap((p) => (p.amount === null ? [] : [{ ap: p.ap, amount: p.amount }]));
    const tabAt = (ap: number) => {
      const i = points.findIndex((p) => p.ap >= ap);
      const [a, b] = [points[i - 1], points[i]];
      return b.ap === a.ap ? b.amount : a.amount + ((ap - a.ap) / (b.ap - a.ap)) * (b.amount - a.amount);
    };
    for (const apBudget of [5000, 15000, 30000]) {
      const result = computeAutoIncome(event, null, { ...base, apBudget }, model);
      expect(result.totals[targetKey] ?? 0).toBeCloseTo(tabAt(apBudget), 3);
      expect(result.planRows.reduce((sum, row) => sum + row.ap, 0)).toBeCloseTo(result.apUsed, 0);
    }
  });

  it('lists where the AP goes: clears and repeats add up to the AP used, purchases name their currency', () => {
    const result = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, { strategy: 'repeat', targetKey: 'Item_3012' }, RICH_AP));
    const spent = result.planRows.reduce((sum, row) => sum + row.ap, 0);
    expect(spent).toBeCloseTo(result.apUsed, 0);
    expect(result.planRows.some((row) => row.kind === 'repeat' && row.count >= 1 && row.sourceLabel)).toBe(true);
    const purchases = result.planRows.filter((row) => row.kind === 'shop');
    expect(purchases.length).toBeGreaterThan(0);
    for (const row of purchases) expect(row.costKey && result.names[row.costKey]?.NameKr).toBeTruthy();
  });

  it('keeps both strategies within the shared AP budget when the shop cannot be bought out', () => {
    const event = getLoadedEvent(events, 864);
    const full = computeAutoIncome(event, null, job(864, {}, RICH_AP));
    for (const strategy of ['fixedOnly', 'repeat'] as const) {
      const result = computeAutoIncome(event, null, { ...job(864, { strategy, targetKey: 'Item_3012' }), apBudget: 500 });
      expect(result.apBudget).toBe(500);
      expect(result.apUsed).toBeLessThanOrEqual(result.apBudget + 1e-6);
      expect(result.planRows.filter((row) => row.kind === 'shop').reduce((sum, row) => sum + row.count, 0)).toBeLessThan(
        full.planRows.filter((row) => row.kind === 'shop').reduce((sum, row) => sum + row.count, 0),
      );
    }
  });

  it('farms the student Eleph when the repeat strategy has no target, as the calculator opens on it', () => {
    const result = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, { strategy: 'repeat' }, RICH_AP));
    expect(result.targetKey).toBe('Item_26017');
    expect(result.totals.Item_26017).toBeGreaterThan(0);
    expect(computeAutoIncome(getLoadedEvent(events, 864), null, job(864, {})).targetKey).toBeNull();
  });

  it('reports the bonus per event currency in percent', () => {
    const none = computeAutoIncome(getLoadedEvent(events, 864), null, job(864, {}));
    expect(Object.values(none.bonus).every((value) => value === 0)).toBe(true);
    const bonusIds = Object.keys(getLoadedEvent(events, 864).bonus ?? {});
    const all = computeAutoIncome(getLoadedEvent(events, 864), null, { ...job(864, {}), bonusStudentIds: bonusIds });
    expect(Math.max(...Object.values(all.bonus))).toBeGreaterThan(10);
    // Currencies no student boosts are left out rather than listed at 0%.
    expect(Object.values(all.bonus).every((value) => value > 0)).toBe(true);
    expect(Object.keys(all.bonus).length).toBeLessThan((getLoadedEvent(events, 864).currency ?? []).length);
  });

  it('opens lottery boxes into what the inventory tracks', () => {
    // The Occult rerun dice race hands out universal blueprint lottery boxes, each one random blueprint of nine kinds.
    const result = computeAutoIncome(withLocalCatalog(getLoadedEvent(events, 10849)), diceRaceSims, job(10849, { strategy: 'repeat', targetKey: 'Item_192' }, RICH_AP));
    expect(result.totals.Item_110023).toBeUndefined();
    expect(result.totals.Equipment_501000).toBeGreaterThan(0);
    expect(result.totals.Equipment_509000).toBeCloseTo(result.totals.Equipment_501000, 6);
  });

  it('draws a box’s group as many times as the box says', () => {
    const event = withLocalCatalog(getLoadedEvent(events, 10849));
    const box = event.icons.Item?.['110023'];
    if (!box) throw new Error('no blueprint box');
    const once = openLotteryBoxes({ Item_110023: 3 }, event);
    const twice = openLotteryBoxes({ Item_110023: 3 }, { ...event, icons: { ...event.icons, Item: { ...event.icons.Item, 110023: { ...box, UsingResultAmount: 2 } } } });
    expect(once.Equipment_501000).toBeGreaterThan(0);
    expect(twice.Equipment_501000).toBeCloseTo(once.Equipment_501000 * 2, 6);
  });

  it('keeps every prize of a repeating box draw', () => {
    const result = computeAutoIncome(getLoadedEvent(events, 856), null, job(856, { strategy: 'repeat', targetKey: 'Item_250' }));
    expect(result.totals.Item_250).toBeGreaterThan(0);
    expect(result.totals.Item_251).toBeGreaterThan(0);
  });
});

describe('summarizeItemSources', () => {
  const kindsOf = (eventId: number, itemKey: string, bundle: SimBundle | null = null, event = getLoadedEvent(events, eventId)) => {
    const eventJob = job(eventId, {});
    const summary = summarizeItemSources(buildAutoIncomeModel(event, bundle, eventJob), eventJob, itemKey);
    return new Map(summary.kinds.map((kind) => [kind.label.parts[0].value, kind]));
  };

  it('finds the minigame sources the stage drops miss, cheapest kind first', () => {
    // Card draw (Rohonc Codex), the clue search loop round (Antikythera), the schedule extras (Nebra Disk).
    expect([...kindsOf(10850, 'Item_150').keys()][0]).toBe('placeholder.cardGacha');
    expect(kindsOf(863, 'Item_170').get('minigame.clue_search')?.repeatApPerUnit).toBeGreaterThan(0);
    expect(kindsOf(862, 'Item_110').get('minigame.minigame_location')?.repeatApPerUnit).toBeGreaterThan(0);
  });

  it('gives the range from the cheapest finite run to the endless repeat', () => {
    // Dice race laps before the tail pay far more per AP than the tail itself.
    const dice = kindsOf(10849, 'Item_192', diceRaceSims).get('minigame.diceRace');
    expect(dice?.isApproximated).toBe(true);
    expect(dice?.minApPerUnit).toBeLessThan(dice?.repeatApPerUnit ?? 0);
  });

  it('leaves out stage drops that come only out of the shared random boxes', () => {
    // The Lore Pursuit stages drop Antikythera only through random boxes; the clue search is its one source.
    expect([...kindsOf(863, 'Item_170').keys()]).toEqual(['minigame.clue_search']);
    // Summer Sky: area stage 1 drops Nebra Disk by name, the story stages only out of the boxes.
    const summerSky = kindsOf(10848, 'Item_110');
    expect(summerSky.has('common.stage')).toBe(true);
    expect(summerSky.has('game:story')).toBe(false);
  });

  it('finds an item inside the lottery boxes the event yields', () => {
    expect(kindsOf(10849, 'Equipment_501000', diceRaceSims, withLocalCatalog(getLoadedEvent(events, 10849))).has('minigame.diceRace')).toBe(true);
  });

  it('is empty for an item the event never yields', () => {
    expect(kindsOf(863, 'Item_999999').size).toBe(0);
  });
});
