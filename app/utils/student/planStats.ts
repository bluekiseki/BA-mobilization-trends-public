import { z } from 'zod';
import equipmentStats from '~/data/equipmentStats.json';
import type { GrowthPlan } from '~/types/growthPlan';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { engraveStatGain } from '~/utils/student/engrave';
import { getFavorStatAt } from '~/utils/student/favorStats';
import { isUnrecruited } from '~/utils/student/recruitState';

// Follows SchaleDB's stat preview. Like the in-game student screen, it leaves out buffs from other students, support slots and the striker bonus,
// and skill buffs unless `includePassive` is set.
export const PLAN_STAT_KEYS = ['MaxHP', 'AttackPower', 'DefensePower', 'HealPower'] as const;
export type PlanStatKey = (typeof PLAN_STAT_KEYS)[number];
/** Keys of the `stat` i18n namespace that label each stat. */
export const PLAN_STAT_LABEL_KEYS = { MaxHP: 'Buff_MAXHP', AttackPower: 'Buff_ATK', DefensePower: 'Buff_DEF', HealPower: 'Buff_HealPower' } as const satisfies Record<PlanStatKey, string>;
export type PlanStats = Record<PlanStatKey, number>;

// Star bonus per star, in 1/10000 (attack, hp, heal); defense does not grow with stars
const STAR_BONUS = { AttackPower: [0, 1000, 1200, 1400, 1700], MaxHP: [0, 500, 700, 900, 1400], HealPower: [0, 750, 1000, 1200, 1500] } as const;
// Character level at which each equipment slot unlocks
const SLOT_MIN_LEVEL = [0, 15, 35];
const POTENTIAL_MIN_LEVEL = 90;

// Per equipment category, the stats of tiers 1-10 as [stat, value at the tier's maximum level]
const effectSchema = z.object({ Stat: z.string().optional(), Value: z.array(z.array(z.number())).optional() });
const skillSchema = z.object({ Effects: z.array(effectSchema).default([]) });

const equipmentTable = z.record(z.string(), z.array(z.array(z.tuple([z.string(), z.number()])))).parse(equipmentStats);

const statStudentSchema = z.object({
  Id: z.number().optional(),
  AttackPower1: z.number(),
  AttackPower100: z.number(),
  MaxHP1: z.number(),
  MaxHP100: z.number(),
  DefensePower1: z.number(),
  DefensePower100: z.number(),
  HealPower1: z.number(),
  HealPower100: z.number(),
  Equipment: z.array(z.string()),
  FavorStatType: z.array(z.string()),
  FavorStatValue: z.array(z.array(z.number())),
  // Other outfits of the same character; each one's bond rank adds its own bonus
  FavorAlts: z.array(z.number()).default([]),
  Weapon: z
    .object({
      AttackPower1: z.number(),
      AttackPower100: z.number(),
      MaxHP1: z.number(),
      MaxHP100: z.number(),
      HealPower1: z.number(),
      HealPower100: z.number(),
      StatLevelUpType: z.string().optional(),
    })
    .nullish(),
  Skills: z.object({ Passive: skillSchema.optional(), WeaponPassive: skillSchema.optional() }).optional(),
  Gear: z.object({ StatType: z.array(z.string()).optional(), StatValue: z.array(z.array(z.number())).optional() }).nullish(),
});
export type StatStudent = z.infer<typeof statStudentSchema>;

/** The catalog entry as far as stats are concerned; null when the entry lacks the fields (older or partial data). */
// Catalog entries never change once loaded, so each one is validated once instead of on every plan edit
const parsedStatStudents = new WeakMap<object, StatStudent | null>();
export function parseStatStudent(raw: unknown): StatStudent | null {
  if (typeof raw === 'object' && raw !== null && parsedStatStudents.has(raw)) return parsedStatStudents.get(raw) ?? null;
  const parsed = statStudentSchema.safeParse(raw);
  const student = parsed.success ? parsed.data : null;
  if (typeof raw === 'object' && raw !== null) parsedStatStudents.set(raw, student);
  return student;
}

type StatBlock = Pick<GrowthPlan['current'], 'level' | 'star' | 'uw' | 'uwLevel' | 'passive' | 'affection' | 'equipment' | 'gear' | 'potential' | 'engrave'>;

const levelScale = (level: number, standard: boolean) => (standard ? Number(((level - 1) / 99).toFixed(4)) : (level - 1) / 99);

