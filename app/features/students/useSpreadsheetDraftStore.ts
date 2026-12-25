import { create } from 'zustand';
import { isLarger, type GrowthPlan } from '../../store/planner/useGlobalStore';
import { readStat } from './spreadsheet/statPath';
import { normalizePlan } from '~/utils/student/recruitState';

interface SpreadsheetDraftState {
  draftPlans: GrowthPlan[];
  savedPlans: GrowthPlan[];
  updateDraft: (uuid: string, field: string, value: unknown) => void;
  addDraftPlan: (studentId: number) => string;
  removeDraftPlan: (uuid: string) => void;
  initializeDraft: (plans: GrowthPlan[], keepPendingChanges?: boolean) => void;
  saveDraft: (callback: (plans: GrowthPlan[]) => void) => void;
  discardDraft: () => void;
  getDraftPlans: () => GrowthPlan[];
  hasPendingChanges: boolean;
}

export const useSpreadsheetDraftStore = create<SpreadsheetDraftState>((set, get) => ({
  draftPlans: [],
  savedPlans: [],
  hasPendingChanges: false,

  initializeDraft: (plans: GrowthPlan[], keepPendingChanges = false) => {
    set({
      draftPlans: JSON.parse(JSON.stringify(plans)) as GrowthPlan[],
      savedPlans: JSON.parse(JSON.stringify(plans)) as GrowthPlan[],
      hasPendingChanges: keepPendingChanges,
    });
  },

  updateDraft: (uuid: string, field: string, value: unknown) => {
    set((state) => {
      const newPlans = state.draftPlans.map((p) => {
        if (p.uuid === uuid) {
          const newPlan = JSON.parse(JSON.stringify(p)) as GrowthPlan;
          const [main, sub, stat] = field.split('.');

          if (stat) {
            // One number inside an object field (potential.hp); only its own target follows
            const side = newPlan[main as 'current' | 'target'] as unknown as Record<string, Record<string, unknown>>;
            side[sub][stat] = value;
            const currentStat = readStat(newPlan.current, `${sub}.${stat}`);
            if (currentStat > readStat(newPlan.target, `${sub}.${stat}`)) (newPlan.target as unknown as Record<string, Record<string, number>>)[sub][stat] = currentStat;
            return normalizePlan(newPlan);
          }

          if (sub) {
            const section = newPlan[main as keyof GrowthPlan] as Record<string, unknown>;
            section[sub] = value;
          } else {
            (newPlan as Record<string, unknown>)[field] = value;
            if (field === 'studentId') {
              newPlan.current.gear = 0;
              newPlan.target.gear = 0;
            }
          }

          // Optional on both sides, so a target that is not set yet has to follow as well
          if (sub === 'engrave') newPlan.target.engrave = Math.max(readStat(newPlan.current, sub), readStat(newPlan.target, sub));

          // Clamp targets to the current values.
          const currentVal = newPlan.current[sub as keyof typeof newPlan.current];
          const targetVal = newPlan.target[sub as keyof typeof newPlan.target];

          if (sub && typeof currentVal === 'number' && typeof targetVal === 'number') {
            // Numeric fields: target >= current
            if (currentVal > targetVal) {
              console.log(`[VALIDATION] Field: ${field}, sub: ${sub}, current: ${currentVal}, target: ${targetVal} -> correcting to ${currentVal}`);
              (newPlan.target as Record<string, unknown>)[sub] = currentVal;
            }
          } else if (sub && typeof currentVal === 'object' && typeof targetVal === 'object') {
            // Object fields (equipment, potential, etc.)
            if (isLarger(Object.values(currentVal as Record<string, unknown>), Object.values(targetVal as Record<string, unknown>))) {
              console.log(`[VALIDATION] Field: ${field}, correcting array field`);
              (newPlan.target as Record<string, unknown>)[sub] = currentVal;
            }
          }

          // Special handling for Star/UW
          if (sub === 'star' || sub === 'uw') {
            const currentRank = newPlan.current.uw > 0 ? 5 + newPlan.current.uw : newPlan.current.star;
            const targetRank = newPlan.target.uw > 0 ? 5 + newPlan.target.uw : newPlan.target.star;
            if (currentRank > targetRank) {
              console.log(`[VALIDATION] Star/UW field: ${field}, current rank: ${currentRank}, target rank: ${targetRank}, correcting`);
              newPlan.target.star = newPlan.current.star;
              newPlan.target.uw = newPlan.current.uw;
              newPlan.target.uwLevel = newPlan.current.uwLevel;
            }
          }

          return normalizePlan(newPlan);
        }
        return p;
      });

      return {
        draftPlans: newPlans,
        hasPendingChanges: true,
      };
    });
  },

  saveDraft: (callback: (plans: GrowthPlan[]) => void) => {
    const { draftPlans } = get();
    callback(draftPlans);
    set({ hasPendingChanges: false });
  },

  discardDraft: () => {
    const { savedPlans } = get();
    set({
      draftPlans: JSON.parse(JSON.stringify(savedPlans)) as GrowthPlan[],
      hasPendingChanges: false,
    });
  },

  getDraftPlans: () => {
    return get().draftPlans;
  },

  addDraftPlan: (studentId: number) => {
    const uuid = `${Date.now()}-${(Math.random() * 1e9) | 0}`;
    const newPlan: GrowthPlan = {
      uuid,
      studentId,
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
      includedInEvents: [],
      useEligmaForStar: false,
      eligmaInfo: {
        price: 1,
        stock: 20,
      },
      isSelected: true,
    };

    set((state) => ({
      draftPlans: [...state.draftPlans, newPlan],
      hasPendingChanges: true,
    }));

    return uuid;
  },

  removeDraftPlan: (uuid: string) => {
    set((state) => ({
      draftPlans: state.draftPlans.filter((p) => p.uuid !== uuid),
      hasPendingChanges: true,
    }));
  },
}));
