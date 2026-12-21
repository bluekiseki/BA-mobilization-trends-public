import type { Character } from '~/types/raidReport';

export interface TeamSnapshot {
  m: (Character | null)[];
  s: (Character | null)[];
}

export interface PositionVariant {
  key: string;
  teams: TeamSnapshot[];
  count: number;
}

export interface MulliganVariant {
  key: string;
  mulliganIdsByTeam: number[][]; // per-party mulligan IDs; in pick order when hasMulliganOrder
  count: number;
}

export interface AggregatedComp {
  key: string;
  totalCount: number;
  ranks: number[];
  posVariants: PositionVariant[];
  mulVariants: MulliganVariant[];
  hasMulliganOrder: boolean;
}

export const isValid = (c: Character | null): c is Character => c !== null && c !== undefined && Boolean(c.id);

/**
 * Adds one record (report mode: every party; party mode: a single party) to the composition map,
 * counting its rank, placement variant and mulligan variant.
 */
export function processGroup(currentTeams: TeamSnapshot[], rank: number, compMap: Map<string, AggregatedComp>, excludeIncomplete: boolean, isReportMode: boolean) {
  const allMemberIds: number[] = [];
  const mulliganIdsByTeam: number[][] = [];
  let hasIndexData = false;
  const sortedCompIds: number[] = [];
  let hasIncomplete = false;

  const posKeyParts: string[] = [];

  for (const team of currentTeams) {
    let validCount = 0;
    const mIds: number[] = [];
    const teamMemberIds: number[] = [];

    for (const c of team.m) {
      if (c && c.id) {
        mIds.push(c.id);
        teamMemberIds.push(c.id);
        validCount++;
      } else {
        mIds.push(0);
      }
    }
    const sIds: number[] = [];
    for (const c of team.s) {
      if (c && c.id) {
        sIds.push(c.id);
        teamMemberIds.push(c.id);
        validCount++;
      } else {
        sIds.push(0);
      }
    }

    if (excludeIncomplete && validCount < 6) {
      if (isReportMode) {
        // report mode: Skip incomplete teams
        continue;
      } else {
        // team mode: Exclude incomplete teams
        hasIncomplete = true;
        break;
      }
    }

    // Add only verified teams
    for (const id of teamMemberIds) {
      allMemberIds.push(id);
      sortedCompIds.push(id);
    }
    const teamMulls = [...team.m, ...team.s].filter((c): c is Character => !!(c && teamMemberIds.includes(c.id) && (c.mulliganIndex !== undefined || c.isMulligan)));
    if (teamMulls.some((c) => c.mulliganIndex !== undefined)) {
      hasIndexData = true;
      teamMulls.sort((a, b) => (a.mulliganIndex ?? 999) - (b.mulliganIndex ?? 999));
    } else {
      teamMulls.sort((a, b) => a.id - b.id);
    }
    mulliganIdsByTeam.push(teamMulls.map((c) => c.id));
    posKeyParts.push(`${mIds.join(',')}|${sIds.join(',')}`);
  }

  if (hasIncomplete || allMemberIds.length === 0) return;

  sortedCompIds.sort((a, b) => a - b);
  const compKey = sortedCompIds.join(',');

  let group = compMap.get(compKey);
  if (!group) {
    group = {
      key: compKey,
      totalCount: 0,
      ranks: [],
      posVariants: [],
      mulVariants: [],
      hasMulliganOrder: false,
    };
    compMap.set(compKey, group);
  }
  group.totalCount++;
  group.ranks.push(rank);

  const posKey = posKeyParts.join('_');
  let posVar = group.posVariants.find((v) => v.key === posKey);
  if (!posVar) {
    const teamsForDisplay = excludeIncomplete ? currentTeams.filter((team) => [...team.m, ...team.s].filter(isValid).length >= 6) : currentTeams;
    posVar = { key: posKey, teams: teamsForDisplay, count: 0 };
    group.posVariants.push(posVar);
  }
  posVar.count++;

  if (hasIndexData) group.hasMulliganOrder = true;
  const mulKey = mulliganIdsByTeam.map((ids) => ids.join(',')).join('|');
  let mulVar = group.mulVariants.find((v) => v.key === mulKey);
  if (!mulVar) {
    mulVar = { key: mulKey, mulliganIdsByTeam, count: 0 };
    group.mulVariants.push(mulVar);
  }
  mulVar.count++;
}

/** Orders a composition's placement and mulligan variants by count, most common first (the first is the displayed layout). */
export function sortVariants(comp: AggregatedComp): AggregatedComp {
  comp.posVariants.sort((a, b) => b.count - a.count);
  comp.mulVariants.sort((a, b) => b.count - a.count);
  return comp;
}
