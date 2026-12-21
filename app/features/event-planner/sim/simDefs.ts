import type { CardShopItem, EventData, MinigameDreamData, TreasureReward, TreasureRound } from '~/types/plannerData';
import type { TreasureGoal, TreasureStrategy } from '~/types/minigame/treasure';
import type { DiceRaceSimConfig } from '~/types/minigame/diceRace';
import type { WithNonNullable } from '~/utils/WithNonNullable';
import { createSeededRandom } from '~/utils/rng';
import { ROAD_PUZZLE_MAPS } from '~/data/roadPuzzleMaps';
import { certainOpenChargeCountOf, runSingleSimulation, type CertainOpenPolicy } from '~/features/event-planner/logic/treasureSimulation';
import { simulateRoadPuzzleMapDraws, type MapStats } from '~/features/event-planner/logic/roadPuzzleSim';
import { simulateAverageFlips } from '~/features/event-planner/logic/cardMatchSim';
import { runSimulation as runFortuneGacha } from '~/features/event-planner/logic/fortuneGachaSim';
import { simulateCardShopRates } from '~/features/event-planner/logic/cardShopSim';
import type { CardShopRates, CardShopStrategy } from '~/types/minigame/cardShop';
import { getFixedDieRewardKeys, runSimulation as runDiceRace } from '~/features/event-planner/logic/diceRaceSim';

// ---------------------------------------------------------------------------
// Shared adapter for Monte Carlo simulations whose results can be precomputed offline and served from the CDN.
//
// A result is identified by `simKey(def, args)`: a hash of the definition's kind, its version and the arguments
// serialized as stable JSON (sorted keys, undefined/null dropped). The repetition count is not part of the key: a
// stored entry is used whenever it was computed with at least the requested number of runs.
//
// Bump a definition's `version` whenever its logic (or a simulation it calls) changes the output, so stale CDN
// entries stop matching. `simDefs.test.ts` snapshots every definition under its version to catch forgotten bumps.
// Local runs use a seed derived from the key, so the same arguments always give the same numbers.
// ---------------------------------------------------------------------------

export interface SimDef<A, O> {
  kind: string;
  version: number;
  run: (args: A, runs: number, seed: number) => O;
}

export interface SimBundleEntry {
  kind: string;
  version: number;
  runs: number;
  output: unknown;
}
/** Precomputed results of one event, keyed by simKey. */
export type SimBundle = Record<string, SimBundleEntry>;

export interface SimRunResult<O> {
  output: O;
  runs: number;
  precomputed: boolean;
}

/** Where runSimDef looks for precomputed results, and how it computes the misses. */
export interface SimSource {
  bundle?: SimBundle;
  /** Throw SimMissError instead of computing locally. */
  precomputedOnly?: boolean;
  /** Precompute script: raise the run count of a miss (callers keep their own client-side counts). */
  runsFor?: (kind: string, runs: number) => number;
  /** Precompute script: receives every locally computed entry. */
  onComputed?: (key: string, entry: SimBundleEntry) => void;
}

export class SimMissError extends Error {
  constructor(key: string) {
    super(`No precomputed simulation for ${key}`);
    this.name = 'SimMissError';
  }
}

/** JSON with object keys sorted recursively; undefined and null fields are dropped so "omitted" equals "unset". */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v: unknown) => stableStringify(v ?? null)).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined && v !== null)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

