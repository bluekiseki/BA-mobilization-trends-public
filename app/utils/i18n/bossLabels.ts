import bossData from '~/data/bossdata.json';
import { getLocaleShortName, type Locale, type LocaleShortName } from './config';
import { buildGameLabelMap } from './gameLabels';

type BossKey = keyof typeof bossData;
const bossKeys = Object.keys(bossData) as BossKey[];

export const bossNames = buildGameLabelMap(bossKeys, (game, key) => game.boss[bossData[key].nameKey]);

export function getBossLabel(key: string, locale: Locale | LocaleShortName): string | undefined {
  if (!Object.hasOwn(bossNames, key)) return undefined;
  return bossNames[key as BossKey][locale === 'zh_Hant' ? locale : getLocaleShortName(locale)];
}
