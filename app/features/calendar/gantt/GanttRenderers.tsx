import { useEffect, useMemo, useState } from 'react';
import { useIsHydrated } from '~/hooks/useIsHydrated';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { FaShield } from 'react-icons/fa6';
import { FiSearch } from 'react-icons/fi';
import { MdLooks3, MdLooks4 } from 'react-icons/md';

import { getTerrainLabel, TerrainIconGameStyle, type Terrain } from '~/components/raid/teran';
import type { PickupStudentInfo } from '~/utils/calender.data';
import type { ScheduleItemV2, ScheduleItemDetailsV2 } from '~/utils/calender.data.v2';
import type { Student } from '~/types/plannerData';
import { localeLink } from '~/utils/localeLink';
import type { Locale } from '~/utils/i18n/config';
import { getMLText, getArmorDisplayName, getItemTitle, getItemLabel } from '~/utils/scheduleDisplay';

import { TRACK_COLORS, CAMPAIGN_COLORS, STRIPE_PATTERN_STYLE } from './constants';
import { MS_PER_HOUR } from '../../../utils/time';
import { SheetIcon } from '~/components/common/SheetIcon';

// rc-tooltip's default export is wrapped in `{ default }` under some bundler interop paths
const TooltipComponent = ((Tooltip as unknown as Record<string, unknown>).default as typeof Tooltip) || Tooltip;

// --- Types ---
type CalcLeftFunc = (start: string) => number;
type CalcWidthFunc = (start: string, end: string) => number;

interface GanttRenderProps {
  item: ScheduleItemV2;
  calculateLeftPx: CalcLeftFunc;
  calculateWidthPx: CalcWidthFunc;
  studentData: Record<number, Student> | null;
  lane: number;
  laneHeight: number;
  colorMap?: Record<string, string>;
  colorKey?: string;
}

interface GanttTrackProps {
  title: string;
  items: ScheduleItemV2[];
  calculateLeftPx: CalcLeftFunc;
  calculateWidthPx: CalcWidthFunc;
  studentData: Record<number, Student> | null;
  scrollLeft: number;
  viewportWidth: number;
  colorMap?: Record<string, string>;
  colorKey?: string;
  laneHeight?: number;
}

// --- 1. Armor Icon (Modernized) ---
const ARMOR_COLORS: Record<string, string> = {
  LightArmor: '#ef4444', // Red-500
  HeavyArmor: '#eab308', // Yellow-500
  Unarmed: '#3b82f6', // Blue-500 (Special)
  ElasticArmor: '#a855f7', // Purple-500
  CompositeArmor: '#137973',
  Normal: '#94a3b8', // Slate-400
  Structure: '#22c55e', // Green-500
};

const GMT9_MS = 9 * 3600_000;

