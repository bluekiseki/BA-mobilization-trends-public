import { describe, expect, it } from 'vitest';
import { buildSheetIconData, sheetIconStyle } from './iconImage';

const sheets = { gift: { file: 'gift.abc.webp', columns: 3, rows: 2, items: { Item_5000: 0, Item_5001: 5 } }, one: { file: 'one.abc.webp', columns: 1, rows: 1, items: { Currency_1: 0 } } };

describe('sheet icons', () => {
  const data = buildSheetIconData({ cell: [122, 96], sheets });

  it('locates each icon on its sheet', () => {
    expect(sheetIconStyle(data.Item['5000'])).toMatchObject({ aspectRatio: '122 / 96', backgroundSize: '300% 200%', backgroundPosition: '0% 0%' });
    expect(sheetIconStyle(data.Item['5001'])).toMatchObject({ backgroundPosition: '100% 100%' });
    expect(sheetIconStyle(data.Item['5001'])?.backgroundImage).toMatch(/\/ew\/icon_sheets\/gift\.abc\.webp\)$/);
  });

  it('does not move a single-cell sheet', () => {
    expect(sheetIconStyle(data.Currency['1'])).toMatchObject({ backgroundPosition: '0% 0%' });
  });

  it('leaves base64 and blob values to an <img>', () => {
    expect(sheetIconStyle('UklGRabc/+=')).toBeNull();
    expect(sheetIconStyle('blob:http://localhost/1')).toBeNull();
  });
});
