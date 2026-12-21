import type { TreasureReward, TreasureRound } from '~/types/plannerData';
import { type TreasureStrategy, type TreasureGoal } from '~/types/minigame/treasure';
import { placeTreasures } from '~/features/event-planner/logic/treasureSim';

interface SimulationParams {
  roundData: TreasureRound;
  treasureRewards: Record<string, TreasureReward>;
  strategy: TreasureStrategy;
  goal: TreasureGoal;
  customPattern?: { x: number; y: number }[];
  /** Empty cells needed for one guaranteed open (0 = mechanic disabled). */
  certainOpenChargeCount?: number;
  certainOpenPolicy?: CertainOpenPolicy;
  /** Random source; pass a seeded one for reproducible results. */
  rng?: () => number;
}

/**
 * When to spend guaranteed-open charges.
 * - 'asap': spend a charge as soon as one is available.
 * - 'bank': dig blind and spend charges only once they cover every undiscovered treasure.
 *
 * Re-measured with smallest-first charges (2026-11-27, event 865, heuristic, clear_all, 20,000 paired boards per round,
 * mean opens): none / asap / bank, asap − bank ±95%
 *   R1 32.46 / 31.93 / 31.81, +0.12 ±0.01   R2 34.65 / 32.09 / 31.89, +0.20 ±0.01   R3 32.39 / 31.73 / 31.72, +0.01 ±0.01
 *   R4 32.22 / 31.54 / 31.61, −0.07 ±0.01   R13 32.23 / 31.60 / 31.53, +0.07 ±0.01
 * 'bank' + clear_all does not depend on the order (once charges cover every undiscovered treasure, all of them are
 * found), so it stays the default; asap only wins on R4, by 0.07 cells. biggest_only was not re-measured.
 *
 * The benchmark below was measured when a charge opened a random treasure cell instead of the smallest undiscovered
 * treasure; only its 'bank' figures still hold.
 *
 * Benchmark (2026-11-26, event 865 R1–R4/R13, heuristic, 5,000 games, clear_all, mean opens ±0.01–0.03):
 *   none 32.2–34.7, asap 31.7–32.3, bank 31.5–31.9.
 *   Size-aware variants were no better than bank: hold while the largest treasure is undiscovered
 *   (≈ asap), also spend when charges cover all but the largest ones (bank +0.00–0.02), spend when
 *   undiscovered area / unopened cells < 0.1–0.3 (bank ±0.02). Picking a random treasure vs. a random
 *   treasure cell changed nothing. With biggest_only every policy except asap is within noise of none.
 *   Spending earlier is worse in every round. Spend once charges >= undiscovered - g (20,000 paired boards
 *   per round, R1/R2/R3/R4/R13): g=1 +0.15/+0.16/+0.08/+0.07/+0.14, g=2 +0.20/+0.28/+0.12/+0.10/+0.18,
 *   g=3 +0.22/+0.35/+0.14/+0.13/+0.19. Spend all once <= 3 treasures remain: +0.07–0.22, <= 2: +0.02–0.08.
 *   Branching from the same mid-game state (6,000 games per round, 16 continuations each), spending one
 *   charge now vs. holding when undiscovered - charges = g: g=1 +0.04–0.12, g=2 +0.08–0.24, g=3 +0.10–0.32;
 *   the gap shrinks to ~0 only with 4+ treasures left (g=1, m=4: +0.00–0.05). Spending now only wins when the dug
 *   cell's exact P(hit) < 25%, which never happens on the max-P cell while charges are held
 *   (spending when max P < 0.2–0.25 changed no game; < 0.3–0.35 cost +0.02–0.04 on R2).
 *   A held charge is never lost under clear_all (it covers the last treasures at the latest), and each
 *   charge finds exactly one treasure, so it is worth most on the last, lowest-density treasures.
 */
export type CertainOpenPolicy = 'asap' | 'bank';

/** Empty cells needed for one guaranteed open in this round; 0 when the event has no guaranteed-open gauge. */
export const certainOpenChargeCountOf = (isCertainOpen: boolean | undefined, round: TreasureRound): number => (isCertainOpen ? Math.max(0, round.CertainOpenChargeCount ?? 0) : 0);

