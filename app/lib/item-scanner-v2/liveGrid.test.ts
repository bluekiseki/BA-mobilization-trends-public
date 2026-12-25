import { describe, expect, it } from 'vitest';
import type { ItemDetection } from './index';
import { emptyLiveGrid, mergeLiveGrid, type LiveGrid } from './liveGrid';

function item(row: number, col: number, iconKey: string, quantity = 1): ItemDetection {
  return { id: row * 10 + col, row, col, box: { x: 0, y: 0, w: 0, h: 0 }, itemId: null, iconKey, quantity, iconConfidence: 1, quantityConfidence: 1, uncertain: false, timeSeconds: 0, crop: null };
}

/** The rows of a 2-column inventory, as the frame shows them starting at `first` with tracker rows from `trackerRow`. */
function frame(first: number, count: number, trackerRow: number): ItemDetection[] {
  return Array.from({ length: count }, (_, index) => [item(trackerRow + index, 0, `R${first + index}A`), item(trackerRow + index, 1, `R${first + index}B`)]).flat();
}

function layout(grid: LiveGrid): string[] {
  return [...grid.cells].sort((left, right) => left.block - right.block || left.row - right.row || left.col - right.col).map((cell) => `${cell.block}:${cell.row}:${cell.iconKey}`);
}

describe('mergeLiveGrid', () => {
  it('stitches scrolled frames by content, whatever rows the tracker reports', () => {
    let grid = mergeLiveGrid(emptyLiveGrid, frame(0, 3, 0)).grid;
    grid = mergeLiveGrid(grid, frame(2, 3, 40)).grid; // scrolled down two rows; tracker rows drifted
    grid = mergeLiveGrid(grid, frame(1, 3, -7)).grid; // scrolled back up one row
    expect(layout(grid)).toEqual(['0:0:R0A', '0:0:R0B', '0:1:R1A', '0:1:R1B', '0:2:R2A', '0:2:R2B', '0:3:R3A', '0:3:R3B', '0:4:R4A', '0:4:R4B']);
  });

  it('starts a new block when the frame lines up with nothing shown, and returns to the old one later', () => {
    let grid = mergeLiveGrid(emptyLiveGrid, frame(0, 2, 0)).grid;
    const jumped = mergeLiveGrid(grid, frame(10, 2, 0));
    grid = jumped.grid;
    expect(jumped.visibleKeys).toEqual(['1:0:0', '1:0:1', '1:1:0', '1:1:1']);
    grid = mergeLiveGrid(grid, frame(1, 2, 5)).grid;
    expect(layout(grid)).toEqual(['0:0:R0A', '0:0:R0B', '0:1:R1A', '0:1:R1B', '0:2:R2A', '0:2:R2B', '1:0:R10A', '1:0:R10B', '1:1:R11A', '1:1:R11B']);
  });

  it('holds back a frame with too few confident icons to place', () => {
    const grid = mergeLiveGrid(emptyLiveGrid, frame(0, 2, 0)).grid;
    const result = mergeLiveGrid(grid, [{ ...item(0, 0, 'X'), uncertain: true }]);
    expect(result.grid).toBe(grid);
    expect(result.visibleKeys).toEqual([]);
  });

  it('keeps a confident reading when an uncertain one of the same cell arrives', () => {
    const grid = mergeLiveGrid(emptyLiveGrid, frame(0, 2, 0)).grid;
    const result = mergeLiveGrid(grid, [...frame(0, 1, 0), { ...item(1, 0, 'Z'), uncertain: true }]);
    expect(layout(result.grid)).toEqual(layout(grid));
  });
});