const formatDateTimeShort = (dateStr: string, useLocalTime: boolean, forceGmt9 = false) => {
  // Forced UTC+9: shift the instant and read it with the UTC getters
  const d = new Date(forceGmt9 ? new Date(dateStr).getTime() + GMT9_MS : dateStr);
  if (forceGmt9) useLocalTime = false;
  const month = useLocalTime ? d.getMonth() : d.getUTCMonth();
  const date = useLocalTime ? d.getDate() : d.getUTCDate();
  const hours = useLocalTime ? d.getHours() : d.getUTCHours();
  const minutes = useLocalTime ? d.getMinutes() : d.getUTCMinutes();

  return `${month + 1}/${date} ${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
};

const getDynamicStyle = (id: string) => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }

  const hueRotate = (hash % 30) - 15;

  const brightness = 0.9 + Math.abs((hash % 20) / 100);

  const deg = 120 + (Math.abs(hash) % 40);

  return {
    filter: `hue-rotate(${hueRotate}deg) brightness(${brightness})`,

    backgroundImage: `linear-gradient(${deg}deg, rgba(255,255,255,0.1), rgba(0,0,0,0.1))`,
  };
};

// The inline terrain tooltip is trapped in the item's stacking context (covered by the category tag and neighboring items), so use a portal tooltip
export function GanttTerrainIcon({ terrain, locale }: { terrain: Terrain; locale: Locale }) {
  return (
    <TooltipComponent placement="top" overlay={<span className="text-xs">{getTerrainLabel(terrain, locale)}</span>} mouseEnterDelay={0.05}>
      <span className="inline-flex">
        <TerrainIconGameStyle terrain={terrain} size="0.7em" inlineTooltip={false} />
      </span>
    </TooltipComponent>
  );
}

export function ArmorIcon({ armorType, difficulty, armorName }: { armorType: string | undefined; difficulty?: string | null; armorName?: string }) {
  const color = (armorType && ARMOR_COLORS[armorType]) || '#94a3b8';
  const difficultyInitial = difficulty ? difficulty.substring(0, 1).toUpperCase() : null;

  return (
    <TooltipComponent placement="top" overlay={<span className="text-xs">{armorName}</span>} mouseEnterDelay={0.05}>
      <span className="relative inline-flex items-center justify-center w-4 h-4  rounded-full ml-0 shrink-0" title={armorName}>
        <FaShield style={{ color }} className="w-3.5 h-3.5" />
        {difficultyInitial && (
          <span className="absolute text-[8px] font-black text-white drop-shadow-[0_0_2px_rgba(0,0,0,0.8)]" style={{ lineHeight: 1 }}>
            {difficultyInitial}
          </span>
        )}
      </span>
    </TooltipComponent>
  );
}
interface GanttTrackProps {
  title: string;
  items: ScheduleItemV2[];
  calculateLeftPx: CalcLeftFunc;
  calculateWidthPx: CalcWidthFunc;
  studentData: Record<number, Student> | null;
  scrollLeft: number;
  viewportWidth: number;
  colorMap?: Record<string, string>;
  colorKey?: string;
  laneHeight?: number;
  pixelsPerHour: number;
}

export function GanttTrack({ title, items, scrollLeft, viewportWidth, laneHeight, pixelsPerHour, ...rest }: GanttTrackProps) {
  const effectiveLaneHeight = laneHeight || 40;

  // Lane Calculation Logic
  const itemsWithLanes = useMemo(() => {
    if (!items) return { scheduledItems: [], maxLanes: 0 };
    const MARKER_COLLISION_WIDTH_MS = (60 / pixelsPerHour) * MS_PER_HOUR * 0.5;
    const sortedItems = [...items].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    const lanes: number[] = [];

    const scheduledItems = sortedItems.map((item) => {
      const startTime = new Date(item.startTime).getTime();
      const endTime = item.details?.isPointEvent ? startTime + MARKER_COLLISION_WIDTH_MS : new Date(item.endTime).getTime();

      let assignedLane = -1;
      for (let i = 0; i < lanes.length; i++) {
        if (startTime >= lanes[i]) {
          lanes[i] = endTime;
          assignedLane = i;
          break;
        }
      }
      if (assignedLane === -1) {
        assignedLane = lanes.length;
        lanes.push(endTime);
      }
      return { ...item, lane: assignedLane };
    });
    return { scheduledItems, maxLanes: lanes.length };
  }, [items]);

  const { scheduledItems, maxLanes } = itemsWithLanes;
  const trackMinHeight = Math.max(maxLanes * effectiveLaneHeight, effectiveLaneHeight);

  // Virtualization: viewportWidth is 0 during SSR/before first layout measurement; render unfiltered then so SSR/first paint has content.
  const buffer = viewportWidth;
  const visibleStart = scrollLeft - buffer;
  const visibleEnd = scrollLeft + viewportWidth + buffer;

  const visibleItems =
    viewportWidth === 0
      ? scheduledItems
      : scheduledItems.filter((item) => {
          const itemLeft = rest.calculateLeftPx(item.startTime);
          let itemWidth = 0;
          if (item.details?.isPointEvent) {
            itemWidth = 100;
          } else {
            itemWidth = Math.max(rest.calculateWidthPx(item.startTime, item.endTime), 40);
          }
          const itemRight = itemLeft + itemWidth;
          return itemRight > visibleStart && itemLeft < visibleEnd;
        });

  if (items.length === 0) return null;

  return (
    <div className="relative mb-2">
      <div className="sticky left-0 z-30 w-fit pointer-events-none mb-1">
        {title ? (
          <h3 className="inline-block px-3 py-1 text-[11px] font-bold tracking-wide uppercase text-neutral-700 dark:text-neutral-300 bg-white/95 dark:bg-[#1a1a1a]/95 backdrop-blur-md rounded-r-md border border-l-0 border-neutral-200 dark:border-neutral-700 shadow-sm">
            {title}
          </h3>
        ) : (
          <div className="py-4"></div>
        )}
      </div>

      <div className="relative w-full" style={{ height: `${trackMinHeight}px` }}>
        {visibleItems.map((item) => {
          const props = { item, lane: item.lane, laneHeight: effectiveLaneHeight, ...rest };

          if (item.details?.isPointEvent) return <GanttMarker key={item.id} {...props} />;
          if (item.type === 'pickup') return <GanttPickupBar key={item.id} {...props} />;
          return <GanttBar key={item.id} {...props} />;
        })}
      </div>
    </div>
  );
}
// --- 1. Gantt Bar ---
export function GanttBar({ item, calculateLeftPx, calculateWidthPx, lane, laneHeight, colorMap, colorKey }: GanttRenderProps) {
  const { t: t_c, i18n } = useTranslation(['common', 'game']);
  const locale = i18n.language as Locale;
  const isHydrated = useIsHydrated();
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9) && isHydrated;

  const width = Math.max(calculateWidthPx(item.startTime, item.endTime), 2);
  const left = calculateLeftPx(item.startTime);
  const isPrediction = item.details?.prediction === true;

  let bgClass = TRACK_COLORS[item.type] || 'bg-neutral-500';
  if (colorMap && colorKey && item.details?.[colorKey as keyof ScheduleItemDetailsV2]) {
    const colorKeyValue = item.details[colorKey as keyof ScheduleItemDetailsV2];
    if (typeof colorKeyValue === 'string' || typeof colorKeyValue === 'number') {
      bgClass = colorMap[String(colorKeyValue)] || CAMPAIGN_COLORS.default;
    }
  }

  const portraitStudentId = item.details?.studentId || null;

  const displayTitle = getItemTitle(item, locale, i18n);
  const label = getItemLabel(item, i18n);

  const showTime = ['raid', 'eraid', 'event', 'jointFiringDrill', 'multifloor'].includes(item.type);
  const timeRangeStr = showTime ? `${formatDateTimeShort(item.startTime, isHydrated, forceGmt9)} ~ ${formatDateTimeShort(item.endTime, isHydrated, forceGmt9)}` : null;
  const isEraid = item.type === 'eraid' && item.details?.bosses && item.details.bosses.length > 0;

  const containerStyle = `
    absolute z-10 transition-all hover:z-30 hover:shadow-md rounded-[2px] group overflow-visible
    ${isPrediction ? 'opacity-90 shadow-none' : ''}
  `;

  const backgroundLayerStyle = `absolute inset-0 z-0 rounded-[2px] ${bgClass}`;
  const dynamicStyles = getDynamicStyle(item.id);

  return (
    <div style={{ left, width, top: lane * laneHeight + 2, height: laneHeight - 4 }} className={containerStyle}>
      <div className={backgroundLayerStyle} style={dynamicStyles} />

      {/* 2. Hatched pattern layer (Rendered only for Prediction) */}
      {isPrediction && <div className="absolute inset-0 z-1 rounded-xs pointer-events-none" style={STRIPE_PATTERN_STYLE} />}

      {}
      <div className="relative z-10 h-full w-full text-white">
        {/* Sticky Container */}
        <div className="sticky left-0 top-0 h-full w-fit flex items-center pr-4 max-w-full">
          {label && (
            <div
              className={`
                absolute -top-3.5 left-0 h-3.5 px-2 flex items-center justify-center whitespace-nowrap
                text-[9px] font-black uppercase tracking-wider
                rounded-t-[3px] border-b-0 shadow-sm z-50 pointer-events-none
                ${bgClass} text-white
              `}
              style={{
                ...dynamicStyles,

                opacity: isPrediction ? 0.8 : 1,
                clipPath: 'polygon(0 0, 100% 0, 92% 100%, 0% 100%)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.3)',
              }}
            >
              <span className="opacity-90 drop-shadow-sm">{label}</span>
            </div>
          )}

          {portraitStudentId && (
            <Link to={localeLink(locale, `/students/${portraitStudentId}?tab=stats`)} className="relative -ml-3 z-20 shrink-0 flex items-end h-full">
              {/* <div className="relative -ml-3 z-20 shrink-0 select-none pointer-events-none flex items-end h-full"> */}
              <SheetIcon
                sheet="student"
                id={portraitStudentId}
                alt=""
                className="h-[160%] aspect-square max-w-none drop-shadow-lg translate-y-[10%]"
                style={{ maskImage: 'linear-gradient(to bottom, black 85%, transparent 100%)' }}
              />
              {/* </div> */}
            </Link>
          )}

          <div className={`flex flex-col justify-center min-w-0 z-10 pl-1 ${portraitStudentId ? '-ml-1' : ''}`}>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold leading-none whitespace-nowrap drop-shadow-sm" title={displayTitle}>
                {displayTitle}
              </span>
              {}
              {isPrediction && (
                <TooltipComponent placement="top" overlay={<span className="text-xs">{t_c('pred')}</span>} mouseEnterDelay={0.05}>
                  <span className="cursor-help">
                    <span className="text-[9px] opacity-80 font-normal border border-white/40 rounded px-0.5 ml-0.5" title={t_c('pred')}>
                      ?
                    </span>
                  </span>
                </TooltipComponent>
              )}

              {(item.details?.terrain || item.details?.armorType) && !isEraid && (
                <div className="flex items-center gap-0.5 opacity-90">
                  {item.details?.terrain && [item.details.terrain].flat().map((terrain) => <GanttTerrainIcon key={terrain} terrain={terrain as Terrain} locale={locale} />)}
                  {item.details?.armorType && <ArmorIcon armorType={item.details.armorType} difficulty={item.details?.maxDifficulty} armorName={getArmorDisplayName(item.details.armorType, locale)} />}
                  {item.details?.jfd3rd && (
                    <TooltipComponent placement="top" overlay={<span className="text-xs">{getMLText(item.details.jfd3rd, locale)}</span>} mouseEnterDelay={0.05}>
                      <span className="cursor-help">
                        <MdLooks3 className="w-4 h-4" />
                      </span>
                    </TooltipComponent>
                  )}
                  {item.details?.jfd4th && (
                    <TooltipComponent placement="top" overlay={<span className="text-xs">{getMLText(item.details.jfd4th, locale)}</span>} mouseEnterDelay={0.05}>
                      <span className="cursor-help">
                        <MdLooks4 className="w-4 h-4" />
                      </span>
                    </TooltipComponent>
                  )}
                </div>
              )}
              {isEraid && (
                <div className="flex items-center gap-1">
                  {item.details?.terrain && <GanttTerrainIcon terrain={item.details.terrain as Terrain} locale={locale} />}
                  {item.details?.bosses?.map((boss, idx) => (
                    <div key={idx} className="flex items-center scale-90">
                      <ArmorIcon armorType={boss.armorType} difficulty={boss.difficulty} armorName={getArmorDisplayName(boss.armorType, locale)} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            {timeRangeStr && (
              <span className="text-[8px] leading-none opacity-80 font-mono my-0.5 tracking-tight whitespace-nowrap" title={timeRangeStr}>
                {timeRangeStr}
              </span>
            )}
          </div>
        </div>

        {item.link && (
          <Link
            to={localeLink(locale, item.link)}
            className="absolute right-0 top-0 h-full w-8 flex items-center justify-center bg-black/0 hover:bg-white/20 z-10 opacity-80 hover:opacity-100 transition-opacity"
          >
            <FiSearch className="w-4 h-4 text-white drop-shadow-sm" />
          </Link>
        )}
      </div>
    </div>
  );
}

const PickupStudentItem = ({
  student,
  index,
  studentId,
  studentName,
  hasStudentData,
  laneHeight,
  TooltipComponent,
}: {
  student: PickupStudentInfo;
  index: number;
  studentId: number;
  studentName: string;
  hasStudentData: boolean;
  laneHeight: number;
  TooltipComponent: typeof Tooltip;
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [tappedOnce, setTappedOnce] = useState(false); // State for checking mobile double-tap
  const { t: t_c, i18n } = useTranslation(['common', 'game']);
  const locale = i18n.language as Locale; // Need to verify Locale type definition

  // Reset tap state when hover is lost (e.g., touching elsewhere on mobile)
  useEffect(() => {
    if (!isHovered) {
      setTappedOnce(false);
    }
  }, [isHovered]);

  const handleLinkClick = (e: React.MouseEvent) => {
    const isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches;

    if (isTouchDevice) {
      // For touch devices, prevent navigation on the first tap and only update state
      if (!tappedOnce) {
        e.preventDefault();
        setTappedOnce(true);
      }
      // On the second tap (tappedOnce === true), navigation occurs normally as preventDefault() is not called
    }
  };

  const portraitClassName = 'relative w-full h-full flex items-center justify-center transition-transform origin-bottom';
  const portrait = (
    <>
      <SheetIcon
        sheet="student"
        id={studentId}
        className="h-[140%] aspect-square max-w-none rounded-xl translate-y-[5%]"
        alt={studentName}
        fallback={
          <span className="max-w-full truncate text-xs font-medium text-white" title={studentName}>
            {studentName}
          </span>
        }
        style={{ maskImage: 'linear-gradient(to bottom, black 85%, transparent 100%)' }}
      />
      <div className="absolute -top-1 left-0 right-0 flex justify-between w-full px-0 pointer-events-none opacity-90 group-hover:opacity-100">
        {student.rerun ? <span className="bg-blue-600/90 text-white text-[7px] font-black px-1 rounded-sm backdrop-blur-[1px] whitespace-nowrap">{t_c('game:rerun')}</span> : <span />}
        <div className="flex gap-px whitespace-nowrap">
          {student.fest && <span className="bg-ba-btn-blue/90 text-[#06262f] text-[7px] font-black px-1 rounded-sm">{t_c('game:fest')}</span>}
          {!student.fest && student.limited && <span className="bg-ba-btn-yellow/90 text-[#3a3304] text-[7px] font-black px-1 rounded-sm">{t_c('game:limitedShort')}</span>}
        </div>
      </div>
    </>
  );

  return (
    <TooltipComponent placement="top" overlay={<span className="text-xs font-bold">{studentName}</span>} mouseEnterDelay={0.05}>
      <div
        className="relative group cursor-help flex items-center justify-center transition-all duration-200 ease-out pointer-events-auto"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{
          zIndex: isHovered ? 100 : 50 - index,
          width: laneHeight,
          height: laneHeight,
          marginLeft: index === 0 ? 0 : '0px',
        }}
      >
        {hasStudentData ? (
          <Link to={localeLink(locale, `/students/${student.id}?tab=stats`)} onClick={handleLinkClick} aria-label={studentName} className={`${portraitClassName} hover:scale-125 cursor-pointer`}>
            {portrait}
          </Link>
        ) : (
          <span className={portraitClassName}>{portrait}</span>
        )}
      </div>
    </TooltipComponent>
  );
};

export function GanttPickupBar({ item, calculateLeftPx, calculateWidthPx, studentData, lane, laneHeight }: GanttRenderProps) {
  const isHydrated = useIsHydrated();
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9) && isHydrated;
  const width = Math.max(calculateWidthPx(item.startTime, item.endTime), 2);
  const left = calculateLeftPx(item.startTime);
  const isPrediction = item.details?.prediction === true;
  const students = item.details?.students || [];

  const containerStyle = `
    absolute z-10 rounded-[2px] transition-colors overflow-visible pointer-events-none
    ${isPrediction ? 'opacity-90' : ''}
  `;

  const backgroundLayerStyle = `absolute inset-0 z-0 rounded-[2px] ${TRACK_COLORS.pickup} border-l-[0px] border-black/20`;
  const dynamicStyles = getDynamicStyle(item.id);
  const timeRangeStr = `${formatDateTimeShort(item.startTime, isHydrated, forceGmt9)} — ${formatDateTimeShort(item.endTime, isHydrated, forceGmt9)}`;

  return (
    <div style={{ left, width, top: lane * laneHeight + 2, height: laneHeight - 4 }} className={containerStyle}>
      {}
      <div className={backgroundLayerStyle} style={dynamicStyles} />

      {/* 2. Hatched pattern layer */}
      {isPrediction && <div className="absolute inset-0 z-1 rounded-xs pointer-events-none" style={STRIPE_PATTERN_STYLE} />}

      {}
      <div className="relative z-10 w-full h-full flex items-center">
        {}
        <div className="sticky left-0 z-20 flex items-center h-full w-fit pl-3 pr-1">
          <div className="flex items-center -space-x-2 h-full">
            {students.map((s, idx) => {
              if (!s.id) return null;
              const studentName = studentData?.[s.id]?.Name;
              return (
                <PickupStudentItem
                  key={s.id}
                  student={s}
                  index={idx}
                  studentId={s.id}
                  studentName={studentName ?? (s.name || `ID: ${s.id}`)}
                  hasStudentData={Boolean(studentName)}
                  laneHeight={laneHeight}
                  TooltipComponent={TooltipComponent}
                />
              );
            })}
          </div>
        </div>

        {width > 120 && (
          <span className="ml-auto sticky right-2 text-[9px] text-white/90 font-medium pr-1 drop-shadow-md whitespace-nowrap" title={`${isPrediction ? '(?) ' : ''}${timeRangeStr}`}>
            {isPrediction && '(?)'} {timeRangeStr}
          </span>
        )}
      </div>
    </div>
  );
}

export function GanttMarker({ item, calculateLeftPx, lane, laneHeight, studentData }: GanttRenderProps) {
  const { i18n } = useTranslation(['common', 'game']);
  const locale = i18n.language as Locale;
  const left = calculateLeftPx(item.startTime);
  const colorClass = TRACK_COLORS[item.type] || 'bg-neutral-500';

  const isBirthday = item.type === 'birthday';
  const textColorClass = isBirthday ? 'text-neutral-900' : 'text-white';
  const bgColorClass = colorClass.replace(/text-[\w-]+/g, '').trim();

  const displayText = isBirthday ? (item.details?.studentId ? (studentData?.[item.details.studentId]?.Name ?? String(item.details.studentId)) : item.id) : getItemTitle(item, locale, i18n);

  return (
    <div className="absolute z-20 flex flex-col items-center group -translate-x-1/2 pointer-events-none hover:pointer-events-auto" style={{ left, top: lane * laneHeight, height: laneHeight }}>
      <div
        className={`
          px-1.5 py-0.5 rounded-xs text-[10px] font-bold shadow-sm whitespace-nowrap mb-0.5
          ${bgColorClass} ${textColorClass}
        `}
      >
        {displayText}
      </div>

      <div className={`w-0.5 grow ${bgColorClass} opacity-60 group-hover:opacity-100 transition-opacity`} />
      <div className={`w-1.5 h-1.5 rounded-full ${bgColorClass} mt-auto`} />
    </div>
  );
}