// 64-bit non-cryptographic string hash (two cyrb53-style 32-bit lanes), synchronous so lookups can run inside
// synchronous extractors.
function hash64(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export const simKey = <A, O>(def: SimDef<A, O>, args: A): string => hash64(`${def.kind}@${def.version}:${stableStringify(args)}`);

export const seedFromKey = (key: string): number => parseInt(key.slice(8), 16) >>> 0;

/** The bundle's entry for these arguments, whatever its run count; null when there is none. */
export function findPrecomputed<A, O>(def: SimDef<A, O>, args: A, bundle: SimBundle | undefined): (SimBundleEntry & { output: O }) | null {
  const entry = bundle?.[simKey(def, args)];
  return entry && entry.kind === def.kind && entry.version === def.version ? (entry as SimBundleEntry & { output: O }) : null;
}

/** Returns the precomputed result when the bundle has one with enough runs, otherwise computes it locally. */
export function runSimDef<A, O>(def: SimDef<A, O>, args: A, runs: number, source?: SimSource): SimRunResult<O> {
  const key = simKey(def, args);
  const entry = source?.bundle?.[key];
  if (entry && entry.kind === def.kind && entry.version === def.version && entry.runs >= runs) {
    return { output: entry.output as O, runs: entry.runs, precomputed: true };
  }
  if (source?.precomputedOnly) throw new SimMissError(key);
  const actualRuns = source?.runsFor?.(def.kind, runs) ?? runs;
  const output = def.run(args, actualRuns, seedFromKey(key));
  source?.onComputed?.(key, { kind: def.kind, version: def.version, runs: actualRuns, output });
  return { output, runs: actualRuns, precomputed: false };
}

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

export interface TreasureRoundStats {
  avg: number;
  min: number;
  max: number;
  stdDev: number;
}
export interface TreasureRoundArgs {
  roundData: TreasureRound;
  treasureRewards: Record<string, TreasureReward>;
  strategy: TreasureStrategy;
  goal: TreasureGoal;
  certainOpenChargeCount: number;
  certainOpenPolicy: CertainOpenPolicy;
}
/** Cells opened per round. */
export const treasureRoundSim: SimDef<TreasureRoundArgs, TreasureRoundStats> = {
  kind: 'treasure.round',
  version: 2,
  run: (args, runs, seed) => {
    const rng = createSeededRandom(seed);
    let sum = 0;
    let sumSq = 0;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < runs; i++) {
      const cells = runSingleSimulation({ ...args, rng });
      sum += cells;
      sumSq += cells * cells;
      if (cells < min) min = cells;
      if (cells > max) max = cells;
    }
    if (runs <= 0) return { avg: 0, min: 0, max: 0, stdDev: 0 };
    const avg = sum / runs;
    return { avg, min, max, stdDev: Math.sqrt(Math.max(0, sumSq / runs - avg * avg)) };
  },
};
/** 'none' never spends guaranteed-open charges; the policy is irrelevant (and normalized) when the round has none. */
export type TreasureCertainOpenMode = 'none' | CertainOpenPolicy;
export const treasureRoundArgs = (
  treasure: NonNullable<EventData['treasure']>,
  roundData: TreasureRound,
  options: { strategy: TreasureStrategy; goal: TreasureGoal; mode: TreasureCertainOpenMode },
): TreasureRoundArgs => {
  const certainOpenChargeCount = options.mode === 'none' ? 0 : certainOpenChargeCountOf(treasure.info[0]?.IsCertainOpen, roundData);
  return {
    roundData,
    treasureRewards: treasure.reward,
    strategy: options.strategy,
    goal: options.goal,
    certainOpenChargeCount,
    certainOpenPolicy: certainOpenChargeCount > 0 && options.mode === 'asap' ? 'asap' : 'bank',
  };
};

export interface RoadPuzzleMapArgs {
  mapName: string;
  // Hashed so edits to the map layout invalidate stored results; the simulation itself looks the map up by name.
  map: (typeof ROAD_PUZZLE_MAPS)[string] | undefined;
  pool: Record<number, number>;
  minTiles: number;
}
/** Rail draws until the map becomes solvable. */
export const roadPuzzleMapSim: SimDef<RoadPuzzleMapArgs, MapStats> = {
  kind: 'roadPuzzle.map',
  version: 1,
  run: (args, runs, seed) => simulateRoadPuzzleMapDraws(args.mapName, args.pool, args.minTiles, runs, createSeededRandom(seed)),
};
export const roadPuzzleMapArgs = (mapName: string, pool: Record<number, number>, minTiles: number): RoadPuzzleMapArgs => ({ mapName, map: ROAD_PUZZLE_MAPS[mapName], pool, minTiles });

/** Card flips per card-match round (mean and standard deviation). */
export const cardMatchFlipsSim: SimDef<{ maxOpenCount: number }, { avg: number; stdDev: number }> = {
  kind: 'cardMatch.flips',
  version: 2,
  run: (args, runs, seed) => simulateAverageFlips(runs, args.maxOpenCount, createSeededRandom(seed)),
};

