import type { DifficultyName } from '~/utils/difficultyPolicy';
import { maxClearScore } from '~/utils/calculateTimeFromScore';
import { RAID_DIFFICULTIES, type RaidDetailConfig, type RaidTrophy, type ResourcePlanData } from '~/types/resourcePlan';

export { RAID_DIFFICULTIES, RAID_TROPHIES } from '~/types/resourcePlan';
export type { DifficultyName };
export type { RaidDetailConfig, RaidTrophy };

export const DEFAULT_RAID_CONFIG: RaidDetailConfig = {
  killDifficulty: 'Torment',
  trophy: 'platinum',
  m360: false,
  m400: false,
};

/** Clears (or Joint Firing Drill runs) in one season: 3 tickets a day over the 7 game days of a season. */
export const SEASON_RUNS = 21;

// [normalCoin, premiumCoin] per clear. Raid and Grand Assault pay the same (RaidStageReward, EliminateRaidStageReward).
export const DIFFICULTY_COINS: Record<DifficultyName, [number, number]> = {
  Normal: [40, 0],
  Hard: [60, 0],
  Veryhard: [80, 0],
  Hardcore: [100, 10],
  Extreme: [120, 20],
  Insane: [140, 40],
  Torment: [160, 60],
  Lunatic: [180, 80],
};

/** Normal and premium coin item keys per raid mode. */
export const RAID_COIN_KEYS: Record<'raid' | 'eraid', [string, string]> = {
  raid: ['Item_7', 'Item_9'],
  eraid: ['Item_70', 'Item_71'],
};

export const JFD_COIN_KEY = 'Item_60';
export const JFD_MIN_COINS = 40;
export const JFD_MAX_COINS = 140;

// Joint Firing Drill run reward (TimeAttackDungeonReward): coins by the lowest score that pays them, and credits that
// scale with the score up to JFD_MAX_CREDITS at JFD_CREDIT_FULL_POINT.
const JFD_COIN_MIN_POINT: ReadonlyArray<[number, number]> = [
  [40, 0],
  [50, 5500],
  [55, 20300],
  [60, 35100],
  [65, 49900],
  [70, 64700],
  [75, 79500],
  [80, 94300],
  [85, 104950],
  [90, 123900],
  [95, 138700],
  [100, 153500],
  [105, 167570],
  [110, 170250],
  [115, 197900],
  [120, 212700],
  [125, 227500],
  [130, 236500],
  [135, 239000],
  [140, 241500],
];
/** Coins one run can pay, from the participation 40 up in steps of 5 (the game has no 45 level). */
export const JFD_COIN_LEVELS: readonly number[] = JFD_COIN_MIN_POINT.map(([coins]) => coins);
export const JFD_DEFAULT_COINS = 125;

/** The level the game pays for a saved coin value: the highest level not above it. Older inputs took any number from 40
 *  to 140 (e.g. 45, which no run pays), so a saved value is read through this. */
export function jfdCoinLevel(coins: number): number {
  return JFD_COIN_LEVELS.reduce((level, candidate) => (candidate <= coins ? candidate : level), JFD_COIN_LEVELS[0]);
}
const JFD_MAX_CREDITS = 699999;
const JFD_CREDIT_FULL_POINT = 301500;

/** Credits of one run that pays `coinsPerRun`, taking the lowest score of that coin level (a lower bound). */
export function jfdCreditsPerRun(coinsPerRun: number): number {
  const point = JFD_COIN_MIN_POINT.reduce((best, [coins, minPoint]) => (coins <= coinsPerRun ? minPoint : best), 0);
  return Math.round(JFD_MAX_CREDITS * Math.min(1, point / JFD_CREDIT_FULL_POINT));
}

/** Season content that pays per clear and by ranking: Total Assault, Grand Assault and the Joint Firing Drill. */
export type RaidKind = 'raid' | 'eraid' | 'jfd';

export function raidKindOf(item: { id: string }): RaidKind | null {
  return item.id.startsWith('raid-') ? 'raid' : item.id.startsWith('eraid-') ? 'eraid' : item.id.startsWith('jfd-') ? 'jfd' : null;
}

/** The synced settings every raid mode reads. `jfdDefaultDailyCoins` holds the coins of one run (the name predates that reading). */
export type RaidModeSettings = Pick<ResourcePlanData, 'raidGlobalConfig' | 'eraidGlobalConfig' | 'raidDetailConfigs' | 'jfdDefaultDailyCoins' | 'jfdPerPeriodCoins'>;

