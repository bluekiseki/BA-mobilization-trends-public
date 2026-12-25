import { PYROXENE_KEY, readLegacyPyroxene } from '~/utils/ownedPyroxene';
import { SESSION_HINT_KEY, useAuthStore } from '../authStore';
import { editHistory } from '../history/history';
import { safeLocalStorage } from '../history/localPersistence';
import { useSyncStore } from '../syncStore';
import { useGlobalStore } from './useGlobalStore';

/** True when the planner stores and the stored preferences are known to belong to the same person and profile. */
function isLocalDataSettled(): boolean {
  const { currentProfileId, isInitialized, isPulling, conflicts, revisions, pendingKeys } = useSyncStore.getState();
  if (!currentProfileId) {
    // A known session is still being restored: its profile data replaces the stores in a moment.
    return !useAuthStore.getState().user && safeLocalStorage.getItem(SESSION_HINT_KEY) === null;
  }
  if (!isInitialized || isPulling || conflicts.growthPlans || conflicts.gacha_prefs) return false;
  // Preferences the profile never saved are leftovers of another profile or of signed-out use on this device.
  return (revisions.gacha_prefs ?? 0) > 0 || pendingKeys.has('gacha_prefs');
}

/**
 * Copies the pyroxenes the recruit planner used to keep for itself into the inventory, once. The old number stays in the
 * preferences, unused, so nothing is lost if a sync conflict is later resolved in favour of an older inventory.
 */
export function migrateLegacyPyroxene(): boolean {
  if (useGlobalStore.getState().materialInventory[PYROXENE_KEY] !== undefined || !isLocalDataSettled()) return false;
  const amount = readLegacyPyroxene(safeLocalStorage.getItem('gacha_prefs_v1'));
  if (amount === 0) return false;
  // Not something the user did, so it must not become an undo step; it is still saved and synced.
  editHistory.external(() => useGlobalStore.getState().updateMaterialInventory(PYROXENE_KEY, amount));
  return true;
}

/** Migrates now or, for a signed-in user, as soon as the profile has been downloaded. */
export function watchLegacyPyroxene(): () => void {
  let active = true;
  const attempt = () => {
    if (active) migrateLegacyPyroxene();
  };
  attempt();
  const unsubscribe = useSyncStore.subscribe((state, previous) => {
    if (state.isPulling === previous.isPulling && state.isInitialized === previous.isInitialized && state.conflicts === previous.conflicts && state.currentProfileId === previous.currentProfileId)
      return;
    // After the sync store finished its own update: the copy queues a new change in it.
    queueMicrotask(attempt);
  });
  return () => {
    active = false;
    unsubscribe();
  };
}
