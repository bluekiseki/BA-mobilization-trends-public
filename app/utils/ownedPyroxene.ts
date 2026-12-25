/** Inventory keys (`materialInventory`) of the two amounts shown in the game's top bar. */
export const CREDIT_KEY = 'Currency_1';
export const PYROXENE_KEY = 'Currency_3';

/** The synced inventory only accepts safe non-negative integers; one bad amount would make the server refuse all of it. */
export function toPyroxeneAmount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value)));
}

/**
 * Owned pyroxenes live in the inventory. Before that the recruit planner kept its own number, which still counts
 * while the inventory has no entry at all; an entry of 0 is a real amount and wins.
 */
export function resolveOwnedPyroxene(inventory: Record<string, number>, legacy: unknown): number {
  return inventory[PYROXENE_KEY] ?? toPyroxeneAmount(legacy);
}

/** An imported inventory without a pyroxene entry keeps the current one, so the old recruit planner number does not count again. */
export function keepOwnedPyroxene(imported: Record<string, number>, current: Record<string, number>): Record<string, number> {
  if (PYROXENE_KEY in imported || !(PYROXENE_KEY in current)) return imported;
  return { ...imported, [PYROXENE_KEY]: current[PYROXENE_KEY] };
}

/** The amount in stored recruit planner preferences (`gacha_prefs_v1`), or 0 when there is none. */
export function readLegacyPyroxene(rawPrefs: string | null): number {
  if (rawPrefs === null) return 0;
  try {
    const prefs: unknown = JSON.parse(rawPrefs);
    if (!prefs || typeof prefs !== 'object' || !('incomeConfig' in prefs)) return 0;
    const config = prefs.incomeConfig;
    return config && typeof config === 'object' && 'currentPyroxene' in config ? toPyroxeneAmount(config.currentPyroxene) : 0;
  } catch {
    return 0;
  }
}
