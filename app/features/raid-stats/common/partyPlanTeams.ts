import type { RaidHistoryStudent, RaidHistoryTeam } from '~/types/raidHistory';
import type { Character } from '~/types/raidReport';
import type { VideoStudent } from './video/types';
import { parseGrade } from './video/videoGrade';

const STRIKER_COUNT = 4;
const SPECIAL_COUNT = 2;

const fill = (students: (RaidHistoryStudent | null)[], length: number) => Array.from({ length }, (_, index) => students[index] ?? null);

function fromCharacter(character: Character): RaidHistoryStudent {
  const hasOrder = character.mulliganIndex !== undefined && character.mulliganIndex >= 0;
  return {
    id: character.id,
    star: character.star,
    hasWeapon: character.hasWeapon || undefined,
    weaponStar: character.hasWeapon ? character.weaponStar : undefined,
    isAssist: character.isAssist || undefined,
    // The order already says the student is in the first hand
    isMulligan: (!hasOrder && character.isMulligan) || undefined,
    mulliganIndex: hasOrder ? character.mulliganIndex : undefined,
    level: character.level,
  };
}

/** Ranking teams as plan teams. */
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

/** The saved number, or undefined for a misread one: the synced plans refuse grades the game does not have. */
const gradeWithin = (value: number, min: number, max: number) => (Number.isInteger(value) && value >= min && value <= max ? value : undefined);

function fromVideoStudent(student: VideoStudent): RaidHistoryStudent | null {
  // The data has a null id for a student that was not recognized
  if (!(student.id > 0)) return null;
  const { num, isUE } = parseGrade(student.grade);
  if (isUE) return { id: student.id, star: 5, hasWeapon: true, weaponStar: gradeWithin(num, 0, 4) };
  return { id: student.id, star: gradeWithin(num, 1, 5) };
}

/** Recognized video parties as plan teams: the first four students are strikers, the rest specials. */
export function teamsFromVideoParties(parties: VideoStudent[][], armorType?: string, score?: number): RaidHistoryTeam[] {
  return parties.map((party, index) => {
    const students = party.map(fromVideoStudent);
    return { armorType, score: index === 0 ? score : undefined, m: fill(students.slice(0, STRIKER_COUNT), STRIKER_COUNT), s: fill(students.slice(STRIKER_COUNT), SPECIAL_COUNT) };
  });
}
