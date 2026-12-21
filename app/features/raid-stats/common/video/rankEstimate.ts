import { TIER_ORDER } from '~/data/raidInfo';
import type { Character, ReportEntryRank } from '~/types/raidReport';
import type { VideoEntry } from './types';
import { getVideoPartyIds } from './videoFilters';

export interface RankEstimate {
  /** 1-based rank the score would take: users with a strictly higher score + 1. */
  rank: number;
  /** Last rank shared by the same score; equals `rank` when nobody has exactly that score. */
  rankTo: number;
  total: number;
}

/** Places a score in a season's score column (sorted in descending order). */
export function estimateRank(scores: Int32Array, score: number): RankEstimate | null {
  if (scores.length === 0) return null;
  // Count of entries strictly greater than the score.
  let lo = 0;
  let hi = scores.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (scores[mid] > score) lo = mid + 1;
    else hi = mid;
  }
  // Count of entries greater than or equal to the score.
  let hiTie = lo;
  let end = scores.length;
  while (hiTie < end) {
    const mid = (hiTie + end) >>> 1;
    if (scores[mid] >= score) hiTie = mid + 1;
    else end = mid;
  }
  return { rank: lo + 1, rankTo: Math.max(lo + 1, hiTie), total: scores.length };
}

/** Tier for a rank from the season's tier counter ('4' = Platinum ... '1' = Bronze). */
export function tierOfRank(tierCounter: Record<string, number>, rank: number): string | null {
  let cumulative = 0;
  for (const [index, tier] of TIER_ORDER.entries()) {
    cumulative += tierCounter[String(TIER_ORDER.length - index)] ?? 0;
    if (rank <= cumulative) return tier;
  }
  return null;
}

export const compositionKey = (ids: number[]): string => [...ids].sort((a, b) => a - b).join(',');

const validIds = (characters: (Character | null)[]): number[] => characters.filter((c): c is Character => Boolean(c?.id)).map((c) => c.id);

export interface CompositionIndex {
  /** Collected records, best first. */
  entries: ReportEntryRank[];
  /** Rank of each collected user, best first. */
  ranks: number[];
  /** Score of each collected user, in the same order as `ranks`. */
  scores: number[];
  /** Whole-lineup key -> positions (into `ranks`/`scores`) of users with exactly that lineup, ascending. */
  lineup: Map<string, number[]>;
  /** Single-party key -> positions of users who used that party at least once, ascending. */
  party: Map<string, number[]>;
}

/** Indexes collected records, which must already be sorted best first. */
export function buildCompositionIndex(entries: ReportEntryRank[]): CompositionIndex {
  const lineup = new Map<string, number[]>();
  const party = new Map<string, number[]>();
  const push = (map: Map<string, number[]>, key: string, position: number) => {
    const positions = map.get(key);
    if (positions) positions.push(position);
    else map.set(key, [position]);
  };
  entries.forEach((entry, position) => {
    const all: number[] = [];
    const seen = new Set<string>();
    for (const team of entry.t) {
      const ids = validIds([...team.m, ...team.s]);
      if (ids.length === 0) continue;
      all.push(...ids);
      const key = compositionKey(ids);
      if (seen.has(key)) continue;
      seen.add(key);
      push(party, key, position);
    }
    if (all.length > 0) push(lineup, compositionKey(all), position);
  });
  return { entries, ranks: entries.map((entry) => entry.typeRanking || entry.r), scores: entries.map((entry) => entry.s), lineup, party };
}

/** Key of the whole lineup shown in a video, or null without party info. */
export function videoLineupKey(video: VideoEntry): string | null {
  const ids = getVideoPartyIds(video).flat();
  return ids.length > 0 ? compositionKey(ids) : null;
}

/** One key per recognized party, in video order. Parties without a recognized student are skipped. */
export function videoPartyKeys(video: VideoEntry): { index: number; key: string }[] {
  return getVideoPartyIds(video).flatMap((ids, index) => (ids.length > 0 ? [{ index, key: compositionKey(ids) }] : []));
}

export const medianOf = (sorted: number[]): number => {
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

/** Number of entries in an ascending rank list that are at or above (<=) the limit. */
export function countWithinRank(ranks: number[], limit: number): number {
  let lo = 0;
  let hi = ranks.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ranks[mid] <= limit) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Last rank of the gap-free run at the start of an ascending rank list (0 when rank 1 is missing).
 * Tied users share a rank (1, 2, 2, 4), which is not a gap: with nobody missing, the user at position i never ranks below i + 1.
 * Grand assault records hold every user down to some boss rank and then only scattered ones further down.
 */
export function contiguousRankEnd(ranks: number[]): number {
  let end = 0;
  while (end < ranks.length && ranks[end] <= end + 1) end++;
  return end > 0 ? ranks[end - 1] : 0;
}
