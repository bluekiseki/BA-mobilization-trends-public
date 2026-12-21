import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cleanColumnGroups, toggleColumnGroup, type ColumnGroup } from './columnGroups';

// The column groups hidden in the growth table. A preference of this device like the card fields: local storage only, never synced.
// A store rather than component state, since the picker sits in the list header and the table reads it.
interface TableColumnsState {
  hidden: ColumnGroup[];
  toggle: (group: ColumnGroup) => void;
  showAll: () => void;
}

export const useTableColumnsStore = create<TableColumnsState>()(
  persist(
    (set) => ({
      hidden: [],
      toggle: (group) => set(({ hidden }) => ({ hidden: toggleColumnGroup(hidden, group) })),
      showAll: () => set({ hidden: [] }),
    }),
    {
      name: 'students.tableHiddenColumns',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ hidden }) => ({ hidden }),
      // A saved list from another version keeps only the groups this one knows
      merge: (saved, current) => ({ ...current, hidden: cleanColumnGroups(typeof saved === 'object' && saved !== null && 'hidden' in saved ? saved.hidden : null) }),
    },
  ),
);