/** A schedule item with the top difficulty its season opens (a raid) or each of its bosses opens (a Grand Assault). */
export type RaidSeasonItem = { id: string; details?: { maxDifficulty?: string; bosses?: ReadonlyArray<{ difficulty: string }> } };

const isDifficulty = (value: string | undefined): value is DifficultyName => RAID_DIFFICULTIES.some((difficulty) => difficulty === value);

/** The top difficulty of the season (one for a raid) or of each boss (a Grand Assault), as far as the schedule knows. */
export function seasonCaps(item: RaidSeasonItem): DifficultyName[] {
  const listed = item.details?.bosses?.length ? item.details.bosses.map((boss) => boss.difficulty) : [item.details?.maxDifficulty];
  return listed.filter(isDifficulty);
}

/** A raid season's own config, else its mode's default; null when the mode is not planned. */
export function raidConfigFor(item: { id: string }, kind: 'raid' | 'eraid', settings: RaidModeSettings): RaidDetailConfig | null {
  return settings.raidDetailConfigs[item.id] ?? (kind === 'raid' ? settings.raidGlobalConfig : settings.eraidGlobalConfig);
}

export function jfdCoinsPerRunFor(item: { id: string }, settings: RaidModeSettings): number {
  return jfdCoinLevel(settings.jfdPerPeriodCoins[item.id] ?? settings.jfdDefaultDailyCoins);
}

/**
 * What one season's clears pay: raid modes by the highest difficulty the user clears, capped by what the season (or
 * each Grand Assault boss) opens (`caps`, empty when unknown); the Joint Firing Drill by the coins of each run.
 */
export type SeasonClearSetting = { kind: 'raid' | 'eraid'; config: RaidDetailConfig; caps?: DifficultyName[] } | { kind: 'jfd'; coinsPerRun: number };

export function seasonClearSettingFor(item: RaidSeasonItem, settings: RaidModeSettings): SeasonClearSetting | null {
  const kind = raidKindOf(item);
  if (kind === 'jfd') return { kind, coinsPerRun: jfdCoinsPerRunFor(item, settings) };
  const config = kind ? raidConfigFor(item, kind, settings) : null;
  if (!kind || !config) return null;
  const caps = seasonCaps(item);
  return caps.length > 0 ? { kind, config, caps } : { kind, config };
}

const lower = (a: DifficultyName, b: DifficultyName) => (RAID_DIFFICULTIES.indexOf(a) <= RAID_DIFFICULTIES.indexOf(b) ? a : b);

/**
 * Clears of one season by difficulty. In a raid a difficulty opens only after the one below it is cleared, starting
 * from Hard (Normal can be skipped), so each lower difficulty takes one run and the rest go to the top. A Grand Assault
 * boss can be run at any difficulty it opens, so its share of the tickets (7 of 21 for each of 3) all go there. The
 * difficulty is the user's highest, lowered to what the season or boss opens (`caps`).
 */
export function seasonClearsByDifficulty(kind: 'raid' | 'eraid', killDifficulty: DifficultyName, caps: readonly DifficultyName[] = []): Partial<Record<DifficultyName, number>> {
  const clears: Partial<Record<DifficultyName, number>> = {};
  const add = (difficulty: DifficultyName, runs: number) => (clears[difficulty] = (clears[difficulty] ?? 0) + runs);
  if (kind === 'eraid') {
    const bosses = caps.length > 0 ? caps : [killDifficulty];
    for (const cap of bosses) add(lower(killDifficulty, cap), SEASON_RUNS / bosses.length);
    return clears;
  }
  const topDifficulty = caps.length > 0 ? lower(killDifficulty, caps[0]) : killDifficulty;
  const top = RAID_DIFFICULTIES.indexOf(topDifficulty);
  const ladder = RAID_DIFFICULTIES.slice(Math.min(top, RAID_DIFFICULTIES.indexOf('Hard')), top);
  for (const difficulty of ladder) add(difficulty, 1);
  add(topDifficulty, SEASON_RUNS - ladder.length);
  return clears;
}

