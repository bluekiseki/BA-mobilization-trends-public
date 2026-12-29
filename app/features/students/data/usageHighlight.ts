import type { RaidInfo } from '~/types/data';
import type { ColumnTable } from '~/utils/columnTable';
import { getCombatStyleGroupRosterIds, getCombatStyleRepresentativeId } from '~/utils/combatStyle';
import { DEFAULT_LOCALE } from '~/utils/i18n/config';
import { buildUsageSummary, isAwaitingUsageData, recentUsageBoards, type UsageSummary } from '~/utils/students/usageSummary';
import { loadEventRewards, loadRecruitHistory } from './recruitHistory';

export interface UsageHighlightSources {
  raidInfo: RaidInfo[];
  loadTable: (studentId: number) => Promise<ColumnTable>;
  /** Optional: the highlight is shown without the rank when this fails. */
  loadRanks: () => Promise<Map<number, number>>;
}

function jpReleaseDate(studentId: number): string | undefined {
  // The locale only picks the event names, which are not used here
  return [...loadRecruitHistory(studentId).jp, ...loadEventRewards(studentId, DEFAULT_LOCALE).jp]
    .filter((entry) => !entry.prediction)
    .map((entry) => entry.startTime)
    .sort()[0];
}

/**
 * The JP statistics highlight of a student. scripts/fetch-student-bundle.mjs runs it before the build, and the Worker for
 * a student left out there. Rejects when the student's statistics cannot be read.
 */
export async function buildUsageHighlight({ raidInfo, loadTable, loadRanks }: UsageHighlightSources, studentId: number): Promise<UsageSummary | null> {
  const releaseDate = jpReleaseDate(studentId);
  const now = new Date();
  const { latest } = recentUsageBoards(raidInfo);
  if (!latest) return null;
  // Released after the latest board: there is nothing to read yet
  if (isAwaitingUsageData(latest, releaseDate)) return buildUsageSummary({ tables: [], raidInfo, releaseDate, now });

  const [tables, ranks] = await Promise.all([Promise.all(getCombatStyleGroupRosterIds(studentId).map(loadTable)), loadRanks().catch(() => undefined)]);
  const summary = buildUsageSummary({ tables, raidInfo, releaseDate, now });
  if (summary && summary.equivalentUses > 0) summary.fieldingRank = ranks?.get(getCombatStyleRepresentativeId(studentId));
  return summary;
}
