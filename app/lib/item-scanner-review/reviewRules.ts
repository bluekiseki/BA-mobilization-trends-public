import type { CurrencyDetection, ItemDetection } from '~/lib/item-scanner-v2';

export function isReliableReviewDetection(detection: Pick<ItemDetection, 'iconKey' | 'quantity' | 'uncertain'>): boolean {
  return Boolean(detection.iconKey) && !detection.uncertain && detection.quantity !== null;
}

/** Resolve repeated reliable readings of an item (eleph, gift, base OOPart) without adding duplicate captures together. */
export function resolveRepeatedQuantity(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const frequencies = new Map<number, number>();
  for (const value of values) frequencies.set(value, (frequencies.get(value) ?? 0) + 1);
  const highestFrequency = Math.max(...frequencies.values());
  const candidates = [...frequencies]
    .filter(([, frequency]) => frequency === highestFrequency)
    .map(([value]) => value)
    .sort((a, b) => a - b);
  const middle = Math.floor(candidates.length / 2);
  return candidates.length % 2 === 1 ? candidates[middle] : Math.max(candidates[middle - 1], candidates[middle]);
}

/** One amount per currency over all scanned files: the last reliable reading, or the last doubtful one when none is reliable. */
export function resolveCurrencies(scans: readonly { currencies: readonly CurrencyDetection[] }[]): CurrencyDetection[] {
  const chosen = new Map<CurrencyDetection['key'], CurrencyDetection>();
  for (const { currencies } of scans) {
    for (const currency of currencies) {
      if (!currency.uncertain || (chosen.get(currency.key)?.uncertain ?? true)) chosen.set(currency.key, currency);
    }
  }
  return [...chosen.values()];
}

export interface ProvisionalQuantity {
  quantity: number;
  confidence: number;
}

/** Selects the strongest positive OCR reading for an item that has no reliable aggregate yet. */
export function resolveProvisionalQuantity(values: readonly ProvisionalQuantity[]): number | null {
  const positive = values.filter(({ quantity }) => Number.isFinite(quantity) && quantity > 0);
  if (positive.length === 0) return null;
  const confidence = Math.max(...positive.map((value) => (Number.isFinite(value.confidence) ? value.confidence : 0)));
  return resolveRepeatedQuantity(positive.filter((value) => (Number.isFinite(value.confidence) ? value.confidence : 0) === confidence).map(({ quantity }) => quantity));
}
