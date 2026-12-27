import type { RaidInfo } from '~/types/data';
import { column, type ColumnTable } from '~/utils/columnTable';
import { difficultyInfo, type DifficultyName } from '~/utils/difficultyPolicy';
import { toLocations } from '~/utils/raidLocation';
import { terrainKeyOf, type Terrain } from '~/components/raid/teran';

const SUMMARY_WINDOW_MONTHS = 6;
const TOP_RANK = 1000;
// 6 is a weapon with no recorded weapon star. Codes 7–10 are weapon stars 1–4.
export const UE_UNRATED = 6;
const UE_TWO_STARS = 8;
const MIN_HIGHLIGHT_SAMPLE = 100;
const jpDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });
type GradeRate = { grade: number; rate: number; count: number };

interface BoardUsage {
  raid: RaidInfo;
  uses: number;
  topUses: number;
  difficultyUses: number[];
}

type HighlightStatKey = DifficultyName | 'top' | 'platinum';

export type UsageHighlight = {
  raid: RaidInfo;
  rate: number;
  platinum: number;
  top: number;
  difficulties: { name: DifficultyName; rate: number }[];
  featuredKeys: HighlightStatKey[];
  terrainSuffix?: string;
} & ({ kind: 'platinum' | 'top' } | { kind: 'difficulty'; difficulty: DifficultyName });

type HighlightStat = { keys: HighlightStatKey[]; rate: number; sample: number; cutoff: number };

export function usageHighlightStats(highlight: UsageHighlight): HighlightStat[] {
  const { Cnt: counts } = highlight.raid;
  const topSample = Math.min(TOP_RANK, counts.All);
  let cutoff = 0;
  // Difficulty rates use their own sample; the cutoff also includes every higher difficulty.
  const rows: HighlightStat[] = highlight.difficulties.map(({ name, rate }) => {
    const sample = counts[name] ?? 0;
    cutoff += sample;
    return { keys: [name], rate, sample, cutoff };
  });
  rows.push({ keys: ['top'], rate: highlight.top, sample: topSample, cutoff: topSample }, { keys: ['platinum'], rate: highlight.platinum, sample: counts.All, cutoff: counts.All });
  const grouped = new Map<string, HighlightStat>();
  for (const row of rows) {
    const key = `${row.rate}/${row.sample}/${row.cutoff}`;
    const match = grouped.get(key);
    if (match) match.keys.push(...row.keys);
    else grouped.set(key, row);
  }
  return [...grouped.values()].sort((a, b) => a.cutoff - b.cutoff);
}

export interface UsageSummary {
  equivalentUses: number;
  /** Boards in the summary window, the ceiling of equivalentUses */
  boardCount: number;
  fieldingRank?: number;
  highlights: UsageHighlight[];
  platinumBossCount: number;
  assistRate: number;
  recruitAdvice: 'recommend' | 'recruit' | 'borrow' | null;
  trainingAdvice?: 'low' | 'moderate' | 'high';
  grades: GradeRate[];
  gradeDistribution: GradeRate[];
  assistGradeDistribution: GradeRate[];
  showWeaponEffect: boolean;
  recentRelease: boolean;
  awaitingData: boolean;
}

interface BuildUsageSummaryInput {
  tables: ColumnTable[];
  raidInfo: RaidInfo[];
  releaseDate?: string;
  now?: Date;
}

