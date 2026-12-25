import { buildGrowthPlanForStudent } from '~/utils/growthPlanFactory';
import { safeLocalStorage } from '../history/localPersistence';
// app/store/planner/useGlobalStore.ts
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { type GrowthPlan } from '~/types/growthPlan';
import { uwMaxLevelMap } from '~/utils/student/const';
import { engraveMaxOf, exMaxLevelOf } from '~/utils/student/engrave';
import { normalizePlan, normalizePlans } from '~/utils/student/recruitState';
import { PYROXENE_KEY } from '~/utils/ownedPyroxene';
export type { GrowthPlan };

export type GrowthRangeField =
  { kind: 'scalar'; field: 'level' | 'affection' | 'uwLevel' | 'engrave' } | { kind: 'rank' } | { kind: 'equipment'; index: 0 | 1 | 2 } | { kind: 'potential'; stat: 'hp' | 'atk' | 'heal' };

/**
 * return true when a>b
 */
export const isLarger = (a: unknown, b: unknown): boolean => {
  // 1. Number vs Number comparison
  if (typeof a === 'number' && typeof b === 'number') {
    return a > b;
  }

  // 2. Array vs Array comparison
  if (Array.isArray(a) && Array.isArray(b)) {
    // 2-1. If lengths differ, the longer one is considered greater
    if (a.length !== b.length) {
      return a.length > b.length;
    }
    // 2-2. If lengths are equal, compare internal elements sequentially
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue; // If equal, move to the next element
      return a[i] > b[i]; // If different, determine based on the size of the element
    }
    return false; // If all elements are identical, it is not greater
  }

  // 3. Object comparison (based on key count)
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    const aKeys = Object.keys(a).length;
    const bKeys = Object.keys(b).length;
    if (aKeys !== bKeys) return aKeys > bKeys;
  }

  // 4. String comparison (based on length)
  if (typeof a === 'string' && typeof b === 'string') {
    return a.length > b.length;
  }

  return false;
};

// One field write of updatePlan on a plan the caller already copied; it keeps target >= current for the written field
function applyPlanField(newPlan: GrowthPlan, field: string, value: unknown): GrowthPlan {
  const parts = field.split('.');
  if (parts.length === 2) {
    const [main, sub] = parts;
    const obj = newPlan[main as keyof GrowthPlan];
    if (typeof obj === 'object' && obj !== null) {
      (obj as Record<string, unknown>)[sub] = value;
    }
  } else {
    (newPlan as Record<string, unknown>)[field] = value;
    // Reset gear when student changes — new student may not have gear
    if (field === 'studentId') {
      newPlan.current.gear = 0;
      newPlan.target.gear = 0;
      // Only some students can go past the normal EX skill cap
      for (const side of [newPlan.current, newPlan.target]) {
        side.ex = Math.min(side.ex, exMaxLevelOf(newPlan.studentId));
        if (side.engrave !== undefined) side.engrave = Math.min(side.engrave, engraveMaxOf(newPlan.studentId));
      }
    }
  }
  // Ensure target >= current
  if (parts.length === 2) {
    const [, sub] = parts;
    const currentVal = newPlan.current[sub as keyof typeof newPlan.current];
    const targetVal = newPlan.target[sub as keyof typeof newPlan.target];

    if (isLarger(currentVal, targetVal)) {
      (newPlan.target as Record<string, unknown>)[sub] = currentVal;
    } else if (typeof currentVal === 'object' && typeof targetVal === 'object' && isLarger(Object.values(currentVal), Object.values(targetVal))) {
      (newPlan.target as Record<string, unknown>)[sub] = currentVal;
    }

    // ★ rank
    if (sub === 'star' || sub === 'uw') {
      const currentRank = newPlan.current.uw > 0 ? 5 + newPlan.current.uw : newPlan.current.star;
      const targetRank = newPlan.target.uw > 0 ? 5 + newPlan.target.uw : newPlan.target.star;
      if (currentRank > targetRank) {
        newPlan.target.star = newPlan.current.star;
        newPlan.target.uw = newPlan.current.uw;
        newPlan.target.uwLevel = newPlan.current.uwLevel;
      }
    }
  }
  return newPlan;
}

