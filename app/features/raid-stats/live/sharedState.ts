import { useCallback } from 'react';
import { create } from 'zustand';

type Updater<T> = T | ((prev: T) => T);

/**
 * Creates a `useState`-like hook whose value is shared by every component that calls it. The small
 * dashboard charts and their full-size dialog copy are separate instances, so a setting changed in
 * one must show up in the other.
 */
export function createSharedState<T>(initial: T) {
  const useStore = create<{ value: T }>(() => ({ value: initial }));
  return function useSharedState(): [T, (next: Updater<T>) => void] {
    const value = useStore((s) => s.value);
    const set = useCallback((next: Updater<T>) => {
      useStore.setState((s) => ({ value: typeof next === 'function' ? (next as (prev: T) => T)(s.value) : next }));
    }, []);
    return [value, set];
  };
}
