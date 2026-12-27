import { studentTablePath, usageRaidInfoPath, usageRaidKey } from '~/utils/studentUsageAssets';
import type { GameServer, RaidInfo } from '~/types/data';
import { parseTable, type ColumnTable } from '~/utils/columnTable';
import { getCombatStyleGroupRosterIds, getCombatStyleRepresentativeId } from '~/utils/combatStyle';
import type { Locale } from '~/utils/i18n/config';
import { rankRecentFieldings } from '../logic/usageRanking';
import { buildUsageSummary, isAwaitingUsageData, recentUsageBoards, type UsageSummary } from '~/utils/students/usageSummary';
import { fetchStudentAsset, fetchStudentJson } from './student.server';

const TABLE_CACHE_TTL = 300_000;
// Bounded so an isolate that serves many students does not keep every table in memory
const TABLE_CACHE_LIMIT = 64;
// Only parsed tables are cached, never a pending read: a Worker request must not wait on I/O another request started.
const tableCache = new Map<string, { expires: number; value: ColumnTable }>();

async function loadStudentTable(request: Request, server: GameServer, studentId: number): Promise<ColumnTable> {
  const path = studentTablePath(server, studentId);
  const key = `${new URL(request.url).origin}:${path}`;
  const cached = tableCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  const response = await fetchStudentAsset(request, path, true);
  const value = parseTable(await response.arrayBuffer());
  tableCache.delete(key);
  tableCache.set(key, { expires: Date.now() + TABLE_CACHE_TTL, value });
  // Map keeps insertion order, so the first key is the oldest entry
  while (tableCache.size > TABLE_CACHE_LIMIT) {
    const oldest = tableCache.keys().next().value;
    if (oldest === undefined) break;
    tableCache.delete(oldest);
  }
  return value;
}

let rankingCache: { key: string; expires: number; ranks: Map<number, number> } | undefined;

async function loadFieldingRanks(request: Request, raidInfo: RaidInfo[]) {
  const { boards } = recentUsageBoards(raidInfo);
  const signature = [...boards].map(([index, raid]) => `${index}:${usageRaidKey(raid)}:${raid.Cnt.All}:${raid.Date}`).join('|');
  const key = `${new URL(request.url).origin}:${signature}`;
  if (rankingCache?.key === key && rankingCache.expires > Date.now()) return rankingCache.ranks;
  const response = await fetchStudentAsset(request, '/w/v2/jp/play_rate_rank.bin', true);
  const ranks = rankRecentFieldings(await response.json<Record<string, number>>(), boards);
  rankingCache = { key, expires: Date.now() + 300_000, ranks };
  return ranks;
}

export async function loadJpUsageSummary(request: Request, locale: Locale, studentId: number, releaseDate?: string): Promise<UsageSummary | null> {
  try {
    const raidInfo = (await fetchStudentJson(request, usageRaidInfoPath('jp', locale), true)) as RaidInfo[];
    const now = new Date();
    const { latest } = recentUsageBoards(raidInfo);
    if (!latest) return null;
    // Released after the latest board: there is nothing to read yet
    if (isAwaitingUsageData(latest, releaseDate)) return buildUsageSummary({ tables: [], raidInfo, releaseDate, now });

    const tables = Promise.all(getCombatStyleGroupRosterIds(studentId).map((id) => loadStudentTable(request, 'jp', id)));
    const [studentTables, ranks] = await Promise.all([tables, loadFieldingRanks(request, raidInfo).catch(() => undefined)]);
    const summary = buildUsageSummary({ tables: studentTables, raidInfo, releaseDate, now });
    if (summary && summary.equivalentUses > 0) summary.fieldingRank = ranks?.get(getCombatStyleRepresentativeId(studentId));
    return summary;
  } catch {
    // The public profile remains available if the statistics assets fail to load.
    return null;
  }
}
