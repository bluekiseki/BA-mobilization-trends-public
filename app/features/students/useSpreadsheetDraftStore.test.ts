import { describe, expect, it } from 'vitest';
import { useSpreadsheetDraftStore } from './useSpreadsheetDraftStore';

describe('spreadsheet draft of potential and deep consultation', () => {
  it('raises only the matching target when a current value passes it', () => {
    const store = useSpreadsheetDraftStore.getState();
    const uuid = store.addDraftPlan(10010);
    store.updateDraft(uuid, 'target.potential.atk', 25);
    store.updateDraft(uuid, 'current.potential.hp', 10);
    store.updateDraft(uuid, 'current.engrave', 30);
    const plan = useSpreadsheetDraftStore.getState().draftPlans.find((p) => p.uuid === uuid);
    expect(plan?.current.potential).toEqual({ hp: 10, atk: 0, heal: 0 });
    expect(plan?.target.potential).toEqual({ hp: 10, atk: 25, heal: 0 });
    expect(plan?.target.engrave).toBe(30);
  });
});
