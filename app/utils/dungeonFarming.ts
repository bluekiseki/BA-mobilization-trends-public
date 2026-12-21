// Bounty and scrimmage tickets as income: each day's tickets go to the dungeon types, evenly or to whatever the goals
// still lack. Drops per ticket come from the pipeline's dungeons.json (every difficulty of each type, boxes expanded).
import { FUNGIBLE_POOLS } from '~/utils/groupMaterialNeeds';
import type { DungeonKind, DungeonMode } from '~/utils/dungeonTickets';

export interface DungeonStage {
  difficulty: number;
  stageId: number;
  /** Expected amount per ticket, by item key. */
  drops: Record<string, number>;
}

/** Stages of each dungeon type (WeekDungeonType / SchoolDungeonType), lowest difficulty first. */
export type DungeonStages = Record<string, DungeonStage[]>;

/** dungeons.json of one server: its current stages of each dungeon. */
export type DungeonData = Record<DungeonKind, DungeonStages>;

// Unique weapon materials of a series count as one pool in XP (any tier serves); everything else counts by item.
const UW_SERIES = FUNGIBLE_POOLS.uwGrowth.slice(0, 3);
function bucketOf(key: string): { bucket: string; unit: number } {
  for (const [index, pool] of UW_SERIES.entries()) {
    const tier = pool.keys.indexOf(key);
    if (tier >= 0) return { bucket: `uw${index}`, unit: pool.xpPer[tier] };
  }
  return { bucket: key, unit: 1 };
}

function addBuckets(target: Record<string, number>, items: Readonly<Record<string, number>>, scale: number, only?: Readonly<Record<string, number>>, multiplier = 1) {
  for (const [key, amount] of Object.entries(items)) {
    const { bucket, unit } = bucketOf(key);
    if (only && !(bucket in only)) continue;
    target[bucket] = (target[bucket] ?? 0) + amount * unit * scale * dungeonDropMultiplier(key, multiplier);
  }
}

/** What the goals still lack after what is owned and the other expected income, by bucket (XP for weapon materials). */
export function goalShortage(needed: Readonly<Record<string, number>>, have: Readonly<Record<string, number>>): Record<string, number> {
  const need: Record<string, number> = {};
  addBuckets(need, needed, 1);
  const got: Record<string, number> = {};
  addBuckets(got, have, 1, need);
  return Object.fromEntries(Object.entries(need).flatMap(([bucket, amount]) => (amount - (got[bucket] ?? 0) > 0 ? [[bucket, amount - (got[bucket] ?? 0)]] : [])));
}

export interface DungeonDay {
  day: string;
  /** Tickets of the day; less on a day partly gone. */
  tickets: number;
  stages: Readonly<Record<string, DungeonStage>>;
  multiplier: number;
}

export interface DungeonDayResult {
  drops: Record<string, number>;
  /** Tickets by dungeon type. */
  tickets: Record<string, number>;
}

const EPS = 1e-9;
const BOUNTY_COIN_KEY = 'Item_61';

function dungeonDropMultiplier(key: string, multiplier: number): number {
  return key === BOUNTY_COIN_KEY ? 1 : multiplier;
}

/**
 * Spends each day's tickets in order. In shortage mode a type scores the share of its drops the goals still lack
 * (each lacking item counts up to 1 once a day's tickets would cover it); the day's tickets go to the best type (split
 * on a tie) and its drops come off the shortage, so later days move on to what is still short. With nothing short the
 * tickets split evenly. `shortage` is updated in place.
 */
export function runDungeonDays(days: readonly DungeonDay[], mode: Exclude<DungeonMode, 'off'>, shortage: Record<string, number>): Record<string, DungeonDayResult> {
  const results: Record<string, DungeonDayResult> = {};
  for (const { day, tickets, stages, multiplier } of days) {
    const types = Object.keys(stages);
    if (types.length === 0 || tickets <= 0) continue;
    let chosen = types;
    if (mode === 'shortage') {
      const scores = types.map((type) => {
        const gain: Record<string, number> = {};
        addBuckets(gain, stages[type].drops, tickets, shortage, multiplier);
        return Object.entries(gain).reduce((sum, [bucket, amount]) => sum + (amount > 0 ? Math.min(1, (shortage[bucket] ?? 0) / amount) : 0), 0);
      });
      const best = Math.max(...scores);
      if (best > EPS) chosen = types.filter((_, index) => scores[index] >= best - EPS);
    }
    const share = tickets / chosen.length;
    const drops: Record<string, number> = {};
    for (const type of chosen) for (const [key, amount] of Object.entries(stages[type].drops)) drops[key] = (drops[key] ?? 0) + amount * share * dungeonDropMultiplier(key, multiplier);
    const got: Record<string, number> = {};
    addBuckets(got, drops, 1, shortage);
    for (const [bucket, amount] of Object.entries(got)) shortage[bucket] = Math.max(0, shortage[bucket] - amount);
    results[day] = { drops, tickets: Object.fromEntries(chosen.map((type) => [type, share])) };
  }
  return results;
}

/** Stages a server runs from each day on (`from` '' for its current data), in order. */
export type DungeonTimeline = { from: string; stages: DungeonStages }[];

/**
 * The patch (schedule `patch.csv` titleEn) that brings JP's data of a kind to KR. KR runs its own data until that
 * patch's KR day; a kind without one always runs its own data.
 */
const KR_SWITCH_PATCH: Partial<Record<DungeonKind, string>> = { bounty: 'Bounty Improvements' };

/** KR runs its own data, then JP's from the KR day of the patch that brings it (`krPatchDay`). JP runs its own. */
export function dungeonTimeline(kind: DungeonKind, server: 'kr' | 'jp', data: { jp: DungeonData; kr: DungeonData }, krPatchDay: (titleEn: string) => string | null): DungeonTimeline {
  const own = [{ from: '', stages: data[server][kind] }];
  if (server === 'jp') return own;
  const title = KR_SWITCH_PATCH[kind];
  const from = title ? krPatchDay(title) : null;
  return from ? [...own, { from, stages: data.jp[kind] }] : own;
}

/** The stage of each type run on a day: the chosen difficulty, or the type's highest one below it. */
export function stagesOn(timeline: DungeonTimeline, day: string, difficulty: number): Record<string, DungeonStage> {
  let stages: DungeonStages = {};
  for (const entry of timeline) if (entry.from <= day) stages = entry.stages;
  const picked: Record<string, DungeonStage> = {};
  for (const [type, list] of Object.entries(stages)) {
    const stage = list.filter((candidate) => candidate.difficulty <= difficulty).at(-1) ?? list[0];
    if (stage) picked[type] = stage;
  }
  return picked;
}
