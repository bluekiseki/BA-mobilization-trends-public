import { useCallback, useEffect, useRef, useState } from 'react';
import { readInventoryPreferences, type InventoryPreferences, type InventoryPreferenceFilter } from '~/utils/inventory/viewPreferences';

const storageKey = 'inventory-view-preferences-v1';
const emptyPreferences = readInventoryPreferences(null);

export function useInventoryPreferences() {
  const [preferences, setPreferences] = useState(emptyPreferences);
  const [ready, setReady] = useState(false);
  const current = useRef(emptyPreferences);
  useEffect(() => {
    try {
      current.current = readInventoryPreferences(JSON.parse(localStorage.getItem(storageKey) ?? 'null'));
    } catch {
      current.current = emptyPreferences;
    }
    setPreferences(current.current);
    setReady(true);
  }, []);

  const update = useCallback((patch: Partial<InventoryPreferences>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    setPreferences(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The current page remains usable with storage unavailable.
    }
  }, []);

  const setFilter = <K extends InventoryPreferenceFilter>(key: K, values: InventoryPreferences['filters'][K], patch?: Partial<InventoryPreferences>) => {
    update({ ...patch, filters: { ...current.current.filters, [key]: values } });
  };

  return { preferences, ready, update, setFilter };
}
