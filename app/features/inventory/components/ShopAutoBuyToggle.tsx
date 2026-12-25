import { useTranslation } from 'react-i18next';
import { Checkbox } from '~/components/ui/Checkbox';
import { COIN_SHOP_DEFS } from '~/data/elephSources';
import { AUTO_BUY_COIN_SHOPS, type CoinShopMonthly } from '~/utils/itemOutlook';

export const PLANNED_SHOP_KEYS: ReadonlySet<string> = new Set(COIN_SHOP_DEFS.flatMap((def) => def.items.map((item) => item.gainItemKey)));

/** Coin shops that sell the item and whose purchases are not already planned through the purchase panel. */
export function findAutoBuyShops(monthly: CoinShopMonthly | null, itemKey: string): string[] {
  if (!monthly || PLANNED_SHOP_KEYS.has(itemKey)) return [];
  return Object.entries(monthly).flatMap(([coinKey, items]) => (AUTO_BUY_COIN_SHOPS.has(coinKey) && itemKey in items ? [coinKey] : []));
}

interface ShopAutoBuyToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function ShopAutoBuyToggle({ checked, onChange }: ShopAutoBuyToggleProps) {
  const { t } = useTranslation('resources');
  return (
    <label className="flex w-fit cursor-pointer items-center gap-1.5 text-xs text-neutral-700 dark:text-neutral-200">
      <Checkbox state={checked ? 'checked' : 'unchecked'} onChange={(e) => onChange(e.target.checked)} />
      {t('autoBuy.jfd')}
    </label>
  );
}
