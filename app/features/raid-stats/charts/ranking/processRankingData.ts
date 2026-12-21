import type { RaidInfo } from '~/types/data';
import { difficultyInfo } from '~/components/raid/Difficulty';
import { isTotalAssault } from '~/utils/raid/report';
import { getCombatStyleDisplayId } from '~/utils/combatStyle';
import { matchesBossType, type BossTypeSelect } from '../bossType';
import { GRAND_ASSAULT_WEIGHT, groupSameBossTerrain, matchesRaidKind, type RaidKindSelect, type SameBossTerrainGroup } from '../raidKind';
import type { RankStudent, RatingData, RawRatingData, RecruitTypeFilter, TacticRoleFilter } from './types';

export interface ProcessRankingInput {
  rawRatingData: RawRatingData;
  rankLimit?: number;
  allStudents: Record<string, RankStudent>;
  selectedRaidIds: number[];
  displayMode: 'total' | 'average';
  selectedSquadType: string;
  selectedTacticRoles: Set<TacticRoleFilter>;
  selectedRecruitTypes: Set<RecruitTypeFilter>;
  selectedDifficulties: Set<string>;
  selectedBossTypes: Set<BossTypeSelect>;
  selectedRaidKind: Set<RaidKindSelect>;
  /** Counts grand assault entries at one third, since its three bosses make each participant field up to three teams */
  weightGrandAssault: boolean;
  /** Counts a boss fought on the same terrain only for its most recent season */
  latestOnly: boolean;
  raidInfo: RaidInfo[];
  selectedStudentType: string;
  studentMap: Record<number, RankStudent>;
  isRelativeMode: boolean;
  svgWidth: number;
}

/** Aggregates the raw play-rate bins into ranked, stacked-bar rows for the ranking chart. */
export function processRankingData({
  rawRatingData,
  rankLimit,
  allStudents,
  selectedRaidIds,
  displayMode,
  selectedSquadType,
  selectedTacticRoles,
  selectedRecruitTypes,
  selectedDifficulties,
  selectedBossTypes,
  selectedRaidKind,
  weightGrandAssault,
  latestOnly,
  raidInfo,
  selectedStudentType,
  studentMap,
  isRelativeMode,
  svgWidth,
}: ProcessRankingInput) {
  if (Object.keys(rawRatingData).length === 0 || Object.keys(allStudents).length === 0) return [];

  // Filter students based on selected SquadType and TacticRole
  const filteredStudentIds = Object.keys(allStudents)
    .filter((studentId) => {
      const student = allStudents[studentId];
      const squadTypeMatch = selectedSquadType === 'All' || student.SquadType === selectedSquadType;
      const tacticRoleMatch = selectedTacticRoles.has('All') || selectedTacticRoles.has(student.TacticRole);
      const recruitMatch = selectedRecruitTypes.has('All') || selectedRecruitTypes.has(String(student.IsLimited ?? 0) as RecruitTypeFilter);

      return squadTypeMatch && tacticRoleMatch && recruitMatch;
    })
    .map((id) => parseInt(id, 10));

  // Process only the filtered students' data
  const studentTotals: Record<number, number> = {};
  const studentRankCounts: Record<number, Record<string, number>> = {};

  const [startId, endId] = selectedRaidIds;

  const displayValue = displayMode === 'average';

  // Determine which difficulties to include
  const difficultiesToInclude = selectedDifficulties.has('All') ? new Set(difficultyInfo.filter((d) => d.name !== 'Extreme').map((d) => d.name)) : selectedDifficulties;

  const denominatorByRaid = new Map<number, number>();

  // The seasons that count: those in range passing the raid filters, thinned to the latest per boss and terrain
  const keptRaids = latestOnly ? new Set(latestOnlyRaids({ raidInfo, selectedRaidIds, difficultiesToInclude, selectedBossTypes, selectedRaidKind }).kept) : null;

  for (const key in rawRatingData) {
    const [raidStr, studentStr, rankStr, difficultyIndex] = key.split('|');
    const student = parseInt(studentStr, 10);
    const rank = parseInt(rankStr, 10);
    let count = rawRatingData[key];
    const raidIdNum = parseInt(raidStr, 10);
    const difficulty = difficultyInfo[parseInt(difficultyIndex)].name;

    if (raidIdNum < startId || raidIdNum > endId) continue;
    // Filter by difficulty before calculating the per-difficulty average.
    if (!difficultiesToInclude.has(difficulty)) continue;
    if (!matchesBossType(raidInfo[raidIdNum], selectedBossTypes)) continue;
    if (!matchesRaidKind(raidInfo[raidIdNum], selectedRaidKind)) continue;
    if (keptRaids && !keptRaids.has(raidIdNum)) continue;

    if (displayValue) {
      // Divide by the participants of ALL included difficulties together. Dividing each difficulty's
      // count by its own participants and then summing them double-counts a season that has several
      // difficulties (e.g. Lunatic + Torment would give ~2.0 instead of ~1.0).
      let denominator = denominatorByRaid.get(raidIdNum);
      if (denominator === undefined) {
        const { Cnt } = raidInfo[raidIdNum];
        denominator = rankLimit === undefined ? includedParticipants(Cnt, difficultiesToInclude) : rankLimitedParticipants(Cnt, difficultiesToInclude, rankLimit);
        denominatorByRaid.set(raidIdNum, denominator);
      }
      if (!denominator) continue;
      count /= denominator;
    }
    if (weightGrandAssault && !isTotalAssault(raidInfo[raidIdNum])) count *= GRAND_ASSAULT_WEIGHT;

    // Only process data for students that match the filter
    if (filteredStudentIds.includes(student)) {
      const studentTypeMatch = selectedStudentType === 'All' || (selectedStudentType === 'Normal' && rank >= 0) || (selectedStudentType === 'Helper' && rank < 0);
      if (!studentTypeMatch) {
        continue;
      }
      studentTotals[student] = (studentTotals[student] || 0) + count;
      if (!studentRankCounts[student]) {
        studentRankCounts[student] = {};
      }
      studentRankCounts[student][rankStr] = (studentRankCounts[student][rankStr] || 0) + count;
    }
  }

  const mergedTotals: Record<number, number> = {};
  const mergedRankCounts: Record<number, Record<string, number>> = {};
  for (const [studentIdStr, total] of Object.entries(studentTotals)) {
    const studentId = parseInt(studentIdStr, 10);
    const displayId = getCombatStyleDisplayId(studentId);
    mergedTotals[displayId] = (mergedTotals[displayId] || 0) + total;
    mergedRankCounts[displayId] ??= {};
    for (const [rankStr, count] of Object.entries(studentRankCounts[studentId] || {})) {
      mergedRankCounts[displayId][rankStr] = (mergedRankCounts[displayId][rankStr] || 0) + count;
    }
  }

  const sortedStudents = Object.entries(mergedTotals).sort(([, totalA], [, totalB]) => totalB - totalA);

  const formattedData: RatingData[] = sortedStudents.map(([studentIdStr, total], index) => {
    const displayId = parseInt(studentIdStr, 10);
    const ratings = mergedRankCounts[displayId];
    return {
      rank: index + 1,
      id: displayId,
      name: studentMap[displayId].Name,
      bullettype: studentMap[displayId].BulletType,
      total: total,
      count: total,
      ratings: ratings,
    };
  });

  const maxTotal = Math.max(...formattedData.map((item) => item.total));

  return formattedData.map((item) => {
    let xOffset = 0;
    const processedRatings = Object.entries(item.ratings)
      .sort(([a], [b]) => parseInt(a, 10) - parseInt(b, 10))
      .sort(([a], [b]) => {
        const f = (x: number) => (x >= 0 ? x : 10000 + -x);
        return f(parseInt(a, 10)) - f(parseInt(b, 10));
      })
      .map(([key, value]) => {
        const width = isRelativeMode ? (value / item.total) * (svgWidth - 120) : (value / maxTotal) * (svgWidth - 120);
        const x = xOffset;
        const percent = `${((value / item.total) * 100).toFixed(2)}%`;
        xOffset += width;
        return {
          rating: parseInt(key),
          value: value,
          width,
          x,
          percent,
          label: isRelativeMode ? percent : displayMode == 'average' ? value.toFixed(2) : value.toLocaleString(),
        };
      });
    return { ...item, processedRatings };
  });
}

