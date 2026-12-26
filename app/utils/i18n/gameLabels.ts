import enGame from '~/locales/en/game.json';
import jaGame from '~/locales/ja/game.json';
import koGame from '~/locales/ko/game.json';
import zhHantGame from '~/locales/zh_Hant/game.json';
import { SUPORTED_SHORT_LOCALES, type LocaleShortName } from './config';

type BossNameKey = keyof typeof enGame.boss;
type CombatType = keyof typeof enGame.combatType;
type Terrain = keyof typeof enGame.terrain;

interface GameLabels {
  boss: Record<BossNameKey, string> & Partial<Record<string, string>>;
  combatType: Partial<Record<CombatType, { full?: string; short?: string }>>;
  terrain: Partial<Record<Terrain, string>>;
}

const gameLabelsByLocale: Record<LocaleShortName, GameLabels> = {
  en: enGame,
  ko: koGame,
  ja: jaGame,
  zh_Hant: zhHantGame,
};

export const combatTypeKeys = Object.keys(enGame.combatType) as CombatType[];
export const terrainKeys = Object.keys(enGame.terrain) as Terrain[];

// Charts and video search need locale-indexed labels outside React.
export function buildGameLabelMap<Key extends string>(
  keys: readonly Key[],
  selectLabel: (game: GameLabels, key: Key, locale: LocaleShortName) => string | undefined,
): Record<Key, Record<LocaleShortName, string>> {
  return Object.fromEntries(
    keys.map((key) => [key, Object.fromEntries(SUPORTED_SHORT_LOCALES.map((locale) => [locale, selectLabel(gameLabelsByLocale[locale], key, locale) ?? selectLabel(enGame, key, locale) ?? key]))]),
  ) as Record<Key, Record<LocaleShortName, string>>;
}
