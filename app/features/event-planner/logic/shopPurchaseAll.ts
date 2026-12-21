import type { EventData } from '~/types/plannerData';
import { getShopItemType, type ItemType } from '~/utils/itemType';

type ShopGoods = NonNullable<EventData['shop']>[string][number];

/** Kinds of shop goods to pick from: the shop planner's bulk purchase types, with premium (SSR) gifts split from gifts. */
export type ShopGoodsKind = ItemType | 'FavorPremium';

/** In the shop planner's button order. */
export const SHOP_GOODS_KINDS: readonly ShopGoodsKind[] = [
  'ExpGrowth',
  'Equipment',
  'TacticalBD',
  'TechNote',
  'Opart',
  'Material',
  'Favor',
  'FavorPremium',
  'Furniture',
  'Credit',
  'Coin',
  'SecretStone',
  'Gem',
];

const PREMIUM_GIFT_RARITY = 3;

/** Purchase counts that buy every remaining limited purchase of `items` (unlimited goods are left out). */
export function purchaseAllCounts(items: readonly ShopGoods[], alreadyPurchased: Readonly<Record<string, number>> = {}): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const item of items) {
    const remaining = item.PurchaseCountLimit - (alreadyPurchased[item.Id] ?? 0);
    if (remaining > 0) counts[item.Id] = remaining;
  }
  return counts;
}

/** The kind of what a shop entry sells (its first goods), as the shop planner's type buttons group it. */
export function shopGoodsKind(item: ShopGoods, eventData: Pick<EventData, 'icons'>): ShopGoodsKind | null {
  const goods = item.Goods?.[0];
  if (!goods) return null;
  const rewardId = goods.ParcelId[0];
  const rewardType = goods.ParcelTypeStr[0];
  const info = eventData.icons[rewardType]?.[String(rewardId)];
  const type = getShopItemType(rewardType, rewardId, info);
  return type === 'Favor' && info && 'Rarity' in info && info.Rarity >= PREMIUM_GIFT_RARITY ? 'FavorPremium' : type;
}
