// Bounty and scrimmage ticket settings: the passes' daily tickets and the scrimmage entry AP.

export type DungeonKind = 'bounty' | 'scrimmage';
/** off: not run. even: the day's tickets split over every type. shortage: all of a day's tickets to the type whose drops the goals lack most. */
export type DungeonMode = 'off' | 'even' | 'shortage';
export const DUNGEON_MODES: readonly DungeonMode[] = ['off', 'even', 'shortage'];

export interface DungeonSettings {
  monthlyPass: boolean;
  halfPass: boolean;
  bounty: DungeonMode;
  scrimmage: DungeonMode;
  /** Difficulty run (1 = lowest); a type without it runs its highest one below. */
  bountyDifficulty: number;
  scrimmageDifficulty: number;
}

/** Highest difficulty of each dungeon (WeekDungeon Chaser 1-10, SchoolDungeon 1-4). */
export const DUNGEON_MAX_DIFFICULTY: Record<DungeonKind, number> = { bounty: 10, scrimmage: 4 };

/** The game names the difficulties A, B, C, … from the lowest. */
export const difficultyLetter = (difficulty: number) => String.fromCharCode(64 + difficulty);

export const DEFAULT_DUNGEON_SETTINGS: DungeonSettings = {
  monthlyPass: false,
  halfPass: false,
  bounty: 'even',
  scrimmage: 'off',
  bountyDifficulty: DUNGEON_MAX_DIFFICULTY.bounty,
  scrimmageDifficulty: DUNGEON_MAX_DIFFICULTY.scrimmage,
};

// Both tickets recharge to 6 at the daily reset (Currency ChargeLimit). The passes add their own daily tickets and cut
// the scrimmage entry AP (ProductMonthly DailyParcel 22/23, ContentEnterCostReduce); both can run at once.
const BASE_DAILY_TICKETS = 6;
/** AP of a scrimmage run without a pass, by difficulty (SchoolDungeonStage StageEnterCostAmount). */
const SCRIMMAGE_RUN_AP = [10, 15, 15, 15];
const PASS_BENEFITS = {
  monthlyPass: { tickets: 6, scrimmageApCut: 10 },
  halfPass: { tickets: 3, scrimmageApCut: 5 },
} as const;

type Passes = Pick<DungeonSettings, 'monthlyPass' | 'halfPass'>;
const activePasses = (settings: Passes) => (['monthlyPass', 'halfPass'] as const).filter((pass) => settings[pass]).map((pass) => PASS_BENEFITS[pass]);

/** Tickets a day, for bounties and for scrimmages alike (the passes add the same to both). */
export function dailyTickets(settings: Passes): number {
  return activePasses(settings).reduce((sum, pass) => sum + pass.tickets, BASE_DAILY_TICKETS);
}

export function scrimmageRunAp(settings: Passes & Pick<DungeonSettings, 'scrimmageDifficulty'>): number {
  const base = SCRIMMAGE_RUN_AP[Math.min(SCRIMMAGE_RUN_AP.length, Math.max(1, settings.scrimmageDifficulty)) - 1];
  return Math.max(
    0,
    activePasses(settings).reduce((ap, pass) => ap - pass.scrimmageApCut, base),
  );
}

/** The scrimmage runs as the AP calculator's settings, so the AP supply leaves out what they take. */
export function scrimmageApSpend(settings: DungeonSettings): { exchangeRuns: number; exchangeCost: number } {
  return { exchangeRuns: settings.scrimmage === 'off' ? 0 : dailyTickets(settings), exchangeCost: scrimmageRunAp(settings) };
}
