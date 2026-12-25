import { createStudentFilter, matchesStudentFilter, type PartyMember, type StudentFilterState } from '../../dashboard/studentFilter';
import { getVideoStudentStar } from './videoGrade';
import { getCombatStyleRepresentativeId } from '~/utils/combatStyle';
import type { VideoEntry } from './types';

export interface VideoFilterState {
  difficulty: string;
  tlOnly: boolean;
  targetTypeOnly: boolean;
  partyInfoOnly: boolean;
  /** Only videos the user can field with their recruited or planned students plus a single assist for the whole lineup. */
  recruitedOnly: boolean;
  scoreMin: number | null;
  scoreMax: number | null;
  students: StudentFilterState;
}

export type VideoSort = 'score_desc' | 'score_asc' | 'upload_asc' | 'upload_desc';
const raidTypeToVideoType: Record<string, string> = {
  LightArmor: 'Explosion',
  HeavyArmor: 'Pierce',
  Unarmed: 'Mystic',
  ElasticArmor: 'Sonic',
  CompositeArmor: 'Chemical',
};

export function createVideoFilters(): VideoFilterState {
  return { difficulty: 'All', tlOnly: false, targetTypeOnly: false, partyInfoOnly: false, recruitedOnly: false, scoreMin: null, scoreMax: null, students: createStudentFilter() };
}

export function getVideoPartyIds(video: VideoEntry): number[][] {
  return video.parties.map((party) => party.map((student) => student.id).filter((id) => Number.isInteger(id) && id > 0));
}

/** Recognised students per party with their star value (UNKNOWN_STAR when the grade is missing). */
export function getVideoPartyMembers(video: VideoEntry): PartyMember[][] {
  return video.parties.map((party) => party.filter((student) => Number.isInteger(student.id) && student.id > 0).map((student) => ({ id: student.id, star: getVideoStudentStar(student.grade) })));
}

export function hasVideoPartyInfo(video: VideoEntry): boolean {
  return getVideoPartyIds(video).some((party) => party.length > 0);
}

/** myStudentIds: representative ids (see getCombatStyleRepresentativeId) of students the user has recruited or plans to recruit; null disables the recruited-only filter. */
export function matchesVideoFilters(video: VideoEntry, filters: VideoFilterState, activeTab: string, myStudentIds: ReadonlySet<number> | null = null): boolean {
  if (filters.difficulty !== 'All' && video.difficulty !== filters.difficulty) return false;
  if (filters.tlOnly && !video.has_tl) return false;
  if (filters.targetTypeOnly && !video.is_target_type) return false;
  if (activeTab !== 'All') {
    const videoType = raidTypeToVideoType[activeTab];
    if (!videoType || !video.boss_types.includes(videoType)) return false;
  }
  const parties = getVideoPartyMembers(video);
  if (filters.partyInfoOnly && !parties.some((party) => party.length > 0)) return false;
  if (filters.recruitedOnly && myStudentIds) {
    // Videos without party info pass; the party-info toggle hides those.
    // The whole lineup may borrow one assist: every slot filled by a student the user lacks, and every repeat of a
    // student the user has (each student is fielded once per lineup), needs that assist.
    // Plans keep one id per combat-style pair, while videos may show the other form.
    const seen = new Set<number>();
    let assistsNeeded = 0;
    for (const member of parties.flat()) {
      const id = getCombatStyleRepresentativeId(member.id);
      if (!myStudentIds.has(id) || seen.has(id)) assistsNeeded += 1;
      seen.add(id);
    }
    if (assistsNeeded > 1) return false;
  }
  return matchesStudentFilter(parties, filters.students);
}

export function matchesVideoScore(video: VideoEntry, filters: Pick<VideoFilterState, 'scoreMin' | 'scoreMax'>): boolean {
  if (filters.scoreMin === null && filters.scoreMax === null) return true;
  if (typeof video.score !== 'number') return false;
  return (filters.scoreMin === null || video.score >= filters.scoreMin) && (filters.scoreMax === null || video.score <= filters.scoreMax);
}

export function getActiveVideoFilterCount(filters: VideoFilterState): number {
  return [
    filters.difficulty !== 'All',
    filters.tlOnly,
    filters.targetTypeOnly,
    filters.partyInfoOnly,
    filters.recruitedOnly,
    filters.scoreMin !== null || filters.scoreMax !== null,
    filters.students.exclude.length > 0,
    filters.students.include.length > 0,
  ].filter(Boolean).length;
}
