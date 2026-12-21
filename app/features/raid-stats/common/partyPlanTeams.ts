import type { RaidHistoryStudent, RaidHistoryTeam } from '~/types/raidHistory';
import type { Character } from '~/types/raidReport';
import type { VideoStudent } from './video/types';
import { parseGrade } from './video/videoGrade';

const STRIKER_COUNT = 4;
const SPECIAL_COUNT = 2;

const fill = (students: (RaidHistoryStudent | null)[], length: number) => Array.from({ length }, (_, index) => students[index] ?? null);

function fromCharacter(character: Character): RaidHistoryStudent {
  return {
    id: character.id,
    star: character.star,
    hasWeapon: character.hasWeapon || undefined,
    weaponStar: character.hasWeapon ? character.weaponStar : undefined,
    isAssist: character.isAssist || undefined,
    level: character.level,
  };
}

/** Ranking teams as plan teams; mulligan marks are dropped because a plan has no clear order yet. */
export function teamsFromReport(teams: { m: (Character | null)[]; s: (Character | null)[] }[], armorType?: string, score?: number): RaidHistoryTeam[] {
  return teams.map((team, index) => ({
    armorType,
    // A grand assault score belongs to its armor type, which the first team stands for
    score: index === 0 ? score : undefined,
    m: fill(
      team.m.map((c) => (c ? fromCharacter(c) : null)),
      STRIKER_COUNT,
    ),
    s: fill(
      team.s.map((c) => (c ? fromCharacter(c) : null)),
      SPECIAL_COUNT,
    ),
  }));
}

function fromVideoStudent(student: VideoStudent): RaidHistoryStudent {
  const { num, isUE } = parseGrade(student.grade);
  if (isUE) return { id: student.id, star: 5, hasWeapon: true, weaponStar: num };
  return { id: student.id, star: num > 0 ? num : undefined };
}

/** Recognized video parties as plan teams: the first four students are strikers, the rest specials. */
export function teamsFromVideoParties(parties: VideoStudent[][], armorType?: string, score?: number): RaidHistoryTeam[] {
  return parties.map((party, index) => {
    const students = party.map(fromVideoStudent);
    return { armorType, score: index === 0 ? score : undefined, m: fill(students.slice(0, STRIKER_COUNT), STRIKER_COUNT), s: fill(students.slice(STRIKER_COUNT), SPECIAL_COUNT) };
  });
}
