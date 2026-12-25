import { describe, expect, it } from 'vitest';
import { buildRankingLayers, includedParticipants, processRankingData, rankLimitedParticipants } from './processRankingData';
import type { RaidInfo } from '~/types/data';
import type { RaidKindSelect } from '../raidKind';
import type { RankStudent } from './types';

const cnt = { All: 20000, Lunatic: 3000, Torment: 9000, Insane: 6000 };

describe('includedParticipants', () => {
  it('sums the listed difficulties that are included', () => {
    expect(includedParticipants(cnt, new Set(['Lunatic', 'Torment']))).toBe(12000);
  });

  it('counts everyone when every difficulty is included, listed or not', () => {
    expect(includedParticipants(cnt, new Set(['Lunatic', 'Torment', 'Insane', 'Hardcore', 'Veryhard', 'Hard', 'Normal']))).toBe(20000);
  });

  it('gives an unlisted difficulty the participants outside the excluded listed ones', () => {
    // Torment + Hardcore: everyone except Lunatic and Insane
    expect(includedParticipants(cnt, new Set(['Torment', 'Hardcore']))).toBe(11000);
  });

  it('uses a listed count for a lower difficulty when present', () => {
    expect(includedParticipants({ ...cnt, Hardcore: 1500 }, new Set(['Torment', 'Hardcore']))).toBe(10500);
  });
});

describe('rankLimitedParticipants', () => {
  it('cuts through the difficulty band containing the maximum rank', () => {
    expect(rankLimitedParticipants(cnt, new Set(['Lunatic', 'Torment']), 4000)).toBe(4000);
    expect(rankLimitedParticipants(cnt, new Set(['Torment']), 4000)).toBe(1000);
    expect(rankLimitedParticipants(cnt, new Set(['Insane']), 4000)).toBe(0);
  });

  it('caps the denominator at the available ranks for the board', () => {
    expect(rankLimitedParticipants({ All: 80, Lunatic: 0, Torment: 0, Insane: 80 }, new Set(['Insane']), 100)).toBe(80);
  });
});

const base = (info: RaidInfo[], raw: Record<string, number>) => ({
  rawRatingData: raw,
  allStudents: { '1': { Name: 'A', BulletType: 'Explosion', SquadType: 'Main', TacticRole: 'DamageDealer' } } as unknown as Record<string, RankStudent>,
  selectedRaidIds: [0, info.length - 1],
  displayMode: 'total' as const,
  selectedSquadType: 'All',
  selectedTacticRoles: new Set<'All'>(['All']),
  selectedRecruitTypes: new Set<'All'>(['All']),
  selectedDifficulties: new Set(['All']),
  selectedBossTypes: new Set<'All'>(['All']),
  selectedRaidKind: new Set<RaidKindSelect>(['All']),
  weightGrandAssault: false,
  latestOnly: false,
  raidInfo: info,
  selectedStudentType: 'All',
  studentMap: { 1: { Name: 'A', BulletType: 'Explosion' } } as unknown as Record<number, RankStudent>,
  isRelativeMode: false,
  svgWidth: 500,
});

