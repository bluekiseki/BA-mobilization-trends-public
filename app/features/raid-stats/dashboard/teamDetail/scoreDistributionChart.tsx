import React, { useMemo, useState } from 'react';
import type { ReportEntryRank } from '../../../../types/raidReport';
import { calculateScoreFromTime } from '~/utils/calculateTimeFromScore';
import type { GameServer, RaidInfo } from '~/types/data';
import { difficultyInfo, getDifficultyFromScoreAndBoss, type DifficultyName } from '~/components/raid/Difficulty';
import DifficultyHistogram, { type ScoreMarker } from '../DifficultyHistogram';
import { buildDifficultyBins, type DifficultySeries } from '../difficultyBins';

export type { ScoreMarker } from '../DifficultyHistogram';

export const ScoreDistributionChart: React.FC<{
  data: ReportEntryRank[];
  raid: RaidInfo;
  server: GameServer;
  markers?: ScoreMarker[];
  /** Plot height in px. Defaults to the dashboard size. */
  height?: number;
}> = React.memo(({ data, raid, server, markers, height }) => {
  const [scale, setScale] = useState(1);
  const series = useMemo(() => {
    if (data.length === 0) return [];

    // Round the size of the bucket and make it look good (e.g., 100_000, 500_000)
    const roundToNice = (num: number) => {
      const pow10 = Math.pow(10, Math.floor(Math.log10(num)));
      const multipliers = [1, 2, 5, 10];
      for (const m of multipliers) {
        const nice = m * pow10;
        if (nice >= num) return nice;
      }
      return pow10 * 10;
    };

    // A tier's score range can be orders of magnitude narrower than another's (e.g. Normal vs.
    // Lunatic), so one bucket size for the whole combined range makes every tier but the widest
    // look either flat or over-detailed. Bin each tier on its own scale instead - same idea as the
    // overview histogram's per-difficulty bin sizing - splitting the total bucket budget across
    // tiers by their share of entries, so a sparse tier doesn't get as many buckets as a common one.
    const byDifficulty = new Map<DifficultyName, { scores: number[]; ranks: number[]; zero: number | undefined; perSecond: number }>();
    for (const d of data) {
      const difficulty = getDifficultyFromScoreAndBoss(d.s, server, raid.Id);
      let group = byDifficulty.get(difficulty);
      if (!group) {
        const zero = calculateScoreFromTime(0, difficulty, raid.Boss, server, raid.Id);
        const one = calculateScoreFromTime(1, difficulty, raid.Boss, server, raid.Id);
        const perSecond = zero !== undefined && one !== undefined ? zero - one : 0;
        group = { scores: [], ranks: [], zero, perSecond };
        byDifficulty.set(difficulty, group);
      }
      group.scores.push(d.s);
      group.ranks.push(d.typeRanking || d.r);
    }

    const pixelsPerBin = typeof window !== 'undefined' && window.innerWidth < 640 ? 3 : 10;
    const totalBinBudget = typeof window !== 'undefined' ? Math.max(20, (window.innerWidth - 50) / pixelsPerBin) : 100;

    const groups: DifficultySeries[] = [];

    // Iterate high-to-low difficulty so buckets read left-to-right as descending score (rank increases to the right), like the other histograms.
    for (const { name: difficulty } of difficultyInfo) {
      const group = byDifficulty.get(difficulty);
      if (!group) continue;
      const { scores, ranks, zero, perSecond } = group;

      // A loop rather than Math.min(...scores): spreading a large season's scores exceeds the engine's argument limit.
      let minScore = scores[0];
      let maxScore = scores[0];
      for (const score of scores) {
        if (score < minScore) minScore = score;
        if (score > maxScore) maxScore = score;
      }
      const range = maxScore - minScore;
      const tierBinBudget = Math.max(5, Math.round((totalBinBudget * scores.length) / data.length));
      const bucketSize = Math.max(1, range > 0 ? roundToNice(range / tierBinBudget) : 1);
      groups.push({ difficulty, scores, ranks, zero, perSecond, size: bucketSize });
    }
    return groups;
  }, [data, raid.Boss, raid.Id, server]);

  const { points, canHalve, canDouble } = useMemo(() => buildDifficultyBins(series, scale), [series, scale]);
  const tierMarkers = markers?.map((marker) => ({ ...marker, difficulty: getDifficultyFromScoreAndBoss(marker.score, server, raid.Id) }));
  return <DifficultyHistogram chartData={points} controls={{ canHalve, canDouble, onScale: (factor) => setScale(scale * factor) }} markers={tierMarkers} height={height} />;
});
