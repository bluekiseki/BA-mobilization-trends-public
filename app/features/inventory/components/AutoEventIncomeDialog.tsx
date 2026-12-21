import { Fragment, useCallback, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { localDateOf } from '~/features/inventory/logic/plannerDate';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { useTranslation } from 'react-i18next';
import { FaTimes } from 'react-icons/fa';
import { FaChevronDown } from 'react-icons/fa6';
import type { ParseKeys } from 'i18next';
import type { AutoIncomePlanRow, AutoIncomeResult, AutoIncomeStrategy } from '~/features/event-planner/logic/eventAutoIncome';
import { renderSourceLabel } from '~/features/event-planner/logic/sourceLabel';
import { getLocalizeEtcName } from '~/utils/locale';
import type { Locale } from '~/utils/i18n/config';
import { SHOP_GOODS_KINDS, type ShopGoodsKind } from '~/features/event-planner/logic/shopPurchaseAll';
import { TYPE_DISPLAY_ORDER, type ResourceEntry } from '~/features/inventory/logic/inventoryDashboard';
import { useAutoEventIncome, type AutoIncomeRow } from '~/hooks/useAutoEventIncome';
import { AutoIncomeApFields, SELECT_CLASS } from '~/features/inventory/components/AutoIncomeApFields';
import { useOutsideClick } from '~/hooks/useOutsideClick';
import { getAutoIncomeSettings, setAutoIncomeIncluded, setAutoIncomeMode, useAutoIncomeSettings } from '~/store/planner/autoEventIncomeSettings';
import { useAutoEventIncomeStore } from '~/store/planner/useAutoEventIncomeStore';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';

const STRATEGIES: readonly AutoIncomeStrategy[] = ['fixedOnly', 'repeat'];
const ITEM_ICON_SIZE = 9;
/** Order of the expected yield's kind rows; AP (from the shop or rewards) last. */
const YIELD_KINDS: readonly ShopGoodsKind[] = [...SHOP_GOODS_KINDS, 'AP'];
/** Target picker kinds in the inventory filter's order (valuable first), premium gifts before gifts. */
const TARGET_KINDS: readonly ShopGoodsKind[] = TYPE_DISPLAY_ORDER.flatMap((type): ShopGoodsKind[] => (type === 'Favor' ? ['FavorPremium', 'Favor'] : [type]));
/** Columns before the shop kinds: event, strategy, target, bonus, refills, tactical challenge, AP, details. */
const FIXED_COLUMNS = 8;

// Same labels as the shop planner's bulk purchase buttons.
const SHOP_TYPE_LABEL_KEYS: Partial<Record<ShopGoodsKind, ParseKeys<['planner', 'game']>>> = {
  ExpGrowth: 'game:report',
  Equipment: 'game:equipment',
  TacticalBD: 'planner:label.tacticalBD',
  TechNote: 'planner:label.techNote',
  Opart: 'game:opart',
  Material: 'planner:label.material',
  Favor: 'game:gift',
  FavorPremium: 'planner:inventory.autoIncome.premiumGift',
  Furniture: 'planner:label.furniture',
  Credit: 'game:credit',
  Coin: 'game:coin',
  SecretStone: 'game:eleph',
  AP: 'planner:common.ap',
  Gem: 'game:pyroxene',
};

interface AutoEventIncomeDialogProps {
  events: ScheduleItemV2[];
  today: string;
  now: number;
  getTitle: (item: ScheduleItemV2) => string;
  /** Inventory resources: the repeat targets offered and how the yield is grouped. */
  entries: readonly ResourceEntry[];
  renderItemIcon: (key: string, size: number, amount: number) => ReactNode;
  /** Shows only this event (schedule id) and leaves out the shared settings. */
  focusId?: string | null;
  onClose: () => void;
}

type CheckState = 'checked' | 'unchecked' | 'indeterminate';

function checkState(checked: number, total: number): CheckState {
  return checked === 0 ? 'unchecked' : checked === total ? 'checked' : 'indeterminate';
}

/** A checkbox for a group: checked when all are, a dash when only some are. */
function GroupCheckbox({ state, onChange, label }: { state: CheckState; onChange: (checked: boolean) => void; label: string }) {
  return (
    <input
      type="checkbox"
      ref={(el) => {
        if (el) el.indeterminate = state === 'indeterminate';
      }}
      checked={state === 'checked'}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label}
    />
  );
}