const findBestHeuristicCell = (board: (number | null)[][], unopenedCells: Set<string>, remainingTreasures: TreasureReward[]) => {
  const [width, height] = [board[0].length, board.length];
  const probabilityMap: number[][] = Array.from({ length: height }, () => Array<number>(width).fill(0));

  for (const treasure of remainingTreasures) {
    const orientations = [{ w: treasure.CellUnderImageWidth, h: treasure.CellUnderImageHeight }];
    if (treasure.CellUnderImageWidth !== treasure.CellUnderImageHeight) {
      orientations.push({
        w: treasure.CellUnderImageHeight,
        h: treasure.CellUnderImageWidth,
      });
    }

    for (const { w, h } of orientations) {
      if (width < w || height < h) continue;
      for (let y = 0; y <= height - h; y++) {
        for (let x = 0; x <= width - w; x++) {
          let isValidPlacement = true;
          const placementCells: { x: number; y: number }[] = [];
          for (let j = 0; j < h; j++) {
            for (let i = 0; i < w; i++) {
              // If board[y+j][x+i] is not null and is a different treasure (not part of the current one), placement is impossible
              if (board[y + j][x + i] !== null) {
                isValidPlacement = false;
                break;
              }
              placementCells.push({ x: x + i, y: y + j });
            }
            if (!isValidPlacement) break;
          }
          if (isValidPlacement) {
            placementCells.forEach((cell) => {
              if (unopenedCells.has(`${cell.x},${cell.y}`)) {
                probabilityMap[cell.y][cell.x]++;
              }
            });
          }
        }
      }
    }
  }

  let bestCell = { x: -1, y: -1, score: -1 };
  for (const cellStr of unopenedCells) {
    const [x, y] = cellStr.split(',').map(Number);
    if (probabilityMap[y][x] > bestCell.score) {
      bestCell = { x, y, score: probabilityMap[y][x] };
    }
  }
  return bestCell;
};
const WIKI_HUNT_PATTERNS: Record<number, { x: number; y: number }[]> = {
  6: [
    { x: 1, y: 1 },
    { x: 7, y: 3 },
    { x: 4, y: 1 },
    { x: 4, y: 3 },
    { x: 1, y: 3 },
    { x: 7, y: 1 },
  ],
  8: [
    { x: 1, y: 1 },
    { x: 7, y: 3 },
    { x: 4, y: 1 },
    { x: 4, y: 3 },
  ],
  9: [
    { x: 4, y: 2 },
    { x: 2, y: 2 },
    { x: 6, y: 2 },
  ],
};
export const runSingleSimulation = ({
  roundData,
  treasureRewards,
  strategy,
  goal,
  customPattern = [],
  certainOpenChargeCount = 0,
  certainOpenPolicy = 'bank',
  rng = Math.random,
}: SimulationParams): number => {
  const placementResult = placeTreasures(roundData, treasureRewards, rng);
  if (!placementResult) return roundData.TreasureRoundSize[0] * roundData.TreasureRoundSize[1];
  const { placedTreasures, board } = placementResult;

  const [width, height] = roundData.TreasureRoundSize;
  const openedCells = new Set<string>();
  const foundTreasureInstances = new Set<string>();

  const treasuresSortedBySize = [...placedTreasures].sort((a, b) => b.cells.length - a.cells.length);
  const biggestTreasure = treasuresSortedBySize[0];
  const allTreasureInstancesOnBoard = new Set(placedTreasures.map((t) => t.instanceId));

  // Guaranteed open: every empty cell dug adds one to the gauge, and one use consumes `certainOpenChargeCount` of it
  // plus the same goods as a normal open. A use opens a cell of the smallest undiscovered treasure (ties broken at
  // random). A treasure counts as discovered once any of its cells is open; when every treasure is discovered, the game
  // opens a random unopened cell of a discovered treasure instead. The gauge is per board and resets with the round.
  // Charges are only spent when no treasure is partly dug (priority 1 runs first), so the cell always reveals a new
  // treasure and the all-discovered case never comes up.
  let emptyOpens = 0;
  let usedCharges = 0;

  const openCell = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const key = `${x},${y}`;
    if (openedCells.has(key)) return;
    openedCells.add(key);
    if (board[y][x] === null) emptyOpens++;
  };

  // Spends one charge if the policy allows it. Returns true when a cell was opened.
  const tryCertainOpen = (): boolean => {
    if (certainOpenChargeCount <= 0) return false;
    const charges = Math.floor(emptyOpens / certainOpenChargeCount) - usedCharges;
    if (charges <= 0) return false;
    const undiscovered = placedTreasures.filter((t) => t.cells.every((c) => !openedCells.has(`${c.x},${c.y}`)));
    if (undiscovered.length === 0) return false;
    if (certainOpenPolicy === 'bank' && charges < undiscovered.length) return false;
    const smallest = Math.min(...undiscovered.map((t) => t.cells.length));
    const candidates = undiscovered.filter((t) => t.cells.length === smallest).flatMap((t) => t.cells);
    const cell = candidates[Math.floor(rng() * candidates.length)];
    usedCharges++;
    openCell(cell.x, cell.y);
    return true;
  };

  // --- 1. Prepare initial strategy pattern ---
  let strategyPattern: { x: number; y: number }[] = [];
  let patternIndex = 0;

  if (strategy === 'custom') {
    strategyPattern = customPattern;
  } else if (strategy === 'checkerboard') {
    const minDim = roundData.RewardId.reduce((acc, id) => {
      const t = treasureRewards[id];
      return Math.min(acc, t.CellUnderImageWidth, t.CellUnderImageHeight);
    }, Infinity);

    if (isFinite(minDim) && minDim >= 2) {
      // 2D grid pattern: x ≡ oX (mod S), y ≡ oY (mod S)
      // Guarantee condition: min(w,h) ≥ S → Guaranteed hit on all placements
      // Coverage: 1/S² (Rows are skipped every S cells → more efficient than diagonal 1/(2S-1))
      //
      // Ex: 2x2 treasure, S=2, 9x5 board, oX=1, oY=1
      // y=0: .  .  .  .  .  .  .  .  .  (skipped)
      // y=1: .  ●  .  ●  .  ●  .  ●  .  (x=1,3,5,7)
      // y=2: .  .  .  .  .  .  .  .  .  (skipped)
      // y=3: .  ●  .  ●  .  ●  .  ●  .  (x=1,3,5,7)
      // y=4: .  .  .  .  .  .  .  .  .  (skipped)
      // → 8 cells (15 cells if oX=0, oY=0)
      const S = minDim;
      let bestOX = 0,
        bestOY = 0,
        minCells = Infinity;
      for (let oY = 0; oY < S; oY++) {
        const rowCount = oY < height ? Math.floor((height - oY - 1) / S) + 1 : 0;
        for (let oX = 0; oX < S; oX++) {
          const colCount = oX < width ? Math.floor((width - oX - 1) / S) + 1 : 0;
          if (rowCount * colCount < minCells) {
            minCells = rowCount * colCount;
            bestOX = oX;
            bestOY = oY;
          }
        }
      }
      for (let y = bestOY; y < height; y += S) {
        for (let x = bestOX; x < width; x += S) {
          strategyPattern.push({ x, y });
        }
      }
    } else {
      // Shifting checkerboard pattern: x ≡ y+oX (mod S), visits all rows
      // Guarantee condition: tw+th-1 ≥ S → Valid for 1xN treasures where min(w,h)=1
      // 2D grid requires searching all cells as S'=1, but this pattern only searches 1/S
      // Total cell count varies when W is not a multiple of S because row start x differs by oX → Select the minimum value
      //
      // Ex: 1x3 treasure, S=3, 10x5 board, bestOX=1
      // y=0: .  ●  .  .  ●  .  .  ●  .  .  (x=1,4,7)   start=(0+1)%3=1
      // y=1: .  .  ●  .  .  ●  .  .  ●  .  (x=2,5,8)   start=(1+1)%3=2
      // y=2: ●  .  .  ●  .  .  ●  .  .  ●  (x=0,3,6,9) start=(2+1)%3=0
      // y=3: .  ●  .  .  ●  .  .  ●  .  .  (x=1,4,7)   start=(3+1)%3=1
      // y=4: .  .  ●  .  .  ●  .  .  ●  .  (x=2,5,8)   start=(4+1)%3=2
      // → 16 cells (17 cells if oX=0)
      const rawStride = roundData.RewardId.reduce((acc, id) => {
        const t = treasureRewards[id];
        return Math.min(acc, t.CellUnderImageWidth + t.CellUnderImageHeight - 1);
      }, Infinity);
      const S = isFinite(rawStride) ? Math.max(1, rawStride) : 2;
      let bestOX = 0,
        minCells = Infinity;
      for (let oX = 0; oX < S; oX++) {
        let count = 0;
        for (let y = 0; y < height; y++) {
          const startX = (y + oX) % S;
          count += startX < width ? Math.floor((width - startX - 1) / S) + 1 : 0;
        }
        if (count < minCells) {
          minCells = count;
          bestOX = oX;
        }
      }
      for (let y = 0; y < height; y++) {
        for (let x = (y + bestOX) % S; x < width; x += S) {
          strategyPattern.push({ x, y });
        }
      }
    }
  } else if (strategy === 'hunt_biggest_wiki') {
    const pattern = WIKI_HUNT_PATTERNS[biggestTreasure.cells.length];
    if (pattern) {
      strategyPattern = pattern;
    }
  }

  // --- 2. Main simulation loop ---
  while (true) {
    // Update currently found treasure instances
    for (const treasure of placedTreasures) {
      if (foundTreasureInstances.has(treasure.instanceId)) continue;
      const isFullyOpened = treasure.cells.every((c) => openedCells.has(`${c.x},${c.y}`));
      if (isFullyOpened) {
        foundTreasureInstances.add(treasure.instanceId);
      }
    }

    // End if goal is reached
    if (goal === 'biggest_only' && foundTreasureInstances.has(biggestTreasure.instanceId)) break;
    if (goal === 'clear_all' && foundTreasureInstances.size === allTreasureInstancesOnBoard.size) break;
    if (openedCells.size >= width * height) break;

    // Priority 1: Complete partially discovered treasures
    let madeProgress = false;
    for (const treasure of placedTreasures) {
      if (foundTreasureInstances.has(treasure.instanceId)) continue;

      const unopenedParts = treasure.cells.filter((c) => !openedCells.has(`${c.x},${c.y}`));
      const openedPartsCount = treasure.cells.length - unopenedParts.length;

      if (openedPartsCount > 0) {
        for (const cell of unopenedParts) {
          openCell(cell.x, cell.y);
        }
        madeProgress = true;
      }
    }

    // Priority 2: Explore new cells (a guaranteed open first, when one is worth spending)
    if (!madeProgress) {
      if (tryCertainOpen()) continue;

      // Pattern-based strategy (checkerboard, wiki guide, custom)
      if (patternIndex < strategyPattern.length) {
        let cellToOpen = strategyPattern[patternIndex];
        // If cell is already open, skip to the next pattern
        while (openedCells.has(`${cellToOpen.x},${cellToOpen.y}`) && patternIndex < strategyPattern.length - 1) {
          patternIndex++;
          cellToOpen = strategyPattern[patternIndex];
        }
        openCell(cellToOpen.x, cellToOpen.y);
        patternIndex++;
        continue; // Next loop
      }

      // Heuristic strategy (or fallback after pattern exhaustion)
      const unopened = new Set<string>();
      for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) if (!openedCells.has(`${i},${j}`)) unopened.add(`${i},${j}`);

      if (unopened.size === 0) break;

      const remainingTreasureInstances = placedTreasures.filter((t) => !foundTreasureInstances.has(t.instanceId));
      const remainingTreasureData = remainingTreasureInstances.map((t) => treasureRewards[t.treasureId]);

      const currentBoardState = board.map((row, y) =>
        row.map((cellId, x) => {
          if (!openedCells.has(`${x},${y}`)) return null; // Unopened: Potential placement space
          return cellId !== null ? cellId : -1; // Opened: Cannot be placed regardless of content
        }),
      );

      const bestCell = findBestHeuristicCell(currentBoardState, unopened, remainingTreasureData);

      if (bestCell.x !== -1) {
        openCell(bestCell.x, bestCell.y);
      } else {
        // Fallback to random exploration if heuristic fails
        const randomCell = Array.from(unopened)[Math.floor(rng() * unopened.size)];
        const [rx, ry] = randomCell.split(',').map(Number);
        openCell(rx, ry);
      }
    }
  }
  return openedCells.size;
};
