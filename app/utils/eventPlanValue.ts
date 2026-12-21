/** Derived totals are device caches, not editable plan data. */
export function eventPlanEditValue(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const editable = { ...value } as Record<string, unknown>;
  delete editable.cachedTotalItems;
  return Object.keys(editable).length ? editable : null;
}

/**
 * Re-attach this device's derived cache onto a plan value that replaces the stored one.
 * Sync never carries `cachedTotalItems`, so replacing a plan wholesale would otherwise drop it.
 * A cache already on the incoming value (e.g. an imported local profile) wins; otherwise the first local source with one.
 */
export function withEventPlanDeviceCache(incoming: unknown, ...localSources: unknown[]): unknown {
  if (incoming === null || typeof incoming !== 'object' || Array.isArray(incoming) || Object.hasOwn(incoming, 'cachedTotalItems')) return incoming;
  for (const source of localSources) {
    if (source !== null && typeof source === 'object' && 'cachedTotalItems' in source && source.cachedTotalItems !== undefined) {
      return { ...incoming, cachedTotalItems: source.cachedTotalItems };
    }
  }
  return incoming;
}

export function isEventCacheOnly(key: string, value: unknown): boolean {
  return key.startsWith('eventPlans:') && value !== null && typeof value === 'object' && Object.keys(value).length === 1 && Object.hasOwn(value, 'cachedTotalItems');
}
