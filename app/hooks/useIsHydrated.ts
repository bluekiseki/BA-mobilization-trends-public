import { useSyncExternalStore } from 'react';

const subscribeToHydration = () => () => {};

/**
 * False while React hydrates the server HTML, true afterwards (and from the start of a client-side navigation), so a
 * component can render what the server rendered first and switch to browser-only content after hydration.
 */
export const useIsHydrated = () =>
  useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
