// Version guard for precomputed simulations: every definition is run on a small fixed input and compared with a
// snapshot named after its kind and version. When a logic change makes one of these fail, bump that definition's
// `version` (which invalidates its CDN entries) and update the snapshot.
import { describe, expect, it } from 'vitest';
import type { CardShopItem, EventData, TreasureReward, TreasureRound } from '~/types/plannerData';
import { DefaultDiceRaceSimConfig } from '~/types/minigame/diceRace';
import {
  cardMatchFlipsSim,
  cardShopRatesSim,
  diceRaceArgs,
  diceRaceSim,
  dreamEndingsSim,
  fortuneGachaSim,
  roadPuzzleMapArgs,
  roadPuzzleMapSim,
  runSimDef,
  simKey,
  SimMissError,
  stableStringify,
  treasureRoundArgs,
  treasureRoundSim,
  type SimBundle,
  type SimDef,
} from '~/features/event-planner/sim/simDefs';
import { ROAD_PUZZLE_MAPS } from '~/data/roadPuzzleMaps';
import { solveRoadPuzzle } from '~/features/event-planner/logic/solveRoadPuzzle';
import { computeSimulatedSources, precomputedSimulatedSources } from '~/features/event-planner/logic/resourceApCost';

const reward = (id: number, w: number, h: number): TreasureReward =>
  ({
    Id: id,
    CellUnderImageWidth: w,
    CellUnderImageHeight: h,
    RewardParcelTypeStr: ['Item'],
    RewardParcelId: [id],
    RewardParcelAmount: [1],
  }) as TreasureReward;
const treasureRewards: Record<string, TreasureReward> = { 1: reward(1, 2, 2), 2: reward(2, 1, 3) };
const treasureRound = {
  TreasureRound: 1,
  TreasureRoundSize: [6, 4],
  RewardId: [1, 2],
  RewardAmount: [1, 2],
  CellCheckGoods: { ConsumeParcelTypeStr: ['Item'], ConsumeParcelId: [1], ConsumeParcelAmount: [1] },
  CellRewardId: 0,
} as unknown as TreasureRound;
const treasure = { info: [{ IsCertainOpen: false, LoopRound: 2 }], round: [treasureRound], reward: treasureRewards } as unknown as NonNullable<EventData['treasure']>;

const diceEvent = {
  icons: { Item: {}, Equipment: {}, Currency: {} },
  currency: [],
  dice_race: {
    info: [{ DiceCostGoods: { ConsumeParcelId: [9], ConsumeParcelAmount: [1], ConsumeParcelTypeStr: ['Item'], ParcelId: [], ParcelAmount: [], ParcelTypeStr: [] } }],
    porb: [],
    total_reward: [{ RequiredLapFinishCount: 2, RewardParcelTypeStr: ['Item'], RewardParcelId: [1], RewardParcelAmount: [10] }],
    race_node: Array.from({ length: 8 }, (_, i) => ({ NodeId: i, EventContentDiceRaceNodeType: 1, MoveForwardTypeArg: 0, RewardParcelTypeStr: ['Item'], RewardParcelId: [2], RewardAmount: [i] })),
  },
} as unknown as EventData & Required<Pick<EventData, 'currency' | 'dice_race'>>;

const fortuneGacha = {
  shop: [
    {
      Grade: 1,
      Prob: 100,
      ProbModifyValue: 10,
      ProbModifyLimit: 300,
      CostGoods: { ConsumeParcelTypeStr: ['Item'], ConsumeParcelId: [9], ConsumeParcelAmount: [1] },
      RewardParcelTypeStr: ['Item'],
      RewardParcelId: [1],
      RewardParcelAmount: [1],
    },
    {
      Grade: 2,
      Prob: 900,
      ProbModifyValue: -10,
      ProbModifyLimit: 700,
      CostGoods: { ConsumeParcelTypeStr: ['Item'], ConsumeParcelId: [9], ConsumeParcelAmount: [1] },
      RewardParcelTypeStr: ['Item'],
      RewardParcelId: [2],
      RewardParcelAmount: [1],
    },
  ],
  modify: [{ ProbModifyStartCount: 5, TargetGrade: 1 }],
} as unknown as NonNullable<EventData['fortune_gacha']>;

