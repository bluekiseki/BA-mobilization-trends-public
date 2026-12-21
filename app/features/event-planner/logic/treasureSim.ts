import type { TreasureReward, TreasureRound } from '~/types/plannerData';

// Board layouts tried before giving up. A layout fails when a treasure finds no free spot in 100 tries (about 0.6%
// of layouts in the tightest rounds); the game always has a valid layout, so a failed one is discarded and redrawn.
const MAX_LAYOUTS = 1000;

// Random sequential placement: largest treasures first, random rotation/position with retries. Null only when no
// layout fits after MAX_LAYOUTS tries.
export const placeTreasures = (roundData: TreasureRound, rewards: Record<string, TreasureReward>, rng: () => number = Math.random) => {
  for (let layout = 0; layout < MAX_LAYOUTS; layout++) {
    const result = tryPlaceTreasures(roundData, rewards, rng);
    if (result) return result;
  }
  return null;
};

const tryPlaceTreasures = (roundData: TreasureRound, rewards: Record<string, TreasureReward>, rng: () => number) => {
  const [width, height] = roundData.TreasureRoundSize;
  const board: (number | null)[][] = Array.from({ length: height }, () => Array<number | null>(width).fill(null));
  const treasuresToPlace: TreasureReward[] = [];

  roundData.RewardId.forEach((id, index) => {
    for (let i = 0; i < roundData.RewardAmount[index]; i++) {
      treasuresToPlace.push(rewards[id]);
    }
  });

  treasuresToPlace.sort((a, b) => b.CellUnderImageWidth * b.CellUnderImageHeight - a.CellUnderImageWidth * a.CellUnderImageHeight);

  const placedTreasures: {
    instanceId: string;
    treasureId: number;
    cells: { x: number; y: number }[];
    x: number;
    y: number;
    width: number;
    height: number;
  }[] = [];

  for (const [index, treasure] of treasuresToPlace.entries()) {
    let placed = false;
    for (let attempts = 0; attempts < 100; attempts++) {
      const rotates = rng() < 0.5;
      const tw = rotates ? treasure.CellUnderImageHeight : treasure.CellUnderImageWidth;
      const th = rotates ? treasure.CellUnderImageWidth : treasure.CellUnderImageHeight;

      if (width < tw || height < th) continue;

      const x = Math.floor(rng() * (width - tw + 1));
      const y = Math.floor(rng() * (height - th + 1));

      let collision = false;
      const treasureCells: { x: number; y: number }[] = [];
      for (let i = 0; i < tw; i++) {
        for (let j = 0; j < th; j++) {
          if (board[y + j][x + i] !== null) {
            collision = true;
            break;
          }
          treasureCells.push({ x: x + i, y: y + j });
        }
        if (collision) break;
      }

      if (!collision) {
        const instanceId = `${treasure.Id}_${index}`;
        treasureCells.forEach((cell) => {
          board[cell.y][cell.x] = treasure.Id;
        });
        placedTreasures.push({
          instanceId,
          treasureId: treasure.Id,
          cells: treasureCells,
          x,
          y,
          width: tw,
          height: th,
        });
        placed = true;
        break;
      }
    }
    if (!placed) return null;
  }
  return { placedTreasures, board };
};
