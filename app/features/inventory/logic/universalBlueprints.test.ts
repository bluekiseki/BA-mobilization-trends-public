import { describe, expect, it } from 'vitest';
import { openLotteryBoxes } from '~/features/event-planner/logic/lotteryBoxes';
import type { EventData } from '~/types/plannerData';
import { addToInventory, calcFungiblePoolData } from './inventoryView';

const calc = (displayInventory: Record<string, number>, needed: Record<string, number>) => calcFungiblePoolData({ showTarget: true, displayInventory, needed, growthPlans: [], students: {} });

describe('universal blueprints in the inventory deficit', () => {
  it('covers missing gear with owned universal blueprints, lowest tier first', () => {
    // Tier 2 costs 2 and tier 3 costs 3 blueprints; 4 blueprints close the tier-2 gap and one tier-3 piece stays short.
    const { fungibleDeficitByKey } = calc({ Equipment_501000: 4, Equipment_1001: 1 }, { Equipment_1001: 3, Equipment_1002: 1 });
    expect(fungibleDeficitByKey.Equipment_1001).toBe(0);
    expect(fungibleDeficitByKey.Equipment_1002).toBeUndefined();
  });

  it('leaves gear untouched when no blueprint is owned', () => {
    const { fungibleDeficitByKey } = calc({ Equipment_1001: 1 }, { Equipment_1001: 3 });
    expect(fungibleDeficitByKey.Equipment_1001).toBeUndefined();
  });

  it('counts universal blueprints that expected lottery boxes open into', () => {
    // An event plan saves the universal blueprint box as its own item; opened, 4 boxes give 4 hat blueprints here.
    const event = {
      season: { Name: '', EventContentOpenTime: '', EventContentCloseTime: '', ExtensionTime: '', EventContentTypeStr: [] },
      icons: {
        Item: { 90001: { UsingResultParcelTypeStr: 'GachaGroup', UsingResultId: 500200 } },
        GachaGroup: {
          500200: {
            GachaElement: [{ GachaGroupId: 500200, Id: 1, ParcelAmountMax: 1, ParcelAmountMin: 1, ParcelId: 501000, ParcelType: 3, Prob: 1, Rarity: 0, State: 1, ParcelTypeStr: 'Equipment' }],
          },
        },
      },
    } as unknown as EventData;
    const income = openLotteryBoxes({ Item_90001: 4 }, event);
    expect(income).toEqual({ Equipment_501000: 4 });
    const { fungibleDeficitByKey } = calc(addToInventory({ Equipment_1001: 1 }, income), { Equipment_1001: 3 });
    expect(fungibleDeficitByKey.Equipment_1001).toBe(0);
  });
});