interface GlobalState {
  growthPlans: GrowthPlan[];
  ownedGifts: Record<string, number>;
  addPlan: (eventId?: number | null) => string | undefined;
  removePlan: (uuid: string) => void;
  updatePlan: (uuid: string, field: string, value: unknown) => void;
  /** Several updatePlan writes as one store change (one save, one history step, one render). */
  updatePlanFields: (uuid: string, fields: readonly (readonly [string, unknown])[]) => void;
  updateGrowthRange: (uuid: string, field: GrowthRangeField, current: number, target: number) => void;
  toggleEventInclusion: (uuid: string, eventId: number) => void;
  setGrowthPlans: (plans: GrowthPlan[]) => void;
  updateOwnedGifts: (itemId: string, amount: number) => void;
  resetOwnedGifts: () => void;
  togglePlanSelection: (uuid: string) => void;
  selectAllPlans: (selected: boolean) => void;
  addPlanForStudent: (studentId: number, currentStar?: number, targetStar?: number, recruited?: boolean) => string;
  /** Switching to unrecruited resets `current` to the recruit baseline (acquired star and pieces are kept). */
  setPlanRecruited: (uuid: string, recruited: boolean) => void;
  materialInventory: Record<string, number>;
  updateMaterialInventory: (key: string, amount: number) => void;
  resetMaterialInventory: () => void;
}

