import type { ItemDetection } from './index';

/** A live reading placed on the preview grid: `block` is a run of rows stitched together, `row` is the row inside it. */
export type LiveCell = ItemDetection & { block: number };

export interface LiveGrid {
  cells: LiveCell[];
  /** Block the previous update was placed in; preferred when two placements match equally well. */
  current: number | null;
  nextBlock: number;
}

export const emptyLiveGrid: LiveGrid = { cells: [], current: null, nextBlock: 0 };

/** Fewest same-icon cells needed to place an update against cells already shown. */
const MIN_MATCHES = 2;

export function liveCellKey(cell: { block: number; row: number; col: number }): string {
  return `${cell.block}:${cell.row}:${cell.col}`;
}

function confident(cell: ItemDetection): boolean {
  return !!cell.iconKey && !cell.uncertain;
}

function sameReading(left: LiveCell, right: LiveCell): boolean {
  return left.iconKey === right.iconKey && left.quantity === right.quantity && left.uncertain === right.uncertain;
}

/**
 * Finds where the cells of one frame sit among the cells already shown: the block and row offset at which the most
 * confident icons land on the same icon in the same column, with (almost) none landing on a different one.
 */
function findPlacement(frame: readonly ItemDetection[], cells: readonly LiveCell[], current: number | null): { block: number; offset: number } | null {
  const byIcon = Map.groupBy(cells.filter(confident), (cell) => cell.iconKey);
  const candidates = new Map<string, { block: number; offset: number }>();
  for (const cell of frame) {
    if (!confident(cell)) continue;
    for (const match of byIcon.get(cell.iconKey) ?? []) {
      if (match.col === cell.col) candidates.set(`${match.block}:${match.row - cell.row}`, { block: match.block, offset: match.row - cell.row });
    }
  }
  const shown = new Map(cells.map((cell) => [liveCellKey(cell), cell]));
  let best: { block: number; offset: number; matches: number } | null = null;
  for (const candidate of candidates.values()) {
    let matches = 0;
    let conflicts = 0;
    for (const cell of frame) {
      if (!confident(cell)) continue;
      const existing = shown.get(liveCellKey({ block: candidate.block, row: cell.row + candidate.offset, col: cell.col }));
      if (!existing || !confident(existing)) continue;
      if (existing.iconKey === cell.iconKey) matches++;
      else conflicts++;
    }
    if (matches < MIN_MATCHES || conflicts * 4 > matches) continue;
    const better = !best || matches > best.matches || (matches === best.matches && candidate.block === current && best.block !== current);
    if (better) best = { ...candidate, matches };
  }
  return best && { block: best.block, offset: best.offset };
}

/**
 * Adds the cells visible in one frame to the grid by their content, not by tracker rows (which drift when the list is
 * scrolled back and forth). The frame goes where its icons line up with cells already shown; when they line up nowhere,
 * it starts a new block under a divider. A frame with too few confident icons to place is held back until it is read.
 * Returns the grid and the keys of the frame's cells (the cells visible on screen).
 */
export function mergeLiveGrid(grid: LiveGrid, incoming: readonly ItemDetection[]): { grid: LiveGrid; visibleKeys: string[] } {
  if (incoming.length === 0) return { grid, visibleKeys: [] };
  // Rows of one frame are consistent with each other; only their position in the list is unknown.
  const top = Math.min(...incoming.map((item) => item.row));
  const frame = incoming.map((item) => ({ ...item, row: item.row - top }));

  let block: number;
  let offset: number;
  let nextBlock = grid.nextBlock;
  const placement = findPlacement(frame, grid.cells, grid.current);
  if (placement) {
    ({ block, offset } = placement);
  } else if (grid.cells.length === 0 || frame.filter(confident).length >= MIN_MATCHES) {
    block = nextBlock++;
    offset = 0;
  } else {
    return { grid, visibleKeys: [] };
  }

  const byKey = new Map(grid.cells.map((cell) => [liveCellKey(cell), cell]));
  let changed = block !== grid.current || nextBlock !== grid.nextBlock;
  const visibleKeys: string[] = [];
  for (const item of frame) {
    const cell: LiveCell = { ...item, block, row: item.row + offset };
    const key = liveCellKey(cell);
    visibleKeys.push(key);
    const previous = byKey.get(key);
    if (previous && sameReading(previous, cell)) continue;
    // A confident reading is never replaced by an uncertain one of the same cell.
    if (previous && confident(previous) && !confident(cell)) continue;
    byKey.set(key, cell);
    changed = true;
  }
  return { grid: changed ? { cells: [...byKey.values()], current: block, nextBlock } : grid, visibleKeys };
}
