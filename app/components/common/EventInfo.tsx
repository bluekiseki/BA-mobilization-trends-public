// src/components/EventInfo.tsx

import { useDisplayFormat } from '~/hooks/useDisplayTime';
import { useMemo, useState, useEffect } from 'react';
import { ClearableInput } from '~/components/ui/ClearableInput';
import { Link } from 'react-router';
import eventListJson from '~/data/jp/eventList.json';
import type { EventListData } from '~/types/eventList';
import { getlocaleMethond } from '../../utils/locale';
import { useTranslation } from 'react-i18next';
import type { Locale } from '~/utils/i18n/config';
import { HiOutlineCalendarDays, HiOutlineTag, HiOutlineInformationCircle, HiChevronDown, HiXMark, HiMagnifyingGlass, HiOutlineGlobeAlt } from 'react-icons/hi2';
import { localeLink } from '~/utils/localeLink';
import { getGlobalEventDates } from '~/data/globalEventDates';
import { useSearchMatcher } from '~/hooks/useSearchMatcher';
import type { TFunction } from 'i18next';
import { useDialogKeys } from '~/hooks/useDialogKeys';
import { IconButton } from '~/components/ui/IconButton';
import { SheetIcon } from '~/components/common/SheetIcon';

interface EventInfoProps {
  name: string;
  eventId: number;
  startTime: string;
  endTime: string;
  eventContentTypeStr: string[];
  /** Pickups of every event in the list, by its id in eventList. */
  pickupStudentIdsByEvent: Record<string, number[]>;
}

// The event list shows at most this many portraits per row
const LIST_PICKUP_ICONS = 3;

/** A round portrait. The size is fixed, so loading it in does not shift the layout. */
function PickupIcon({ id, className, zIndex }: { id: number; className: string; zIndex: number }) {
  return (
    <span style={{ zIndex }} className={`relative shrink-0 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700 ${className}`}>
      <SheetIcon sheet="student" id={id} alt="" className="size-full" />
    </span>
  );
}

export function formatInTimeZone(original: string, timeZone: string = '+09:00') {
  if (!original) return new Date();
  const gmt9IsoString = original.replace(' ', 'T') + timeZone;
  const date = new Date(gmt9IsoString);
  return date;
}

const typedEventList = eventListJson as unknown as EventListData;

interface SortedEvent {
  id: number;
  name: string;
  openTime: string;
  closeTime: string;
}

export function eventTagTranslation(tag: string, t: TFunction<['planner', 'game', 'ui', 'common']>) {
  if (tag === 'EventLocation') return t('minigame.minigame_location');
  if (tag == 'Stage') return t('common.stage');
  else if (tag == 'Shop') return t('common.shop');
  else if (tag == 'Mission') return t('ui:mission');
  else if (tag == 'BoxGacha') return `${t('ui.minigame')} - ${t('box_gacha.title')}`;
  else if (tag == 'FortuneGachaShop') return `${t('ui.minigame')} - ${t('minigame.omikuji')}`;
  else if (tag == 'DiceRace') return `${t('ui.minigame')} - ${t('minigame.diceRace')}`;
  else if (tag == 'Concentration') return `${t('ui.minigame')} - ${t('minigame.card_match')}`;
  else if (tag == 'Treasure') return `${t('ui.minigame')} - ${t('minigame.treasureHunt')}`;
  else if (tag == 'CardShop') return `${t('ui.minigame')} - ${t('placeholder.cardGacha')}`;
  else if (tag == 'MiniGameCCG') return `${t('ui.minigame')} - ${t('minigame.minigame_ccg')}`;
  else if (tag == 'MiniGameDefense') return `${t('ui.minigame')} - ${t('minigame.minigame_defense')}`;
  else if (tag == 'MinigameDreamMaker') return `${t('ui.minigame')} - ${t('dream_maker.title')}`;
  else if (tag == 'ClueSearch') return `${t('ui.minigame')} - ${t('minigame.clue_search')}`;
  else if (tag == 'MiniGameRoad') return `${t('ui.minigame')} - ${t('road_puzzle.title')}`;
  else if (tag == 'MiniGameShooting') return `${t('ui.minigame')} - ${t('minigame.minigame_shooting')}`;
  else if (tag == 'MinigameJanken') return `${t('ui.minigame')} - ${t('minigame_janken.title')}`;
  else if (tag == 'MiniGameTank') return `${t('ui.minigame')} - ${t('minigame.minigame_tank')}`;
  else if (tag == 'InteractiveWorldRaid') return t('interactive_world_raid.title');
  return tag;
}

