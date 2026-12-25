import type { RaidInfo } from '~/types/data';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { useIsHydrated } from '~/hooks/useIsHydrated';
import { CONTENT_START, formatDisplayDate } from '~/utils/displayTime';
import { scheduleMs } from '~/features/inventory/logic/plannerDate';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { buildGameLabelMap, combatTypeKeys } from '~/utils/i18n/gameLabels';
import { difficultyInfo } from './Difficulty';

export const typecolor = {
  LightArmor: '#b62915',
  HeavyArmor: '#bc8800',
  Unarmed: '#206d9b',
  ElasticArmor: '#9a46a8',
  CompositeArmor: '#137973',
};

type ArmorType = keyof typeof typecolor;

const armorTypes = Object.keys(typecolor) as ArmorType[];
export const type_translation = buildGameLabelMap(combatTypeKeys, (game, type) => game.combatType[type]?.full);
export const type_translation_sorted = buildGameLabelMap(armorTypes, (game, type) => game.combatType[type]?.short);
export const type_translation_tab = buildGameLabelMap(armorTypes, (game, type, locale) => game.combatType[type]?.[locale === 'en' ? 'short' : 'full']);

/**
 * Whether raid dates are shown in UTC+9: when forced, and before hydration so the first client render matches the cached server HTML.
 * Pass the result to the label builders below, which are not hooks.
 */
export function useRaidDateSetting(): boolean {
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const hydrated = useIsHydrated();
  return forceGmt9 || !hydrated;
}

/** A raid's date (KST wall clock) in the viewer's timezone, or in UTC+9 when `gmt9`. */
function formatRaidDate(date: string, gmt9: boolean): string {
  const time = date.length <= 10 ? `${date} ${CONTENT_START}` : date;
  return formatDisplayDate(new Date(scheduleMs(time)), gmt9);
}

export function getMostDifficultLevel(raid: RaidInfo) {
  for (const { name } of difficultyInfo) {
    if (raid.Cnt[name]) return name;
  }
}

export function raidToString(raid: RaidInfo, locale: Locale, showDate: boolean = false, showId: boolean = false, color: boolean = false, onlyId: boolean = false, gmt9: boolean = true): string {
  if (!raid) return 'unknown';
  const { Id, Boss, Type, Date: date, Alias } = raid;
  if (onlyId) {
    if (Type) return Id + ' ' + type_translation_sorted[Type][getLocaleShortName(locale)];
    else return Id;
  }
  const arr = [];
  if (showId) arr.push(Id);
  if (Alias) arr.push(Alias);
  else {
    arr.push(Boss);
  }
  if (!color && Type) arr.push(type_translation_sorted[Type][getLocaleShortName(locale)]);
  let txt = arr.join('-');
  if (showDate && date) txt += ` (${formatRaidDate(date, gmt9)})`;

  if (!color || !Type) return txt;

  return `<span style="fill: ${typecolor[Type]}; background-color: ${typecolor[Type]}; color: ${typecolor[Type]};">${txt}</span>`;
}

/** The label with the raid's date, shown in the timezone `useRaidDateSetting` returned. */
export function raidToStringDated(raid: RaidInfo, locale: Locale, gmt9: boolean, showId: boolean = false): string {
  return raidToString(raid, locale, true, showId, false, false, gmt9);
}

export function raidToStringTsx(raid: RaidInfo, locale: Locale, showDate: boolean = false, showId: boolean = false, gmt9: boolean = true) {
  if (!raid) return 'unknown';
  const { Id, Boss, Type, Date: date, Alias } = raid;
  const arr = [];
  if (showId) arr.push(Id);
  if (Alias) arr.push(Alias);
  else {
    arr.push(Boss);
  }
  if (Type) arr.push(type_translation_sorted[Type][getLocaleShortName(locale)]);
  let txt = arr.join('-');
  if (showDate && date) txt += ` (${formatRaidDate(date, gmt9)})`;

  if (Type)
    return (
      <span className="text-neutral-200 p-0.5" style={{ backgroundColor: typecolor[Type] }}>
        {txt}
      </span>
    );
  else return txt;
}
