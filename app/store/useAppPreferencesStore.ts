import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

interface AppPreferences {
  /** Darkens students the player has not recruited (no growth plan, or a plan that is only a recruit goal), like the in-game roster. */
  dimUnrecruitedStudents: boolean;
  setDimUnrecruitedStudents: (v: boolean) => void;
  /** Shows schedule dates and times in UTC+9 (KST/JST, the game's clock) instead of the viewer's local timezone. */
  forceGmt9: boolean;
  setForceGmt9: (v: boolean) => void;
}

export const useAppPreferencesStore = create<AppPreferences>()(
  persist(
    (set) => ({
      dimUnrecruitedStudents: false,
      setDimUnrecruitedStudents: (v) => set({ dimUnrecruitedStudents: v }),
      forceGmt9: false,
      setForceGmt9: (v) => set({ forceGmt9: v }),
    }),
    {
      name: 'app-preferences-v2',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