/** The raids in range that pass the raid filters, split into those kept and those replaced by a later season of the same boss and terrain. */
export function latestOnlyRaids({
  raidInfo,
  selectedRaidIds: [startId, endId],
  difficultiesToInclude,
  selectedBossTypes,
  selectedRaidKind,
}: {
  raidInfo: readonly RaidInfo[];
  selectedRaidIds: number[];
  difficultiesToInclude: ReadonlySet<string>;
  selectedBossTypes: Set<BossTypeSelect>;
  selectedRaidKind: Set<RaidKindSelect>;
}): { groups: SameBossTerrainGroup[]; kept: number[]; dropped: number[] } {
  const inRange: number[] = [];
  for (let index = Math.max(0, startId); index <= endId && index < raidInfo.length; index++) {
    const raid = raidInfo[index];
    if (matchesBossType(raid, selectedBossTypes) && matchesRaidKind(raid, selectedRaidKind) && [...difficultiesToInclude].some((name) => name in raid.Cnt)) inRange.push(index);
  }
  const groups = groupSameBossTerrain(raidInfo, inRange);
  const kept = groups.map((group) => group.indexes[group.indexes.length - 1]);
  return { groups, kept, dropped: inRange.filter((index) => !kept.includes(index)) };
}

type ParticipantCounts = RaidInfo['Cnt'];

/** Intersects ranked clears with the selected difficulties, whose rank bands run hardest first. */
export function rankLimitedParticipants(cnt: ParticipantCounts, included: ReadonlySet<string>, rankLimit: number): number {
  let remaining = Math.min(rankLimit, cnt.All);
  let total = 0;
  for (const { name } of difficultyInfo) {
    const count = Math.min(remaining, cnt[name] ?? 0);
    if (included.has(name)) total += count;
    remaining -= count;
    if (!remaining) break;
  }
  return total;
}

/**
 * Participants of the included difficulties. Cnt lists only some difficulties; when an included one is missing, its
 * participants are taken as everyone minus the listed difficulties that are not included, so the denominator still
 * covers every fielding the numerator counts.
 */
export function includedParticipants(cnt: ParticipantCounts, included: ReadonlySet<string>): number {
  const counts = cnt as Partial<Record<string, number>>;
  let sum = 0;
  let missing = false;
  for (const name of included) {
    const n = counts[name];
    if (n === undefined) missing = true;
    else sum += n;
  }
  if (!missing) return sum || cnt.All;
  let excluded = 0;
  for (const [name, n] of Object.entries(counts)) if (name !== 'All' && !included.has(name) && n !== undefined) excluded += n;
  return Math.max(sum, cnt.All - excluded) || cnt.All;
}