function interpolate(stat1: number, stat100: number, level: number, multiplier = 1) {
  const scale = levelScale(level, true);
  return Math.ceil(Number((Math.round(Number((stat1 + (stat100 - stat1) * scale).toFixed(4))) * multiplier).toFixed(4)));
}

const starMultiplier = (bonus: readonly number[], star: number) => 1 + bonus.slice(0, star).reduce((sum, value) => sum + value, 0) / 10000;

/** The bond bonus of another outfit of the character, at the rank the reader has reached with that outfit. */
export interface AltBond {
  student: Pick<StatStudent, 'FavorStatType' | 'FavorStatValue'>;
  rank: number;
}

export interface PlanStatOptions {
  /** Adds the passive skill's stat buff (and the weapon passive from the second unique weapon star), which the in-game screen does not show. */
  includePassive?: boolean;
}

/** Where a flat stat bonus comes from. */
export const STAT_SOURCES = ['equipment', 'gear', 'potential', 'engrave', 'bond', 'altBond', 'passive', 'weapon'] as const;
export type StatSource = (typeof STAT_SOURCES)[number];

/** One stat as the game works it out: (base + the flat bonuses) × coefficient, rounded. */
export interface StatBreakdown {
  /** Level-scaled base stat with the star bonus */
  base: number;
  flat: Record<StatSource, number>;
  /** Percentage bonuses by source, as fractions (0.5 = +50%) */
  percent: Record<StatSource, number>;
  /** 1 plus the percentage bonuses (floored at 0.2) */
  coefficient: number;
  total: number;
}

const emptyFlat = (): Record<StatSource, number> => ({ equipment: 0, gear: 0, potential: 0, engrave: 0, bond: 0, altBond: 0, passive: 0, weapon: 0 });

export function computePlanStats(student: StatStudent, block: StatBlock, altBonds: readonly AltBond[] = [], options: PlanStatOptions = {}): PlanStats {
  const parts = computePlanStatBreakdown(student, block, altBonds, options);
  return { MaxHP: parts.MaxHP.total, AttackPower: parts.AttackPower.total, DefensePower: parts.DefensePower.total, HealPower: parts.HealPower.total };
}

