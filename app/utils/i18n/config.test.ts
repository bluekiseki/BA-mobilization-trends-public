import { describe, expect, it } from 'vitest';
import bossData from '~/data/bossdata.json';
import koGame from '~/locales/ko/game.json';
import {
  createGameDataResolver,
  defaultGameLocale,
  GAME_LOCALES,
  gameDataFor,
  gameDataForLanguage,
  getLocaleDir,
  getLocaleShortName,
  matchSiteLocale,
  readGameLocale,
  setGameLocaleReader,
} from './config';
import { getlocaleMethond, getStageHint } from '../locale';
import { getBossLabel } from './bossLabels';
import { exSkillAtLevel } from '../student/engrave';
import { getDefaultProfileServer } from '../profileServer';
import { loadRaidInfos } from '../loadRaidInfo';

describe('game data selection', () => {
  it('accepts only registered game languages from the preference cookie', () => {
    expect(readGameLocale('other=ja; game_locale=zh-Hant; theme=dark')).toBe('zh-Hant');
    for (const cookie of [null, 'game_locale=', 'game_locale=es', 'game_locale=constructor', 'other_game_locale=ko']) {
      expect(readGameLocale(cookie)).toBeUndefined();
    }
  });

  it('overrides game content while preserving explicit lookups and UI resources', () => {
    const skill = { Desc: 'base' };
    const japanese = exSkillAtLevel(10002, skill, 6, 'ja').Desc;
    expect(exSkillAtLevel(10002, skill, 6, 'ko').Desc).not.toBe(japanese);
    setGameLocaleReader(() => 'ja');
    try {
      expect(defaultGameLocale('ko')).toBe('ko');
      expect(getDefaultProfileServer('ko')).toBe('kr');
      expect(exSkillAtLevel(10002, skill, 6, 'ko').Desc).toBe(japanese);
      expect(getStageHint({ DescriptionKr: 'KR', DescriptionJp: 'JP' }, 'ko')).toBe('JP');
      expect(gameDataFor('ko').students).toBe('ja');
      expect(getlocaleMethond('Name', 'Jp', 'ko')).toBe('NameJp');
      expect(gameDataForLanguage('ko').students).toBe('ko');
      expect(getLocaleShortName('ko')).toBe('ko');
      // Labels from app/locales follow the site language.
      expect(getBossLabel('Binah', 'ko')).toBe(koGame.boss[bossData.Binah.nameKey as keyof typeof koGame.boss]);
    } finally {
      setGameLocaleReader(() => undefined);
    }
  });

  it('uses English data for a UI-only language', () => {
    expect(defaultGameLocale('es')).toBe('en');
    expect(GAME_LOCALES).not.toContain('es');
    const skill = { Desc: 'base' };
    expect(exSkillAtLevel(10002, skill, 6, 'es')).toEqual(exSkillAtLevel(10002, skill, 6, 'en'));
    expect(gameDataFor('es')).toEqual(gameDataFor('en'));
  });

  it('matches Portuguese preferences and keeps game data in English', () => {
    expect(matchSiteLocale('pt')).toBe('pt-BR');
    expect(matchSiteLocale('pt_PT')).toBe('pt-BR');
    expect(getLocaleShortName('pt-BR')).toBe('en');
    expect(getLocaleDir('pt-BR')).toBe('pt_BR');
    expect(gameDataFor('pt-BR')).toEqual(gameDataFor('en'));
  });

  it('allows a new catalog before other data sources are available', () => {
    const resolve = createGameDataResolver({ th: { students: 'th' } });
    expect(resolve('th')).toEqual({ ...gameDataFor('en'), students: 'th' });
    expect(resolve('es')).toEqual(gameDataFor('en'));
  });

  it.each([
    ['en', 'en', 'En', 'En'],
    ['ja', 'ja', 'Jp', 'Ja'],
    ['ko', 'ko', 'Kr', 'Ko'],
    ['zh-Hant', 'zh_Hant', 'Tw', 'Tw'],
  ] as const)('preserves existing data keys for %s', (locale, file, field, code) => {
    expect(getLocaleShortName(locale)).toBe(file);
    expect(gameDataFor(locale)).toMatchObject({ students: file, stats: file, textKey: file, stories: locale });
    expect(getlocaleMethond('Name', 'Jp', locale)).toBe('Name' + field);
    expect(getlocaleMethond('', 'jp', locale)).toBe(field.toLowerCase());
    expect(getlocaleMethond('', 'Ja', locale)).toBe(code);
  });

  it('preserves the server-specific raid fallback', () => {
    expect(loadRaidInfos('kr', 'zh-Hant')).toBe(loadRaidInfos('kr', 'en'));
    expect(loadRaidInfos('jp', 'zh-Hant')).not.toBe(loadRaidInfos('jp', 'en'));
  });
});
