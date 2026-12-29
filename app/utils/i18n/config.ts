export const COOKIE_NAME = 'NEXT_LOCALE';
export const DEFAULT_LOCALE = 'en';
export const SUPORTED_LOCALES = ['en', 'ko', 'ja', 'zh-Hant', 'pt-BR'] as const;
export type Locale = (typeof SUPORTED_LOCALES)[number];
// Languages whose student, event planner and dashboard pages are rendered at build time. The others are rendered per request.
export const PRERENDERED_LOCALES = SUPORTED_LOCALES.filter((locale) => locale !== 'pt-BR');

// Match regional browser and profile preferences without applying the game language override.
export function matchSiteLocale(value: string | undefined): Locale | undefined {
  if (!value) return undefined;
  const normalized = value.replaceAll('_', '-').toLowerCase();
  const exact = SUPORTED_LOCALES.find((locale) => locale.toLowerCase() === normalized);
  if (exact) return exact;
  const language = normalized.split('-')[0];
  if (language === 'zh') return 'zh-Hant';
  if (language === 'pt') return 'pt-BR';
  return SUPORTED_LOCALES.find((locale) => locale === language);
}

// Folder of the locale under app/locales.
export const getLocaleDir = (locale: Locale) => locale.replace('-', '_');

// Languages without their own game labels use the English ones.
export const getLocaleShortName = (locale: Locale): LocaleShortName => {
  if (locale === 'zh-Hant') return 'zh_Hant';
  return locale === 'pt-BR' ? 'en' : locale;
};

// Game labels and video glossaries have their own set of translations.
export const SUPORTED_SHORT_LOCALES = ['en', 'ko', 'ja', 'zh_Hant'] as const;
export type LocaleShortName = (typeof SUPORTED_SHORT_LOCALES)[number];

type GameData = {
  students: string;
  stories: 'en' | 'ko' | 'ja' | 'zh-Hant';
  stats: string;
  // Key of the multilingual text embedded in game data.
  textKey: LocaleShortName;
  field: 'En' | 'Kr' | 'Jp' | 'Tw';
  languageCode: 'En' | 'Ko' | 'Ja' | 'Tw';
};

const english: GameData = { students: 'en', stories: 'en', stats: 'en', textKey: 'en', field: 'En', languageCode: 'En' };

// Register only available datasets. UI-only languages inherit English for every source.
export function createGameDataResolver(overrides: Readonly<Partial<Record<string, Partial<GameData>>>>) {
  const profiles = new Map(Object.entries(overrides).map(([locale, data]) => [locale, { ...english, ...data }]));
  return (locale: string | undefined): Readonly<GameData> => (locale && profiles.get(locale)) || english;
}

const gameProfiles = {
  en: english,
  ko: { students: 'ko', stories: 'ko', stats: 'ko', textKey: 'ko', field: 'Kr', languageCode: 'Ko' },
  ja: { students: 'ja', stories: 'ja', stats: 'ja', textKey: 'ja', field: 'Jp', languageCode: 'Ja' },
  'zh-Hant': { students: 'zh_Hant', stories: 'zh-Hant', stats: 'zh_Hant', textKey: 'zh_Hant', field: 'Tw', languageCode: 'Tw' },
} satisfies Partial<Record<Locale, Partial<GameData>>>;

export type GameLocale = keyof typeof gameProfiles;
export const GAME_LOCALE_COOKIE = 'game_locale';
// The worker answers a POST here by clearing the browser's HTTP cache.
export const CLEAR_HTTP_CACHE_PATH = '/__clear-http-cache';
export const gameDataForLanguage = createGameDataResolver(gameProfiles);

export function isGameLocale(value: string): value is GameLocale {
  return Object.hasOwn(gameProfiles, value);
}

export const GAME_LOCALES = SUPORTED_LOCALES.filter(isGameLocale);

export function defaultGameLocale(siteLocale: string | undefined): GameLocale {
  return siteLocale && isGameLocale(siteLocale) ? siteLocale : 'en';
}

export function readGameLocale(cookie: string | null): GameLocale | undefined {
  const value = cookie?.match(/(?:^|;\s*)game_locale=([^;]*)/)?.[1];
  return value && isGameLocale(value) ? value : undefined;
}

// Keep the browser snapshot stable until reload. The worker supplies a request-scoped reader.
const initialPreference = typeof document === 'undefined' ? undefined : readGameLocale(document.cookie);
let readPreference: () => GameLocale | undefined = () => initialPreference;

export function setGameLocaleReader(reader: () => GameLocale | undefined) {
  readPreference = reader;
}

export function selectedGameLocale(uiLocale: string | undefined): GameLocale {
  return readPreference() ?? defaultGameLocale(uiLocale);
}

export function gameDataFor(uiLocale: string | undefined) {
  return gameDataForLanguage(selectedGameLocale(uiLocale));
}
