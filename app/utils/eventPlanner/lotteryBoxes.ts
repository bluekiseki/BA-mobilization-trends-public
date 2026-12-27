import type { EventData } from '~/types/plannerData';
import { calculateExpectedContents } from '~/utils/gachaIcon';

// GachaGroup rewards are opaque boxes — reuse Icon.tsx's expected-value decomposition (calculateExpectedContents)
// so a box chains into the resource graph as its real contents instead of an unusable GachaGroup_* key.
export function expandGachaGroupReward(producesKey: string, amount: number, eventData: EventData): { producesKey: string; amount: number }[] {
  if (!producesKey.startsWith('GachaGroup_') || amount <= 0) return [{ producesKey, amount }];
  const groupId = producesKey.slice('GachaGroup_'.length);
  const contents = calculateExpectedContents(groupId, amount, eventData.icons, {}, 'en');
  return Object.values(contents)
    .filter((c) => c.expectedAmount > 0)
    .map((c) => ({ producesKey: `${c.type}_${Number(c.id)}`, amount: c.expectedAmount }));
}

/**
 * Lottery box items (e.g. the universal blueprint box, which opens into one random blueprint) replaced by their expected
 * contents, split by the model's own GachaGroup expansion: the inventory tracks the contents, not the box. Event
 * currencies that open into a box (fixed dice) are kept.
 */
export function openLotteryBoxes(totals: Record<string, number>, eventData: EventData): Record<string, number> {
  const currencyIds = new Set((eventData.currency ?? []).map((currency) => currency.ItemUniqueId));
  const out: Record<string, number> = {};
  for (const [key, amount] of Object.entries(totals)) {
    const id = key.startsWith('Item_') ? Number(key.slice('Item_'.length)) : NaN;
    const info = eventData.icons.Item?.[String(id)];
    const box = info?.UsingResultParcelTypeStr === 'GachaGroup' && info.UsingResultId && !currencyIds.has(id) && eventData.icons.GachaGroup?.[String(info.UsingResultId)];
    // One box draws its group `UsingResultAmount` times (0 or missing means once), as the pipeline's box totals count it.
    const draws = box ? amount * (info.UsingResultAmount || 1) : amount;
    for (const { producesKey, amount: opened } of box ? expandGachaGroupReward(`GachaGroup_${info.UsingResultId}`, draws, eventData) : [{ producesKey: key, amount }]) {
      out[producesKey] = (out[producesKey] ?? 0) + opened;
    }
  }
  return out;
}
