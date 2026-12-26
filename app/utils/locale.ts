import type { EventData, IconInfos, LocalizeEtc, StudentData } from '~/types/plannerData';
import { gameDataFor, type Locale } from '~/utils/i18n/config';

export const getlocaleMethond = (txt: string, type: 'Ja' | 'jp' | 'Jp', locale: Locale) => {
  const { field, languageCode } = gameDataFor(locale);
  return txt + (type === 'Ja' ? languageCode : type === 'jp' ? field.toLowerCase() : field);
};

// Stage hints are only supplied in Korean and Japanese.
export function getStageHint(hint: { DescriptionKr: string; DescriptionJp: string }, locale: Locale) {
  return gameDataFor(locale).field === 'Kr' ? hint.DescriptionKr : hint.DescriptionJp;
}

export const getLocalizeEtcName = (localizeEtc: LocalizeEtc | undefined, locale: Locale) => {
  if (!localizeEtc) return null;
  switch (gameDataFor(locale).field) {
    case 'En':
      return localizeEtc.NameEn || localizeEtc.NameJp;
    case 'Kr':
      return localizeEtc.NameKr;
    case 'Jp':
      return localizeEtc.NameJp;
    case 'Tw':
      return localizeEtc.NameTw || localizeEtc.NameEn || localizeEtc.NameJp;
  }
};

// Resolve a display name for an item key (e.g. 'Item_3000', 'Currency_1') using icon data.
// Returns the key itself if no name is found.
export const getItemName = (key: string, icons: IconInfos | null | undefined, locale: Locale): string => {
  const i = key.lastIndexOf('_');
  if (i < 0) return key;
  const group = icons?.[key.slice(0, i) as keyof IconInfos] as Record<string, { LocalizeEtc?: LocalizeEtc }> | undefined;
  return getLocalizeEtcName(group?.[key.slice(i + 1)]?.LocalizeEtc, locale) || key;
};

export const getLocalizeEtcDescription = (localizeEtc: LocalizeEtc | undefined, locale: Locale): string | null => {
  if (!localizeEtc) return null;
  switch (gameDataFor(locale).field) {
    case 'En':
      return localizeEtc.DescriptionEn || localizeEtc.DescriptionJp;
    case 'Kr':
      return localizeEtc.DescriptionKr;
    case 'Jp':
      return localizeEtc.DescriptionJp;
    case 'Tw':
      return localizeEtc.DescriptionTw || localizeEtc.DescriptionEn || localizeEtc.DescriptionJp;
  }
};

// Resolve a short description for an item key using icon data. Returns null if none is found
// (unlike getItemName, there's no sensible fallback to the key itself).
export const getItemDescription = (key: string, icons: IconInfos | null | undefined, locale: Locale): string | null => {
  const i = key.lastIndexOf('_');
  if (i < 0) return null;
  const group = icons?.[key.slice(0, i) as keyof IconInfos] as Record<string, { LocalizeEtc?: LocalizeEtc }> | undefined;
  return getLocalizeEtcDescription(group?.[key.slice(i + 1)]?.LocalizeEtc, locale);
};

export function resolveLabel(key: string, eventData: EventData, allStudents: StudentData, locale: Locale): string {
  const sep = key.lastIndexOf('_');
  if (sep < 0) return key;
  const type = key.slice(0, sep);
  const id = key.slice(sep + 1);
  if (type === 'Character') return allStudents[Number(id)]?.Name ?? key;
  return getItemName(key, eventData.icons, locale);
}
