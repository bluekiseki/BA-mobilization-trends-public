import { describe, expect, it } from 'vitest';
import type { Character, ReportEntryRank } from '~/types/raidReport';
import type { VideoEntry } from './types';
import { buildCompositionIndex, contiguousRankEnd, countWithinRank, estimateRank, medianOf, tierOfRank, videoLineupKey, videoPartyKeys } from './rankEstimate';

const character = (id: number): Character => ({ id, level: 90, star: 5, hasWeapon: true, weaponStar: 3, isAssist: false });

function entry(rank: number, teams: number[][]): ReportEntryRank {
  return { r: rank, s: 1000 - rank, typeRanking: rank, t: teams.map((ids) => ({ m: ids.slice(0, 4).map(character), s: ids.slice(4).map(character) })) };
}

function video(parties: number[][]): VideoEntry {
  return {
    url: 'https://www.youtube.com/watch?v=test',
    title: 'Test clear',
    difficulty: 'Torment',
    has_tl: false,
    is_target_type: true,
    boss_types: [],
    num_parties: parties.length,
    channel_name: 'Test',
    channel_id: 'test',
    parties: parties.map((ids) => ids.map((id) => ({ id, name_ja: '', name_en: '', grade: '' }))),
  };
}

describe('estimateRank', () => {
  const scores = Int32Array.from([500, 400, 400, 300, 100]);

  it('counts strictly higher scores', () => {
    expect(estimateRank(scores, 400)).toEqual({ rank: 2, rankTo: 3, total: 5 });
    expect(estimateRank(scores, 350)).toEqual({ rank: 4, rankTo: 4, total: 5 });
  });

  it('handles scores above the top and below the last', () => {
    expect(estimateRank(scores, 900)?.rank).toBe(1);
    expect(estimateRank(scores, 1)?.rank).toBe(6);
  });

  it('returns null for an empty column', () => {
    expect(estimateRank(new Int32Array(), 10)).toBeNull();
  });
});

describe('tierOfRank', () => {
  const counter = { '4': 2, '3': 3, '2': 4, '1': 1 };

  it('walks tiers from Platinum down', () => {
    expect(tierOfRank(counter, 1)).toBe('Platinum');
    expect(tierOfRank(counter, 2)).toBe('Platinum');
    expect(tierOfRank(counter, 3)).toBe('Gold');
    expect(tierOfRank(counter, 9)).toBe('Silver');
    expect(tierOfRank(counter, 10)).toBe('Bronze');
    expect(tierOfRank(counter, 11)).toBeNull();
  });
});

describe('buildCompositionIndex', () => {
  const index = buildCompositionIndex([
    entry(1, [
      [1, 2, 3, 4, 5, 6],
      [7, 8],
    ]),
    entry(3, [
      [8, 7],
      [6, 5, 4, 3, 2, 1],
    ]),
    entry(5, [
      [1, 2, 3, 4, 5, 6],
      [1, 2, 3, 4, 5, 6],
    ]),
  ]);

  it('keeps rank and score per collected user', () => {
    expect(index.entries).toHaveLength(3);
    expect(index.ranks).toEqual([1, 3, 5]);
    expect(index.scores).toEqual([999, 997, 995]);
  });

  it('matches whole lineups regardless of party order', () => {
    expect(index.lineup.get('1,2,3,4,5,6,7,8')).toEqual([0, 1]);
  });

  it('counts a repeated party once per user', () => {
    expect(index.party.get('1,2,3,4,5,6')).toEqual([0, 1, 2]);
    expect(index.party.get('7,8')).toEqual([0, 1]);
  });

  it('skips empty slots', () => {
    const withEmpty = entry(2, [[1, 2]]);
    withEmpty.t[0].s = [{ ...character(0) }];
    expect(buildCompositionIndex([withEmpty]).party.get('1,2')).toEqual([0]);
  });
});

describe('video keys', () => {
  it('builds lineup and party keys from recognized students', () => {
    const v = video([[3, 1, 2], [0], [9, 8]]);
    expect(videoLineupKey(v)).toBe('1,2,3,8,9');
    expect(videoPartyKeys(v)).toEqual([
      { index: 0, key: '1,2,3' },
      { index: 2, key: '8,9' },
    ]);
  });

  it('returns no keys without party info', () => {
    expect(videoLineupKey(video([]))).toBeNull();
    expect(videoPartyKeys(video([[0]]))).toEqual([]);
  });
});

describe('medianOf', () => {
  it('takes the middle of a sorted list', () => {
    expect(medianOf([1, 5, 9])).toBe(5);
    expect(medianOf([1, 4])).toBe(3);
  });
});

describe('countWithinRank', () => {
  it('counts ranks at or above the limit', () => {
    expect(countWithinRank([1, 3, 5, 20000, 20001], 20000)).toBe(4);
    expect(countWithinRank([1, 3, 5], 0)).toBe(0);
    expect(countWithinRank([1, 3, 5], Infinity)).toBe(3);
  });
});

describe('contiguousRankEnd', () => {
  it('ends at the last rank before the first gap', () => {
    expect(contiguousRankEnd([1, 2, 3, 4, 7, 9, 30])).toBe(4);
  });
  it('covers a gap-free list entirely', () => {
    expect(contiguousRankEnd([1, 2, 3])).toBe(3);
  });
  it('treats tied ranks as gap-free', () => {
    expect(contiguousRankEnd([1, 2, 2, 4, 5, 9])).toBe(5);
    expect(contiguousRankEnd([1, 1, 1, 4])).toBe(4);
  });
  it('still stops at a gap right after a tie', () => {
    expect(contiguousRankEnd([1, 2, 2, 5])).toBe(2);
  });
  it('is 0 when rank 1 is missing or the list is empty', () => {
    expect(contiguousRankEnd([2, 3])).toBe(0);
    expect(contiguousRankEnd([])).toBe(0);
  });
});
