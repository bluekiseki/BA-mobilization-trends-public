import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// Which parts of the growth editor on the student page are open. It carries over from one student to the next and
// across visits; a preference of this device, kept in local storage only and never synced.
export const GROWTH_SECTIONS = ['stats', 'skills', 'equipment', 'potential', 'engrave', 'affection', 'targets', 'craftNodes'] as const;
export type GrowthSection = (typeof GROWTH_SECTIONS)[number];

interface GrowthSectionsState {
  open: Partial<Record<GrowthSection, boolean>>;
  toggle: (section: GrowthSection) => void;
}

export const useGrowthSectionsStore = create<GrowthSectionsState>()(
  persist(
    (set) => ({
      open: {},
      toggle: (section) => set(({ open }) => ({ open: { ...open, [section]: !open[section] } })),
    }),
    {
      name: 'students.growthSections',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ open }) => ({ open }),
    },
  ),
);
