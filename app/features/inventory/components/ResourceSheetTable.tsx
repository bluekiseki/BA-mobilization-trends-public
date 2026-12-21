import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import Tooltip from 'rc-tooltip';
import { FaChevronDown, FaChevronRight, FaSort, FaSortDown, FaSortUp } from 'react-icons/fa6';
import { IoCloseSharp, IoEllipse, IoTriangle, IoTriangleOutline } from 'react-icons/io5';
import { useTranslation } from 'react-i18next';
import type { ResourceEntry } from '~/features/inventory/logic/inventoryDashboard';
import { TYPE_DISPLAY_ORDER } from '~/features/inventory/logic/inventoryDashboard';
import { useTypeLabel } from '~/features/inventory/components/InventoryFilterBar';
import { INCOME_KIND_LABEL_KEYS } from '~/components/item/MaterialItemTable';
import { isCoveredByIncome, type IncomeByKey, type IncomeKind } from '~/utils/itemOutlook';
import { INCOME_KIND_ORDER } from '~/utils/materialTable';
import type { ItemType } from '~/utils/itemType';
import { FUNGIBLE_POOLS, UW_GROWTH_KEYS, computeSubPoolXp, type FungibleSubPool } from '~/utils/groupMaterialNeeds';
import { calcUwMaterialXp } from '~/utils/uwMaterialXp';
import { calculateBlueprintCost, getTierFromEquipmentId } from '~/utils/blueprintUtils';
import type { Student } from '~/types/plannerData';
import { HiddenItemsTile } from './HiddenItemsTile';

export interface SheetSection {
  key: string;
  /** Header row of the section (a student); omitted for the single all-items section. */
  title?: ReactNode;
  entries: ResourceEntry[];
  /** Pool-corrected deficits (reports, enhancement stones), as the grid's status dot uses them. */
  deficitByKey?: Record<string, number>;
  /** The same deficits with all expected income owned: gear that incoming universal blueprints make up reads as covered. */
  incomeDeficitByKey?: Record<string, number>;
  /** One student's section: the deficits of all selected students together, so a need the inventory covers alone but
   * not alongside the others is marked. `incomeDeficitByKey` is the same with all expected income owned. */
  combined?: { deficitByKey: Record<string, number>; incomeDeficitByKey: Record<string, number> };
  /** Unique weapon materials: the whole inventory (tiers may be filtered out of `entries`) and the plans' XP demand by weapon type. */
  uw?: { inventory: Record<string, number>; demand: Partial<Record<Student['WeaponType'], number>> };
  /** Items "needed only" leaves out: each kind ends with a "+N" tile offering to show them. */
  hidden?: { entries: ResourceEntry[]; onShowAll: () => void };
}

type SortColumn = 'owned' | 'needed' | 'obtainable' | 'deficit';
type SortState = { column: SortColumn; dir: 'desc' | 'asc' } | null;

interface ResourceSheetTableProps {
  sections: SheetSection[];
  /** Split each section into item kinds with a header row per kind. */
  groupByType: boolean;
  showTarget: boolean;
  incomeByKey: IncomeByKey;
  /** The whole inventory: a pool's XP total counts every tier owned, including tiers with no goal that are not listed. */
  inventory: Record<string, number>;
  /** Most of each item that unspent coins could still buy; shown as a range on top of the counted income. */
  optionalByKey?: Record<string, number>;
  renderItemIcon: (key: string, size: number, amount: number) => ReactNode;
  activeKey: string | null;
  onOpenItem: (key: string) => void;
  emptyMessage: string;
}

const CELL = 'w-20 px-2 py-1 text-right tabular-nums';
const ICON_SIZE = 7;

type DeficitStatus = 'met' | 'income' | 'purchase' | 'shared' | 'short';

const STATUS_ICON = {
  met: IoEllipse,
  income: IoTriangle,
  purchase: IoTriangleOutline,
  shared: IoTriangleOutline,
  short: IoCloseSharp,
};

