import { ENGRAVE_COLOR_BY_BULLET_TYPE, ENGRAVE_EX_LIMIT_BREAK, ENGRAVE_ITEM_BASE_ID, ENGRAVE_LIMIT_BREAK_COST, ENGRAVE_MAX_LEVEL, engraveLevelCost } from '~/data/engraveData';
import engraveStudentsJson from '~/data/engraveStudents.json';
import { CREDIT_ID } from '~/data/growthData';
import type { Student } from '~/types/plannerData';
import { selectedGameLocale, type GameLocale } from '~/utils/i18n/config';

// Per-student values live in their own file until the student catalog (SchaleDB) carries them. Only this module reads
// the file, so moving to the catalog means changing the lookups below and deleting it.
interface EngraveStudents {
  /** Stat names raised by each of the 45 levels; students with the same order of stats share one track. */
  tracks: string[][][];
  /** `values` lists the amounts in the order of the track's stat names. */
  students: Record<string, { track: number; values: number[] } | undefined>;
  /**
   * EX skill Lv.6 of the students whose cap can be raised: the Lv.5 -> 6 materials and the description, which reads
   * differently from Lv.1-5. Its <?n> placeholders keep the meaning of the lower levels and only append new ones.
   */
  exLimitBreak: Record<string, { material: number[]; amount: number[]; parameters: string[]; desc: Partial<Record<GameLocale, string>> & { ja: string } } | undefined>;
}
const data: EngraveStudents = engraveStudentsJson;

export const EX_MAX_LEVEL = 5;

const canBreakExLimit = (studentId: number | null | undefined): boolean => studentId != null && data.exLimitBreak[studentId] !== undefined;

export const exMaxLevelOf = (studentId: number | null | undefined): number => (canBreakExLimit(studentId) ? EX_MAX_LEVEL + 1 : EX_MAX_LEVEL);

export const engraveMaxOf = (studentId: number | null | undefined): number => (canBreakExLimit(studentId) ? ENGRAVE_EX_LIMIT_BREAK : ENGRAVE_MAX_LEVEL);

/** An EX level above the normal cap needs the extra step after the last level. */
export const lacksExLimitBreak = (side: { ex: number; engrave?: number }): boolean => side.ex > EX_MAX_LEVEL && (side.engrave ?? 0) < ENGRAVE_EX_LIMIT_BREAK;

/** EX skill materials per level-up, with the Lv.5 -> 6 step added where the catalog does not have it yet. */
export function exSkillMaterials(studentId: number, student: Pick<Student, 'SkillExMaterial' | 'SkillExMaterialAmount'>): { material: number[][]; amount: number[][] } {
  const material = student.SkillExMaterial ?? [];
  const amount = student.SkillExMaterialAmount ?? [];
  const extra = data.exLimitBreak[studentId];
  if (!extra || material.length !== EX_MAX_LEVEL - 1) return { material, amount };
  return { material: [...material, extra.material], amount: [...amount, extra.amount] };
}

/** The EX skill as it reads at `level`: the raised level has its own text, used while the catalog stops at Lv.5. */
export function exSkillAtLevel<T extends { Desc?: string; Parameters?: string[][]; Cost?: number[] }>(studentId: number, skill: T, level: number, locale: string): T {
  const extra = data.exLimitBreak[studentId];
  if (!extra || level <= EX_MAX_LEVEL || (skill.Parameters?.[0]?.length ?? 0) > EX_MAX_LEVEL) return skill;
  return {
    ...skill,
    Desc: extra.desc[selectedGameLocale(locale)] ?? extra.desc.en ?? extra.desc.ja,
    Parameters: extra.parameters.map((value) => Array<string>(level).fill(value)),
    // The cap raise does not change the cost
    ...(skill.Cost ? { Cost: [...skill.Cost, skill.Cost[EX_MAX_LEVEL - 1]] } : {}),
  };
}

/** Item id of a material grade (0-3) in the color of the attack type; null for a type without a color. */
export function engraveItemId(bulletType: string, grade: number): number | null {
  const color = ENGRAVE_COLOR_BY_BULLET_TYPE[bulletType];
  return color === undefined ? null : ENGRAVE_ITEM_BASE_ID + grade * 100 + color;
}

/** Credits and materials from `current` to `target`. The pieces of the extra step are in `calcEngraveEleph`. */
export function calcEngraveNeeds(current: number, target: number, bulletType: string): Record<string, number> {
  const needs: Record<string, number> = {};
  const add = (key: string, amount: number) => {
    if (amount > 0) needs[key] = (needs[key] ?? 0) + amount;
  };
  for (const [credits, ...materials] of engraveLevelCost.slice(current, Math.max(current, target))) {
    add(`Currency_${CREDIT_ID}`, credits);
    materials.forEach((amount, grade) => {
      const id = engraveItemId(bulletType, grade);
      if (id !== null) add(`Item_${id}`, amount);
    });
  }
  if (calcEngraveEleph(current, target) > 0) add(`Currency_${CREDIT_ID}`, ENGRAVE_LIMIT_BREAK_COST.credits);
  return needs;
}

export const calcEngraveEleph = (current: number, target: number): number => (current < ENGRAVE_EX_LIMIT_BREAK && target >= ENGRAVE_EX_LIMIT_BREAK ? ENGRAVE_LIMIT_BREAK_COST.eleph : 0);

/** Stat bonuses gained by levels `from + 1` to `to`, summed per raw stat name ("MaxHP_Base": flat, "AttackPower_Coefficient": 1/10000). */
export function engraveStatGain(studentId: number, from: number, to: number): Record<string, number> {
  const gain: Record<string, number> = {};
  const student = data.students[studentId];
  if (!student) return gain;
  let index = 0;
  data.tracks[student.track].forEach((stats, level) => {
    for (const stat of stats) {
      const value = student.values[index++];
      if (level >= from && level < to) gain[stat] = (gain[stat] ?? 0) + value;
    }
  });
  return gain;
}