/** Each stat of `computePlanStats` with the parts it is made of. */
export function computePlanStatBreakdown(student: StatStudent, block: StatBlock, altBonds: readonly AltBond[] = [], options: PlanStatOptions = {}): Record<PlanStatKey, StatBreakdown> {
  const level = block.level;
  const part = (base: number) => ({ base, flat: emptyFlat(), percent: emptyFlat() });
  const parts: Record<PlanStatKey, { base: number; flat: Record<StatSource, number>; percent: Record<StatSource, number> }> = {
    MaxHP: part(interpolate(student.MaxHP1, student.MaxHP100, level, starMultiplier(STAR_BONUS.MaxHP, block.star))),
    AttackPower: part(interpolate(student.AttackPower1, student.AttackPower100, level, starMultiplier(STAR_BONUS.AttackPower, block.star))),
    DefensePower: part(interpolate(student.DefensePower1, student.DefensePower100, level)),
    HealPower: part(interpolate(student.HealPower1, student.HealPower100, level, starMultiplier(STAR_BONUS.HealPower, block.star))),
  };
  const isKey = (name: string): name is PlanStatKey => PLAN_STAT_KEYS.some((key) => key === name);
  // "X_Base" and a bare "X" add a flat amount, "X_Coefficient" a percentage in 1/10000; other stats are not shown
  const addBuff = (stat: string, amount: number, source: StatSource) => {
    const [name = '', kind] = stat.split('_');
    if (!isKey(name)) return;
    if (kind === 'Coefficient') parts[name].percent[source] += amount / 10000;
    else parts[name].flat[source] += amount;
  };

  // Equipment is taken at its tier's maximum level; the plan does not track equipment levels
  for (const [slot, category] of student.Equipment.entries()) {
    const tier = block.equipment[slot] ?? 0;
    if (tier < 1 || level < (SLOT_MIN_LEVEL[slot] ?? 0)) continue;
    for (const [stat, value] of equipmentTable[category]?.[tier - 1] ?? []) addBuff(stat, value, 'equipment');
  }

  if (block.gear >= 1 && student.Gear?.StatType) {
    student.Gear.StatType.forEach((stat, index) => addBuff(stat, student.Gear?.StatValue?.[index]?.[1] ?? 0, 'gear'));
  }

  if (level >= POTENTIAL_MIN_LEVEL) {
    const potential: [PlanStatKey, number][] = [
      ['MaxHP', block.potential.hp],
      ['AttackPower', block.potential.atk],
      ['HealPower', block.potential.heal],
    ];
    for (const [stat, potentialLevel] of potential) {
      addBuff(`${stat}_Base`, Math.round(interpolate(student[`${stat}1`], student[`${stat}100`], level) * (potentialLevel * 0.002)), 'potential');
    }
  }

  if (student.Id !== undefined && block.engrave) {
    for (const [stat, value] of Object.entries(engraveStatGain(student.Id, 0, block.engrave))) addBuff(stat, value, 'engrave');
  }

  const bond = getFavorStatAt(student.FavorStatValue, block.affection);
  student.FavorStatType.forEach((stat, index) => addBuff(stat, bond[index] ?? 0, 'bond'));
  for (const alt of altBonds) {
    const altBond = getFavorStatAt(alt.student.FavorStatValue, alt.rank);
    alt.student.FavorStatType.forEach((stat, index) => addBuff(stat, altBond[index] ?? 0, 'altBond'));
  }

  if (options.includePassive) {
    const addPassive = (skill: z.infer<typeof skillSchema> | undefined) => {
      for (const effect of skill?.Effects ?? []) addBuff(effect.Stat ?? '', effect.Value?.[0]?.[block.passive - 1] ?? 0, 'passive');
    };
    addPassive(student.Skills?.Passive);
    if (block.uw >= 2) addPassive(student.Skills?.WeaponPassive);
  }

  if (block.star === 5 && block.uw > 0 && student.Weapon) {
    const weapon = student.Weapon;
    const scale = levelScale(block.uwLevel, weapon.StatLevelUpType === undefined || weapon.StatLevelUpType === 'Standard');
    const at = (stat1: number, stat100: number) => Math.round(stat1 + (stat100 - stat1) * scale);
    addBuff('AttackPower_Base', at(weapon.AttackPower1, weapon.AttackPower100), 'weapon');
    addBuff('MaxHP_Base', at(weapon.MaxHP1, weapon.MaxHP100), 'weapon');
    addBuff('HealPower_Base', at(weapon.HealPower1, weapon.HealPower100), 'weapon');
  }

  const finish = ({ base, flat, percent }: (typeof parts)[PlanStatKey]): StatBreakdown => {
    const sum = base + STAT_SOURCES.reduce((acc, source) => acc + flat[source], 0);
    const factor = Math.max(1 + STAT_SOURCES.reduce((acc, source) => acc + percent[source], 0), 0.2);
    return { base, flat, percent, coefficient: factor, total: Math.max(Math.round(Number((sum * factor).toFixed(4))), 0) };
  };
  return { MaxHP: finish(parts.MaxHP), AttackPower: finish(parts.AttackPower), DefensePower: finish(parts.DefensePower), HealPower: finish(parts.HealPower) };
}

/**
 * The stats of a plan at its current or target values, with the bond bonus of the character's other outfits taken from the plans kept for them.
 * Null when the catalog entry lacks stat data, or for the current side of a plan whose student is not recruited yet.
 */
export function resolvePlanStats(plan: GrowthPlan, side: 'current' | 'target', catalog: Record<string, unknown>, plans: readonly GrowthPlan[], options?: PlanStatOptions): PlanStats | null {
  if (plan.studentId === null || (side === 'current' && isUnrecruited(plan))) return null;
  const student = parseStatStudent(catalog[String(getCombatStylePlanGroupId(plan.studentId))]);
  if (!student) return null;
  const altBonds = student.FavorAlts.flatMap((altId): AltBond[] => {
    const altStudent = parseStatStudent(catalog[String(altId)]);
    const altPlan = plans.find((candidate) => candidate.studentId !== null && getCombatStylePlanGroupId(candidate.studentId) === getCombatStylePlanGroupId(altId));
    // An unrecruited outfit has no bond yet, but its goal still counts toward the target
    return altStudent && altPlan && (side === 'target' || !isUnrecruited(altPlan)) ? [{ student: altStudent, rank: altPlan[side].affection }] : [];
  });
  return computePlanStats(student, plan[side], altBonds, options);
}