/** The season's cumulative score from its clears (see seasonClearsByDifficulty), each cleared at 0 seconds. */
export function seasonMaxScore(setting: Extract<SeasonClearSetting, { kind: 'raid' | 'eraid' }>): number {
  let score = 0;
  for (const [difficulty, clears] of Object.entries(seasonClearsByDifficulty(setting.kind, setting.config.killDifficulty, setting.caps)) as [DifficultyName, number][]) {
    score += maxClearScore(difficulty) * clears;
  }
  return score;
}

/** Rewards of every clear (or run) in one season, by item key. Ranking and score milestone rewards are not included. */
export function seasonClearRewards(setting: SeasonClearSetting): Record<string, number> {
  if (setting.kind === 'jfd') {
    const coins = Math.min(JFD_MAX_COINS, Math.max(JFD_MIN_COINS, setting.coinsPerRun));
    return { [JFD_COIN_KEY]: coins * SEASON_RUNS, Currency_1: jfdCreditsPerRun(coins) * SEASON_RUNS };
  }
  const [normalKey, premiumKey] = RAID_COIN_KEYS[setting.kind];
  let normal = 0;
  let premium = 0;
  for (const [difficulty, clears] of Object.entries(seasonClearsByDifficulty(setting.kind, setting.config.killDifficulty, setting.caps)) as [DifficultyName, number][]) {
    normal += DIFFICULTY_COINS[difficulty][0] * clears;
    premium += DIFFICULTY_COINS[difficulty][1] * clears;
  }
  const rewards: Record<string, number> = { [normalKey]: normal };
  if (premium > 0) rewards[premiumKey] = premium;
  return rewards;
}

// [normalCoin, premiumCoin] trophy reward
export const TROPHY_COINS: Record<RaidTrophy, [number, number]> = {
  platinum: [575, 300],
  gold: [500, 250],
  silver: [425, 200],
  bronze: [325, 150],
};

export const ELIGMA_PER_PERIOD = 135;

/** Ranking tier of each trophy, as the ranking reward tables number them (4 Platinum … 1 Bronze). */
export const TROPHY_TIER: Record<RaidTrophy, 1 | 2 | 3 | 4> = { platinum: 4, gold: 3, silver: 2, bronze: 1 };
export const TIER_TROPHY: Record<1 | 2 | 3 | 4, RaidTrophy> = { 4: 'platinum', 3: 'gold', 2: 'silver', 1: 'bronze' };

/** Raid score milestones that pay coins, as [cumulative score, coins]. */
const RAID_COIN_MILESTONES: ReadonlyArray<[number, number]> = [
  [360_000_000, 300],
  [400_000_000, 200],
];

/**
 * A season's coins: its clears (`caps` as in SeasonClearSetting), the trophy and, in a raid, the coin milestones the
 * clears reach at 0 seconds (seasonMaxScore). The saved m360/m400 flags are no longer read.
 */
export function calcRaidCoins(config: RaidDetailConfig, isRaid: boolean, caps?: DifficultyName[]): { normalCoin: number; premiumCoin: number; eligma: number } {
  const kind = isRaid ? 'raid' : 'eraid';
  const [normalKey, premiumKey] = RAID_COIN_KEYS[kind];
  const clears = seasonClearRewards({ kind, config, caps });
  const [tn, tp] = TROPHY_COINS[config.trophy];
  let normalCoin = (clears[normalKey] ?? 0) + tn;
  const premiumCoin = (clears[premiumKey] ?? 0) + tp;
  if (isRaid) {
    const score = seasonMaxScore({ kind, config, caps });
    for (const [threshold, coins] of RAID_COIN_MILESTONES) if (score >= threshold) normalCoin += coins;
  }
  return { normalCoin, premiumCoin, eligma: ELIGMA_PER_PERIOD };
}

// Moved from useTacticalPlanStore — used by PvpCoinSection and ElephPlanner
export function rankToDailyCoins(rank: number): number {
  if (rank <= 1) return 125;
  if (rank <= 2) return 120;
  if (rank <= 10) return 110;
  if (rank <= 100) return 100;
  if (rank <= 200) return 80;
  if (rank <= 500) return 70;
  if (rank <= 1000) return 70;
  if (rank <= 2000) return 60;
  if (rank <= 4000) return 50;
  if (rank <= 8000) return 40;
  return 30;
}

// 1st refill: 45 coins, 2nd+: 55 coins each
export function dailyRefillCost(refillsPerDay: number): number {
  if (refillsPerDay <= 0) return 0;
  return 45 + Math.max(0, refillsPerDay - 1) * 55;
}
