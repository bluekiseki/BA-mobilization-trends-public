import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import Tooltip from 'rc-tooltip';
import { FiChevronDown, FiChevronUp } from 'react-icons/fi';
import { RemainingTime } from '~/components/common/RemainingTime';
import type { Terrain } from '~/components/raid/teran';
import { SheetIcon } from '~/components/common/SheetIcon';
import { useIsHydrated } from '~/hooks/useIsHydrated';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import type { Student } from '~/types/plannerData';
import type { GameServer } from '~/types/data';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import type { Locale } from '~/utils/i18n/config';
import { localeLink } from '~/utils/localeLink';
import { getArmorDisplayName, getItemLabel, getItemTitle, getMLText } from '~/utils/scheduleDisplay';
import { CAMPAIGN_COLORS, TRACK_COLORS } from './gantt/constants';
import { ArmorIcon, GanttTerrainIcon } from './gantt/GanttRenderers';
import { groupByWeek, weekOffsetOf, weekStartAt, type WeekGroup } from './scheduleWeeks';
import { layoutGanttLines, timeToY, type GanttLine, type GanttRowInput, type TimeAnchor } from './scheduleListGantt';

// Tracks listed, in the Gantt's order, with the label used when the item type has none of its own
const LIST_TRACKS = [
  { keys: ['raid'], label: 'game:raid' },
  { keys: ['event'], label: 'game:event' },
  { keys: ['campaign'], label: 'game:campaign' },
  { keys: ['pickup'], label: 'game:pickup' },
  { keys: ['multifloor'], label: 'game:multifloor' },
  { keys: ['mainstory', 'ministory'], label: 'game:story' },
  { keys: ['patch'], label: 'calendar:track.patch' },
  { keys: ['misc'], label: 'ui:etc' },
  { keys: ['maintenance'], label: 'calendar:track.maintenance' },
] as const;

const DAY_MS = 24 * 3600_000;
const GMT9_OFFSET_MS = 9 * 3600_000;

interface ListEntry {
  item: ScheduleItemV2;
  trackLabel: string;
  start: number;
  end: number;
}

interface ScheduleListProps {
  tracks: Record<string, ScheduleItemV2[]>;
  server: GameServer;
  studentData: Record<number, Student> | null;
  /** Full extent of the schedule data, which bounds how far the list can page */
  dataExtent: { min: number; max: number };
  /** Loads the schedule around `target` when it is outside the loaded range (shared with the Gantt) */
  ensureRange: (target: number) => Promise<boolean>;
  /** Scroll request from the page controls (month picker, Now); `key` changes on every request */
  jump: { ms: number; key: number } | null;
  /** Called once a jump has been carried out (or given up), so the parent can drop it */
  onJumpHandled: () => void;
  /** Reports the start of the week at the top of the viewport, for the month picker */
  onVisibleTimeChange: (ms: number) => void;
}

// Room left above a week header for the site header when scrolling to it
const JUMP_GIVE_UP_MS = 5000;
const SCROLL_TOP_MARGIN_PX = 72;

// Weeks shown at first (current week and the next ones), and how many each earlier/later step adds
const INITIAL_WEEKS = 8;
const PAGE_WEEKS = 4;
// How far below the viewport the end of the list may be when the next weeks are added
const LATER_PREFETCH_MARGIN = '0px 0px 800px 0px';

/** The same color the item's Gantt bar uses (campaign bars are colored by campaign type), as a hex value. */
function colorOf(item: ScheduleItemV2): string {
  const colorClass = item.type === 'campaign' ? (CAMPAIGN_COLORS[item.details?.campaignType ?? ''] ?? CAMPAIGN_COLORS.default) : (TRACK_COLORS[item.type] ?? '');
  return /#[0-9a-fA-F]{3,8}/.exec(colorClass)?.[0] ?? '#737373';
}

