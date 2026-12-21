/** Star value used for a video student whose grade is missing or unreadable. */
export const UNKNOWN_STAR = 0;

// Parse a video "grade" string ("3★", "ue2", "UE2", "") into a numeric level + UE flag.
export function parseGrade(grade: string | null | undefined): { num: number; isUE: boolean } {
  if (!grade) return { num: 0, isUE: false };
  const value = grade.toLowerCase();
  if (value.startsWith('ue')) return { num: Number(value.slice(2)), isUE: true };
  const m = value.match(/^(\d+)/);
  return { num: m ? Number(m[1]) : Number(value), isUE: false };
}

/** Star value on the raid-report scale: 1-5 plain, 6 UE without a weapon level, 7-10 for UE1-UE4. Unreadable grades are UNKNOWN_STAR. */
export function getVideoStudentStar(grade: string | null | undefined): number {
  const { num, isUE } = parseGrade(grade);
  const star = isUE ? 6 + num : num;
  return Number.isFinite(star) && star > 0 ? star : UNKNOWN_STAR;
}
