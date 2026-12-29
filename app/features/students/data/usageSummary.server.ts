import { studentTablePath, usageRaidInfoPath, usageRaidKey } from '~/utils/studentUsageAssets';
import type { GameServer, RaidInfo } from '~/types/data';
import { parseTable, type ColumnTable } from '~/utils/columnTable';
import { gameDataFor, type Locale } from '~/utils/i18n/config';
import { rankRecentFieldings } from '../logic/usageRanking';
import { recentUsageBoards, type UsageSummary } from '~/utils/students/usageSummary';
import { fetchStudentAsset, fetchStudentJson } from './student.server';
import { buildUsageHighlight } from './usageHighlight';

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

// Prepared before the build by scripts/fetch-student-bundle.mjs, by game language; as new as the last deployment.
const bundledHighlights = import.meta.glob<Record<string, UsageSummary>>('/app/data/studentBundle/usage/*.json', { import: 'default' });

async function loadBundledUsageHighlight(locale: Locale, studentId: number): Promise<UsageSummary | null> {
  if (import.meta.env.DEV) return null;
  const byLanguage = await bundledHighlights[`/app/data/studentBundle/usage/${studentId}.json`]?.();
  return byLanguage?.[gameDataFor(locale).stats] ?? null;
}

/** The JP statistics highlight; null when it is unavailable. */
export async function loadUsageHighlight(request: Request, locale: Locale, studentId: number): Promise<UsageSummary | null> {
  const bundled = await loadBundledUsageHighlight(locale, studentId);
  if (bundled) return bundled;
  try {
    const raidInfo = (await fetchStudentJson(request, usageRaidInfoPath('jp', locale), true)) as RaidInfo[];
    return await buildUsageHighlight({ raidInfo, loadTable: (id) => loadStudentTable(request, 'jp', id), loadRanks: () => loadFieldingRanks(request, raidInfo) }, studentId);
  } catch {
    // The public profile remains available if the statistics assets fail to load.
    return null;
  }
}

/**
 * The highlight a student page is rendered with: only one prepared before the build, so that the page never waits for the
 * statistics. Null for a student left out there. Development has no build, so it is computed for the request.
 */
export function loadPageUsageHighlight(request: Request, locale: Locale, studentId: number): Promise<UsageSummary | null> {
  return import.meta.env.DEV ? loadUsageHighlight(request, locale, studentId) : loadBundledUsageHighlight(locale, studentId);
}
