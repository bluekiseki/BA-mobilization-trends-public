import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// A guard against editing the current (owned) state of growth plans by mistake. It is a preference of this device,
// so it is kept in local storage only and never synced; the sync watcher does not observe this store.
interface CurrentLockState {
  locked: boolean;
  setLocked: (locked: boolean) => void;
}

export const useCurrentLockStore = create<CurrentLockState>()(
  persist(
    (set) => ({
      locked: false,
      setLocked: (locked) => set({ locked }),
    }),
    {
      name: 'students.currentLock',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
