import { safeLocalStorage } from '../history/localPersistence';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { RaidPlan, RaidPlanData, RaidPlanParty } from '~/types/raidPlan';

interface RaidPlanState extends RaidPlanData {
  addPlan: (plan: RaidPlan) => void;
  deletePlan: (planId: string) => void;
  setPlanIncluded: (planId: string, included: boolean) => void;
  addParty: (planId: string, party: RaidPlanParty) => void;
  updateParty: (planId: string, partyId: string, patch: Partial<Omit<RaidPlanParty, 'id'>>) => void;
  deleteParty: (planId: string, partyId: string) => void;
  replacePlans: (plans: RaidPlan[]) => void;
}

// The synced profile schema caps these (profileDataValidation raidPlanSchema): adding past them would fail every sync
export const MAX_RAID_PLANS = 200;
export const MAX_RAID_PLAN_PARTIES = 20;

const mapPlan = (plans: RaidPlan[], planId: string, update: (plan: RaidPlan) => RaidPlan) => plans.map((plan) => (plan.id === planId ? update(plan) : plan));

export const useRaidPlanStore = create<RaidPlanState>()(
  persist(
    (set) => ({
      plans: [],
      addPlan: (plan) => set((state) => (state.plans.length >= MAX_RAID_PLANS ? state : { plans: [...state.plans, plan] })),
      deletePlan: (planId) => set((state) => ({ plans: state.plans.filter((plan) => plan.id !== planId) })),
      setPlanIncluded: (planId, included) => set((state) => ({ plans: mapPlan(state.plans, planId, (plan) => ({ ...plan, included })) })),
      addParty: (planId, party) =>
        set((state) => ({ plans: mapPlan(state.plans, planId, (plan) => (plan.parties.length >= MAX_RAID_PLAN_PARTIES ? plan : { ...plan, parties: [...plan.parties, party] })) })),
      updateParty: (planId, partyId, patch) =>
        set((state) => ({
          plans: mapPlan(state.plans, planId, (plan) => ({ ...plan, parties: plan.parties.map((party) => (party.id === partyId ? { ...party, ...patch } : party)) })),
        })),
      deleteParty: (planId, partyId) => set((state) => ({ plans: mapPlan(state.plans, planId, (plan) => ({ ...plan, parties: plan.parties.filter((party) => party.id !== partyId) })) })),
      replacePlans: (plans) => set({ plans }),
    }),
    {
      name: 'raid-plans-v1',
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({ plans: state.plans }),
    },
  ),
);

export function getRaidPlanSyncValue(): RaidPlanData {
  return { plans: useRaidPlanStore.getState().plans };
}

export function createRaidPlanId(): string {
  return `rp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