describe('processRankingData raid kind', () => {
  const students = { '1': { Name: 'A', BulletType: 'Explosion', SquadType: 'Main', TacticRole: 'DamageDealer' } } as unknown as Record<string, RankStudent>;
  const raids = [
    { Id: 'R1', Boss: 'x', Date: '', Location: '', MaxLv: 1, Cnt: { All: 100, Lunatic: 0, Torment: 0, Insane: 100 } },
    { Id: 'G1', Boss: 'x', Date: '', Location: '', MaxLv: 1, Cnt: { All: 100, Lunatic: 0, Torment: 0, Insane: 100 } },
  ] as unknown as RaidInfo[];
  const run = (kind: RaidKindSelect, weight: boolean, latest = false, info: RaidInfo[] = raids, raw: Record<string, number> = { '0|1|3|2': 60, '1|1|3|2': 60 }) =>
    processRankingData({
      rawRatingData: raw,
      allStudents: students,
      selectedRaidIds: [0, 1],
      displayMode: 'total',
      selectedSquadType: 'All',
      selectedTacticRoles: new Set(['All']),
      selectedRecruitTypes: new Set(['All']),
      selectedDifficulties: new Set(['All']),
      selectedBossTypes: new Set(['All']),
      selectedRaidKind: new Set<RaidKindSelect>([kind]),
      weightGrandAssault: weight,
      latestOnly: latest,
      raidInfo: info,
      selectedStudentType: 'All',
      studentMap: students,
      isRelativeMode: false,
      svgWidth: 500,
    })[0]?.total;

  it('counts both kinds by default', () => expect(run('All', false)).toBe(120));
  it('keeps only the chosen kind', () => {
    expect(run('total', false)).toBe(60);
    expect(run('grand', false)).toBe(60);
  });
  it('counts grand assault at one third when weighted', () => {
    expect(run('All', true)).toBeCloseTo(80);
    expect(run('total', true)).toBe(60);
  });

  it('counts only the latest season of a boss on the same terrain', () => {
    const rerun = [
      { Id: 'R1', Boss: 'Binah', Location: 'Outdoor', Cnt: { All: 100, Insane: 100 } },
      { Id: 'R2', Boss: 'Binah', Location: 'Outdoor', Cnt: { All: 100, Insane: 100 } },
      { Id: 'R3', Boss: 'Binah', Location: 'Indoor', Cnt: { All: 100, Insane: 100 } },
      { Id: 'R4', Boss: 'Binah', Location: 'Outdoor', ArmorTypes: ['HeavyArmor'], Cnt: { All: 100, Insane: 100 } },
      { Id: 'E5', Boss: 'Binah', Location: 'Indoor', Cnt: { All: 100, Insane: 100 } },
    ] as unknown as RaidInfo[];
    const raw = { '0|1|3|2': 10, '1|1|3|2': 20, '2|1|3|2': 40, '3|1|3|2': 80, '4|1|3|2': 160 };
    const run2 = (latest: boolean) => processRankingData({ ...base(rerun, raw), latestOnly: latest })[0]?.total;
    expect(run2(false)).toBe(310);
    // R1 is replaced by R2 (same terrain); R3 is replaced by the later grand assault E5 (kind is ignored); R4 has another armor type and stays
    expect(run2(true)).toBe(260);
  });
});

describe('buildRankingLayers', () => {
  it('splits the ranking by raid, newest first, and sums back to it', () => {
    const raids = [
      { Id: 'R1', Boss: 'x', Location: '', Cnt: { All: 100, Insane: 100 } },
      { Id: 'R2', Boss: 'y', Location: '', Cnt: { All: 100, Insane: 100 } },
    ] as unknown as RaidInfo[];
    const input = base(raids, { '0|1|3|2': 10, '1|1|3|2': 20, '1|1|-3|2': 5 });
    const { raids: rows, layers } = buildRankingLayers(input, [1]);
    expect(rows).toEqual([1, 0]);
    expect(layers.map(({ grade, heights }) => [grade, Array.from(heights)])).toEqual([
      [3, [20, 10]],
      [-3, [5, 0]],
    ]);
    expect(layers.map(({ rowTotals }) => Array.from(rowTotals))).toEqual([
      [20, 10],
      [5, 0],
    ]);
    expect(layers.reduce((sum, { columnTotals }) => sum + columnTotals[0], 0)).toBe(processRankingData(input)[0].total);
  });

  it('narrows grand assault rows only when the 1/3 weight is on, keeping the heights', () => {
    const raids = [
      { Id: 'R1', Boss: 'x', Location: '', Cnt: { All: 100, Insane: 100 } },
      { Id: 'E1', Boss: 'y', Location: '', Cnt: { All: 100, Insane: 100 } },
    ] as unknown as RaidInfo[];
    const input = base(raids, { '0|1|3|2': 10, '1|1|3|2': 30 });
    const weighted = { ...input, weightGrandAssault: true };
    expect(buildRankingLayers(input, [1]).rowWeights).toEqual([1, 1]);
    const { rowWeights, layers } = buildRankingLayers(weighted, [1]);
    expect(rowWeights).toEqual([1 / 3, 1]);
    expect(Array.from(layers[0].heights)).toEqual([30, 10]);
    expect(layers[0].columnTotals[0]).toBeCloseTo(processRankingData(weighted)[0].total);
  });
});
