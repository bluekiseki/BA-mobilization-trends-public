import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudentReviewRow } from './reviewTypes';
import type { StudentCurrent, StudentResult } from './types';

// The persist middleware needs a Storage; the node test environment has none
const memory = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
});

const { useGlobalStore } = await import('~/store/planner/useGlobalStore');
const { applyReviewRows } = await import('./applyReviewRows');
const { mergeReviewRow } = await import('./buildReviewRows');

const scanned = (): StudentCurrent => ({
  level: 55,
  star: 4,
  uw: 0,
  uwLevel: 1,
  ex: 3,
  normal: 5,
  passive: 5,
  sub: 5,
  affection: 12,
  equipment: [4, 4, 4],
  gear: 0,
  potential: { hp: 0, atk: 0, heal: 0 },
  affectionExp: 0,
  eleph: 0,
});

const row = (studentId: number, apply: boolean): StudentReviewRow => ({
  studentId,
  name: 'A',
  equipmentTypes: null,
  starGrade: 3,
  confidence: 1,
  previewUrl: '',
  sourceSize: { width: 1, height: 1 },
  reviewOverlay: [],
  apply,
  detected: scanned(),
  recognized: scanned(),
  edited: false,
});

describe('applyReviewRows with unrecruited plans', () => {
  beforeEach(() => useGlobalStore.setState({ growthPlans: [] }));

  it('marks an applied student as recruited and keeps the scanned current values', () => {
    useGlobalStore.getState().addPlanForStudent(10000, 3, 5, false);
    applyReviewRows([row(10000, true)]);
    const plan = useGlobalStore.getState().growthPlans[0];
    expect(plan.recruited).toBeUndefined();
    expect(plan.current).toMatchObject({ level: 55, star: 4, affection: 12 });
    expect(plan.acquiredDate).toBeTruthy();
    expect(plan.target.star).toBe(5);
  });

  it('leaves the plan unrecruited when the row is not applied', () => {
    useGlobalStore.getState().addPlanForStudent(10000, 3, 5, false);
    applyReviewRows([row(10000, false)]);
    const plan = useGlobalStore.getState().growthPlans[0];
    expect(plan.recruited).toBe(false);
    expect(plan.current.level).toBe(1);
  });
});

describe('a scanned EX "MAX"', () => {
  beforeEach(() => useGlobalStore.setState({ growthPlans: [] }));

  const scannedEx = (savedEx: number, max: boolean, ex: number) => {
    const uuid = useGlobalStore.getState().addPlanForStudent(10010);
    useGlobalStore.getState().updatePlan(uuid, 'current.ex', savedEx);
    const result = { student: { id: 10010, name: 'A', confidence: 1 }, current: { ...scanned(), ex }, raw: { skills: { ex: { raw: '', max, level: null } } } } as StudentResult;
    return mergeReviewRow([], result, {}).rows[0].recognized.ex;
  };

  it('keeps a saved level above the regular cap', () => expect(scannedEx(6, true, 5)).toBe(6));
  it('reads as the regular cap otherwise', () => expect(scannedEx(3, true, 5)).toBe(5));
  it('leaves a level read as a number alone', () => expect(scannedEx(6, false, 3)).toBe(3));
});
