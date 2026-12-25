import { useEffect, useState } from 'react';

/**
 * Result of a cached static-data loader from `itemSourceData`, or `initial` until it resolves. The loader must be a stable
 * reference. With `enabled` false nothing is requested yet; data already loaded stays. A failed load is tried again when
 * `retryKey` changes.
 */
export function useStaticData<T>(load: () => Promise<T>, initial: T, enabled = true, retryKey?: string): T {
  const [data, setData] = useState<T>(initial);
  const loaded = data !== initial;
  useEffect(() => {
    if (!enabled || loaded) return;
    let active = true;
    void load().then((result) => {
      if (active) setData(result);
    });
    return () => {
      active = false;
    };
  }, [load, enabled, loaded, retryKey]);
  return data;
}
