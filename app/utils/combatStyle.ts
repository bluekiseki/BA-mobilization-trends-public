/**
 * Related roster IDs for views that combine combat styles.
 * Shared data loaders keep the IDs separate; combined views use these helpers explicitly.
 */

export const COMBAT_STYLE_GROUPS: number[][] = [
  [10098, 10099], // Hoshino (Battle): defender / attacker variants
  [10143, 10144], // Shun / Shuering (Swimsuit): combat style variants
];

export function isCombatStyleMerged(rosterId: number): boolean {
  return COMBAT_STYLE_GROUPS.some((group) => group.includes(rosterId));
}

export function getCombatStyleGroupRosterIds(rosterId: number): number[] {
  return COMBAT_STYLE_GROUPS.find((group) => group.includes(rosterId)) ?? [rosterId];
}

/**
 * Roster id of the form a raid record actually fielded. Raid data stores the first form's id plus
 * `CombatStyleIndex` (0-based position in the group), so index 1 means the second form.
 */
export function getCombatStyleFormId(rosterId: number, combatStyleIndex: number | undefined): number {
  if (combatStyleIndex === undefined) return rosterId;
  const group = getCombatStyleGroupRosterIds(rosterId);
  // An id that is already a later form is explicit; only the first form's id is remapped by the index
  if (rosterId !== group[0]) return rosterId;
  return group[combatStyleIndex] ?? rosterId;
}

export function getCombatStyleDisplayId(rosterId: number): number {
  return getCombatStyleGroupRosterIds(rosterId)[0];
}

/** The first id is the canonical planner id for a combat-style pair. */
export function getCombatStyleRepresentativeId(rosterId: number): number {
  return getCombatStyleDisplayId(rosterId);
}

/** Whether this is the secondary form, which must not be offered for new plans. */
export function isCombatStyleFormOne(rosterId: number): boolean {
  const group = getCombatStyleGroupRosterIds(rosterId);
  return group.length > 1 && group[1] === rosterId;
}

/**
 * Keeps one entry per combat-style pair, since its portrait already shows both forms.
 * The representative form wins when both are present; the pair keeps its first position.
 */
export function dedupeCombatStyleForms<T>(items: T[], getRosterId: (item: T) => number): T[] {
  const byGroup = new Map<number, T>();
  for (const item of items) {
    const rosterId = getRosterId(item);
    const groupId = getCombatStyleRepresentativeId(rosterId);
    if (!byGroup.has(groupId) || rosterId === groupId) byGroup.set(groupId, item);
  }
  return [...byGroup.values()];
}

/** A stable id for comparing planner records without rewriting saved ids. */
export function getCombatStylePlanGroupId(rosterId: number): number {
  return getCombatStyleRepresentativeId(rosterId);
}
