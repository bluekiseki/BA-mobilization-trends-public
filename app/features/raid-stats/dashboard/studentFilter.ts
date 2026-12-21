import type { StudentConditionBase } from '~/types/raidReport';

export interface StudentFilterState {
  /** Students to drop; an empty starValues applies to every star level. */
  exclude: StudentConditionBase[];
  /** Students that must appear; an empty starValues applies to every star level. */
  include: StudentConditionBase[];
  allowAssist: boolean;
}

/** A student in a party. Star is on the raid-report scale (1-5, UE as 6-10); 0 means unknown. */
export interface PartyMember {
  id: number;
  star: number;
}

export function createStudentFilter(): StudentFilterState {
  return { exclude: [], include: [], allowAssist: false };
}

export function hasStudentFilter(filter: StudentFilterState): boolean {
  return filter.exclude.length > 0 || filter.include.length > 0;
}

function matchesCondition(condition: StudentConditionBase, member: PartyMember): boolean {
  return condition.id === member.id && (condition.starValues.length === 0 || condition.starValues.includes(member.star));
}

export function matchesStudentFilter(parties: readonly (readonly PartyMember[])[], filter: StudentFilterState): boolean {
  const allMembers = parties.flat();
  if (filter.include.some((condition) => !allMembers.some((member) => matchesCondition(condition, member)))) return false;
  const limit = filter.allowAssist ? 1 : 0;
  return parties.every((party) => {
    const excludedIds = new Set(party.filter((member) => filter.exclude.some((condition) => matchesCondition(condition, member))).map((member) => member.id));
    return excludedIds.size <= limit;
  });
}