const firstRoadMap = Object.keys(ROAD_PUZZLE_MAPS).sort()[0];

const runLocal = <A, O>(def: SimDef<A, O>, args: A, runs: number) => runSimDef(def, args, runs).output;

describe('simulation definitions (bump `version` when a snapshot changes)', () => {
  it(`${treasureRoundSim.kind}@v${treasureRoundSim.version}`, () => {
    expect(runLocal(treasureRoundSim, treasureRoundArgs(treasure, treasureRound, { strategy: 'heuristic', goal: 'clear_all', mode: 'bank' }), 50)).toMatchSnapshot();
  });
  it(`${roadPuzzleMapSim.kind}@v${roadPuzzleMapSim.version}`, () => {
    const map = ROAD_PUZZLE_MAPS[firstRoadMap];
    if (!map) throw new Error(`missing map ${firstRoadMap}`);
    const { minTiles } = solveRoadPuzzle(map.grid, map.rowOffset, undefined, map.goalEntry, map.startEntry);
    expect(runLocal(roadPuzzleMapSim, roadPuzzleMapArgs(firstRoadMap, { 1: 20, 2: 20, 3: 20 }, minTiles), 50)).toMatchSnapshot();
  });
  it(`${cardMatchFlipsSim.kind}@v${cardMatchFlipsSim.version}`, () => {
    expect(runLocal(cardMatchFlipsSim, { maxOpenCount: 20 }, 200)).toMatchSnapshot();
  });
  it(`${cardShopRatesSim.kind}@v${cardShopRatesSim.version}`, () => {
    const cardShop = [1, 2, 3, 4].flatMap((group) =>
      [1, 2, 3].map((rarity) => ({
        RefreshGroup: group,
        Rarity: rarity,
        Prob: 100 * rarity,
        CostGoods: { ConsumeParcelId: [7], ConsumeExtraAmount: [10, 20, 30, 40] },
        RewardParcelTypeStr: ['Item'],
        RewardParcelId: [rarity],
        RewardParcelAmount: [group],
      })),
    ) as unknown as CardShopItem[];
    expect(runLocal(cardShopRatesSim, { cardShop, strategy: 'sr-reset' }, 500)).toMatchSnapshot();
  });
  it(`${fortuneGachaSim.kind}@v${fortuneGachaSim.version}`, () => {
    expect(runLocal(fortuneGachaSim, { gacha: fortuneGacha }, 500)).toMatchSnapshot();
  });
  it(`${diceRaceSim.kind}@v${diceRaceSim.version}`, () => {
    expect(runLocal(diceRaceSim, diceRaceArgs(diceEvent, { ...DefaultDiceRaceSimConfig, targetLap: 3 }, [2]), 50)).toMatchSnapshot();
  });
  it(`${dreamEndingsSim.kind}@v${dreamEndingsSim.version}`, () => {
    const scheduleResult = [
      { Prob: 3000, DreamMakerResult: 1 },
      { Prob: 7000, DreamMakerResult: 2 },
    ] as unknown as Parameters<typeof dreamEndingsSim.run>[0]['scheduleResult'];
    const endingReward = [
      { DreamMakerEndingType: 1, RewardParcelTypeStr: ['Item'], RewardParcelId: [1], RewardParcelAmount: [10] },
      { DreamMakerEndingType: 2, RewardParcelTypeStr: ['Item'], RewardParcelId: [2], RewardParcelAmount: [5] },
    ] as unknown as Parameters<typeof dreamEndingsSim.run>[0]['endingReward'];
    expect(runLocal(dreamEndingsSim, { scheduleResult, endingReward }, 500)).toMatchSnapshot();
  });
});