/** Pick-ups of the same period are one row: their students are listed together. */
function mergeSamePeriodPickups(items: readonly ScheduleItemV2[]): ScheduleItemV2[] {
  const byPeriod = new Map<string, ScheduleItemV2>();
  for (const item of items) {
    const key = `${item.startTime}|${item.endTime}`;
    const merged = byPeriod.get(key);
    if (!merged) {
      byPeriod.set(key, item);
      continue;
    }
    byPeriod.set(key, {
      ...merged,
      id: `${merged.id}+${item.id}`,
      details: {
        ...merged.details,
        students: [...(merged.details?.students ?? []), ...(item.details?.students ?? [])],
        // Any predicted part makes the whole row a prediction
        prediction: merged.details?.prediction === true || item.details?.prediction === true,
      },
    });
  }
  return [...byPeriod.values()];
}

function DrillRule({ stage, description }: { stage: 3 | 4; description: string }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Touch screens fire no mouseleave/blur, so a tap elsewhere closes the tooltip.
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!buttonRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <Tooltip placement="top" trigger={['hover', 'focus']} visible={open} onVisibleChange={setOpen} overlay={<span className="text-xs">{description}</span>}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`${stage}. ${description}`}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
        className="grid size-6 shrink-0 place-items-center rounded border border-neutral-300 text-xs font-semibold text-neutral-700 dark:border-neutral-600 dark:text-neutral-200"
      >
        {stage}
      </button>
    </Tooltip>
  );
}

interface GanttLayout {
  lines: GanttLine[];
  laneCount: number;
  nowY: number | null;
  weekTops: number[];
}

const WEEK_MS = 7 * DAY_MS;

