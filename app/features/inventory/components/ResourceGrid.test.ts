import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { DisplayMode, ResourceEntry } from '~/features/inventory/logic/inventoryDashboard';
import { calcFungibleOwnedByKey, calcFungiblePoolData } from '~/features/inventory/logic/inventoryView';
import type { EventData } from '~/types/plannerData';
import { ResourceGrid } from './ResourceGrid';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./ResourceIconButton', () => ({
  useResourceIconSize: () => 10,
  ResourceIconButton: ({ itemKey, amount }: { itemKey: string; amount: number }) => `${itemKey}=${amount};`,
}));

// 10,000 tier-3 reports are worth 2,000 tier-4 ones; 5 tier-3 in the goal are worth 1.
const owned: Record<string, number> = { Item_12: 10000, Item_13: 2500 };
const needed: Record<string, number> = { Item_12: 5, Item_13: 1500 };
const entries = ['Item_12', 'Item_13'].map((key) => ({ key, category: 'Item', id: key.slice(5), name: key, owned: owned[key], needed: needed[key], incoming: 0 }) as unknown as ResourceEntry);

const shown = (displayMode: DisplayMode, carryUp: boolean) => {
  const pools = calcFungiblePoolData({ showTarget: true, displayInventory: owned, needed, growthPlans: [], students: {} });
  const html = renderToStaticMarkup(
    createElement(ResourceGrid, {
      ...pools,
      entries,
      eventData: { icons: {} } as unknown as EventData,
      iconData: {},
      showTarget: true,
      displayMode,
      activeKey: null,
      onEditItem: () => {},
      carryUp,
      fungibleOwnedByKey: calcFungibleOwnedByKey(owned),
    }),
  );
  return [...html.matchAll(/=(-?\d+);/g)].map((match) => Number(match[1]));
};

it('shows owned, goal and diff on the same basis, with and without carry-up', () => {
  expect([shown('owned', true), shown('needed', true), shown('diff', true)]).toEqual([
    [0, 4500],
    [0, 1501],
    [0, 2999],
  ]);
  expect([shown('owned', false), shown('needed', false), shown('diff', false)]).toEqual([
    [10000, 2500],
    [5, 1500],
    [9995, 1000],
  ]);
});
