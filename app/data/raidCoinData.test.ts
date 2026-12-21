import { describe, it, expect } from 'vitest';
import {
  calcRaidCoins,
  jfdCoinLevel,
  jfdCreditsPerRun,
  seasonClearRewards,
  seasonClearsByDifficulty,
  seasonMaxScore,
  seasonClearSettingFor,
  DEFAULT_RAID_CONFIG,
  type RaidDetailConfig,
  type RaidModeSettings,
} from '~/data/raidCoinData';

// The examples below are worked out for Insane; the default is Torment.
const INSANE: RaidDetailConfig = { ...DEFAULT_RAID_CONFIG, killDifficulty: 'Insane' };

const settings: RaidModeSettings = {
  raidGlobalConfig: DEFAULT_RAID_CONFIG,
  eraidGlobalConfig: null,
  raidDetailConfigs: { 'raid-95': { ...DEFAULT_RAID_CONFIG, killDifficulty: 'Torment' } },
  jfdDefaultDailyCoins: 80,
  jfdPerPeriodCoins: { 'jfd-30': 140 },
};

describe('seasonClearRewards', () => {
  it('climbs one clear per difficulty from Hard, then spends the rest of the 21 runs on the top one', () => {
    expect(seasonClearsByDifficulty('raid', 'Insane')).toEqual({ Hard: 1, Veryhard: 1, Hardcore: 1, Extreme: 1, Insane: 17 });
    expect(seasonClearsByDifficulty('raid', 'Hard')).toEqual({ Hard: 21 });
    expect(seasonClearsByDifficulty('raid', 'Normal')).toEqual({ Normal: 21 });
    // A season that opens no higher than Extreme climbs only that far.
    expect(seasonClearsByDifficulty('raid', 'Lunatic', ['Extreme'])).toEqual({ Hard: 1, Veryhard: 1, Hardcore: 1, Extreme: 18 });
    // Hard 60 + Veryhard 80 + Hardcore 100(+10) + Extreme 120(+20) + 17 × Insane 140(+40).
    expect(seasonClearRewards({ kind: 'raid', config: INSANE })).toEqual({ Item_7: 2740, Item_9: 710 });
    expect(seasonClearRewards({ kind: 'raid', config: { ...DEFAULT_RAID_CONFIG, killDifficulty: 'Hard' } })).toEqual({ Item_7: 1260 });
  });

  it('pays 21 Joint Firing Drill runs of coins and score-scaled credits', () => {
    expect(seasonClearRewards({ kind: 'jfd', coinsPerRun: 140 })).toEqual({ Item_60: 2940, Currency_1: 21 * Math.round((699999 * 241500) / 301500) });
    expect(seasonClearRewards({ kind: 'jfd', coinsPerRun: 40 })).toEqual({ Item_60: 840, Currency_1: 0 });
    // Out-of-range inputs clamp to the game's 40..140.
    expect(seasonClearRewards({ kind: 'jfd', coinsPerRun: 300 }).Item_60).toBe(2940);
  });

  it('takes the lowest score of the chosen coin level for the credits', () => {
    expect(jfdCreditsPerRun(80)).toBe(Math.round((699999 * 94300) / 301500));
    expect(jfdCreditsPerRun(82)).toBe(jfdCreditsPerRun(80));
  });
});