// Planner tab hash (#main/sub) that each event tag points to; tags without a tab are not linked
const EVENT_TAG_TAB_HASH: Record<string, string> = {
  Stage: '#farming/stages',
  Shop: '#goals/shop',
  Mission: '#goals/mission',
  BoxGacha: '#minigame/box',
  FortuneGachaShop: '#minigame/fortune',
  DiceRace: '#minigame/dice_race',
  Concentration: '#minigame/card_match',
  Treasure: '#minigame/treasure',
  CardShop: '#minigame/card',
  MiniGameCCG: '#minigame/minigame_ccg',
  MiniGameDefense: '#minigame/minigame_defence',
  MinigameDreamMaker: '#minigame/minigame_dream',
  ClueSearch: '#minigame/clue_search',
  MiniGameRoad: '#minigame/road_puzzle',
  MinigameJanken: '#minigame/minigame_janken',
  MiniGameTank: '#minigame/minigame_tank',
  EventLocation: '#minigame/minigame_location',
  InteractiveWorldRaid: '#interactive_world_raid',
};

export const EventInfo = ({ name, eventId, startTime, endTime, eventContentTypeStr, pickupStudentIdsByEvent }: EventInfoProps) => {
  const { t, i18n } = useTranslation(['planner', 'game', 'common']);
  const { t: t_c } = useTranslation('common');
  const { t: t_d } = useTranslation('dashboard');
  const { t: t_ui } = useTranslation('ui');
  const locale = i18n.language as Locale;
  const fmt = useDisplayFormat();
  const locale_key = getlocaleMethond('', 'Jp', locale) as 'Jp' | 'Kr' | 'En';

  const matcher = useSearchMatcher(locale);

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  // The closed list stays in the page for its links; its icons are left out until it is first opened
  const [showListIcons, setShowListIcons] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Current time (for checking ongoing events)
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    if (isPickerOpen) {
      setNow(new Date());
    }
  }, [isPickerOpen]);

  const sortedEvents: SortedEvent[] = useMemo(() => {
    return Object.entries(typedEventList)
      .filter(([, details]) => details.Planable !== false)
      .map(([id, details]) => ({
        id: Number(id),
        name: details[locale_key] || details.Jp || `Event ${id}`,
        openTime: details.OpenTime,
        closeTime: details.CloseTime,
      }))
      .sort((a, b) => b.openTime.localeCompare(a.openTime));
  }, [locale, locale_key]);

  const filteredEvents = useMemo(() => {
    if (!searchTerm) {
      return sortedEvents;
    }
    // return sortedEvents.filter((event) => event.name.toLowerCase().includes(searchTerm.toLowerCase()));
    return sortedEvents.filter((event) => matcher(event.name, searchTerm));
  }, [sortedEvents, searchTerm]);

  const currentEvent = useMemo(() => {
    const event = sortedEvents.find((e) => e.id === eventId);
    const eventName = event?.name || name || 'No event information';
    const isRerun = eventId > 10000 && eventId < 60000;
    const glData = getGlobalEventDates()[eventId];

    return {
      name: eventName,
      isRerun: isRerun,
      glData,
    };
  }, [eventId, sortedEvents, name]);

  const handleSelectEvent = () => {
    setIsPickerOpen(false);
    setSearchTerm('');
  };

  const renderDateRange = (s: string, e: string) => (
    <>
      <time dateTime={s} suppressHydrationWarning>
        {fmt.date(formatInTimeZone(s), true)}
      </time>{' '}
      {locale == 'en' ? '—' : '~'}{' '}
      <time dateTime={e} suppressHydrationWarning>
        {fmt.date(formatInTimeZone(e), true)}
      </time>
    </>
  );

  useDialogKeys(isPickerOpen, () => setIsPickerOpen(false));

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setIsPickerOpen(true);
          setShowListIcons(true);
        }}
        className="flex w-full items-center justify-between gap-4 rounded-lg border border-neutral-200 p-4 text-left transition-colors hover:bg-neutral-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-neutral-700 dark:hover:bg-neutral-700/50"
      >
        <span className="min-w-0 flex-1">
          {currentEvent.isRerun && <span className="block text-xs font-medium text-blue-600 dark:text-blue-400">{t('game:rerun')}</span>}
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-800 dark:text-neutral-100">{currentEvent.name}</h1>
        </span>
        <HiChevronDown className="h-6 w-6 shrink-0 text-neutral-400" />
      </button>

      <div className="mt-4 space-y-3">
        {/* Simple Vertical Stack for Dates */}
        <div className="flex flex-col gap-1.5 text-sm text-neutral-600 dark:text-neutral-400">
          {/* JP Schedule */}
          <div className="flex items-start gap-2">
            <div className="flex items-center gap-1.5 min-w-12.5 shrink-0 mt-0.5 font-bold text-neutral-500 dark:text-neutral-300">
              <HiOutlineCalendarDays className="h-4 w-4" />
              <span>JP</span>
            </div>
            <span className="leading-snug">{renderDateRange(startTime, endTime)}</span>
          </div>

          {/* GL Schedule */}
          <div className="flex items-start gap-2">
            <div className="flex items-center gap-1.5 min-w-12.5 shrink-0 mt-0.5 font-bold text-neutral-500 dark:text-neutral-300">
              <HiOutlineGlobeAlt className="h-4 w-4" />
              <span>GL</span>
            </div>
            <span className="leading-snug flex flex-wrap gap-2 items-center">
              {currentEvent.glData ? (
                <>
                  <span className={currentEvent.glData.prediction ? 'text-neutral-500 italic' : ''}>{renderDateRange(currentEvent.glData.start, currentEvent.glData.end)}</span>
                  {currentEvent.glData.prediction && (
                    <span className="inline-flex items-center rounded-md bg-neutral-100 dark:bg-neutral-700 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:text-neutral-400">
                      {t_c('pred')}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-neutral-400 italic">{t('ui.tba', 'TBA')}</span>
              )}
            </span>
          </div>
        </div>

        {/* Tags */}
        <div className="flex flex-wrap items-center gap-2">
          <HiOutlineTag className="h-5 w-5 shrink-0 text-neutral-600 dark:text-neutral-400" />
          {eventContentTypeStr.map((v, i) => {
            const hash = EVENT_TAG_TAB_HASH[v];
            const cls = 'rounded-full bg-neutral-200 dark:bg-neutral-700 px-3 py-0.5 text-xs font-medium text-neutral-700 dark:text-neutral-200';
            return hash ? (
              <a key={i} href={hash} className={`${cls} hover:bg-neutral-300 dark:hover:bg-neutral-600`}>
                {eventTagTranslation(v, t)}
              </a>
            ) : (
              <span key={i} className={cls}>
                {eventTagTranslation(v, t)}
              </span>
            );
          })}
        </div>

        <div className="flex items-start gap-2 text-xs text-neutral-500 dark:text-neutral-500">
          <HiOutlineInformationCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{t('ui.disclaimer')}</p>
        </div>
      </div>

      {isPickerOpen && <div className="fixed inset-0 z-[259] bg-black/30" aria-hidden="true" onClick={() => setIsPickerOpen(false)}></div>}

      <div
        className={`
          fixed z-[260] w-full overflow-hidden rounded-t-xl border-t border-neutral-200 bg-white transition-transform duration-300 ease-out dark:border-neutral-700 dark:bg-neutral-900
          sm:max-w-lg sm:rounded-lg sm:border sm:inset-auto left-0 sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2
          ${isPickerOpen ? 'bottom-0 translate-y-0 sm:bottom-auto sm:translate-y-[-50%]' : 'translate-y-full sm:translate-y-[-40%] sm:opacity-0 sm:hidden'}
        `}
      >
        <div className="flex flex-col h-[80vh]">
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 py-2.5 pl-5 pr-3">
            <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">{t('ui.navigateToEvent')}</h2>
            <IconButton onClick={() => setIsPickerOpen(false)} label={t_ui('close')} size="md">
              <HiXMark className="h-5 w-5" />
            </IconButton>
          </div>

          <div className="border-b border-neutral-200 focus-within:border-blue-500 dark:border-neutral-800 dark:focus-within:border-blue-500">
            <ClearableInput
              type="text"
              value={searchTerm}
              onValueChange={setSearchTerm}
              placeholder={t('growthCard.searchEventsPlaceholder')}
              className="h-10 w-full bg-transparent pl-12 pr-8 text-sm outline-none placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
            >
              <HiMagnifyingGlass className="absolute left-5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
            </ClearableInput>
          </div>

          <ul className="flex-1 overflow-y-auto p-2 min-h-0">
            {filteredEvents.length > 0 ? (
              filteredEvents.map((event) => {
                const glInfo = getGlobalEventDates()[event.id];
                const pickups = pickupStudentIdsByEvent[event.id] ?? [];

                // Check Active Status
                const jpStart = formatInTimeZone(event.openTime);
                const jpEnd = formatInTimeZone(event.closeTime);
                // Only once the list is open: the page is rendered at build time, when other events were running
                const isJpActive = showListIcons && now >= jpStart && now <= jpEnd;

                let isGlActive = false;
                let glStart: Date | null = null;
                if (glInfo && glInfo.start && glInfo.end) {
                  glStart = formatInTimeZone(glInfo.start);
                  const glEnd = formatInTimeZone(glInfo.end);
                  isGlActive = showListIcons && now >= glStart && now <= glEnd;
                }

                return (
                  <li key={event.id}>
                    <Link
                      to={localeLink(locale, `/planner/event/${event.id % 100000}`)}
                      onClick={handleSelectEvent}
                      className={`flex w-full items-center gap-3 rounded px-3 py-2.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800 ${event.id % 100000 === eventId ? 'bg-neutral-100 dark:bg-neutral-800' : ''}`}
                    >
                      <span className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 max-w-full">
                          <span
                            className={`truncate flex-1 text-neutral-900 dark:text-neutral-100 ${event.id % 100000 === eventId ? 'font-bold' : 'font-medium'}`}
                            title={(((event.id / 10000) | 0) == 1 ? `[${t('game:rerun')}] ` : '') + event.name}
                          >
                            {(((event.id / 10000) | 0) == 1 ? `[${t('game:rerun')}] ` : '') + event.name}
                          </span>
                        </div>

                        {/* Dates: Single Line */}
                        <span className="mt-1 flex items-center flex-wrap gap-x-3 text-xs">
                          {/* JP Date */}
                          <span suppressHydrationWarning className={`whitespace-nowrap ${isJpActive ? 'font-bold text-blue-600 dark:text-blue-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
                            <span className="font-bold mr-1">JP</span>
                            {fmt.date(jpStart)}
                          </span>

                          {/* GL Date */}
                          {glInfo && (
                            <span
                              suppressHydrationWarning
                              className={`whitespace-nowrap ${
                                isGlActive ? 'font-bold text-blue-600 dark:text-blue-400' : glInfo.prediction ? 'text-neutral-400 italic' : 'text-neutral-500 dark:text-neutral-400'
                              }`}
                            >
                              <span className="font-bold mr-1">GL</span>
                              {glStart && fmt.date(glStart)}
                              {glInfo.prediction && <span className="ml-1 text-[9px] border border-neutral-300 dark:border-neutral-600 px-0.5 rounded font-normal">{t_c('pred')}</span>}
                            </span>
                          )}
                        </span>
                      </span>
                      {showListIcons && pickups.length > 0 && (
                        <span className="flex shrink-0 items-center">
                          {pickups.slice(0, LIST_PICKUP_ICONS).map((id, index) => (
                            <PickupIcon key={id} id={id} zIndex={LIST_PICKUP_ICONS - index} className="-ml-2 size-7 first:ml-0" />
                          ))}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })
            ) : (
              <li className="p-4 text-center text-sm text-neutral-500">{t_d('noResults')}</li>
            )}
          </ul>
        </div>
      </div>
    </>
  );
};