/** Average cost, rewards and flips per card shop round under a strategy. */
export const cardShopRatesSim: SimDef<{ cardShop: CardShopItem[]; strategy: CardShopStrategy }, CardShopRates> = {
  kind: 'cardShop.rates',
  version: 1,
  run: (args, runs, seed) => simulateCardShopRates(args.cardShop, runs, args.strategy, createSeededRandom(seed)),
};

type FortuneGachaData = NonNullable<EventData['fortune_gacha']>;
/** Average cost and rewards per pull (one continuous chain of `runs` pulls). */
export const fortuneGachaSim: SimDef<{ gacha: FortuneGachaData }, { avgCost: number; avgRewards: Record<string, number> }> = {
  kind: 'fortuneGacha.rates',
  version: 1,
  run: (args, runs, seed) => runFortuneGacha(args.gacha, runs, createSeededRandom(seed)),
};

type DiceRaceData = NonNullable<EventData['dice_race']>;
export interface DiceRaceArgs {
  diceRace: DiceRaceData;
  simConfig: Omit<DiceRaceSimConfig, 'simRuns'>;
  checkpoints: number[];
  // Only the fixed-dice reward keys, not currency/icons: the page merges global icon data into the event's icons.
  fixedDieKeys: string[];
}
export type DiceRaceSimOutput = Omit<ReturnType<typeof runDiceRace>, 'perRun'>;
export const diceRaceSim: SimDef<DiceRaceArgs, DiceRaceSimOutput> = {
  kind: 'diceRace.run',
  version: 2,
  run: (args, runs, seed) => {
    const result = runDiceRace(args.diceRace, { ...args.simConfig, simRuns: runs }, { fixedDieKeys: args.fixedDieKeys }, { checkpoints: args.checkpoints, seed });
    return { avgCost: result.avgCost, avgRewards: result.avgRewards, avgRolls: result.avgRolls, stdRolls: result.stdRolls, avgFixedDiceUsed: result.avgFixedDiceUsed, checkpoints: result.checkpoints };
  },
};
// Fixed-dice priority is a set (order does not matter), and an absent double-use flag means off.
export const diceRaceArgs = (eventData: WithNonNullable<EventData, 'currency' | 'dice_race'>, simConfig: DiceRaceSimConfig, checkpoints: number[] = []): DiceRaceArgs => {
  const { simRuns: _simRuns, ...rest } = simConfig;
  return {
    diceRace: eventData.dice_race,
    simConfig: { ...rest, allowDoubleFixedDice: rest.allowDoubleFixedDice ?? false, fixedDicePriority: [...new Set(rest.fixedDicePriority)].sort((a, b) => a - b) },
    checkpoints,
    fixedDieKeys: getFixedDieRewardKeys(eventData.dice_race, eventData),
  };
};

/** Average ending rewards of one dream-maker playthrough, drawn from schedule_result probabilities. */
export const dreamEndingsSim: SimDef<{ scheduleResult: MinigameDreamData['schedule_result']; endingReward: MinigameDreamData['ending_reward'] }, Record<string, number>> = {
  kind: 'dream.endings',
  version: 1,
  run: ({ scheduleResult, endingReward }, runs, seed) => {
    const rng = createSeededRandom(seed);
    const sumByKey: Record<string, number> = {};
    for (let t = 0; t < runs; t++) {
      let roll = rng() * 10000;
      let chosen = scheduleResult[0];
      for (const outcome of scheduleResult) {
        roll -= outcome.Prob;
        if (roll <= 0) {
          chosen = outcome;
          break;
        }
      }
      const ending = endingReward.find((e) => e.DreamMakerEndingType === chosen.DreamMakerResult);
      ending?.RewardParcelId.forEach((pid, idx) => {
        const key = `${ending.RewardParcelTypeStr[idx]}_${pid}`;
        sumByKey[key] = (sumByKey[key] ?? 0) + ending.RewardParcelAmount[idx];
      });
    }
    const avg: Record<string, number> = {};
    if (runs > 0) for (const [key, sum] of Object.entries(sumByKey)) avg[key] = sum / runs;
    return avg;
  },
};