describe('Grand Assault clears', () => {
  it('runs each boss 7 times at the chosen difficulty or the top it opens, with no climb', () => {
    expect(seasonClearsByDifficulty('eraid', 'Torment', ['Torment', 'Torment', 'Insane'])).toEqual({ Torment: 14, Insane: 7 });
    expect(seasonClearsByDifficulty('eraid', 'Insane', ['Torment', 'Torment', 'Insane'])).toEqual({ Insane: 21 });
    // Without the bosses known, all 21 runs at the chosen difficulty.
    expect(seasonClearRewards({ kind: 'eraid', config: INSANE })).toEqual({ Item_70: 2940, Item_71: 840 });
  });

  it('reads each boss top from the schedule', () => {
    const item = { id: 'eraid-40', details: { bosses: [{ difficulty: 'Torment' }, { difficulty: 'Torment' }, { difficulty: 'Insane' }] } };
    const setting = seasonClearSettingFor(item, { ...settings, eraidGlobalConfig: { ...DEFAULT_RAID_CONFIG, killDifficulty: 'Lunatic' } });
    expect(setting).toEqual({ kind: 'eraid', config: { ...DEFAULT_RAID_CONFIG, killDifficulty: 'Lunatic' }, caps: ['Torment', 'Torment', 'Insane'] });
    // 14 Torment (160 + 60) and 7 Insane (140 + 40).
    expect(setting && seasonClearRewards(setting)).toEqual({ Item_70: 14 * 160 + 7 * 140, Item_71: 14 * 60 + 7 * 40 });
  });
});

describe('seasonMaxScore', () => {
  it('sums the 0-second score of each clear', () => {
    // Hard + Veryhard + Hardcore + Extreme, then 17 Insane clears.
    expect(seasonMaxScore({ kind: 'raid', config: INSANE })).toBe(1918000 + 3836000 + 7672000 + 15344000 + 17 * 27928000);
    expect(seasonMaxScore({ kind: 'eraid', config: { ...DEFAULT_RAID_CONFIG, killDifficulty: 'Torment' }, caps: ['Torment', 'Torment', 'Insane'] })).toBe(14 * 40348000 + 7 * 27928000);
  });
});

describe('calcRaidCoins', () => {
  it('adds the trophy and the 360M/400M milestones the clears reach to the clear coins', () => {
    // Insane clears reach about 504M at 0 seconds, past both milestones, whatever the saved flags say.
    expect(calcRaidCoins({ killDifficulty: 'Insane', trophy: 'gold', m360: false, m400: false }, true)).toEqual({ normalCoin: 3740, premiumCoin: 960, eligma: 135 });
    // Extreme clears reach about 289M, short of both: Hard 60 + Veryhard 80 + Hardcore 100 + 18 × Extreme 120, plus gold 500.
    expect(calcRaidCoins({ killDifficulty: 'Extreme', trophy: 'gold', m360: true, m400: true }, true).normalCoin).toBe(2900);
    // Grand Assault has no coin milestones.
    expect(calcRaidCoins({ killDifficulty: 'Insane', trophy: 'gold', m360: true, m400: true }, false).normalCoin).toBe(3440);
  });
});

describe('seasonClearSettingFor', () => {
  it('reads one season config, else the mode default, from the same settings', () => {
    expect(seasonClearSettingFor({ id: 'raid-95' }, settings)).toEqual({ kind: 'raid', config: settings.raidDetailConfigs['raid-95'] });
    expect(seasonClearSettingFor({ id: 'raid-96' }, settings)).toEqual({ kind: 'raid', config: DEFAULT_RAID_CONFIG });
    expect(seasonClearSettingFor({ id: 'eraid-20' }, settings)).toBeNull();
    expect(seasonClearSettingFor({ id: 'jfd-30' }, settings)).toEqual({ kind: 'jfd', coinsPerRun: 140 });
    expect(seasonClearSettingFor({ id: 'jfd-31' }, settings)).toEqual({ kind: 'jfd', coinsPerRun: 80 });
    expect(seasonClearSettingFor({ id: 'event-1' }, settings)).toBeNull();
  });

  it('reads a saved Joint Firing Drill value no run pays as the level below it', () => {
    expect(jfdCoinLevel(45)).toBe(40);
    expect(jfdCoinLevel(87)).toBe(85);
    expect(jfdCoinLevel(10)).toBe(40);
    expect(jfdCoinLevel(500)).toBe(140);
    expect(seasonClearSettingFor({ id: 'jfd-32' }, { ...settings, jfdDefaultDailyCoins: 45 })).toEqual({ kind: 'jfd', coinsPerRun: 40 });
  });
});
