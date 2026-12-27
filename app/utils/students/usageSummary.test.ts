import { describe, expect, it } from 'vitest';
import type { RaidInfo } from '~/types/data';
import { buildUsageSummary, usageHighlightStats } from './usageSummary';

function raid(overrides: Partial<RaidInfo>): RaidInfo {
  return {
    Id: 'R94',
    Boss: '악몽 열차',
    Location: ['실내', '시가지'],
    Date: '2026-11-18',
    MaxLv: 90,
    Cnt: { All: 1, Lunatic: 1, Torment: 0, Insane: 0 },
    ...overrides,
  };
}

function summary(raidInfo: RaidInfo[], grade = 5) {
  return buildUsageSummary({
    raidInfo,
    tables: [{ rows: 1, columns: { x: Uint8Array.of(0), y: Uint8Array.of(1), z: Int8Array.of(grade), d: Uint8Array.of(0) } }],
  });
}

describe('usage highlight terrain suffixes', () => {
  it('omits the suffix when historical entries share one terrain combination', () => {
    const highlight = summary([raid({}), raid({ Id: 'R93', Location: '시가지/실내' })])?.highlights[0];

    expect(highlight?.raid.Boss).toBe('악몽 열차');
    expect(highlight?.terrainSuffix).toBeUndefined();
  });

  it('uses the highlighted terrain when a boss had a different variant outside the summary window', () => {
    const highlight = summary([raid({ Id: 'E36', Boss: '비나', Location: '야외', Type: 'HeavyArmor' }), raid({ Id: 'R85', Boss: '비나', Location: '시가지', Date: '2025-12-31' })])?.highlights[0];

    expect(highlight?.terrainSuffix).toBe('야외');
  });
});

it('counts each Total Assault boss with a Platinum highlight once', () => {
  const result = buildUsageSummary({
    raidInfo: [raid({ Id: 'R90' }), raid({ Id: 'R91', Location: '야외' }), raid({ Id: 'E50', Boss: '비나', Type: 'HeavyArmor' }), raid({ Id: 'R92', Boss: '그레고리오' })],
    tables: [{ rows: 4, columns: { x: Uint8Array.of(0, 1, 2, 3), y: Uint8Array.of(1, 1, 1, 1), z: Int8Array.of(5, 5, 5, 5), d: new Uint8Array(4) } }],
  });

  expect(result?.platinumBossCount).toBe(2);
});

it('records all qualifying stats while keeping Platinum as the inline highlight', () => {
  const lunaticUses = 1_080;
  const rows = lunaticUses + 480;
  const result = buildUsageSummary({
    raidInfo: [raid({ Cnt: { All: 2_400, Lunatic: 1_200, Torment: 1_200, Insane: 0 } })],
    tables: [
      {
        rows,
        columns: {
          x: new Uint8Array(rows),
          y: Uint16Array.from({ length: rows }, (_, index) => (index < 900 ? index + 1 : index + 301)),
          z: new Int8Array(rows).fill(5),
          d: new Uint8Array(rows).fill(1, lunaticUses),
        },
      },
    ],
  });

  expect(result?.highlights[0]).toMatchObject({ kind: 'platinum', featuredKeys: ['platinum', 'Lunatic', 'top'] });
});

it('sorts difficulty rows by cumulative rank cutoff and keeps their individual samples', () => {
  const rows = usageHighlightStats({
    raid: raid({ Cnt: { All: 20_000, Lunatic: 600, Torment: 18_000, Insane: 1_400 } }),
    kind: 'difficulty',
    difficulty: 'Lunatic',
    featuredKeys: ['Lunatic'],
    rate: 0.4,
    platinum: 0.1,
    top: 0.3,
    difficulties: [
      { name: 'Lunatic', rate: 0.4 },
      { name: 'Torment', rate: 0.05 },
      { name: 'Insane', rate: 0.01 },
    ],
  });

  expect(rows.map(({ keys, sample, cutoff }) => [keys, sample, cutoff])).toEqual([
    [['Lunatic'], 600, 600],
    [['top'], 1_000, 1_000],
    [['Torment'], 18_000, 18_600],
    [['Insane'], 1_400, 20_000],
    [['platinum'], 20_000, 20_000],
  ]);
});

it.each([
  [0.789, [['top'], ['Insane', 'platinum']]],
  [0.79, [['top'], ['Insane'], ['platinum']]],
])('groups rows only when their usage rate, sample and cutoff match (Platinum rate %s)', (platinum, expected) => {
  const rows = usageHighlightStats({
    raid: raid({ Cnt: { All: 20_000, Lunatic: 0, Torment: 0, Insane: 20_000 } }),
    kind: 'platinum',
    featuredKeys: ['platinum'],
    rate: platinum,
    platinum,
    top: 0.844,
    difficulties: [{ name: 'Insane', rate: 0.789 }],
  });

  expect(rows.map(({ keys }) => keys)).toEqual(expected);
});

describe('usage summary training advice', () => {
  it.each([
    [7, 'low'],
    [8, 'moderate'],
    [9, 'high'],
    [10, 'high'],
  ])('maps owned grade %s to %s training advice', (grade, advice) => {
    expect(summary([raid({})], grade)?.trainingAdvice).toBe(advice);
  });

  it('omits training advice when the student is usually borrowed', () => {
    expect(summary([raid({})], -8)?.trainingAdvice).toBeUndefined();
  });

  it('counts recorded grades separately for owned and borrowed appearances', () => {
    const result = buildUsageSummary({
      raidInfo: [raid({})],
      tables: [{ rows: 5, columns: { x: new Uint8Array(5), y: Uint8Array.of(1, 2, 3, 4, 5), z: Int8Array.of(7, 7, -8, 9, 0), d: new Uint8Array(5) } }],
    });

    expect(result?.gradeDistribution.map(({ grade, count }) => [grade, count])).toEqual([
      [7, 2],
      [9, 1],
    ]);
    expect(result?.assistGradeDistribution.map(({ grade, count }) => [grade, count])).toEqual([[8, 1]]);
  });
});
