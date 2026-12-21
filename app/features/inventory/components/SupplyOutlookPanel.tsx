// The inventory's future view: week by week, where the AP goes and what each content pays out.
import { useCallback, useState, type ReactNode } from 'react';
import { localDateOf } from '~/features/inventory/logic/plannerDate';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { useIsHydrated } from '~/hooks/useIsHydrated';
import { useTranslation } from 'react-i18next';
import { FaInfoCircle } from 'react-icons/fa';
import { FaChevronDown, FaChevronUp, FaGear } from 'react-icons/fa6';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { getItemSortPriority } from '~/features/event-planner/logic/itemSort';
import { getItemTypeFromKey, type ItemType } from '~/utils/itemType';
import type { EventData, IconInfos } from '~/types/plannerData';
import { useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { useAutoEventIncomeStore } from '~/store/planner/useAutoEventIncomeStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { calcFungibleOwnedByKey } from '~/features/inventory/logic/inventoryView';
import { LEFTOVER_DESTS, type FixedLeftoverDest, type LeftoverDest } from '~/features/inventory/logic/supplyOutlook';
import { NUMBER_CLASS, PVP_REFILLS, SELECT_CLASS, clampInt } from '~/features/inventory/components/AutoIncomeApFields';
import { INCOME_KIND_LABEL_KEYS } from '~/components/item/MaterialItemTable';
import { JFD_COIN_KEY, jfdCoinLevel, TIER_TROPHY, TROPHY_TIER, type RaidDetailConfig } from '~/data/raidCoinData';
import { JfdCoinSelect } from '~/features/inventory/components/JfdCoinSelect';
import { TierPicker, useRankedTiers, type RankedKind, type Tier } from '~/features/inventory/components/RaidTierPicker';
import type { OutlookSource, OutlookSourceKind, OutlookWeekRow, SupplyOutlook } from '~/hooks/useSupplyOutlook';
import type { DungeonKind, DungeonMode } from '~/utils/dungeonTickets';
import { HiddenItemsTile } from './HiddenItemsTile';

const isRankedKind = (kind: OutlookSourceKind): kind is RankedKind => kind === 'raid' || kind === 'eraid';
const sameConfig = (a: RaidDetailConfig, b: RaidDetailConfig) => a.killDifficulty === b.killDifficulty && a.trophy === b.trophy && a.m360 === b.m360 && a.m400 === b.m400;
const isEventKind = (kind: OutlookSourceKind) => kind === 'event' || kind === 'eventAuto';
// Most pictures a folded row stacks: fewer and tighter on phones, beside the content name.
const STACK_ITEMS = 10;
const STACK_ITEMS_PHONE = 7;
// Everyone gets plenty of these, so the folded stack leaves them out (the opened list still has them).
const OBVIOUS_TYPES = new Set<ItemType | null>(['Credit', 'ExpGrowth', 'SecretStone']);
const ENHANCEMENT_STONES = new Set(['Equipment_1', 'Equipment_2', 'Equipment_3', 'Equipment_4']);
const BOOSTER_TICKET_KEY = 'Item_2';
const isEleph = (key: string) => {
  const id = Number(key.slice(5));
  return key.startsWith('Item_') && id >= 10000 && id < 30000;
};
const FLOOR_CLASS = `${NUMBER_CLASS} w-12`;
const BOOST_LABEL_KEYS = {
  Normal: 'calendar:campaign.normal',
  Hard: 'calendar:campaign.hard',
  Commission: 'calendar:campaign.commission',
  Bounty: 'calendar:campaign.bounty',
  Scrimmage: 'calendar:campaign.scrimmage',
} as const;
const TACTICAL_COIN_KEY = 'Item_8';
// The campaign boost that multiplies each leftover AP destination's drops.
const DEST_BOOST: Record<FixedLeftoverDest, string | null> = { normal: 'Normal', hard: 'Hard', credit: 'Commission', report: 'Commission', none: null };
const ICON_SIZE = 8;

const fmt = (value: number) => Math.round(value).toLocaleString();
const shortDate = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

type ItemIconRenderer = (key: string, size: number, amount: number | string) => ReactNode;

/**
 * A week's campaign farming as "Normal ×2 10,594 AP": the destination, its boost that week, then the AP it gets. 'auto'
 * and 'hard' (beyond every clear) may split the week, e.g. "Credit ×3 6,000 AP · Normal 4,543 AP". Also names the
 * farming income elsewhere on the page.
 */
export function farmingName(row: OutlookWeekRow, t: ReturnType<typeof useTranslation>['t']): string {
  const destLabel = (dest: LeftoverDest) => t(`planner:outlook.dest.${dest}`);
  const farmPart = (dest: FixedLeftoverDest, ap: number) => {
    const boost = row.boosts.find((candidate) => candidate.type === DEST_BOOST[dest]);
    return `${destLabel(dest)}${boost ? `×${boost.multiplier}` : ''} ${fmt(ap)} AP`;
  };
  if (row.settings.dest !== 'auto' && row.settings.dest !== 'hard') return farmPart(row.settings.dest, row.ledger.farmAp);
  const parts = Object.entries(row.farm.apByDest ?? {}).filter(([, ap]) => ap > 0);
  return parts.length > 0 ? parts.map(([dest, ap]) => farmPart(dest as FixedLeftoverDest, ap)).join(' · ') : `${destLabel('auto')} ${fmt(row.ledger.farmAp)} AP`;
}

/** A week's bounty or scrimmage runs as "Bounty · Even ×2 · 105 tickets": which dungeon, how the tickets are spread, the boost, the tickets. */
function dungeonName(row: OutlookWeekRow, kind: DungeonKind, mode: DungeonMode, t: ReturnType<typeof useTranslation>['t']): string {
  const boost = row.boosts.find((candidate) => candidate.type === (kind === 'bounty' ? 'Bounty' : 'Scrimmage'));
  return `${t(INCOME_KIND_LABEL_KEYS[kind])} · ${t(`planner:outlook.dungeonMode.${mode}`)}${boost ? `×${boost.multiplier}` : ''} · ${t('planner:outlook.tickets', { count: Math.round(row.dungeons[kind]?.tickets ?? 0) })}`;
}

/** Name of an income source the outlook makes itself (campaign farming, bounties, scrimmages); empty for the others. */
export function outlookSourceName(source: OutlookSource, row: OutlookWeekRow, dungeonModes: Record<DungeonKind, DungeonMode>, t: ReturnType<typeof useTranslation>['t']): string {
  if (source.kind === 'farming') return farmingName(row, t);
  if (source.kind === 'bounty' || source.kind === 'scrimmage') return dungeonName(row, source.kind, dungeonModes[source.kind], t);
  return source.name;
}

interface SupplyOutlookPanelProps {
  /** The page runs it, as its farming also counts as expected income elsewhere. */
  outlook: SupplyOutlook;
  iconInfos: IconInfos | null;
  /** Item catalog in the event planner's shape, for its value order (pyroxene, eligma, eleph, currencies, then rarity). */
  eventData: EventData;
  renderItemIcon: ItemIconRenderer;
  /** Bare item picture (no frame or amount) for the folded rows' stack. */
  iconSrc: (key: string) => string | null;
  itemName: (key: string) => string;
  /** Items the page's search and filters keep. */
  isVisible: (key: string) => boolean;
  /** With "needed only" on, whether the goals need an item; the rest are hidden behind a "+N" tile. */
  isNeeded: ((key: string) => boolean) | null;
  /** The "+N" tile: offer to switch to all items. */
  onShowAll: () => void;
  /** What the growth plans still lack of an item; in the "short" view rows show only these until unfolded. */
  deficitOf: (key: string) => number;
  /** Pools (reports, enhancement stones) re-expressed as the fewest highest-tier items, like the grid. */
  carryUp: boolean;
  /** Highest floor the multifloor rewards know. */
  floorCap: number;
  /** Opens the page's income settings (the defaults every week and season here falls back to). */
  onOpenSettings: () => void;
  /** Opens the auto estimate settings of one event, by schedule id. */
  onOpenEvent: (id: string) => void;
  onOpenItem: (key: string) => void;
}

export function SupplyOutlookPanel({
  outlook,
  iconInfos,
  eventData,
  renderItemIcon,
  iconSrc,
  itemName,
  isVisible,
  isNeeded,
  onShowAll,
  deficitOf,
  carryUp,
  floorCap,
  onOpenSettings,
  onOpenEvent,
  onOpenItem,
}: SupplyOutlookPanelProps) {
  const { t } = useTranslation(['planner', 'resources', 'calendar', 'game', 'ui']);
  // The server renders UTC+9, so the first client render does too
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated();
  const gmt9 = forceGmt9 || !hydrated;
  const [settingsOpen, setSettingsOpen] = useState<ReadonlySet<string>>(new Set());
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const updateWeek = useAutoEventIncomeStore((s) => s.updateWeek);
  const { dungeons: dungeonModes } = useAutoIncomeSettings();
  const defaultFloor = useResourcePlanStore((s) => s.multifloorDefaultMaxFloor);
  const floors = useResourcePlanStore((s) => s.multifloorMaxFloors);
  const updatePlan = useResourcePlanStore((s) => s.update);
  const { globalConfig, unplanned, tierLabel } = useRankedTiers();
  const raidDetailConfigs = useResourcePlanStore((s) => s.raidDetailConfigs);
  const setRaidDetailConfig = useResourcePlanStore((s) => s.setRaidDetailConfig);
  const jfdDefaultCoins = useResourcePlanStore((s) => s.jfdDefaultDailyCoins);
  const jfdCoins = useResourcePlanStore((s) => s.jfdPerPeriodCoins);
  // A season's own tier, or null when it follows the default.
  const rowTier = (kind: RankedKind, id: string): Tier | null => {
    const own = raidDetailConfigs[id];
    return own && own.trophy !== globalConfig(kind).trophy ? TROPHY_TIER[own.trophy] : null;
  };
  const setRowTier = (kind: RankedKind, id: string, tier: Tier | null) => {
    const fallback = globalConfig(kind);
    const next = { ...(raidDetailConfigs[id] ?? fallback), trophy: tier === null ? fallback.trophy : TIER_TROPHY[tier] };
    setRaidDetailConfig(id, sameConfig(next, fallback) ? null : next);
  };
  const setJfdCoins = (id: string, coins: number | null) => {
    const next = { ...jfdCoins };
    if (coins === null) delete next[id];
    else next[id] = coins;
    updatePlan({ jfdPerPeriodCoins: next });
  };
  const setFloor = (id: string, floor: number | null) => {
    const next = { ...floors };
    if (floor === null) delete next[id];
    else next[id] = floor;
    updatePlan({ multifloorMaxFloors: next });
  };
  const floorValue = (value: string) => Math.min(floorCap, Math.max(0, Math.trunc(Number(value) || 0)));
  // The row whose own setting (floor, drill coins) is being edited; otherwise only its current value shows.
  const [rowOpen, setRowOpen] = useState<string | null>(null);

  // Growth bottlenecks first: elephs, then top-tier ooparts, then top-tier BDs and notes; the rest keep the usual
  // value order. Unknown keys and filtered-out items are left out; carry-up regroups pooled tiers.
  const visibleItems = useCallback(
    (items: Record<string, number>) =>
      Object.entries(carryUp ? { ...items, ...calcFungibleOwnedByKey(items) } : items)
        .filter(([key, amount]) => amount > 0 && itemName(key) !== key && isVisible(key))
        .map(([key, amount]) => {
          const type = getItemTypeFromKey(key, iconInfos);
          const [kind, id] = [key.slice(0, key.lastIndexOf('_')), key.slice(key.lastIndexOf('_') + 1)];
          const rarity = (iconInfos as Record<string, Record<string, { Rarity?: number }> | undefined> | null)?.[kind]?.[id]?.Rarity ?? 0;
          // Elephs, R and up ooparts, top-tier BDs and notes, equipment, the rest, then the bulk: basic ooparts, credits, booster tickets.
          const group = isEleph(key)
            ? 0
            : type === 'Opart' && rarity >= 1
              ? 1
              : (type === 'TacticalBD' || type === 'TechNote') && rarity === 3
                ? 2
                : type === 'Equipment' && !ENHANCEMENT_STONES.has(key)
                  ? 3
                  : type === 'Opart'
                    ? 5
                    : type === 'Credit'
                      ? 6
                      : key === BOOSTER_TICKET_KEY
                        ? 7
                        : 4;
          const obvious = OBVIOUS_TYPES.has(type) || ENHANCEMENT_STONES.has(key);
          return { key, amount, group, obvious, rank: getItemSortPriority(key, eventData) };
        })
        .sort((a, b) => a.group - b.group || a.rank - b.rank || a.key.localeCompare(b.key, undefined, { numeric: true })),
    [itemName, isVisible, eventData, carryUp, iconInfos],
  );

  // Short tags: every event source reads as "event"; the full source shows in the tag's tooltip.
  const kindTag = (kind: OutlookSourceKind) => (kind.startsWith('event') ? t('game:event') : kind === 'jfd' ? t('planner:gacha.income.timeline.types.jfd') : t(INCOME_KIND_LABEL_KEYS[kind]));
  const kindLabel = (kind: OutlookSourceKind) => t(INCOME_KIND_LABEL_KEYS[kind]);
  const destLabel = (dest: LeftoverDest) => t(`outlook.dest.${dest}`);
  // A coin shop row is named after the shop, not its coin (the auto-bought one is the Joint Firing Drill shop).
  const shopName = (coinKey: string) => (coinKey === JFD_COIN_KEY ? t('resources:eventLabels.coinShopAuto') : itemName(coinKey));
  const sourceName = (source: OutlookSource, row: OutlookWeekRow) => (source.kind === 'coinShop' ? shopName(source.name) : outlookSourceName(source, row, dungeonModes, t));
  const toggleIn = (setter: typeof setSettingsOpen, value: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  const toggleSettings = (start: string) => toggleIn(setSettingsOpen, start);

  return (
    <div className="@container flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center gap-1 rounded border border-neutral-200 px-2 py-1 text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300"
        >
          <FaGear size={10} />
          {t('ui:history.detailFields.incomeConfig')}
        </button>
        <Tooltip placement="top" trigger={['hover', 'click']} overlay={<span className="block max-w-xs text-[11px] leading-relaxed">{t('outlook.weekNote')}</span>}>
          <span aria-label={t('outlook.weekNote')} className="inline-flex cursor-pointer items-center text-neutral-400 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300">
            <FaInfoCircle size={12} />
          </span>
        </Tooltip>
        {outlook.pending > 0 && <span className="text-neutral-500 dark:text-neutral-400">{t('button.simRunning')}</span>}
      </div>
      {/* A week per block: its date on the left (above on phones), then one line per content. */}
      <div className="flex flex-col text-xs">
        {outlook.rows.map((row) => {
          const { week, ledger, settings } = row;
          const open = settingsOpen.has(week.start);
          // Empty rows stay when the content is totalled in a later week.
          // "Needed only" hides the rest of a source's items but keeps the source, counting what it hides.
          const sources = row.sources
            .map((source) => {
              const all = visibleItems(source.items);
              return isNeeded ? { source, items: all.filter(({ key }) => isNeeded(key)), hidden: all.filter(({ key }) => !isNeeded(key)) } : { source, items: all, hidden: [] };
            })
            .filter(({ source, items, hidden }) => items.length + hidden.length > 0 || source.paidIn !== undefined);
          return (
            <div key={week.start} className="flex flex-col gap-x-3 border-t border-neutral-200 py-2 dark:border-neutral-700 @min-[50rem]:flex-row">
              <div className="flex flex-wrap items-center gap-x-2 @min-[50rem]:w-28 @min-[50rem]:shrink-0 @min-[50rem]:flex-col @min-[50rem]:items-start @min-[50rem]:pt-1.5">
                <span className="flex items-center gap-1">
                  <span className="font-semibold tabular-nums">
                    {shortDate(week.start)}~{shortDate(week.end)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleSettings(week.start)}
                    aria-expanded={open}
                    aria-label={t('ui:settings')}
                    title={t('ui:settings')}
                    className={`p-1 hover:text-blue-600 dark:hover:text-blue-400 ${open ? 'text-blue-600 dark:text-blue-400' : 'text-neutral-300 dark:text-neutral-600'}`}
                  >
                    <FaGear size={10} />
                  </button>
                </span>
                {row.boosts.length > 0 && (
                  <span className="text-[11px] text-green-700 dark:text-green-400">
                    {row.boosts.map((boost) => `${t(BOOST_LABEL_KEYS[boost.type as keyof typeof BOOST_LABEL_KEYS])}×${boost.multiplier}`).join(' ')}
                  </span>
                )}
                {ledger.balance < -1 && <span className="text-[11px] tabular-nums text-red-600 dark:text-red-400">{t('outlook.shortfall', { ap: fmt(-ledger.balance) })}</span>}
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                {open && (
                  <div className="flex flex-col gap-1.5 pb-2 pt-1">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                      <label className="flex items-center gap-1.5">
                        {t('label.dailyPyroRefills')}
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={settings.gemRefills}
                          onChange={(e) => updateWeek(week.start, { gemRefills: clampInt(e.target.value, 0, 20) })}
                          className={NUMBER_CLASS}
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        {t('outlook.pvpBuy')}
                        <select value={settings.pvpRefills} onChange={(e) => updateWeek(week.start, { pvpRefills: Number(e.target.value) })} className={SELECT_CLASS}>
                          {PVP_REFILLS.map((count) => (
                            <option key={count} value={count}>
                              {count}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5">
                        {t('outlook.defaultDest')}
                        <select value={settings.dest} onChange={(e) => updateWeek(week.start, { dest: e.target.value as LeftoverDest })} className={SELECT_CLASS}>
                          {LEFTOVER_DESTS.map((dest) => (
                            <option key={dest} value={dest}>
                              {destLabel(dest)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums text-neutral-500 dark:text-neutral-400">
                      <span>
                        {t('outlook.supply')} {fmt(row.supply)} · {t('outlook.eventAp')} {fmt(row.eventAp)}
                        {ledger.unused > 1 && ` · ${t('outlook.carry', { ap: fmt(ledger.unused) })}`}
                      </span>
                      <span title={itemName(TACTICAL_COIN_KEY)}>
                        {itemName(TACTICAL_COIN_KEY)} {t('outlook.coins', { income: fmt(row.coins.income), spend: fmt(row.coins.spend) })}
                      </span>
                    </div>
                  </div>
                )}
                {sources.length === 0 && <span className="py-2 text-neutral-400 dark:text-neutral-500">—</span>}
                {sources.map(({ source, items, hidden }) => {
                  const name = sourceName(source, row);
                  const rowKey = `${week.start}:${source.kind}:${source.id}`;
                  const unfoldedRow = unfolded.has(rowKey);
                  // Content running on into later weeks lists its total in the last one; here it only points there.
                  const repeated = source.paidIn !== undefined;
                  // The folded preview shows the items the plans lack first, so the row never looks empty, and leaves out
                  // everyday items (credits, …) unless they are all there is; the unfolded list keeps the usual order so a
                  // school's BDs and notes stay together.
                  const preview = [...items].sort((a, b) => Number(deficitOf(b.key) > 0) - Number(deficitOf(a.key) > 0));
                  return (
                    <div key={rowKey} className="flex flex-col">
                      <div className="flex items-center gap-2 py-1 @min-[50rem]:gap-3 @min-[50rem]:py-0.5">
                        <div className="flex min-h-7 min-w-0 flex-1 items-center gap-2 @min-[50rem]:w-80 @min-[50rem]:flex-none @min-[50rem]:shrink-0">
                          <span
                            title={kindLabel(source.kind)}
                            className={`w-14 shrink-0 truncate rounded bg-neutral-100 px-1 py-0.5 text-center text-[10px] text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400 ${repeated ? 'opacity-30' : ''}`}
                          >
                            {kindTag(source.kind)}
                          </span>
                          <span className={`truncate ${repeated ? 'opacity-30' : ''}`} title={name}>
                            {name}
                          </span>
                          {isEventKind(source.kind) && (
                            <button
                              type="button"
                              onClick={() => onOpenEvent(source.id)}
                              aria-label={`${name} ${t('ui:settings')}`}
                              title={t('ui:settings')}
                              className="shrink-0 p-1 text-neutral-400 hover:text-blue-600 dark:text-neutral-500 dark:hover:text-blue-400"
                            >
                              <FaGear size={10} />
                            </button>
                          )}
                          {isRankedKind(source.kind) && (
                            <TierPicker
                              value={rowTier(source.kind, source.id)}
                              fallback={TROPHY_TIER[globalConfig(source.kind).trophy]}
                              label={kindLabel(source.kind)}
                              tierLabel={tierLabel}
                              defaultLabel={t('ui:default')}
                              onChange={(tier) => isRankedKind(source.kind) && setRowTier(source.kind, source.id, tier)}
                              disabledTitle={unplanned(source.kind) && !raidDetailConfigs[source.id] ? t('outlook.raidUnplanned') : undefined}
                            />
                          )}
                          {source.kind === 'jfd' && rowOpen !== rowKey && (
                            <button
                              type="button"
                              onClick={() => setRowOpen(rowKey)}
                              title={`${kindLabel(source.kind)} ${t('resources:income.coinsPerRun')}`}
                              className="shrink-0 rounded px-1 tabular-nums text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-300"
                            >
                              {jfdCoinLevel(jfdCoins[source.id] ?? jfdDefaultCoins)}
                            </button>
                          )}
                          {source.kind === 'jfd' && rowOpen === rowKey && (
                            <JfdCoinSelect
                              autoFocus
                              onBlur={() => setRowOpen(null)}
                              value={jfdCoins[source.id] ?? null}
                              fallback={jfdDefaultCoins}
                              defaultLabel={t('ui:default')}
                              onChange={(coins) => {
                                setJfdCoins(source.id, coins);
                                setRowOpen(null);
                              }}
                              ariaLabel={`${kindLabel(source.kind)} ${t('resources:income.coinsPerRun')}`}
                              className={SELECT_CLASS}
                            />
                          )}
                          {source.kind === 'multifloor' && rowOpen !== rowKey && (
                            <button
                              type="button"
                              onClick={() => setRowOpen(rowKey)}
                              title={kindLabel(source.kind)}
                              className="shrink-0 rounded px-1 tabular-nums text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-300"
                            >
                              {floors[source.id] ?? defaultFloor}F
                            </button>
                          )}
                          {source.kind === 'multifloor' && rowOpen === rowKey && (
                            <span className="flex shrink-0 items-center gap-1">
                              <input
                                autoFocus
                                onBlur={() => setRowOpen(null)}
                                type="number"
                                min={0}
                                max={floorCap}
                                value={floors[source.id] ?? ''}
                                placeholder={String(defaultFloor)}
                                onChange={(e) => setFloor(source.id, e.target.value === '' ? null : floorValue(e.target.value))}
                                aria-label={kindLabel(source.kind)}
                                className={FLOOR_CLASS}
                              />
                              F
                            </span>
                          )}
                        </div>
                        {/* The week this total is folded into lists it; here it only says which week that is. */}
                        {repeated && source.span && source.paidIn && (
                          <span className="shrink-0 px-1 text-[11px] tabular-nums text-neutral-400 dark:text-neutral-500">
                            {t('outlook.totalIn', {
                              range: `${shortDate(localDateOf(source.span.start, gmt9))}~${shortDate(localDateOf(source.span.end, gmt9))}`,
                              week: shortDate(source.paidIn),
                            })}
                          </span>
                        )}
                        {/* A row with nothing needed still shows its count (0/N) and unfolds to the "+N" tile. */}
                        {items.length + hidden.length > 0 && !repeated && (
                          <button
                            type="button"
                            onClick={() => toggleIn(setUnfolded, rowKey)}
                            aria-expanded={unfoldedRow}
                            className="flex min-h-7 shrink-0 items-center rounded px-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                          >
                            {/* Pictures only: which items, not how many; the amounts open on click. */}
                            {/* Overlap pictures when the panel is narrow. */}
                            <span className="mr-1.5 flex items-center @min-[50rem]:gap-0.5">
                              {/* Everyday items (credits, stones) only show when nothing else would. */}
                              {(preview.some(({ obvious }) => !obvious) ? preview.filter(({ obvious }) => !obvious) : preview)
                                .flatMap(({ key }) => {
                                  const src = iconSrc(key);
                                  return src ? [{ key, src }] : [];
                                })
                                .slice(0, STACK_ITEMS)
                                .map(({ key, src }, index) => (
                                  <img
                                    key={key}
                                    src={src}
                                    alt=""
                                    className={`h-5 w-5 object-contain @min-[50rem]:h-6 @min-[50rem]:w-6 ${index > 0 ? '-ml-3.5 @min-[50rem]:ml-0' : ''} ${index >= STACK_ITEMS_PHONE ? 'hidden @min-[50rem]:block' : ''}`}
                                  />
                                ))}
                            </span>
                            <span className="tabular-nums text-neutral-400 dark:text-neutral-500">
                              {hidden.length > 0 ? t('outlook.itemKindsOf', { count: items.length, total: items.length + hidden.length }) : t('outlook.itemKinds', { count: items.length })}
                            </span>
                            {unfoldedRow ? <FaChevronUp size={8} className="ml-1 text-neutral-400" /> : <FaChevronDown size={8} className="ml-1 text-neutral-400" />}
                          </button>
                        )}
                      </div>
                      {unfoldedRow && (
                        <div className="flex flex-wrap items-center gap-1 pb-1.5 @min-[50rem]:gap-1.5 @min-[50rem]:pl-[20.75rem] @min-[50rem]:[--item-icon-size:2.75rem]">
                          {items.map(({ key, amount }) => (
                            <button
                              type="button"
                              key={key}
                              title={`${itemName(key)} ${fmt(amount)}`}
                              aria-label={itemName(key)}
                              onClick={() => onOpenItem(key)}
                              className="shrink-0 rounded hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-neutral-800"
                            >
                              {renderItemIcon(key, ICON_SIZE, amount)}
                            </button>
                          ))}
                          {hidden.length > 0 && <HiddenItemsTile count={hidden.length} onClick={onShowAll} style={{ width: 'var(--item-icon-size, 2rem)', height: 'var(--item-icon-size, 2rem)' }} />}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
