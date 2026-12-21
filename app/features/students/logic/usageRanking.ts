import type { RaidInfo } from '~/types/data';
import { getCombatStyleRepresentativeId } from '~/utils/combatStyle';

/** The aggregate keys count all own and borrowed fieldings for a student on a board. */
export function rankRecentFieldings(playRates: Record<string, number>, boards: ReadonlyMap<number, RaidInfo>): Map<number, number> {
  const counts = new Map<number, Map<number, number>>();
  for (const key in playRates) {
    const firstSeparator = key.indexOf('|');
    const board = Number(key.slice(0, firstSeparator));
    if (!boards.has(board)) continue;
    const studentId = getCombatStyleRepresentativeId(Number(key.slice(firstSeparator + 1, key.indexOf('|', firstSeparator + 1))));
    const studentCounts = counts.get(studentId) ?? new Map<number, number>();
    studentCounts.set(board, (studentCounts.get(board) ?? 0) + playRates[key]);
    counts.set(studentId, studentCounts);
  }

  const totals = [...counts].map(([studentId, studentCounts]) => {
    let total = 0;
    for (const [index, raid] of boards) total += (studentCounts.get(index) ?? 0) / raid.Cnt.All;
    // Normalize floating-point noise so equal totals share a rank.
    return { studentId, total: Math.round(total * 1e12) };
  });
  totals.sort((a, b) => b.total - a.total);
  const ranks = new Map<number, number>();
  let rank = 0;
  totals.forEach(({ studentId, total }, index) => {
    if (index === 0 || total !== totals[index - 1].total) rank = index + 1;
    if (total > 0) ranks.set(studentId, rank);
  });
  return ranks;
}
