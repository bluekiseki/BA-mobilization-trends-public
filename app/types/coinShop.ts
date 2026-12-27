export interface CoinShopItem {
  gainItemKey: string;
  gainAmount: number;
  costPerBundle: number;
  tierCostAfterFirst?: number; // second+ purchase costs this instead (e.g. AP refills: 45 first, 55 after)
  monthlyLimit: number | null; // null = no monthly cap (refresh-dependent or unlimited)
  dailyLimit?: number;
  refreshCost?: number;
  // Per-server availability: a server key means the offer exists there; the value is the
  // YYYY-MM it opens. No key = not sold on that server. Omit for all servers.
  serverStart?: Partial<Record<'jp' | 'kr', string>>;
}
