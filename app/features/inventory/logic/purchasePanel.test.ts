import { expect, it } from 'vitest';
import { SECRET_TECH_SHEET_KEY } from '~/data/elephSources';
import { buildPanelEntryList } from './purchasePanel';

const entriesFor = (editingKey: string, server: 'jp' | 'kr' = 'jp') =>
  buildPanelEntryList({
    server,
    editingKey,
    studentsById: {},
    growthPlans: [],
    firstPickupByStudent: {},
    iconInfos: null,
    locale: 'en',
    targetGoals: {},
    materialInventory: {},
    trackingItems: [],
  });

it('offers secret tech sheets from standard raid shops and rare Total Assault only', () => {
  const entries = entriesFor(SECRET_TECH_SHEET_KEY);
  expect(entries.map(({ coinKey, shopItem }) => [coinKey, shopItem.monthlyLimit, shopItem.costPerBundle, shopItem.gainAmount])).toEqual([
    ['Item_7', 3, 500, 1],
    ['Item_9', 1, 500, 1],
    ['Item_70', 3, 500, 1],
  ]);
  for (const { coinKey, shopItem } of entries) {
    expect(entriesFor(coinKey).find((entry) => entry.gainItemKey === SECRET_TECH_SHEET_KEY)?.shopItem).toEqual(shopItem);
  }
  expect(entriesFor('Item_71').some((entry) => entry.gainItemKey === SECRET_TECH_SHEET_KEY)).toBe(false);
});

it('lists bounty shop student elephs only on servers that sell them', () => {
  const jp = entriesFor('Item_61', 'jp');
  expect(jp.length).toBeGreaterThan(0);
  for (const entry of jp) expect(entry.availableFrom).toMatch(/^\d{4}-\d{2}$/);
  // Every listed offer exists on the requested server, whichever rows the table currently has.
  for (const server of ['jp', 'kr'] as const) {
    for (const entry of entriesFor('Item_61', server)) expect(entry.shopItem.serverStart?.[server]).toBeDefined();
  }
  const studentKey = jp[0].gainItemKey;
  expect(entriesFor(studentKey, 'jp').some((entry) => entry.coinKey === 'Item_61')).toBe(true);
});
