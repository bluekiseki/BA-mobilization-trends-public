import type { RaidHistoryEntry, RaidHistoryServer, RaidHistoryStudent, RaidHistoryTeam, RaidType } from '~/types/raidHistory';
import type { RaidOption } from '~/components/raidPlan/RaidHistoryTable';

export type SquadType = 'Main' | 'Support';
export type SquadSlot = { teamIndex: number; role: SquadType; index: number };

export function getOtherStudentIds(team: RaidHistoryTeam, slot: SquadSlot): Set<number> {
  const activeIndex = slot.role === 'Main' ? slot.index : team.m.length + slot.index;
  return new Set([...team.m, ...team.s].flatMap((student, index) => (student && index !== activeIndex ? [student.id] : [])));
}

export function normalizeSlots(slots: (RaidHistoryStudent | null)[], length: number) {
  return Array.from({ length }, (_, index) => slots[index] ?? null);
}

/** Writes parties to the clipboard in the format the teams editor pastes (`raidPartyClipboardSchema`). */
export async function copyPartiesToClipboard(teams: RaidHistoryTeam[]): Promise<void> {
  const parties = teams.map(({ m, s }) => ({ m, s }));
  await navigator.clipboard.writeText(JSON.stringify(parties.length === 1 ? { type: 'ba-raid-party', ...parties[0] } : { type: 'ba-raid-parties', teams: parties }));
}

export function hasStudents(team: RaidHistoryTeam): boolean {
  return [...team.m, ...team.s].some((student) => student !== null);
}

export function createEmptyTeam(strikerCount: number, specialCount: number, extras: Partial<RaidHistoryTeam> = {}): RaidHistoryTeam {
  return {
    m: Array.from({ length: strikerCount }, () => null),
    s: Array.from({ length: specialCount }, () => null),
    ...extras,
  };
}

export function getClosestStudentBuild(entries: RaidHistoryEntry[], server: RaidHistoryServer, date: string, studentId: number): RaidHistoryStudent | null {
  let best: RaidHistoryStudent | null = null;
  let bestDistance = Number.MAX_SAFE_INTEGER;
  for (const entry of entries) {
    if (entry.server !== server) continue;
    for (const slot of [...(entry.teams?.flatMap((team) => [...team.m, ...team.s]) ?? []), ...(entry.m ?? []), ...(entry.s ?? [])]) {
      if (!slot || slot.id !== studentId || slot.isAssist) continue;
      const distance = Math.abs(new Date(entry.date).getTime() - new Date(date).getTime());
      if (distance < bestDistance) {
        best = slot;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** Raid kind from a raid id as written in history entries (`R12`, `E5`, `JFD3`, `F2`). */
export function getRaidTypeFromId(raidId: string): RaidType {
  if (raidId.startsWith('JFD')) return 'jfd';
  if (raidId.startsWith('E')) return 'eraid';
  if (raidId.startsWith('F')) return 'multifloor';
  return 'raid';
}

export function getTeamShape(type: RaidType | undefined): { strikerCount: number; specialCount: number; teamCount: number } {
  if (type === 'multifloor') return { strikerCount: 6, specialCount: 4, teamCount: 1 };
  if (type === 'eraid') return { strikerCount: 4, specialCount: 2, teamCount: 3 };
  if (type === 'jfd') return { strikerCount: 4, specialCount: 2, teamCount: 3 };
  return { strikerCount: 4, specialCount: 2, teamCount: 1 };
}

export function getDefaultArmorTypes(raid: RaidOption | undefined) {
  return raid?.armorTypes?.length
    ? raid.armorTypes
    : [
        { value: 'LightArmor', label: 'LightArmor' },
        { value: 'HeavyArmor', label: 'HeavyArmor' },
        { value: 'Unarmed', label: 'Unarmed' },
      ];
}

export function buildInitialTeams(entry: RaidHistoryEntry | undefined, type: RaidType | undefined, raid: RaidOption | undefined): RaidHistoryTeam[] {
  const shape = getTeamShape(type);
  if (entry?.teams?.length) {
    return entry.teams.map((team, index) => ({
      ...createEmptyTeam(shape.strikerCount, shape.specialCount),
      ...team,
      armorType: team.armorType ?? (type === 'eraid' ? getDefaultArmorTypes(raid)[index]?.value : undefined),
      m: normalizeSlots(team.m, shape.strikerCount),
      s: normalizeSlots(team.s, shape.specialCount),
    }));
  }
  if (type === 'eraid') {
    return getDefaultArmorTypes(raid).map((armorType) => createEmptyTeam(shape.strikerCount, shape.specialCount, { armorType: armorType.value }));
  }
  return Array.from({ length: shape.teamCount }, () =>
    createEmptyTeam(shape.strikerCount, shape.specialCount, {
      difficulty: type === 'jfd' ? '4' : undefined,
    }),
  );
}
