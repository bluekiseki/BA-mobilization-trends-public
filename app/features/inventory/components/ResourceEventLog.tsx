import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameDay } from '~/hooks/useDisplayTime';
import { StudentAvatar } from './StudentAvatar';
import { useTranslation } from 'react-i18next';
import { formatAnnotationAmount, type TimelineAnnotation } from '~/features/inventory/logic/resourceTimeline';
import { getSourceMeta } from './ResourceTimelineChart';
import { ToggleButton } from '~/components/ui/ToggleButton';

type RawEntry = TimelineAnnotation & { date: string };

export interface GroupedResourceEventLogEntry {
  startDate: string;
  endDate: string;
  count: number;
  entry: RawEntry;
}

export interface ResourceEventLogTotals {
  gain: number;
  spend: number;
  net: number;
  eventCount: number;
  nextDate: string | null;
}

export function groupTimelineAnnotations(perDate: Record<string, TimelineAnnotation[]>): GroupedResourceEventLogEntry[] {
  const buckets = new Map<string, RawEntry[]>();
  for (const [date, entries] of Object.entries(perDate)) {
    for (const entry of entries) {
      const key = `${entry.label}::${entry.source}::${entry.delta}::${entry.range?.join(',') ?? ''}`;
      const bucket = buckets.get(key) ?? [];
      bucket.push({ date, ...entry });
      buckets.set(key, bucket);
    }
  }

  const groups: GroupedResourceEventLogEntry[] = [];
  for (const entries of buckets.values()) {
    entries.sort((a, b) => a.date.localeCompare(b.date));

    let cur: GroupedResourceEventLogEntry | null = null;
    for (const entry of entries) {
      if (cur !== null) {
        const next = new Date(cur.endDate + 'T00:00:00Z');
        next.setUTCDate(next.getUTCDate() + 1);
        const nextDate = next.toISOString().slice(0, 10);
        if (nextDate === entry.date) {
          cur.endDate = entry.date;
          cur.count++;
          continue;
        }
      }
      const newGroup: GroupedResourceEventLogEntry = { startDate: entry.date, endDate: entry.date, count: 1, entry };
      groups.push(newGroup);
      cur = newGroup;
    }
  }

  return groups.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function summarizeGroupedResourceEvents(rows: GroupedResourceEventLogEntry[], startDate: string): ResourceEventLogTotals {
  let gain = 0;
  let spend = 0;
  let eventCount = 0;
  let nextDate: string | null = null;

  for (const row of rows) {
    const totalDelta = row.entry.delta * row.count;
    eventCount += row.count;
    if (totalDelta >= 0) gain += totalDelta;
    else spend += -totalDelta;
    if (nextDate === null && row.endDate >= startDate) {
      nextDate = row.startDate >= startDate ? row.startDate : startDate;
    }
  }

  return { gain, spend, net: gain - spend, eventCount, nextDate };
}

const SOURCE_GROUP_ORDER = ['bounty', 'event', 'raid', 'growth', 'gacha', 'shop', 'other'] as const;
type SourceGroup = (typeof SOURCE_GROUP_ORDER)[number];

/** Existing labels reused for the filter chips. */
const SOURCE_GROUP_LABEL_KEYS: Record<SourceGroup, string> = {
  bounty: 'calendar:campaign.bounty',
  event: 'game:event',
  raid: 'game:raidAndEraid',
  growth: 'resources:eventLabels.growthSpendDefault',
  gacha: 'game:pickup',
  shop: 'planner:common.shop',
  other: 'ui:etc',
};

/** Coarse source group of a log row, used by the filter chips. */
export function sourceGroupOf(source: string | undefined): SourceGroup {
  if (!source) return 'other';
  if (source === 'income_bounty') return 'bounty';
  if (source === 'growth_spend') return 'growth';
  if (source.startsWith('gacha')) return 'gacha';
  if (source.startsWith('event') || source === 'income_event' || source === 'income_eventAuto') return 'event';
  if (source.includes('raid')) return 'raid';
  if (source.includes('shop') || source.includes('exchange') || source === 'purchase' || source === 'income_coinShop') return 'shop';
  return 'other';
}

/** Identifies a log row across renders, so a chart highlight can follow it. */
export const eventRowId = (row: GroupedResourceEventLogEntry) => `${row.startDate}::${row.entry.label}::${row.entry.source ?? ''}`;

export function ResourceEventLogList({
  rows,
  maxHeightClass = 'max-h-48',
  resolveItemLabel,
  activeId,
  onHoverRow,
  onSelectRow,
}: {
  rows: GroupedResourceEventLogEntry[];
  maxHeightClass?: string;
  resolveItemLabel?: (key: string) => string;
  /** Row shown as active (hovered or pinned); only used together with the handlers. */
  activeId?: string | null;
  onHoverRow?: (id: string | null) => void;
  /** Click/Enter on a row. */
  onSelectRow?: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  // i18next's strictly typed `t` rejects keys built at runtime.
  const tDynamic = t as unknown as (key: string, options?: Record<string, unknown>) => string;

  // Rows hidden below the fold fade out at the bottom edge, so the list reads as scrollable.
  const listRef = useRef<HTMLDivElement>(null);
  const gameDay = useGameDay();
  const fmtD = (d: string) => gameDay(d).slice(5).replace('-', '/');
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  // No chip selected shows every row.
  const [selectedGroups, setSelectedGroups] = useState<ReadonlySet<SourceGroup>>(new Set());
  const updateHasMoreBelow = useCallback(() => {
    const el = listRef.current;
    if (el) setHasMoreBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 1);
  }, []);
  useEffect(() => {
    updateHasMoreBelow();
    const el = listRef.current;
    if (!el) return;
    const observer = new ResizeObserver(updateHasMoreBelow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateHasMoreBelow, rows]);

  if (rows.length === 0) return null;

  const presentGroups = SOURCE_GROUP_ORDER.filter((group) => rows.some((row) => sourceGroupOf(row.entry.source) === group));
  const activeGroups = presentGroups.filter((group) => selectedGroups.has(group));
  const visibleRows = activeGroups.length === 0 ? rows : rows.filter((row) => activeGroups.includes(sourceGroupOf(row.entry.source)));
  const toggleGroup = (group: SourceGroup) =>
    setSelectedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });

  return (
    <>
      {presentGroups.length > 1 && (
        <div className="flex flex-wrap gap-1 pb-1">
          {presentGroups.map((group) => {
            const active = activeGroups.includes(group);
            return (
              <ToggleButton key={group} onClick={() => toggleGroup(group)} active={active}>
                {tDynamic(SOURCE_GROUP_LABEL_KEYS[group])} <span className="tabular-nums opacity-70">{rows.filter((row) => sourceGroupOf(row.entry.source) === group).length}</span>
              </ToggleButton>
            );
          })}
        </div>
      )}
      <div
        ref={listRef}
        onScroll={updateHasMoreBelow}
        className={`${maxHeightClass} overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 [scrollbar-width:thin] ${hasMoreBelow ? '[mask-image:linear-gradient(to_bottom,black_calc(100%-32px),transparent)]' : ''}`}
      >
        {visibleRows.map((row, i) => {
          const { startDate, endDate, count, entry } = row;
          const id = eventRowId(row);
          const sourceMeta = getSourceMeta(entry.source);
          const dateLabel = count > 1 ? `${fmtD(startDate)}-${fmtD(endDate)} (${count}d)` : gameDay(startDate);
          const totalDelta = entry.delta * count;
          const resolvedParams =
            entry.labelParams && resolveItemLabel && typeof entry.labelParams.itemKey === 'string'
              ? { ...entry.labelParams, item: resolveItemLabel(entry.labelParams.itemKey), itemKey: undefined }
              : entry.labelParams;
          const displayLabel = entry.labelKey ? (entry.labelKey.includes(':') ? tDynamic(entry.labelKey, resolvedParams) : (resolveItemLabel?.(entry.labelKey) ?? entry.labelKey)) : entry.label;
          return (
            <div
              key={i}
              className={`flex items-center gap-2 py-1 text-xs ${onSelectRow ? `-mx-1 cursor-pointer rounded px-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${activeId === id ? 'bg-neutral-100 dark:bg-neutral-800' : ''}` : ''}`}
              {...(onSelectRow
                ? {
                    role: 'button',
                    tabIndex: 0,
                    onClick: () => onSelectRow(id),
                    onKeyDown: (e: React.KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectRow(id);
                      }
                    },
                    onMouseEnter: () => onHoverRow?.(id),
                    onMouseLeave: () => onHoverRow?.(null),
                    onFocus: () => onHoverRow?.(id),
                    onBlur: () => onHoverRow?.(null),
                  }
                : {})}
            >
              <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: sourceMeta.color }} />
              <span className="font-mono text-neutral-400 dark:text-neutral-500 shrink-0">{dateLabel}</span>
              {typeof entry.labelParams?.studentId === 'number' && <StudentAvatar name={String(entry.labelParams.students ?? '')} studentId={entry.labelParams.studentId} className="h-5 w-5" />}
              <span className="min-w-0 flex-1 line-clamp-2 text-neutral-600 dark:text-neutral-300" title={displayLabel}>
                {displayLabel}
              </span>
              <span
                className={`font-mono tabular-nums shrink-0 ${totalDelta > 0 ? 'text-green-600 dark:text-green-400' : totalDelta < 0 ? 'text-red-500 dark:text-red-400' : 'text-neutral-400 dark:text-neutral-500'}`}
              >
                {formatAnnotationAmount(entry.delta, entry.range, count, i18n.language)}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
