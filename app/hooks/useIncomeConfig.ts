import { useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { PYROXENE_KEY, resolveOwnedPyroxene, toPyroxeneAmount } from '~/utils/ownedPyroxene';

function sameExceptPyroxene<Config extends { currentPyroxene: number }>(left: Config, right: Config): boolean {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]) as Set<keyof Config>;
  return [...keys].every((key) => key === 'currentPyroxene' || Object.is(left[key], right[key]));
}

/**
 * The recruit planner's income settings with `currentPyroxene` taken from, and written to, the inventory. The rest stays in
 * the stored preferences, whose own old pyroxene number is passed through untouched (see `resolveOwnedPyroxene`).
 */
export function useIncomeConfig<Config extends { currentPyroxene: number }>(
  stored: Config,
  saveStored: (update: (previous: Config) => Config) => void,
): readonly [Config, Dispatch<SetStateAction<Config>>] {
  const owned = useGlobalStore((state) => resolveOwnedPyroxene(state.materialInventory, stored.currentPyroxene));
  const config = useMemo(() => (stored.currentPyroxene === owned ? stored : { ...stored, currentPyroxene: owned }), [stored, owned]);
  // Several functional updates before the next render build on each other.
  const latest = useRef(config);
  latest.current = config;

  const setConfig: Dispatch<SetStateAction<Config>> = (action) => {
    const previous = latest.current;
    const requested = action instanceof Function ? action(previous) : action;
    const next = { ...requested, currentPyroxene: toPyroxeneAmount(requested.currentPyroxene) };
    latest.current = next;
    if (next.currentPyroxene !== previous.currentPyroxene) useGlobalStore.getState().updateMaterialInventory(PYROXENE_KEY, next.currentPyroxene);
    if (!sameExceptPyroxene(previous, next)) saveStored((saved) => ({ ...next, currentPyroxene: saved.currentPyroxene }));
  };
  return [config, setConfig];
}