export const useGlobalStore = create<GlobalState>()(
  persist(
    (set, get) => ({
      growthPlans: [],
      ownedGifts: {},
      addPlan: (eventId?: number | null) => {
        const { growthPlans } = get();

        const hasUnselectedPlan = growthPlans.some((plan) => plan.studentId === null);

        // If it already exists, stop the function here and do nothing.
        if (hasUnselectedPlan) {
          console.warn('A new plan cannot be added because a plan with no student selected already exists.');
          alert('A new plan cannot be added because a plan with no student selected already exists.');
          return;
        }

        const newPlan: GrowthPlan = {
          uuid: `${Date.now()}-${(Math.random() * 1e9) | 0}`,
          studentId: null,
          current: {
            level: 1,
            star: 3,
            uw: 0,
            uwLevel: 1,
            ex: 1,
            normal: 1,
            passive: 1,
            sub: 1,
            eleph: 0,
            affection: 1,
            affectionExp: 0,
            equipment: [0, 0, 0],
            gear: 0,
            potential: { hp: 0, atk: 0, heal: 0 },
          },
          target: {
            level: 1,
            star: 3,
            uw: 0,
            uwLevel: 1,
            ex: 1,
            normal: 1,
            passive: 1,
            sub: 1,
            affection: 1,
            equipment: [0, 0, 0],
            gear: 0,
            potential: { hp: 0, atk: 0, heal: 0 },
          },
          includedInEvents: eventId ? [eventId] : [],
          useEligmaForStar: false,
          eligmaInfo: {
            price: 1,
            stock: 20,
          },
          isSelected: true,
        };
        set({ growthPlans: [...get().growthPlans, newPlan] });
        return newPlan.uuid;
      },
      addPlanForStudent: (studentId, currentStar = 1, targetStar = 5, recruited = true) => {
        const existing = get().growthPlans.find((p) => p.studentId === studentId);
        if (existing) return existing.uuid;
        const newPlan = buildGrowthPlanForStudent(studentId, currentStar, targetStar, recruited, `${Date.now()}-${(Math.random() * 1e9) | 0}`);
        set({ growthPlans: [...get().growthPlans, normalizePlan(newPlan)] });
        return newPlan.uuid;
      },
      setPlanRecruited: (uuid, recruited) => {
        set((state) => ({
          growthPlans: state.growthPlans.map((plan) => {
            if (plan.uuid !== uuid) return plan;
            return normalizePlan({ ...plan, recruited: recruited ? undefined : false });
          }),
        }));
      },
      removePlan: (uuid) => {
        set({ growthPlans: get().growthPlans.filter((p) => p.uuid !== uuid) });
      },
      updatePlan: (uuid, field, value) => {
        set((state) => {
          if (field === 'studentId' && typeof value === 'number' && state.growthPlans.some((plan) => plan.uuid !== uuid && plan.studentId === value)) {
            return state;
          }
          return { growthPlans: state.growthPlans.map((p) => (p.uuid === uuid ? normalizePlan(applyPlanField(structuredClone(p), field, value)) : p)) };
        });
      },
      updatePlanFields: (uuid, fields) => {
        if (fields.length === 0) return;
        set((state) => ({
          growthPlans: state.growthPlans.map((p) => (p.uuid === uuid ? normalizePlan(fields.reduce((plan, [field, value]) => applyPlanField(plan, field, value), structuredClone(p))) : p)),
        }));
      },
      updateGrowthRange: (uuid, field, current, target) => {
        set((state) => ({
          growthPlans: state.growthPlans.map((plan) => {
            if (plan.uuid !== uuid) return plan;
            const next: GrowthPlan = structuredClone(plan);
            const nextTarget = Math.max(current, target);
            if (field.kind === 'scalar') {
              next.current[field.field] = current;
              next.target[field.field] = nextTarget;
            } else if (field.kind === 'equipment') {
              next.current.equipment[field.index] = current;
              next.target.equipment[field.index] = nextTarget;
            } else if (field.kind === 'potential') {
              next.current.potential[field.stat] = current;
              next.target.potential[field.stat] = nextTarget;
            } else {
              const rankToState = (index: number) => (index < 5 ? { star: index + 1, uw: 0 } : { star: 5, uw: index - 4 });
              const currentRank = rankToState(current);
              const targetRank = rankToState(nextTarget);
              Object.assign(next.current, currentRank);
              Object.assign(next.target, targetRank);
              next.current.uwLevel = currentRank.uw === 0 ? 1 : Math.min(next.current.uwLevel, uwMaxLevelMap[currentRank.uw]);
              next.target.uwLevel = targetRank.uw === 0 ? 1 : Math.min(next.target.uwLevel, uwMaxLevelMap[targetRank.uw]);
              if (next.target.uw > 0 && next.current.uw > 0) next.target.uwLevel = Math.max(next.target.uwLevel, next.current.uwLevel);
            }
            return normalizePlan(next);
          }),
        }));
      },
      toggleEventInclusion: (uuid, eventId) => {
        set((state) => ({
          growthPlans: state.growthPlans.map((plan) => {
            if (plan.uuid === uuid) {
              const included = plan.includedInEvents.includes(eventId);
              return {
                ...plan,
                includedInEvents: included ? plan.includedInEvents.filter((id) => id !== eventId) : [...plan.includedInEvents, eventId],
              };
            }
            return plan;
          }),
        }));
      },
      setGrowthPlans: (plans) => set({ growthPlans: normalizePlans(plans) }),
      updateOwnedGifts: (itemId, amount) =>
        set((state) => {
          const newOwnedGifts = { ...state.ownedGifts };
          if (amount > 0) {
            newOwnedGifts[itemId] = amount;
          } else {
            delete newOwnedGifts[itemId]; // Remove from list if quantity is 0
          }
          return { ownedGifts: newOwnedGifts };
        }),
      resetOwnedGifts: () => set({ ownedGifts: {} }),

      materialInventory: {},
      updateMaterialInventory: (key, amount) =>
        set((state) => {
          const next = { ...state.materialInventory };
          if (amount > 0) next[key] = amount;
          // A stored 0 tells "none left" from "never entered", where the old recruit planner number still counts.
          else if (key === PYROXENE_KEY) next[key] = 0;
          else delete next[key];
          return { materialInventory: next };
        }),
      resetMaterialInventory: () => set({ materialInventory: {} }),

      togglePlanSelection: (uuid) =>
        set((state) => ({
          growthPlans: state.growthPlans.map((p) => (p.uuid === uuid ? { ...p, isSelected: !p.isSelected } : p)),
        })),
      selectAllPlans: (selected) =>
        set((state) => ({
          growthPlans: state.growthPlans.map((p) => ({
            ...p,
            isSelected: selected,
          })),
        })),
    }),
    {
      name: 'global-growth-plans-v2',
      storage: createJSONStorage(() => safeLocalStorage),
      // Plans restored from storage go through the same normalization as every other write path
      merge: (persisted, current) => {
        const restored = persisted as Partial<GlobalState> | undefined;
        return { ...current, ...restored, growthPlans: normalizePlans(restored?.growthPlans ?? current.growthPlans) };
      },
    },
  ),
);

export function getGrowthPlansSyncValue() {
  const { growthPlans, ownedGifts, materialInventory } = useGlobalStore.getState();
  return { growthPlans, ownedGifts, materialInventory };
}