export function monthsBefore(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month - months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 - months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function recentUsageBoards(raidInfo: RaidInfo[]) {
  const latest = raidInfo.reduce((latest, { Date: date }) => (date && date.slice(0, 10) > latest ? date.slice(0, 10) : latest), '');
  const boards = new Map<number, RaidInfo>();
  if (latest) {
    const from = monthsBefore(latest, SUMMARY_WINDOW_MONTHS);
    raidInfo.forEach((raid, index) => {
      if (raid.Date && raid.Date.slice(0, 10) >= from && raid.Cnt.All > 0) boards.set(index, raid);
    });
  }
  return { latest, boards };
}

/** Whether the student was released after the latest recorded board, so no fielding can exist yet. */
export function isAwaitingUsageData(latest: string, releaseDate?: string): boolean {
  const released = releaseDate?.slice(0, 10);
  return !!released && released > latest;
}

function highlightFor({ raid, uses, topUses, difficultyUses }: BoardUsage): UsageHighlight | null {
  const platinum = uses / raid.Cnt.All;
  const topSample = Math.min(TOP_RANK, raid.Cnt.All);
  const top = topUses / topSample;
  const topStandsOut = topSample >= MIN_HIGHLIGHT_SAMPLE && top >= 0.65 && top - platinum >= 0.2;

  const difficulties = difficultyInfo.flatMap(({ name }, index) => {
    const clears = raid.Cnt[name] ?? 0;
    return clears > 0 ? [{ name, clears, rate: (difficultyUses[index] ?? 0) / clears }] : [];
  });
  // Keep the priority of the inline highlight and record every qualifying tooltip label.
  const featuredKeys: HighlightStatKey[] = [];
  if (platinum >= 0.6 || (platinum >= 0.4 && !topStandsOut)) featuredKeys.push('platinum');
  const [hardest, next] = difficulties;
  if (next && hardest.clears >= MIN_HIGHLIGHT_SAMPLE && hardest.rate >= 0.35 && hardest.rate - next.rate >= 0.2) {
    featuredKeys.push(hardest.name);
  }
  if (topStandsOut) featuredKeys.push('top');

  const [primary] = featuredKeys;
  if (!primary) return null;
  const stats = { raid, platinum, top, difficulties, featuredKeys };
  if (primary === 'platinum') return { ...stats, kind: primary, rate: platinum };
  if (primary === 'top') return { ...stats, kind: primary, rate: top };
  return { ...stats, kind: 'difficulty', difficulty: primary, rate: hardest.rate };
}

/** Terrains of a raid's locations, for the terrain badges. */
export function raidTerrains(raid: Pick<RaidInfo, 'Location'>): Terrain[] {
  return usageRaidLocations(raid).flatMap((location) => terrainKeyOf(location) ?? []);
}

export function usageRaidLocations(raid: Pick<RaidInfo, 'Location'>): string[] {
  return [
    ...new Set(
      toLocations(raid.Location).flatMap((location) =>
        location
          .split(/\s*[/,·]\s*/)
          .map((name) => name.trim())
          .filter(Boolean),
      ),
    ),
  ];
}

function selectHighlights(candidates: UsageHighlight[], raidInfo: RaidInfo[]): UsageHighlight[] {
  const distinct = new Map<string, UsageHighlight>();
  for (const highlight of candidates.sort((a, b) => b.rate - a.rate || b.raid.Date.localeCompare(a.raid.Date))) {
    const { raid } = highlight;
    const key = JSON.stringify([raid.Id.startsWith('E'), raid.Boss, raid.Location, raid.Type]);
    if (!distinct.has(key)) distinct.set(key, highlight);
  }

  const selected = [...distinct.values()];
  if (!selected.length) return [];

  const locationsByBoss = new Map<string, Set<string>>();
  for (const raid of raidInfo) {
    const locations = usageRaidLocations(raid);
    if (!locations.length) continue;
    const signature = locations.sort().join('/');
    const variants = locationsByBoss.get(raid.Boss);
    if (variants) variants.add(signature);
    else locationsByBoss.set(raid.Boss, new Set([signature]));
  }
  return selected.map((highlight) => {
    const { raid } = highlight;
    if ((locationsByBoss.get(raid.Boss)?.size ?? 0) < 2) return highlight;
    const terrainSuffix = usageRaidLocations(raid).join('/');
    return { ...highlight, terrainSuffix };
  });
}

function gradeRates(counts: Map<number, number>): GradeRate[] {
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  return [...counts].map(([grade, count]) => ({ grade, rate: count / total, count })).sort((a, b) => b.rate - a.rate || b.grade - a.grade);
}

/** Count fieldings rather than unique clears, so own and borrowed copies can both contribute. */
export function buildUsageSummary({ tables, raidInfo, releaseDate, now = new Date() }: BuildUsageSummaryInput): UsageSummary | null {
  const { latest: to, boards: recentBoards } = recentUsageBoards(raidInfo);
  if (!to) return null;
  const released = releaseDate?.slice(0, 10);
  const today = jpDate.format(now);
  const releaseTime = releaseDate ? Date.parse(`${released}T${releaseDate.slice(11) || '00:00'}+09:00`) : Infinity;
  const boards = new Map<number, BoardUsage>();
  for (const [index, raid] of recentBoards) boards.set(index, { raid, uses: 0, topUses: 0, difficultyUses: [] });

  const ownGrades = new Map<number, number>();
  const assistGrades = new Map<number, number>();
  let uses = 0;
  let assists = 0;
  for (const table of tables) {
    const indices = column(table, 'x');
    const ranks = column(table, 'y');
    const grades = column(table, 'z');
    const difficulties = column(table, 'd');
    for (let i = 0; i < table.rows; i++) {
      const board = boards.get(indices[i]);
      if (!board) continue;
      uses++;
      board.uses++;
      const rank = ranks[i];
      if (rank >= 1 && rank <= TOP_RANK) board.topUses++;
      const difficulty = difficulties[i];
      board.difficultyUses[difficulty] = (board.difficultyUses[difficulty] ?? 0) + 1;

      const isAssist = grades[i] < 0;
      if (isAssist) assists++;
      const grade = Math.abs(grades[i]);
      const counts = isAssist ? assistGrades : ownGrades;
      if (grade >= 1 && grade <= 10) counts.set(grade, (counts.get(grade) ?? 0) + 1);
    }
  }

  let equivalentUses = 0;
  const candidates: UsageHighlight[] = [];
  for (const board of boards.values()) {
    equivalentUses += board.uses / board.raid.Cnt.All;
    const highlight = highlightFor(board);
    if (highlight) candidates.push(highlight);
  }

  const highlights = selectHighlights(candidates, raidInfo);
  const bossCount = new Set(candidates.map(({ raid }) => raid.Boss)).size;
  const platinumBossCount = new Set(candidates.filter(({ kind, raid }) => kind === 'platinum' && raid.Id.startsWith('R')).map(({ raid }) => raid.Boss)).size;
  const assistRate = uses ? assists / uses : 0;
  const recruitAdvice = !highlights.length ? null : assistRate <= 0.15 && bossCount >= 2 ? 'recommend' : assistRate <= 0.35 ? 'recruit' : assistRate >= 0.5 && bossCount === 1 ? 'borrow' : null;
  const grades = gradeRates(ownGrades);
  const [first, second] = grades;
  let trainingAdvice: UsageSummary['trainingAdvice'];
  if (first && (recruitAdvice === 'recommend' || recruitAdvice === 'recruit')) {
    if (first.grade > UE_TWO_STARS) trainingAdvice = 'high';
    else trainingAdvice = first.grade === UE_TWO_STARS ? 'moderate' : 'low';
  }
  const weaponRate = grades.reduce((sum, { grade, rate }) => sum + (grade >= UE_TWO_STARS ? rate : 0), 0);

  return {
    equivalentUses,
    boardCount: boards.size,
    highlights,
    platinumBossCount,
    assistRate,
    recruitAdvice,
    trainingAdvice,
    grades: first ? (second && first.rate - second.rate <= 0.05 ? [first, second] : [first]) : [],
    gradeDistribution: grades,
    assistGradeDistribution: gradeRates(assistGrades),
    showWeaponEffect: weaponRate >= 0.35,
    recentRelease: !!released && releaseTime <= now.getTime() && released >= monthsBefore(today, 1),
    awaitingData: isAwaitingUsageData(to, releaseDate),
  };
}