describe('simKey', () => {
  it('ignores key order, undefined/null fields and the run count', () => {
    expect(stableStringify({ b: 1, a: { d: undefined, c: [1, null] }, e: null })).toBe('{"a":{"c":[1,null]},"b":1}');
    const args = { maxOpenCount: 20 };
    expect(simKey(cardMatchFlipsSim, args)).toBe(simKey(cardMatchFlipsSim, { ...args }));
  });

  it('changes with the arguments and the version', () => {
    expect(simKey(cardMatchFlipsSim, { maxOpenCount: 20 })).not.toBe(simKey(cardMatchFlipsSim, { maxOpenCount: 21 }));
    expect(simKey(cardMatchFlipsSim, { maxOpenCount: 20 })).not.toBe(simKey({ ...cardMatchFlipsSim, version: cardMatchFlipsSim.version + 1 }, { maxOpenCount: 20 }));
  });

  it('treats dice priority as a set and an absent double-use flag as off', () => {
    const a = diceRaceArgs(diceEvent, { ...DefaultDiceRaceSimConfig, fixedDicePriority: [3, 1, 3], allowDoubleFixedDice: undefined });
    const b = diceRaceArgs(diceEvent, { ...DefaultDiceRaceSimConfig, fixedDicePriority: [1, 3], allowDoubleFixedDice: false, simRuns: 7 });
    expect(simKey(diceRaceSim, a)).toBe(simKey(diceRaceSim, b));
  });

  it('gives the same key for treasure modes that behave the same in a round without guaranteed opens', () => {
    const bank = treasureRoundArgs(treasure, treasureRound, { strategy: 'heuristic', goal: 'clear_all', mode: 'bank' });
    const asap = treasureRoundArgs(treasure, treasureRound, { strategy: 'heuristic', goal: 'clear_all', mode: 'asap' });
    const none = treasureRoundArgs(treasure, treasureRound, { strategy: 'heuristic', goal: 'clear_all', mode: 'none' });
    expect(simKey(treasureRoundSim, bank)).toBe(simKey(treasureRoundSim, asap));
    expect(simKey(treasureRoundSim, bank)).toBe(simKey(treasureRoundSim, none));
  });
});

describe('runSimDef', () => {
  const args = { maxOpenCount: 20 };
  const key = simKey(cardMatchFlipsSim, args);

  it('is deterministic for the same arguments', () => {
    expect(runLocal(cardMatchFlipsSim, args, 300)).toEqual(runLocal(cardMatchFlipsSim, args, 300));
  });

  it('uses a bundle entry only when it has enough runs', () => {
    const bundle: SimBundle = { [key]: { kind: cardMatchFlipsSim.kind, version: cardMatchFlipsSim.version, runs: 1000, output: 12.5 } };
    expect(runSimDef(cardMatchFlipsSim, args, 1000, { bundle })).toEqual({ output: 12.5, runs: 1000, precomputed: true });
    expect(runSimDef(cardMatchFlipsSim, args, 1001, { bundle }).precomputed).toBe(false);
  });

  it('throws SimMissError on a miss in precomputed-only mode', () => {
    expect(() => runSimDef(cardMatchFlipsSim, args, 10, { bundle: {}, precomputedOnly: true })).toThrow(SimMissError);
  });

  it('raises the run count and reports computed entries for the precompute script', () => {
    const computed: string[] = [];
    const result = runSimDef(cardMatchFlipsSim, args, 10, { runsFor: (_kind, runs) => runs * 5, onComputed: (k) => computed.push(k) });
    expect(result.runs).toBe(50);
    expect(computed).toEqual([key]);
  });
});

describe('precomputedSimulatedSources', () => {
  it('hits for every simulation the resource efficiency panel requests', () => {
    const eventData = {
      season: { Name: '', EventContentOpenTime: '', EventContentCloseTime: '', ExtensionTime: '', EventContentTypeStr: [] },
      icons: { Item: {}, Equipment: {}, Currency: {} },
      currency: [],
      stage: { stage: [] },
      treasure,
      fortune_gacha: fortuneGacha,
    } as unknown as EventData;
    const ctx = { allStages: [], eventData, eventId: 1, includeSimulations: true };
    const bundle: SimBundle = {};
    const local = computeSimulatedSources({ ...ctx, simSource: { onComputed: (key, entry) => (bundle[key] = entry) } });
    expect(Object.keys(bundle)).toHaveLength(2);
    expect(precomputedSimulatedSources(ctx, bundle)).toEqual(local);
    expect(precomputedSimulatedSources(ctx, {})).toBeNull();
  });
});
