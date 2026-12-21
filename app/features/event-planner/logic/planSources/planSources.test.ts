import { describe, expect, it } from 'vitest';
import type { InteractiveWorldRaidConfig } from '~/types/minigame/interactiveWorldRaid';
import type { RoundInfo } from '~/features/event-planner/logic/roadPuzzleSim';
import { calcPyroCost, computeIwrTicketSupply, computeIwrTicketsNeeded } from './interactiveWorldRaid';
import { getRoadPuzzleSelection } from './roadPuzzle';

describe('interactive world raid tickets', () => {
  it('prices bought tickets in blocks of ten', () => {
    expect(calcPyroCost(0, [5, 10])).toBe(0);
    expect(calcPyroCost(10, [5, 10])).toBe(50);
    expect(calcPyroCost(15, [5, 10])).toBe(100);
  });

  it('counts free and bought tickets per shop phase', () => {
    const config = { bossConfigs: [], ticketPeriodDays: [2, 1, 0], ticketDailyPurchase: [10, 0, 5] } as unknown as InteractiveWorldRaidConfig;
    const supply = computeIwrTicketSupply(config, []);
    expect(supply.totalAvailableByShopIdx).toEqual([100, 40, 0]);
    // Default prices: 10 tickets at 5 pyroxene each, for 2 days
    expect(supply.totalPyros).toBe(100);
  });

  it('adds extra parties to the tickets a run needs', () => {
    const config = { bossConfigs: [{ bossGroupId: 8540100, diffRunCounts: { '2': 3 }, diffExtraParties: { '2': 1 } }] } as unknown as InteractiveWorldRaidConfig;
    const stages = { 8540100: { 2: { RaidEnterAmount: 2, ReEnterAmount: 1 } } } as unknown as Parameters<typeof computeIwrTicketsNeeded>[1];
    // Hesed draws from the second ticket shop: (2 + 1 * 1) * 3 runs
    expect(computeIwrTicketsNeeded(config, stages)).toEqual([0, 9, 0]);
  });
});

describe('road puzzle selection', () => {
  const round = (n: number, isLoop = false) => ({ round: n, isLoop, uniqueId: n, maps: [], avgToPlace: {}, additionalRewards: [] }) as RoundInfo;
  const rounds = [round(1), round(2), round(3), round(4, true)];

  it('defaults to every one-time round', () => {
    const selection = getRoadPuzzleSelection(rounds, { startStage: 1, endStage: 0 });
    expect(selection.selectedRounds.map((r) => r.round)).toEqual([1, 2, 3]);
    expect(selection.loopCount).toBe(0);
  });

  it('turns stages past the last one-time round into loop plays', () => {
    const selection = getRoadPuzzleSelection(rounds, { startStage: 2, endStage: 6 });
    expect(selection.selectedRounds.map((r) => r.round)).toEqual([2, 3, 4]);
    expect(selection.loopCount).toBe(3);
  });
});
