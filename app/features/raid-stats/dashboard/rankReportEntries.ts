import type { ReportEntry, ReportEntryRank } from '~/types/raidReport';

/**
 * Sorts collected records best first and gives each its rank for the viewed boss.
 * Records are sparse (only parties that were collected), so the array index is not the rank:
 * `b` is the rank within this boss type and `r` the overall rank. Older files have neither, so grand assault falls back to the position.
 */
export function rankReportEntries(entries: ReportEntry[], isGrandAssault: boolean): ReportEntryRank[] {
  return [...entries].sort((a, b) => b.s - a.s).map((entry, i) => ({ ...entry, typeRanking: entry.b ?? (isGrandAssault ? i + 1 : entry.r) }));
}