const CELL = 'px-2 py-1.5 align-middle';

export function AutoEventIncomeDialog({ events, today, now, getTitle, entries, renderItemIcon, focusId = null, onClose }: AutoEventIncomeDialogProps) {
  const { t } = useTranslation(['planner', 'ui', 'game', 'resources']);
  const { mode } = useAutoIncomeSettings();
  const updateEvent = useAutoEventIncomeStore((s) => s.updateEvent);
  const { rows: allRows } = useAutoEventIncome({ events, today, now, getTitle });
  const rows = useMemo(() => (focusId ? allRows.filter((row) => row.item.id === focusId) : allRows), [allRows, focusId]);
  // Select-all leaves events with a saved plan alone (those are switched to the estimate one by one), except in the
  // "all" mode, which estimates them too.
  const pickable = mode === 'all' ? rows : rows.filter((row) => !row.hasPlan);
  const includedCount = pickable.filter((row) => row.included).length;
  // Picking an event turns the estimate on and unpicking the last one turns it off, so no separate switch is needed.
  const include = (eventIds: readonly number[], value: boolean) => {
    setAutoIncomeIncluded(eventIds, value);
    const anyLeft = Object.values(getAutoIncomeSettings().included).some(Boolean);
    if (mode === 'off' && value) setAutoIncomeMode('unplanned');
    else if (mode === 'unplanned' && !anyLeft) setAutoIncomeMode('off');
  };
  const entriesByKey = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  // One column per kind of shop goods any picked event sells.
  const shopKinds = useMemo(() => {
    const present = new Set(rows.flatMap((row) => (row.included ? (row.latest?.shopTypes ?? []) : [])));
    return SHOP_GOODS_KINDS.filter((kind) => present.has(kind));
  }, [rows]);
  // Rows a shop kind column's header checkbox toggles: picked events that sell the kind.
  const kindRows = (kind: ShopGoodsKind) => rows.filter((row) => row.included && row.latest?.shopTypes.includes(kind));
  const isKindChecked = (row: AutoIncomeRow, kind: ShopGoodsKind) => row.settings.shopTypes === null || row.settings.shopTypes.includes(kind);
  const setKindForAll = (kind: ShopGoodsKind, checked: boolean) => {
    for (const row of kindRows(kind)) updateEvent(row.eventId, { shopTypes: toggledKinds(row, kind, checked) });
  };

  const strategyLabel = (strategy: AutoIncomeStrategy) => (strategy === 'repeat' ? t('label.repeatedFarming') : t('inventory.autoIncome.fixedOnly'));
  const kindLabel = (kind: ShopGoodsKind) => {
    const key = SHOP_TYPE_LABEL_KEYS[kind];
    return key ? t(key) : kind;
  };

  const heading = focusId && rows[0] ? getTitle(rows[0].item) : t('inventory.autoIncome.title');
  return (
    <div className="fixed inset-0 z-[250] bg-black/30 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div
        className={`relative w-full sm:max-w-6xl ${focusId ? 'max-h-[85vh]' : 'h-[95vh] sm:h-[85vh]'} bg-white dark:bg-neutral-900 border-t sm:border border-neutral-200 dark:border-neutral-700 rounded-t-xl sm:rounded-lg flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 p-4 pb-3 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <h2 className="truncate text-sm font-semibold text-neutral-800 dark:text-neutral-100" title={heading}>
            {heading}
          </h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200" aria-label={t('ui:close')}>
            <FaTimes size={14} />
          </button>
        </div>
        {/* One scroller for settings and table: the settings scroll away on short screens, and as blocks they keep the
            visible width (pinned left) while the wide table scrolls sideways. */}
        <div className="flex-1 overflow-auto">
          <div className="sticky left-0 flex flex-col gap-2 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-700 dark:text-neutral-200">
            {!focusId && <p>{t('inventory.autoIncome.intro')}</p>}
            {!focusId && (
              <>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <AutoIncomeApFields />
                </div>
                <p className="text-neutral-500 dark:text-neutral-400">{t('inventory.autoIncome.fixedOnlyNote')}</p>
                <p className="text-neutral-500 dark:text-neutral-400">{t('inventory.autoIncome.strategyNote')}</p>
                <p className="text-neutral-500 dark:text-neutral-400">{t('inventory.autoIncome.defaultsNote')}</p>
                <p className="text-neutral-500 dark:text-neutral-400">{t('inventory.autoIncome.bonus')}</p>
                <p className="text-amber-700 dark:text-amber-400">{t('inventory.autoIncome.trialNote')}</p>
              </>
            )}
          </div>
          {rows.length === 0 ? (
            <p className="px-4 py-6 text-sm text-neutral-500 dark:text-neutral-400">{t('inventory.autoIncome.empty')}</p>
          ) : (
            <table className="min-w-full text-xs text-neutral-700 dark:text-neutral-200 whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400">
                <tr className="text-left">
                  <th className={`${CELL} sticky left-0 z-20 bg-neutral-50 dark:bg-neutral-800`}>
                    <label className="flex items-center gap-2">
                      <GroupCheckbox
                        state={checkState(includedCount, pickable.length)}
                        onChange={(checked) =>
                          include(
                            pickable.map((row) => row.eventId),
                            checked,
                          )
                        }
                        label={t(includedCount === pickable.length ? 'ui:deselectAll' : 'ui:selectAll')}
                      />
                      {t('game:event')}
                      <span className="tabular-nums font-normal">
                        {includedCount}/{pickable.length}
                      </span>
                    </label>
                  </th>
                  <th className={CELL}>{t('ui.simulationStrategy')}</th>
                  <th className={CELL}>{t('dice_race.targetItem')}</th>
                  <th className={`${CELL} text-right`}>{t('ui.studentBonus')}</th>
                  <th className={CELL}>{t('inventory.autoIncome.pyroRefills')}</th>
                  <th className={CELL}>{t('game:tacticalChallenge')}</th>
                  <th className={`${CELL} text-right`}>{t('ui.resourceEfficiencyPlanSpent')}</th>
                  <th className={CELL}>{t('ui.resourceEfficiencyExpectedAmount')}</th>
                  {shopKinds.map((kind) => {
                    const withKind = kindRows(kind);
                    return (
                      <th key={kind} className={`${CELL} text-center`}>
                        <label className="flex flex-col items-center gap-0.5">
                          {kindLabel(kind)}
                          <GroupCheckbox
                            state={checkState(withKind.filter((row) => isKindChecked(row, kind)).length, withKind.length)}
                            onChange={(checked) => setKindForAll(kind, checked)}
                            label={kindLabel(kind)}
                          />
                        </label>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {rows.map((row) => (
                  <EventRow
                    key={row.item.id}
                    row={row}
                    title={getTitle(row.item)}
                    entriesByKey={entriesByKey}
                    shopKinds={shopKinds}
                    strategyLabel={strategyLabel}
                    kindLabel={kindLabel}
                    renderItemIcon={renderItemIcon}
                    onInclude={(value) => include([row.eventId], value)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

interface EventRowProps {
  row: AutoIncomeRow;
  title: string;
  entriesByKey: ReadonlyMap<string, ResourceEntry>;
  shopKinds: readonly ShopGoodsKind[];
  strategyLabel: (strategy: AutoIncomeStrategy) => string;
  kindLabel: (kind: ShopGoodsKind) => string;
  renderItemIcon: (key: string, size: number, amount: number) => ReactNode;
  onInclude: (included: boolean) => void;
}

/** The event's checked kinds after checking or unchecking one; null (every kind) is spelled out first. */
function toggledKinds(row: AutoIncomeRow, kind: ShopGoodsKind, checked: boolean): ShopGoodsKind[] {
  const current = row.settings.shopTypes ?? row.latest?.shopTypes ?? [];
  return checked ? [...new Set([...current, kind])] : current.filter((value) => value !== kind);
}

/** Item key order within a kind: by category, then id, so tiers of a series sit together. */
function compareKeys(a: string, b: string): number {
  const [typeA, idA] = a.split('_');
  const [typeB, idB] = b.split('_');
  return typeA.localeCompare(typeB) || Number(idA) - Number(idB);
}

/** The plan's yield grouped by item kind (premium gifts apart from gifts); items the inventory does not track are left out. */
function groupYield(totals: Record<string, number>, entriesByKey: ReadonlyMap<string, ResourceEntry>, order: readonly ShopGoodsKind[] = YIELD_KINDS): [ShopGoodsKind, [string, number][]][] {
  const groups = new Map<ShopGoodsKind, [string, number][]>();
  for (const [key, amount] of Object.entries(totals)) {
    const entry = entriesByKey.get(key);
    if (!entry) continue;
    // Eligma (a coin by category) sits with the Elephs it converts into, ahead of them by id.
    const kind: ShopGoodsKind = key === 'Item_23' ? 'SecretStone' : entry.itemType === 'Favor' && entry.rarity >= 3 ? 'FavorPremium' : entry.itemType;
    let list = groups.get(kind);
    if (!list) groups.set(kind, (list = []));
    list.push([key, amount]);
  }
  return order.flatMap((kind) => {
    const list = groups.get(kind);
    return list ? [[kind, list.sort(([a], [b]) => compareKeys(a, b))] as [ShopGoodsKind, [string, number][]]] : [];
  });
}

/** Icons with the amount drawn on each; the icon shows the item name on hover. */
function ItemList({ items, renderItemIcon }: { items: readonly [string, number][]; renderItemIcon: EventRowProps['renderItemIcon'] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {items.map(([key, amount]) => (
        <span key={key}>{renderItemIcon(key, ITEM_ICON_SIZE, amount)}</span>
      ))}
    </div>
  );
}

/** Runs and AP as the event planner's plan list shows them: whole runs, a fraction only below ten. */
/** One value, or `low–high` when the weeks an event runs in differ. */
const rangeLabel = ([low, high]: readonly [number, number]) => (low === high ? String(low) : `${low}–${high}`);

const formatCount = (count: number) => (count >= 10 ? Math.round(count) : Math.round(count * 10) / 10).toLocaleString();

/** Where the plan spends AP and currencies: first clears, each stage or activity with its runs, purchases per currency. */
function PlanRowsList({ result }: { result: AutoIncomeResult }) {
  const { t, i18n } = useTranslation(['planner', 'game', 'ui']);
  const nameOf = (key: string) => getLocalizeEtcName(result.names[key], i18n.language as Locale) || key;
  const label = (row: AutoIncomePlanRow) => {
    if (row.kind === 'clear') return t('ui.resourceEfficiencyClearGroup', { count: row.count });
    if (row.kind === 'shop') return row.costKey ? `${t('ui.resourceEfficiencyStepShop')} · ${nameOf(row.costKey)}` : t('ui.resourceEfficiencyStepShop');
    return row.sourceLabel ? renderSourceLabel(row.sourceLabel, t, nameOf) : '';
  };
  const head = 'text-[11px] text-neutral-500 dark:text-neutral-400';
  return (
    <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 gap-y-0.5 tabular-nums sm:w-fit">
      <span className={head}>{t('ui.resourceEfficiencyPlanStep')}</span>
      <span className={`${head} text-right`}>{t('ui:count')}</span>
      <span className={`${head} text-right`}>{t('ui.resourceEfficiencyPlanSpent')}</span>
      {result.planRows.map((row, i) => {
        const text = label(row);
        return (
          <Fragment key={i}>
            <span className="truncate" title={text}>
              {text}
            </span>
            <span className="text-right">{row.kind === 'clear' ? '–' : formatCount(row.count)}</span>
            <span className="text-right">{row.ap >= 0.5 ? Math.round(row.ap).toLocaleString() : '–'}</span>
          </Fragment>
        );
      })}
    </div>
  );
}

/** The bonus applied to each event currency, in the event's currency order (usually three): 40%/40%/40%. */
function bonusLabel(result: AutoIncomeResult | null): ReactNode {
  const values = Object.values(result?.bonus ?? {});
  if (values.length === 0) return <span className="text-neutral-400 dark:text-neutral-500">-</span>;
  return values.map((value) => `${Math.round(value * 10) / 10}%`).join('/');
}

const PICKER_WIDTH = 288;

interface TargetPickerProps {
  value: string | null;
  targets: readonly ResourceEntry[];
  label: string;
  kindLabel: (kind: ShopGoodsKind) => string;
  renderItemIcon: EventRowProps['renderItemIcon'];
  onChange: (key: string) => void;
}

/** The repeat target as its icon; a click lists the event's farmable items by kind. Fixed to the viewport, as the
 *  table scrolls inside the dialog and would clip a list placed in it. */
function TargetPicker({ value, targets, label, kindLabel, renderItemIcon, onChange }: TargetPickerProps) {
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => setStyle(null), []);
  useOutsideClick(ref, close);
  const current = targets.find((entry) => entry.key === value);
  const groups = useMemo(() => groupYield(Object.fromEntries(targets.map((entry) => [entry.key, 0])), new Map(targets.map((entry) => [entry.key, entry])), TARGET_KINDS), [targets]);
  const toggle = (button: HTMLButtonElement) => {
    if (style) return close();
    const rect = button.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - PICKER_WIDTH - 8));
    // Opens upward when the space below is short.
    const below = window.innerHeight - rect.bottom;
    setStyle(below >= 240 ? { left, top: rect.bottom + 4, maxHeight: below - 12 } : { left, bottom: window.innerHeight - rect.top + 4, maxHeight: rect.top - 12 });
  };
  return (
    <span ref={ref} className="relative">
      <button
        type="button"
        onClick={(e) => toggle(e.currentTarget)}
        aria-expanded={style !== null}
        aria-label={`${label}: ${current?.name ?? '-'}`}
        title={current?.name}
        className="flex items-center gap-1 rounded border border-neutral-300 p-0.5 pr-1 hover:border-neutral-400 dark:border-neutral-600"
      >
        {value ? renderItemIcon(value, 7, 0) : <span className="h-7 w-7" />}
        <FaChevronDown size={8} className="text-neutral-400" />
      </button>
      {style && (
        <span
          style={{ ...style, width: PICKER_WIDTH }}
          className="fixed z-[260] flex flex-col gap-1.5 overflow-y-auto rounded border border-neutral-200 bg-white p-2 whitespace-normal dark:border-neutral-700 dark:bg-neutral-900"
        >
          <span className="shrink-0 truncate font-medium text-neutral-700 dark:text-neutral-200" title={current?.name ?? label}>
            {current?.name ?? label}
          </span>
          {groups.map(([kind, items]) => (
            <span key={kind} className="flex shrink-0 flex-col gap-1 border-t border-neutral-200 pt-1.5 dark:border-neutral-700">
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">{kindLabel(kind)}</span>
              <span className="flex flex-wrap gap-1">
                {items.map(([key]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={key === value}
                    aria-label={targets.find((entry) => entry.key === key)?.name}
                    onClick={() => {
                      onChange(key);
                      close();
                    }}
                    className={`rounded p-0.5 ${key === value ? 'ring-2 ring-blue-500' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
                  >
                    {renderItemIcon(key, 8, 0)}
                  </button>
                ))}
              </span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

function EventRow({ row, title, entriesByKey, shopKinds, strategyLabel, kindLabel, renderItemIcon, onInclude }: EventRowProps) {
  const { t } = useTranslation(['planner', 'resources', 'ui']);
  const updateEvent = useAutoEventIncomeStore((s) => s.updateEvent);
  const { settings, status, eventId, item, latest, planned, included } = row;
  const result = status?.state === 'done' ? status.result : null;
  const targets = useMemo(() => (latest?.selectableKeys ?? []).flatMap((key) => entriesByKey.get(key) ?? []), [latest, entriesByKey]);
  const isChecked = (kind: ShopGoodsKind) => settings.shopTypes === null || settings.shopTypes.includes(kind);
  const toggleKind = (kind: ShopGoodsKind, checked: boolean) => updateEvent(eventId, { shopTypes: toggledKinds(row, kind, checked) });
  const { progress } = row;
  const toggleBought = (kind: ShopGoodsKind, checked: boolean) =>
    updateEvent(eventId, { boughtShopTypes: checked ? [...(progress?.bought ?? []), kind] : (progress?.bought ?? []).filter((bought) => bought !== kind) });
  const [expanded, setExpanded] = useState(false);
  // Stored in KST, shown in the viewer's own dates unless UTC+9 is forced.
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const dates = `${localDateOf(item.startTime, forceGmt9).slice(5).replace('-', '/')}~${localDateOf(item.endTime ?? item.startTime, forceGmt9)
    .slice(5)
    .replace('-', '/')}`;

  return (
    <>
      <tr className={included ? '' : 'text-neutral-500 dark:text-neutral-400'}>
        {/* Pinned so the event stays in view while the table scrolls sideways on narrow screens. */}
        <td className={`${CELL} sticky left-0 z-[5] bg-white dark:bg-neutral-900`}>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={included} onChange={(e) => onInclude(e.target.checked)} aria-label={title} />
            <span className="min-w-0">
              <span className="block max-w-28 sm:max-w-56 truncate font-medium" title={title}>
                {title}
              </span>
              <span className="block text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">{dates}</span>
            </span>
          </label>
          {/* A running event: what is already collected stays out of its income. */}
          {progress && included && !planned && (
            <label
              className="mt-1 flex items-center gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-300"
              title={`${t('inventory.autoIncome.runningNote')}\n${t('ui.resourceEfficiencyClearedStagesHint')}`}
            >
              <input type="checkbox" checked={progress.firstClaimed} onChange={(e) => updateEvent(eventId, { firstClaimed: e.target.checked })} />
              {t('ui.resourceEfficiencyClearedStages')}
            </label>
          )}
        </td>
        {planned ? (
          <td className={CELL} colSpan={FIXED_COLUMNS - 1 + shopKinds.length}>
            {t('resources:assumeAll.eventMode.planner')}
          </td>
        ) : !included ? (
          <td className={CELL} colSpan={FIXED_COLUMNS - 1 + shopKinds.length} />
        ) : (
          <>
            <td className={CELL}>
              <select value={settings.strategy} onChange={(e) => updateEvent(eventId, { strategy: e.target.value as AutoIncomeStrategy })} className={SELECT_CLASS}>
                {STRATEGIES.map((strategy) => (
                  <option key={strategy} value={strategy}>
                    {strategyLabel(strategy)}
                  </option>
                ))}
              </select>
            </td>
            <td className={CELL}>
              {settings.strategy === 'repeat' ? (
                <TargetPicker
                  value={settings.targetKey ?? result?.targetKey ?? latest?.targetKey ?? null}
                  targets={targets}
                  label={t('dice_race.targetItem')}
                  kindLabel={kindLabel}
                  renderItemIcon={renderItemIcon}
                  onChange={(key) => updateEvent(eventId, { targetKey: key })}
                />
              ) : (
                <span className="text-neutral-400 dark:text-neutral-500">-</span>
              )}
            </td>
            <td className={`${CELL} text-right tabular-nums`}>{bonusLabel(result ?? latest)}</td>
            {/* Read only: the event follows the refills of the outlook weeks it runs in. */}
            <td className={`${CELL} text-right tabular-nums`} title={t('inventory.autoIncome.defaultsNote')}>
              {rangeLabel(row.refills.gemRefills)}
            </td>
            <td className={`${CELL} text-right tabular-nums`} title={t('inventory.autoIncome.defaultsNote')}>
              {rangeLabel(row.refills.pvpRefills)}
            </td>
            <td className={`${CELL} text-right tabular-nums`}>
              {status?.state === 'pending' && <span className="text-neutral-500 dark:text-neutral-400">{t('button.simRunning')}</span>}
              {status?.state === 'error' && (
                <span className="text-red-600 dark:text-red-400" title={status.error}>
                  {t('inventory.autoIncome.error')}
                </span>
              )}
              {result && (
                <span
                  className={result.apUsed > result.apBudget + 1 ? 'text-amber-700 dark:text-amber-400' : undefined}
                  title={result.apUsed > result.apBudget + 1 ? t('inventory.autoIncome.overBudget', { budget: Math.round(result.apBudget).toLocaleString() }) : undefined}
                >
                  {Math.round(result.apUsed).toLocaleString()} / {Math.round(result.apBudget).toLocaleString()}
                  {result.approximate && ` (${t('ui.resourceEfficiencyApproximated')})`}
                </span>
              )}
            </td>
            <td className={CELL}>
              {latest && (
                <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} className="text-blue-600 dark:text-blue-400 hover:underline">
                  {expanded ? t('ui:close') : t('ui:details')}
                </button>
              )}
            </td>
            {shopKinds.map((kind) => (
              <td key={kind} className={`${CELL} text-center`}>
                {latest?.shopTypes.includes(kind) ? (
                  <input type="checkbox" checked={isChecked(kind)} onChange={(e) => toggleKind(kind, e.target.checked)} aria-label={kindLabel(kind)} />
                ) : (
                  <span className="text-neutral-300 dark:text-neutral-600">-</span>
                )}
              </td>
            ))}
          </>
        )}
      </tr>
      {expanded && included && latest && (
        <tr>
          <td colSpan={FIXED_COLUMNS + shopKinds.length} className="p-0">
            {/* Pinned to the visible width so the details stay in view however far the table is scrolled sideways. */}
            <div className="sticky left-0 flex w-screen max-w-full sm:w-[min(calc(100vw-2rem),72rem)] flex-col gap-3 px-4 py-3 whitespace-normal bg-neutral-50 dark:bg-neutral-800/50">
              {result ? (
                <>
                  <section className="flex flex-col gap-1">
                    <h3 className="font-semibold text-neutral-600 dark:text-neutral-300">{t('ui.resourceEfficiencyPlanOrder')}</h3>
                    <PlanRowsList result={result} />
                  </section>
                  {/* Everything the plan ends with, wherever it comes from (stages, minigames, shop, missions). */}
                  <section className="flex flex-col gap-1 border-t border-neutral-200 dark:border-neutral-700 pt-3">
                    <h3 className="font-semibold text-neutral-600 dark:text-neutral-300">{t('ui.resourceEfficiencyExpectedAmount')}</h3>
                    <div className="flex flex-col gap-1.5">
                      {groupYield(result.totals, entriesByKey).map(([kind, items]) => (
                        <div key={kind} className="flex items-start gap-2 border-t border-neutral-200 dark:border-neutral-700 pt-1.5 first:border-t-0 first:pt-0">
                          <span className="w-24 shrink-0 pt-2 text-neutral-500 dark:text-neutral-400">{kindLabel(kind)}</span>
                          <ItemList items={items} renderItemIcon={renderItemIcon} />
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              ) : (
                <span className="text-neutral-500 dark:text-neutral-400">{t('button.simRunning')}</span>
              )}
              {/* A running event: shop kinds already bought out are not bought again. */}
              {progress && latest.shopTypes.length > 0 && (
                <section className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 dark:border-neutral-700 pt-3">
                  <span className="font-semibold text-neutral-600 dark:text-neutral-300">{t('inventory.autoIncome.boughtOut')}</span>
                  {latest.shopTypes.map((kind) => (
                    <label key={kind} className="flex items-center gap-1.5">
                      <input type="checkbox" checked={progress.bought.includes(kind)} onChange={(e) => toggleBought(kind, e.target.checked)} />
                      {kindLabel(kind)}
                    </label>
                  ))}
                </section>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
