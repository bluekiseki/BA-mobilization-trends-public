import { usageRaidKey } from '~/utils/studentUsageAssets';
import type { RaidInfo } from '~/types/data';
import type { RawRatingData } from './types';

export const RANKING_LIMITS = [100, 1000] as const;
export type RankingLimit = 'platinum' | (typeof RANKING_LIMITS)[number];

export interface CappedRankingData {
  boardKeys: string[];
  counts: RawRatingData;
}

export function alignCappedRanking(data: CappedRankingData, raids: RaidInfo[]) {
  const currentIndex = new Map(raids.map((raid, index) => [usageRaidKey(raid), index]));
  const boardIndices = data.boardKeys.map((key) => currentIndex.get(key));
  const counts: RawRatingData = {};
  for (const [key, count] of Object.entries(data.counts)) {
    const separator = key.indexOf('|');
    const board = boardIndices[Number(key.slice(0, separator))];
    if (board !== undefined) counts[`${board}${key.slice(separator)}`] = count;
  }
  return { counts, coveredBoards: new Set(boardIndices) };
}