const statusColor = (status: DeficitStatus) => (status === 'short' || status === 'shared' ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400');

function StatusIndicator({ status, label }: { status: DeficitStatus; label: string }) {
  const Icon = STATUS_ICON[status];
  return (
    <Tooltip placement="top" trigger={['hover', 'click']} overlay={label}>
      <button type="button" aria-label={label} onClick={(event) => event.stopPropagation()} className="-m-1 shrink-0 rounded p-1 focus-visible:outline-2">
        <Icon className="size-4" aria-hidden />
      </button>
    </Tooltip>
  );
}

const STATUS_LABEL_KEYS = {
  met: 'planner:equipment.inventorySufficient',
  income: 'planner:materialTable.coveredByIncome',
  purchase: 'planner:materialTable.coveredByPurchase',
  shared: 'planner:equipment.inventoryDeficient',
  short: 'planner:equipment.inventoryDeficient',
} as const satisfies Record<DeficitStatus, string>;

// Tiers that trade 1:1 by XP get a total row under their last tier, so a per-tier shortfall the other tiers make up reads right.
const XP_POOLS: { labelKey: 'game:report' | 'game:equipEnh'; pool: FungibleSubPool }[] = [
  { labelKey: 'game:report', pool: FUNGIBLE_POOLS.xpReports[0] },
  { labelKey: 'game:equipEnh', pool: FUNGIBLE_POOLS.equipEnh[0] },
];
const POOLED_KEYS = new Set(Object.values(FUNGIBLE_POOLS).flatMap((pools) => pools.flatMap((pool) => pool.keys)));

const hasUwDemand = (uw: SheetSection['uw']) => !!uw && Object.values(uw.demand).some((xp) => xp > 0);

const formatNumber = (value: number) => (Math.abs(value) >= 10 || Number.isInteger(value) ? Math.round(value) : Math.round(value * 10) / 10).toLocaleString();

function incomeByKind(incomeByKey: IncomeByKey, key: string): Partial<Record<IncomeKind, number>> {
  const totals: Partial<Record<IncomeKind, number>> = {};
  for (const income of incomeByKey[key] ?? []) totals[income.kind] = (totals[income.kind] ?? 0) + income.amount;
  return totals;
}

/** Spreadsheet view of the inventory: one row per item, its goal, expected income (by source in the tooltip) and what is still missing. */
export function ResourceSheetTable({ sections, groupByType, showTarget, incomeByKey, inventory, optionalByKey, renderItemIcon, activeKey, onOpenItem, emptyMessage }: ResourceSheetTableProps) {
  const { t } = useTranslation(['planner', 'ui', 'game', 'calendar']);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggleCollapsed = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const typeLabel = useTypeLabel();

  const columnCount = 3 + (showTarget ? 2 : 0);

  const [sort, setSort] = useState<SortState>(null);
  // Excel-like: a click sorts high to low, the next low to high, the third restores the item order.
  const cycleSort = (column: SortColumn) => setSort((prev) => (prev?.column !== column ? { column, dir: 'desc' } : prev.dir === 'desc' ? { column, dir: 'asc' } : null));

  const rowValues = (entry: ResourceEntry, deficitByKey: Record<string, number> | undefined) => {
    const income = incomeByKind(incomeByKey, entry.key);
    const obtainable = Object.values(income).reduce((sum, amount) => sum + amount, 0);
    const poolDeficit = deficitByKey && entry.key in deficitByKey ? deficitByKey[entry.key] : null;
    const deficit = poolDeficit ?? Math.max(entry.needed - entry.owned, 0);
    return { income, obtainable, poolDeficit, deficit };
  };

  const renderRow = (entry: ResourceEntry, { deficitByKey, incomeDeficitByKey, combined }: SheetSection) => {
    const { income, obtainable, poolDeficit, deficit } = rowValues(entry, deficitByKey);
    const optional = optionalByKey?.[entry.key] ?? 0;
    const incomeDeficit = incomeDeficitByKey?.[entry.key];
    const coveredByIncome = deficit > 0 && (isCoveredByIncome(deficit, incomeByKey[entry.key]) || (incomeDeficit !== undefined && incomeDeficit <= 0));
    // Only reachable if the coins go to this item, so it is marked apart from counted income.
    const coveredByPurchase = deficit > 0 && !coveredByIncome && optional > 0 && deficit <= obtainable + optional;
    let status: DeficitStatus = deficit <= 0 ? 'met' : coveredByIncome ? 'income' : coveredByPurchase ? 'purchase' : 'short';
    let statusLabel = t(STATUS_LABEL_KEYS[status]);
    // Enough for this student alone but not for every selected student together: income may still close the gap.
    const combinedDeficit = combined?.deficitByKey[entry.key] ?? 0;
    if (status === 'met' && combinedDeficit > 0) {
      const combinedIncomeDeficit = combined?.incomeDeficitByKey[entry.key];
      const combinedByIncome = isCoveredByIncome(combinedDeficit, incomeByKey[entry.key]) || (combinedIncomeDeficit !== undefined && combinedIncomeDeficit <= 0);
      status = combinedByIncome ? 'income' : 'shared';
      const shortage = t('planner:inventory.combinedShortage', { amount: formatNumber(combinedDeficit) });
      statusLabel = combinedByIncome ? `${t(STATUS_LABEL_KEYS.income)} · ${shortage}` : shortage;
    }
    const showDeficit = entry.needed > 0 || poolDeficit !== null;
    // Gear the universal blueprints make up for: the owned/target gap minus what is still missing, and the blueprints
    // that takes at the tier's exchange cost.
    const byBlueprint = entry.itemType === 'Equipment' && poolDeficit !== null && !POOLED_KEYS.has(entry.key) ? Math.max(entry.needed - entry.owned, 0) - poolDeficit : 0;
    const blueprintsSpent = byBlueprint * calculateBlueprintCost(getTierFromEquipmentId(Number(entry.key.slice('Equipment_'.length))));
    const incomeTitle = INCOME_KIND_ORDER.flatMap((kind) => (income[kind] ? [`${t(INCOME_KIND_LABEL_KEYS[kind])} ${formatNumber(income[kind])}`] : []));
    if (optional > 0) incomeTitle.push(t('planner:materialTable.optionalBuy', { amount: formatNumber(optional) }));
    const active = entry.key === activeKey;
    return (
      <tr key={entry.key} onClick={() => onOpenItem(entry.key)} className={`group cursor-pointer ${active ? 'bg-blue-50 dark:bg-blue-950' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800'}`}>
        {/* Pinned so the item stays in view while the numbers scroll sideways on narrow screens. */}
        <td className={`sticky left-0 z-[1] px-2 py-1 ${active ? 'bg-blue-50 dark:bg-blue-950' : 'bg-neutral-50 dark:bg-neutral-900 group-hover:bg-neutral-100 dark:group-hover:bg-neutral-800'}`}>
          <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0">{renderItemIcon(entry.key, ICON_SIZE, 0)}</span>
            <span className="block min-w-0 truncate text-left" title={entry.name}>
              {entry.name}
            </span>
            {byBlueprint > 0 && (
              <span
                className="shrink-0 rounded bg-blue-50 px-1 text-[10px] text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                title={`${t('planner:equipment.universalBlueprint')} ${t('planner:equipment.blueprintTotalUsed', { count: blueprintsSpent })} → ${entry.name} ${formatNumber(byBlueprint)}`}
              >
                {t('planner:equipment.universalBlueprint')} {t('planner:equipment.blueprintSheets', { count: blueprintsSpent })}
              </span>
            )}
          </span>
        </td>
        <td className={CELL}>{formatNumber(entry.owned)}</td>
        {showTarget && <td className={CELL}>{entry.needed > 0 ? formatNumber(entry.needed) : ''}</td>}
        <td className={`${CELL} whitespace-nowrap`} title={incomeTitle.join(' · ') || undefined}>
          {obtainable > 0 && formatNumber(obtainable)}
          {optional > 0 && <span className="text-neutral-500 dark:text-neutral-400">{`${obtainable > 0 ? '~' : '0~'}${formatNumber(obtainable + optional)}`}</span>}
        </td>
        {showTarget && (
          <td className={`${CELL} font-semibold ${statusColor(status)}`}>
            {showDeficit && (
              <span className="flex items-center justify-end gap-1.5">
                {formatNumber(deficit)}
                <StatusIndicator status={status} label={statusLabel} />
              </span>
            )}
          </td>
        )}
      </tr>
    );
  };

  const renderPoolRow = ({ labelKey, pool }: (typeof XP_POOLS)[number], entries: ResourceEntry[]) => {
    const amounts = (pick: (entry: ResourceEntry) => number) => Object.fromEntries(entries.map((entry) => [entry.key, pick(entry)]));
    const ownedXp = computeSubPoolXp(pool, Object.fromEntries(pool.keys.map((key) => [key, inventory[key] ?? 0])));
    const neededXp = computeSubPoolXp(
      pool,
      amounts((entry) => entry.needed),
    );
    const incomeXp = computeSubPoolXp(pool, Object.fromEntries(pool.keys.map((key) => [key, (incomeByKey[key] ?? []).reduce((sum, income) => sum + income.amount, 0)])));
    const deficitXp = Math.max(neededXp - ownedXp, 0);
    const status: DeficitStatus = deficitXp <= 0 ? 'met' : deficitXp <= incomeXp ? 'income' : 'short';
    const label = `${t(labelKey)} ${t('ui:total')} (XP)`;
    return (
      <tr key={`pool-${labelKey}`} className="border-t border-neutral-300 bg-neutral-100 font-semibold dark:border-neutral-600 dark:bg-neutral-800">
        <td className="sticky left-0 z-[1] bg-neutral-100 px-2 py-1.5 dark:bg-neutral-800">
          <span className="block truncate" title={label}>
            {label}
          </span>
        </td>
        <td className={CELL}>{formatNumber(ownedXp)}</td>
        {showTarget && <td className={CELL}>{neededXp > 0 ? formatNumber(neededXp) : ''}</td>}
        <td className={CELL}>{incomeXp > 0 ? formatNumber(incomeXp) : ''}</td>
        {showTarget && (
          <td className={`${CELL} ${statusColor(status)}`}>
            {neededXp > 0 && (
              <span className="flex items-center justify-end gap-1.5">
                {formatNumber(deficitXp)}
                <StatusIndicator status={status} label={t(STATUS_LABEL_KEYS[status])} />
              </span>
            )}
          </td>
        )}
      </tr>
    );
  };

  // Unique weapon materials as XP with the weapon-type bonus, as the grid's summary: each series covers its own weapon
  // types and their leftovers and firing pins cover the rest.
  const renderUwRow = ({ inventory, demand }: NonNullable<SheetSection['uw']>) => {
    const own = calcUwMaterialXp(inventory, demand);
    const withIncome = calcUwMaterialXp(
      Object.fromEntries([...UW_GROWTH_KEYS].map((key) => [key, (inventory[key] ?? 0) + (incomeByKey[key] ?? []).reduce((sum, income) => sum + income.amount, 0)])),
      demand,
    );
    const ownedXp = own.effectiveOwned + own.surplus;
    const incomeXp = withIncome.effectiveOwned + withIncome.surplus - ownedXp;
    const status: DeficitStatus = own.deficit <= 0 ? 'met' : withIncome.deficit <= 0 ? 'income' : 'short';
    const label = `${t('planner:label.uwEnh')} ${t('ui:total')} (XP)`;
    return (
      <tr key="pool-uw" className="border-t border-neutral-300 bg-neutral-100 font-semibold dark:border-neutral-600 dark:bg-neutral-800">
        <td className="sticky left-0 z-[1] bg-neutral-100 px-2 py-1.5 dark:bg-neutral-800">
          <span className="block truncate" title={`${label}\n${t('planner:inventory.uwSummaryTooltip')}`}>
            {label}
          </span>
        </td>
        <td className={CELL}>{formatNumber(ownedXp)}</td>
        {showTarget && <td className={CELL}>{own.required > 0 ? formatNumber(own.required) : ''}</td>}
        <td className={CELL}>{incomeXp > 0 ? formatNumber(incomeXp) : ''}</td>
        {showTarget && (
          <td className={`${CELL} ${statusColor(status)}`}>
            {own.required > 0 && (
              <span className="flex items-center justify-end gap-1.5">
                {formatNumber(own.deficit)}
                <StatusIndicator status={status} label={t(STATUS_LABEL_KEYS[status])} />
              </span>
            )}
          </td>
        )}
      </tr>
    );
  };

  const sortValue = (entry: ResourceEntry, deficitByKey: Record<string, number> | undefined, column: SortColumn) => {
    if (column === 'owned') return entry.owned;
    if (column === 'needed') return entry.needed;
    const values = rowValues(entry, deficitByKey);
    return column === 'obtainable' ? values.obtainable : values.deficit;
  };

  // Each XP pool's total goes right after the last of its tiers in the table (wherever the sort puts it).
  // A section that does not list the unique weapon materials (one student's) still gets their XP row at its end.
  const renderBody = (blockEntries: ResourceEntry[], section: SheetSection, withUwTotal: boolean) => {
    const { deficitByKey, uw } = section;
    const entries = sort
      ? blockEntries
          .map((entry, index) => ({ entry, index, value: sortValue(entry, deficitByKey, sort.column) }))
          .sort((a, b) => (sort.dir === 'desc' ? b.value - a.value : a.value - b.value) || a.index - b.index)
          .map(({ entry }) => entry)
      : blockEntries;
    const rows = entries.flatMap((entry, index) => {
      const row = renderRow(entry, section);
      const xpPool = XP_POOLS.find(({ pool }) => pool.keys.includes(entry.key));
      const lastOfPool = xpPool && !entries.slice(index + 1).some((next) => xpPool.pool.keys.includes(next.key));
      if (lastOfPool) return [row, renderPoolRow(xpPool, entries)];
      const lastUw = uw && UW_GROWTH_KEYS.has(entry.key) && !entries.slice(index + 1).some((next) => UW_GROWTH_KEYS.has(next.key));
      return lastUw ? [row, renderUwRow(uw)] : [row];
    });
    return withUwTotal && uw && !entries.some((entry) => UW_GROWTH_KEYS.has(entry.key)) ? [...rows, renderUwRow(uw)] : rows;
  };

  const sortHeader = (column: SortColumn, label: string) => {
    const active = sort?.column === column;
    const Icon = !active ? FaSort : sort.dir === 'desc' ? FaSortDown : FaSortUp;
    return (
      <th className={`${CELL} font-semibold`} aria-sort={!active ? 'none' : sort.dir === 'desc' ? 'descending' : 'ascending'}>
        <button
          type="button"
          onClick={() => cycleSort(column)}
          className={`inline-flex items-center gap-1 hover:text-neutral-900 dark:hover:text-white ${active ? 'text-neutral-900 dark:text-white' : ''}`}
        >
          {label}
          <Icon className={`h-2.5 w-2.5 shrink-0 ${active ? '' : 'opacity-40'}`} aria-hidden />
        </button>
      </th>
    );
  };

  const numberColumns = columnCount - 1;
  const colgroup = (
    <colgroup>
      <col />
      {Array.from({ length: numberColumns }, (_, index) => (
        <col key={index} className="w-20 sm:w-24" />
      ))}
    </colgroup>
  );
  // Both halves share the fixed layout so the detached header lines up with the body columns.
  const tableClass = 'w-full table-fixed text-xs text-neutral-800 dark:text-neutral-100 whitespace-nowrap';
  const tableStyle = { minWidth: `${10 + numberColumns * 5}rem` };

  const blocks = sections.flatMap((section) => {
    const hiddenEntries = section.hidden?.entries ?? [];
    if (!groupByType)
      return section.entries.length > 0 || hiddenEntries.length > 0 || hasUwDemand(section.uw)
        ? [{ key: section.key, section, label: t('ui:item'), entries: section.entries, hiddenCount: hiddenEntries.length }]
        : [];
    const byType = new Map<ItemType, ResourceEntry[]>();
    for (const entry of section.entries) {
      const list = byType.get(entry.itemType);
      if (list) list.push(entry);
      else byType.set(entry.itemType, [entry]);
    }
    const hiddenByType = new Map<ItemType, number>();
    for (const entry of hiddenEntries) hiddenByType.set(entry.itemType, (hiddenByType.get(entry.itemType) ?? 0) + 1);
    return TYPE_DISPLAY_ORDER.flatMap((type) => {
      const entries = byType.get(type) ?? [];
      const hiddenCount = hiddenByType.get(type) ?? 0;
      return entries.length > 0 || hiddenCount > 0 ? [{ key: `${section.key}-${type}`, section, label: typeLabel[type], entries, hiddenCount }] : [];
    });
  });

  if (blocks.length === 0) return <p className="py-10 text-center text-sm text-neutral-400 dark:text-neutral-500">{emptyMessage}</p>;

  // One table per item kind, each with its own header that sticks under the site navigation (h-14) while the table is in view.
  return (
    <div className="flex flex-col gap-4">
      {blocks.map((block, index) => {
        const isCollapsed = collapsed.has(block.key);
        return (
          <Fragment key={block.key}>
            {block.section.title && blocks[index - 1]?.section !== block.section && <div className="flex items-center gap-2 px-2 pt-2 text-sm font-bold">{block.section.title}</div>}
            <SheetBlock
              collapsed={isCollapsed}
              header={
                <table className={tableClass} style={tableStyle}>
                  {colgroup}
                  <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400">
                    <tr>
                      <th className="sticky left-0 z-[2] bg-neutral-100 dark:bg-neutral-800 px-2 py-1.5 text-left font-semibold text-neutral-700 dark:text-neutral-200">
                        <button
                          type="button"
                          onClick={() => toggleCollapsed(block.key)}
                          aria-expanded={!isCollapsed}
                          className="flex w-full min-w-0 items-center gap-1.5 text-left hover:text-neutral-900 dark:hover:text-white"
                        >
                          {isCollapsed ? <FaChevronRight className="h-2.5 w-2.5 shrink-0" aria-hidden /> : <FaChevronDown className="h-2.5 w-2.5 shrink-0" aria-hidden />}
                          <span className="truncate" title={block.label}>
                            {block.label}
                          </span>
                          <span className="shrink-0 font-normal tabular-nums text-neutral-500 dark:text-neutral-400">
                            {block.hiddenCount > 0 ? `${block.entries.length}/${block.entries.length + block.hiddenCount}` : block.entries.length}
                          </span>
                        </button>
                      </th>
                      {sortHeader('owned', t('ui:current'))}
                      {showTarget && sortHeader('needed', t('ui:target'))}
                      {sortHeader('obtainable', t('planner:materialTable.obtainable'))}
                      {showTarget && sortHeader('deficit', t('planner:materialTable.deficit'))}
                    </tr>
                  </thead>
                </table>
              }
            >
              <table className={tableClass} style={tableStyle}>
                {colgroup}
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {renderBody(block.entries, block.section, !groupByType && hasUwDemand(block.section.uw))}
                  {block.hiddenCount > 0 && block.section.hidden && (
                    <tr>
                      <td colSpan={columnCount} className="bg-neutral-50 px-2 py-1 dark:bg-neutral-900">
                        {/* Stays at the left edge while the table scrolls sideways. */}
                        <div className="sticky left-2 w-fit">
                          <HiddenItemsTile count={block.hiddenCount} onClick={block.section.hidden.onShowAll} className="h-6 px-2" />
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </SheetBlock>
          </Fragment>
        );
      })}
    </div>
  );
}

/** A table body that scrolls sideways on narrow screens, with its header kept outside the scroller so it can stick vertically. */
function SheetBlock({ header, collapsed, children }: { header: ReactNode; collapsed: boolean; children: ReactNode }) {
  const headerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // A folded table has no body to follow, and a reopened one starts at the left edge.
  useEffect(() => {
    if (headerRef.current) headerRef.current.scrollLeft = bodyRef.current?.scrollLeft ?? 0;
  }, [collapsed]);
  return (
    <div>
      <div ref={headerRef} className="sticky top-14 z-[3] overflow-hidden">
        {header}
      </div>
      {!collapsed && (
        <div
          ref={bodyRef}
          className="overflow-x-auto"
          onScroll={(event) => {
            if (headerRef.current) headerRef.current.scrollLeft = event.currentTarget.scrollLeft;
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
