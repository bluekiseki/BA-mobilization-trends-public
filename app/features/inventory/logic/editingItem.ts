import type { GrowthPlan } from '~/store/planner/useGlobalStore';
import type { EventData, Student, StudentData } from '~/types/plannerData';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { calculateAffectionExp, calculatedGrowthNeeds, getStudentsUsingMaterial } from '~/utils/calculatedGrowthNeeds';
import { splitItemKey } from '~/utils/itemType';
import { buildGiftToStudentsMap, filterGiftStudentsForDisplay, type GiftStudentEntry } from '~/utils/student/giftStudents';
import { isStudentElephKey, type buildResourceEntries } from '~/features/inventory/logic/inventoryDashboard';

export interface GiftToStudentsInput {
  editingKey: string | null;
  students: StudentData;
  eventData: EventData | null;
}

/** Gift-affection lookup for the item being edited; empty unless it is a gift. */
export function buildEditingGiftMap({ editingKey, students, eventData }: GiftToStudentsInput) {
  if (!editingKey || !eventData) return {};
  const parts = splitItemKey(editingKey);
  if (parts?.[0] !== 'Item' || eventData.icons.Item?.[parts[1]]?.ItemCategory !== 6) return {};
  return buildGiftToStudentsMap(students, eventData);
}

export interface EditingGiftStudentsInput {
  editingKey: string | null;
  eventData: EventData | null;
  giftToStudentsMap: Record<string, GiftStudentEntry[]>;
}

/** Students who like the gift being edited; undefined when the item is not a gift. */
export function listEditingGiftStudents({ editingKey, eventData, giftToStudentsMap }: EditingGiftStudentsInput) {
  if (!editingKey || !eventData) return undefined;
  const parts = splitItemKey(editingKey);
  if (!parts) return undefined;
  const [category, id] = parts;
  const info = eventData.icons.Item?.[id];
  if (category !== 'Item' || info?.ItemCategory !== 6) return undefined;
  return filterGiftStudentsForDisplay(giftToStudentsMap[id] ?? [], info.Rarity ?? 0);
}

export interface PerStudentNeedsInput {
  editingKey: string | null;
  editingGiftStudents: GiftStudentEntry[] | undefined;
  giftToStudentsMap?: Record<string, GiftStudentEntry[]>;
  growthPlans: GrowthPlan[];
  students: StudentData;
}

/** How much of the edited item each planned student still needs, largest first. */
export function calcEditingPerStudentNeeds({ editingKey, editingGiftStudents, giftToStudentsMap, growthPlans, students }: PerStudentNeedsInput) {
  if (!editingKey) return [];
  if (editingGiftStudents !== undefined) {
    // Gifts: remaining affection EXP of each plan whose student likes the gift, as a gift count.
    // Use the unfiltered list: the display filter hides some students who still like the gift.
    const giftId = splitItemKey(editingKey)?.[1];
    const likedBy = (giftId !== undefined ? giftToStudentsMap?.[giftId] : undefined) ?? editingGiftStudents;
    const likes = new Map(likedBy.map((g) => [Number(g.id), g.affectionPoints]));
    return growthPlans
      .filter((p) => p.studentId != null && (likes.get(p.studentId) ?? 0) > 0)
      .map((p) => {
        const studentId = p.studentId as number;
        const deficit = Math.max(calculateAffectionExp(p.current.affection, p.target.affection) - p.current.affectionExp, 0);
        const amount = Math.ceil(deficit / (likes.get(studentId) as number));
        return { studentId, planUuid: p.uuid, isSelected: p.isSelected ?? false, amount, name: students[studentId]?.Name ?? `#${studentId}` };
      })
      .filter((x) => x.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }
  return growthPlans
    .filter((p) => p.studentId != null)
    .map((p) => ({ studentId: p.studentId as number, planUuid: p.uuid, isSelected: p.isSelected ?? false, amount: calculatedGrowthNeeds([p], students)[editingKey] ?? 0 }))
    .filter((x) => x.amount > 0)
    .map((x) => ({ ...x, name: students[x.studentId]?.Name ?? `#${x.studentId}` }))
    .sort((a, b) => b.amount - a.amount);
}

export interface AllUsersInput {
  editingKey: string | null;
  editingGiftStudents: GiftStudentEntry[] | undefined;
  entries: ReturnType<typeof buildResourceEntries>;
  students: StudentData;
}

/** Every student who uses the edited material (Opart and Eleph only); undefined when not applicable. */
export function listEditingAllUsers({ editingKey, editingGiftStudents, entries, students }: AllUsersInput) {
  if (!editingKey || editingGiftStudents !== undefined) return undefined;
  const parts = splitItemKey(editingKey);
  if (!parts || parts[0] !== 'Item') return undefined;
  const itemId = Number(parts[1]);

  if (isStudentElephKey(editingKey)) {
    return [{ studentId: itemId, name: students[itemId]?.Name ?? `#${itemId}` }];
  }

  const entryType = entries.find((e) => e.key === editingKey)?.itemType;
  if (entryType !== 'Opart') return undefined;

  return getStudentsUsingMaterial(itemId, students)
    .map((id) => ({ studentId: id, name: students[id]?.Name ?? `#${id}` }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface StudentsByIdInput {
  detailOpen: boolean;
  students: StudentData;
}

/** Students keyed by numeric id, only while the detail panel is open. */
export function studentsByNumericId({ detailOpen, students }: StudentsByIdInput): Record<number, Student> {
  if (!detailOpen) return {};
  const rec: Record<number, Student> = {};
  for (const [idStr, s] of Object.entries(students)) {
    rec[Number(idStr)] = s;
  }
  return rec;
}

/** Raid / eraid schedule entries that have not ended yet, in start order. */
export function selectRaidConfigItems(raidSchedule: ScheduleItemV2[], startDate: string): ScheduleItemV2[] {
  return raidSchedule.filter((item) => (item.endTime ?? item.startTime).slice(0, 10) >= startDate).sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/** Joint-firing-drill schedule entries that have not ended yet, in start order. */
export function selectJfdConfigItems(raidSchedule: ScheduleItemV2[], startDate: string): ScheduleItemV2[] {
  return raidSchedule.filter((item) => item.id.startsWith('jfd-') && (item.endTime ?? item.startTime).slice(0, 10) >= startDate).sort((a, b) => a.startTime.localeCompare(b.startTime));
}
