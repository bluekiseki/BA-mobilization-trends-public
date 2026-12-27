import type { IconData } from '~/types/plannerData';
import { cdn } from '~/utils/cdn';
import { sheetCellStyle, type SheetCellStyle } from '~/utils/iconSheet';
import { splitItemKey } from '~/utils/itemType';

/** Item icons packed by kind, served at ew/icon_sheets/index.json. A slot counts cells from the top left, row by row. */
export interface ItemIconSheets {
  cell: [number, number];
  sheets: Record<string, { file: string; columns: number; rows: number; items: Record<string, number> }>;
}

/**
 * Icon data whose values point into the sheets: the sheet URL, then `#` and the numbers that locate the icon.
 * Values stay strings, so code that only passes icon data along works with either kind. Draw them with `IconImage`.
 */
export function buildSheetIconData({ cell, sheets }: ItemIconSheets): IconData {
  const data: IconData = {};
  for (const { file, columns, rows, items } of Object.values(sheets)) {
    const url = cdn(`/ew/icon_sheets/${file}`);
    for (const [key, slot] of Object.entries(items)) {
      const parts = splitItemKey(key);
      if (!parts) continue;
      const [type, id] = parts;
      (data[type] ??= {})[id] = `${url}#${[slot, columns, rows, ...cell].join(',')}`;
    }
  }
  return data;
}

/** The style that shows an icon of a sheet on an element of any size, or null when the value is a picture of its own. */
export function sheetIconStyle(value: string): (SheetCellStyle & { aspectRatio: string }) | null {
  const split = value.indexOf('#');
  if (split < 0) return null;
  const [slot, columns, rows, width, height] = value
    .slice(split + 1)
    .split(',')
    .map(Number);
  return {
    aspectRatio: `${width} / ${height}`,
    ...sheetCellStyle({ url: value.slice(0, split), columns, rows, column: slot % columns, row: Math.floor(slot / columns) }),
  };
}