/** Upcoming schedule grouped by game week: the current week, then +1, +2, ... (earlier weeks on request) */
export function ScheduleList({ tracks, server, studentData, dataExtent, ensureRange, jump, onJumpHandled, onVisibleTimeChange }: ScheduleListProps) {
  const { t, i18n } = useTranslation(['calendar', 'game', 'ui', 'common']);
  const locale = i18n.language as Locale;
  // Fixed at mount so the grouping does not move while the page is open
  const [now] = useState(() => Date.now());
  // Schedule times are KST instants. The server cannot know the viewer's timezone, so it renders KST and the
  // viewer's local time replaces it once hydrated, unless UTC+9 is forced.
  // With UTC+9 forced the server's KST rendering is kept.
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated() && !forceGmt9;
  const weekdayFormat = new Intl.DateTimeFormat(locale.replace('_', '-'), { weekday: 'short', ...(hydrated ? {} : { timeZone: 'Asia/Seoul' }) });
  const partsOf = (ms: number) => {
    const d = new Date(hydrated ? ms : ms + GMT9_OFFSET_MS);
    const [year, month, date, hours, minutes] = hydrated
      ? [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]
      : [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()];
    return { year, day: `${month + 1}/${date}`, time: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`, weekday: weekdayFormat.format(new Date(ms)) };
  };
  // Week range with the year, which matters once earlier weeks or far months are shown
  const formatWeekRange = (startMs: number) => {
    const first = partsOf(startMs);
    const last = partsOf(startMs + 6 * DAY_MS);
    return `${first.year}/${first.day} – ${last.year !== first.year ? `${last.year}/` : ''}${last.day}`;
  };
  const formatDateTime = (ms: number) => {
    const { day, time } = partsOf(ms);
    return `${day} ${time}`;
  };

  const entries: ListEntry[] = LIST_TRACKS.flatMap(({ keys, label }) =>
    (keys as readonly string[]).flatMap((key) =>
      (key === 'pickup' ? mergeSamePeriodPickups(tracks[key] ?? []) : (tracks[key] ?? [])).map((item): ListEntry => {
        const start = new Date(item.startTime).getTime();
        return { item, trackLabel: getItemLabel(item, i18n) ?? t(label), start, end: item.details?.isPointEvent ? start + 1 : new Date(item.endTime).getTime() };
      }),
    ),
  );
  // Shown weeks, as offsets from the current week (inclusive)
  const [fromOffset, setFromOffset] = useState(0);
  const [toOffset, setToOffset] = useState(INITIAL_WEEKS - 1);
  // By default only what is running or still ahead shows; once earlier weeks are opened, ended items show too
  const visibleEntries = fromOffset === 0 ? entries.filter((entry) => entry.end > now) : entries;
  const weeks = groupByWeek(visibleEntries, now, server, (entry) => entry).filter((week) => week.offset >= fromOffset && week.offset <= toOffset);
  const canShowEarlier = weekStartAt(now, server, fromOffset) > dataExtent.min;
  const canShowLater = weekStartAt(now, server, toOffset + 1) <= dataExtent.max;
  const showEarlier = () => {
    const next = fromOffset - PAGE_WEEKS;
    setFromOffset(next);
    void ensureRange(weekStartAt(now, server, next));
  };
  // Later weeks are added while scrolling. One step at a time: the list grows only once its data is in, and a failed
  // load stops the automatic steps until the button is pressed.
  const [laterStatus, setLaterStatus] = useState<'idle' | 'loading' | 'failed'>('idle');
  const laterButtonRef = useRef<HTMLButtonElement>(null);
  const showLater = useCallback(async () => {
    const next = toOffset + PAGE_WEEKS;
    setLaterStatus('loading');
    const loaded = await ensureRange(weekStartAt(now, server, next + 1));
    if (loaded) setToOffset((current) => Math.max(current, next));
    setLaterStatus(loaded ? 'idle' : 'failed');
  }, [toOffset, now, server, ensureRange]);
  useEffect(() => {
    const button = laterButtonRef.current;
    if (!button || !canShowLater || laterStatus !== 'idle') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void showLater();
      },
      { rootMargin: LATER_PREFETCH_MARGIN },
    );
    observer.observe(button);
    return () => observer.disconnect();
  }, [canShowLater, laterStatus, showLater]);

  // Jump from the page controls: widen the shown weeks to include the target week, then scroll to it once rendered
  const [pendingScroll, setPendingScroll] = useState<number | null>(null);
  const [handledJumpKey, setHandledJumpKey] = useState<number | null>(null);
  if (jump && jump.key !== handledJumpKey) {
    // Adjusting state while rendering (React's pattern for reacting to a changed prop)
    setHandledJumpKey(jump.key);
    const offset = weekOffsetOf(jump.ms, now, server);
    setFromOffset(Math.min(fromOffset, offset));
    setToOffset(Math.max(toOffset, offset + PAGE_WEEKS - 1));
    setPendingScroll(offset);
  }
  // Loads the weeks a jump opened, which may lie outside the loaded range
  useEffect(() => {
    if (pendingScroll === null) return;
    void ensureRange(weekStartAt(now, server, pendingScroll));
    void ensureRange(weekStartAt(now, server, pendingScroll + PAGE_WEEKS));
  }, [pendingScroll, now, server, ensureRange]);
  useEffect(() => {
    if (pendingScroll === null) return;
    // The target week may have no items; the next week that has some is the place to land
    const target = weeks.find((week) => week.offset >= pendingScroll);
    const element = target && document.getElementById(`schedule-week-${target.offset}`);
    if (!element) return;
    window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - SCROLL_TOP_MARGIN_PX, behavior: 'smooth' });
    setPendingScroll(null);
    onJumpHandled();
  });
  // Give up when no week at or after the target ever shows up (past the data, or loading failed)
  useEffect(() => {
    if (pendingScroll === null) return;
    const timer = setTimeout(() => {
      setPendingScroll(null);
      onJumpHandled();
    }, JUMP_GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [pendingScroll, onJumpHandled]);

  // Week at the top of the viewport, reported for the month picker
  useEffect(() => {
    let frame = 0;
    const report = () => {
      frame = 0;
      const sections = document.querySelectorAll<HTMLElement>('[data-week-start]');
      for (const section of sections) {
        if (section.getBoundingClientRect().bottom > SCROLL_TOP_MARGIN_PX) {
          onVisibleTimeChange(Number(section.dataset.weekStart));
          return;
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(report);
    };
    report();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [onVisibleTimeChange]);

  // Thin Gantt beside the list: measured from the rendered rows after every layout change
  const bodyRef = useRef<HTMLDivElement>(null);
  const weeksRef = useRef<WeekGroup<ListEntry>[]>(weeks);
  const [ganttLayout, setGanttLayout] = useState<GanttLayout | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const weeksSignature = weeks.map((week) => `${week.offset}:${week.items.map((entry) => entry.item.id).join(',')}`).join('|');
  useEffect(() => {
    weeksRef.current = weeks;
  });
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      const bodyTop = body.getBoundingClientRect().top;
      const anchors: TimeAnchor[] = [];
      const rows: GanttRowInput[] = [];
      const weekTops: number[] = [];
      for (const week of weeksRef.current) {
        const section = document.getElementById(`schedule-week-${week.offset}`);
        if (!section) continue;
        const sectionRect = section.getBoundingClientRect();
        weekTops.push(sectionRect.top - bodyTop);
        const header = section.querySelector('h2');
        anchors.push({ time: week.startMs, y: (header ? header.getBoundingClientRect().bottom : sectionRect.top) - bodyTop });
        for (const entry of week.items) {
          const row = section.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(entry.item.id)}"]`);
          if (!row) continue;
          // Pinned at the row's first text line
          const y = row.getBoundingClientRect().top - bodyTop + 16;
          rows.push({ id: entry.item.id, y, end: entry.end, isPoint: entry.item.details?.isPointEvent === true, kind: entry.item.type });
          if (entry.start >= week.startMs) anchors.push({ time: entry.start, y, isRow: true });
        }
        anchors.push({ time: week.startMs + WEEK_MS, y: sectionRect.bottom - bodyTop });
      }
      const { lines, laneCount } = layoutGanttLines(rows, anchors);
      const nowY = anchors.length > 0 && now >= anchors[0].time && now <= anchors[anchors.length - 1].time ? timeToY(anchors, now) : null;
      setGanttLayout({ lines, laneCount, nowY, weekTops });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [weeksSignature, studentData, hydrated, now]);

  const entryById = new Map(weeks.flatMap((week) => week.items.map((entry) => [entry.item.id, entry] as const)));
  const focusedId = selectedId ?? hoveredId;
  const selectFromGantt = (id: string) => {
    setSelectedId(id);
    const row = document.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(id)}"]`);
    row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const pageButtonClass = 'flex h-9 w-full items-center justify-center gap-1 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800';
  const weekLabel = (offset: number) => (offset === 0 ? t('calendar:week.current') : offset > 0 ? t('calendar:week.plus', { n: offset }) : t('calendar:week.minus', { n: -offset }));

  // extendable = false on the inline mobile status, so the rows keep one uniform format
  const statusOf = ({ start, end }: ListEntry, className: string, extendable: boolean) => {
    if (end <= now) return <span className={`${className} text-neutral-400 dark:text-neutral-500`}>{t('ui:end')}</span>;
    if (start > now)
      return (
        <RemainingTime
          targetDate={new Date(start)}
          isUpcoming
          compact={!extendable}
          extendable={extendable}
          className={`${className} shrink-0 whitespace-nowrap tabular-nums text-neutral-500 dark:text-neutral-400`}
        />
      );
    return (
      <RemainingTime
        targetDate={new Date(end)}
        compact={!extendable}
        extendable={extendable}
        className={`${className} shrink-0 whitespace-nowrap tabular-nums font-semibold text-green-700 dark:text-green-400`}
      />
    );
  };

  const renderPickup = (item: ScheduleItemV2) => (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {(item.details?.students ?? []).map((student) => {
        const name = studentData?.[student.id]?.Name;
        const className = 'group flex items-center gap-1.5';
        const content = (
          <>
            <SheetIcon sheet="student" id={student.id} alt="" className="h-8 w-8 shrink-0 rounded" />
            <span className="font-medium text-neutral-900 group-hover:underline dark:text-neutral-100">{name ?? (student.name || `ID: ${student.id}`)}</span>
            {student.rerun && <span className="rounded-sm bg-blue-600 px-1 text-[10px] font-bold text-white">{t('game:rerun')}</span>}
            {student.fest && <span className="rounded-sm bg-ba-btn-blue px-1 text-[10px] font-bold text-[#06262f]">{t('game:fest')}</span>}
            {!student.fest && student.limited && <span className="rounded-sm bg-ba-btn-yellow px-1 text-[10px] font-bold text-[#3a3304]">{t('game:limitedShort')}</span>}
          </>
        );
        return name ? (
          <Link key={student.id} to={localeLink(locale, `/students/${student.id}?tab=stats`)} className={className}>
            {content}
          </Link>
        ) : (
          <span key={student.id} className={className}>
            {content}
          </span>
        );
      })}
    </span>
  );

  const renderDefault = (item: ScheduleItemV2) => {
    const title = getItemTitle(item, locale, i18n);
    const details = item.details;
    const isEraid = item.type === 'eraid' && (details?.bosses?.length ?? 0) > 0;
    const terrains = details?.terrain ? ([details.terrain].flat() as Terrain[]) : [];
    const titleClass = 'min-w-0 truncate font-medium text-neutral-900 dark:text-neutral-100';
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        {details?.studentId && <SheetIcon sheet="student" id={details.studentId} alt="" className="h-8 w-8 shrink-0 rounded" />}
        {item.link ? (
          <Link to={localeLink(locale, item.link)} className={`${titleClass} hover:underline`} title={title}>
            {title}
          </Link>
        ) : (
          <span className={titleClass} title={title}>
            {title}
          </span>
        )}
        {terrains.length > 0 && (
          <span className="flex shrink-0 items-center gap-0.5 text-xl">
            {terrains.map((terrain) => (
              <GanttTerrainIcon key={terrain} terrain={terrain} locale={locale} />
            ))}
          </span>
        )}
        {isEraid
          ? details?.bosses?.map((boss, index) => <ArmorIcon key={index} armorType={boss.armorType} difficulty={boss.difficulty} armorName={getArmorDisplayName(boss.armorType, locale)} />)
          : details?.armorType && <ArmorIcon armorType={details.armorType} difficulty={details.maxDifficulty} armorName={getArmorDisplayName(details.armorType, locale)} />}
        {([3, 4] as const).map((stage) => {
          const description = getMLText(stage === 3 ? details?.jfd3rd : details?.jfd4th, locale);
          return description ? <DrillRule key={stage} stage={stage} description={description} /> : null;
        })}
      </span>
    );
  };

  return (
    <div className="flex flex-col">
      {canShowEarlier && (
        <button type="button" onClick={showEarlier} className={`${pageButtonClass} border-b border-neutral-200 dark:border-neutral-800`}>
          <FiChevronUp className="h-3.5 w-3.5" />
          {t('calendar:week.earlier', { n: PAGE_WEEKS })}
        </button>
      )}
      <div ref={bodyRef} className="relative flex">
        {/* Thin Gantt: lines only, each starting at its row and running down to its end */}
        <div className="relative ml-2 w-10 shrink-0 sm:ml-6 sm:w-14" aria-hidden={ganttLayout === null}>
          {ganttLayout && (
            <>
              {ganttLayout.weekTops.map((top) => (
                <div key={top} className="absolute inset-x-0 border-t border-neutral-200 dark:border-neutral-800" style={{ top }} />
              ))}
              {ganttLayout.nowY !== null && <div className="absolute inset-x-0 z-10 h-0.5 bg-red-500" style={{ top: ganttLayout.nowY }} />}
              {ganttLayout.lines.map((line) => {
                const entry = entryById.get(line.id);
                if (!entry) return null;
                const slot = Math.min(6, 36 / Math.max(ganttLayout.laneCount, 1));
                const color = colorOf(entry.item);
                const isPrediction = entry.item.details?.prediction === true;
                const isPoint = entry.item.details?.isPointEvent === true;
                // Only a selection dims the other lines; hovering just thickens its own line
                const dimmed = selectedId !== null && selectedId !== line.id;
                const title = entry.item.type === 'pickup' ? entry.trackLabel : getItemTitle(entry.item, locale, i18n);
                return (
                  <button
                    key={line.id}
                    type="button"
                    title={title}
                    aria-label={title}
                    onClick={() => selectFromGantt(line.id)}
                    onMouseEnter={() => setHoveredId(line.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className={`absolute flex justify-center transition-opacity ${dimmed ? 'opacity-25' : ''}`}
                    style={{ top: line.y1, height: line.y2 - line.y1, left: 2 + line.lane * slot, width: slot }}
                  >
                    <span
                      className={`block h-full ${isPoint ? 'rounded-full' : 'rounded-[1px]'} ${focusedId === line.id ? 'w-1' : 'w-0.5'}`}
                      style={{ background: isPrediction ? `repeating-linear-gradient(to bottom, ${color} 0 3px, transparent 3px 5px)` : color }}
                    />
                  </button>
                );
              })}
            </>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {weeks.map((week) => (
            <section
              key={week.offset}
              id={`schedule-week-${week.offset}`}
              data-week-start={week.startMs}
              className={`border-t border-neutral-200 pt-4 pr-4 pb-2 pl-3 first:border-t-0 sm:pr-8 sm:pl-4 dark:border-neutral-800 ${week.offset < 0 ? 'opacity-70' : ''}`}
            >
              <h2 className="flex items-baseline gap-2">
                <span className="text-base font-bold">{weekLabel(week.offset)}</span>
                <span className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">{formatWeekRange(week.startMs)}</span>
              </h2>
              <ul className="mt-1">
                {week.items.map((entry, index) => {
                  const { item, trackLabel, start, end } = entry;
                  const isPoint = item.details?.isPointEvent === true;
                  const isPrediction = item.details?.prediction === true;
                  const color = colorOf(item);
                  const startParts = partsOf(start);
                  // Started before the shown week: the start date is context, not the headline
                  const startedEarlier = start < week.startMs;
                  // Rows starting the same day share one date: it shows on the first, and the time only when it changes
                  const previous = index > 0 ? partsOf(week.items[index - 1].start) : null;
                  const sameDay = previous !== null && previous.year === startParts.year && previous.day === startParts.day;
                  const sameTime = sameDay && previous.time === startParts.time;
                  const isSelected = selectedId === item.id;
                  return (
                    <li
                      key={item.id}
                      data-entry-id={item.id}
                      onClick={() => setSelectedId((current) => (current === item.id ? null : item.id))}
                      onMouseEnter={() => setHoveredId(item.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      className={`-mx-2 grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 rounded px-2 text-sm sm:grid-cols-[4.5rem_minmax(0,1fr)_9rem] sm:gap-x-4 ${
                        sameDay ? 'py-1.5' : `py-2.5 ${index > 0 ? 'border-t border-neutral-100 dark:border-neutral-800/70' : ''}`
                      } ${isSelected ? 'bg-blue-50 dark:bg-blue-950/40' : hoveredId === item.id ? 'bg-neutral-50 dark:bg-neutral-800/40' : ''}`}
                    >
                      <div className={`flex flex-col leading-tight tabular-nums ${startedEarlier ? 'text-neutral-400 dark:text-neutral-500' : ''}`}>
                        {!sameDay && (
                          <span className="font-semibold">
                            {startParts.day} <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400">{startParts.weekday}</span>
                          </span>
                        )}
                        {!sameTime && <span className="text-xs text-neutral-500 dark:text-neutral-400">{startParts.time}</span>}
                      </div>
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="flex min-w-0 items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                          {/* Track color as on the Gantt bar; a hollow dot marks a prediction (striped on the Gantt) */}
                          <span className="h-2 w-2 shrink-0 rounded-full border-2" style={{ borderColor: color, backgroundColor: isPrediction ? 'transparent' : color }} />
                          <span className="truncate" title={trackLabel}>
                            {trackLabel}
                          </span>
                          {!isPoint && <span className="shrink-0 tabular-nums">~ {formatDateTime(end)}</span>}
                          {isPrediction && <span className="shrink-0 rounded-sm border border-amber-500/60 px-1 text-[10px] leading-4 text-amber-700 dark:text-amber-400">{t('common:pred')}</span>}
                          {statusOf(entry, 'ml-auto shrink-0 sm:hidden', false)}
                        </span>
                        {item.type === 'pickup' ? renderPickup(item) : renderDefault(item)}
                      </div>
                      <div className="hidden justify-end pt-0.5 text-right text-xs sm:flex">{statusOf(entry, '', true)}</div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
      {canShowLater && (
        <button
          ref={laterButtonRef}
          type="button"
          onClick={() => void showLater()}
          disabled={laterStatus === 'loading'}
          className={`${pageButtonClass} border-t border-neutral-200 dark:border-neutral-800`}
        >
          <FiChevronDown className="h-3.5 w-3.5" />
          {t('calendar:week.later', { n: PAGE_WEEKS })}
        </button>
      )}
    </div>
  );
}
