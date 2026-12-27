// app/components/dashboard/RaidClearStatusGraph.tsx

import { useEffect, useMemo, useState } from 'react';
import { getDifficultyFromScoreAndBoss, difficultyInfo, type DifficultyName } from '~/components/raid/Difficulty';
import { calculateScoreFromTime, calculateTimeFromScore } from '~/utils/calculateTimeFromScore';
import type { GameServer } from '~/types/data';
import DifficultySettingsPanel, { type DifficultySettings } from './DifficultySettingsPanel';
import { useTranslation } from 'react-i18next';
import DifficultyHistogram from '../DifficultyHistogram';
import { buildDifficultyBins, type DifficultySeries } from '../difficultyBins';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import DifficultyLegend from '../DifficultyLegend';
import { Button } from '~/components/ui/Button';

// Tiers shown/toggled by default - reused both for the initial visibility settings and for which
// tiers the legend offers, so the legend doesn't list every tier that ever has data (most of which
// are usually irrelevant for elite ranks) and stays in sync with the settings panel below it.
const DEFAULT_VISIBLE_DIFFICULTIES: DifficultyName[] = ['Lunatic', 'Torment', 'Insane'];

interface RaidClearStatusGraphProps {
  scores: Int32Array;
  tierCounter: { [key: string]: number };
  boss: string;
  server: GameServer;
  id: string;
  markedRank: number | undefined;
}

// Helper function to find a "nice" clean number for the bin size (e.g., multiples of 6000 for 1 minute, or 1000 for 10s)
const getCleanBinSize = (rawSize: number) => {
  if (rawSize <= 50) return rawSize > 0 ? rawSize : 100 / 30;
  if (rawSize <= 100) return 100; // 1s
  if (rawSize <= 150) return 150; // 1.5s
  if (rawSize <= 200) return 200; // 2s
  if (rawSize <= 300) return 300; // 3s
  if (rawSize <= 400) return 400; // 4s
  if (rawSize <= 500) return 500; // 5s
  if (rawSize <= 1000) return 1000; // 10s
  if (rawSize <= 1500) return 1500; // 15s
  if (rawSize <= 3000) return 3000; // 30s
  if (rawSize <= 6000) return 6000; // 1m
  return Math.ceil(rawSize / 6000) * 6000; // Multiple of minutes
};

const generateDefaultSettings = (): DifficultySettings => {
  const settings = {} as DifficultySettings;
  difficultyInfo.forEach(({ name }) => {
    settings[name] = {
      isVisible: DEFAULT_VISIBLE_DIFFICULTIES.includes(name),
      binSize: 2 * 100,
      timeout: 6 * 60 * 100,
      showTimeout: true,
    };
  });
  return settings;
};

export default function RaidClearStatusGraph({ scores, tierCounter, boss, server, id, markedRank }: RaidClearStatusGraphProps) {
  const [scale, setScale] = useState(1);
  const [isSettingsVisible, setIsSettingsVisible] = useState(false);
  const [difficultySettings, setDifficultySettings] = useState<DifficultySettings>(generateDefaultSettings());
  const [rankRange, setRankRange] = useState<{ min: number; max: number | null }>({
    min: 1,
    max: null,
  });
  const { t } = useTranslation('dashboard');

  useEffect(() => {
    if (!scores || scores.length === 0) return;
    setRankRange({ min: 1, max: tierCounter[4] });
  }, [scores, boss, server, id]);

  // A looked-up record must be on the chart, so the rank range and difficulty filter widen to include it until the lookup is cleared.
  const markedScore = markedRank === undefined ? undefined : scores[markedRank - 1];
  const markedDifficulty = markedScore === undefined ? undefined : getDifficultyFromScoreAndBoss(markedScore, server, id);
  const shownMin = markedScore === undefined ? rankRange.min : Math.min(rankRange.min, markedRank ?? rankRange.min);
  const shownMax = markedScore === undefined || !rankRange.max ? rankRange.max : Math.max(rankRange.max, markedRank ?? rankRange.max);
  const shownSettings = useMemo(
    () => (markedDifficulty ? { ...difficultySettings, [markedDifficulty]: { ...difficultySettings[markedDifficulty], isVisible: true } } : difficultySettings),
    [difficultySettings, markedDifficulty],
  );

  const { scoresByDifficulty, ranksByDifficulty } = useMemo(() => {
    const ranksByDifficulty: Record<string, number[]> = {};
    const dataByDiff: Record<string, number[]> = {};
    for (let rank = Math.max(1, Math.ceil(shownMin)); rank <= scores.length; rank++) {
      const score = scores[rank - 1];
      if (shownMax && rank > shownMax) break;

      const difficulty = getDifficultyFromScoreAndBoss(score, server, id);
      const timeInSeconds = calculateTimeFromScore(score, boss, server, id);
      if (timeInSeconds !== undefined && timeInSeconds >= 0) {
        (ranksByDifficulty[difficulty] ??= []).push(rank);
        if (!dataByDiff[difficulty]) dataByDiff[difficulty] = [];
        dataByDiff[difficulty].push(score);
      }
    }
    return { scoresByDifficulty: dataByDiff, ranksByDifficulty };
  }, [scores, boss, server, id, shownMin, shownMax]);

  const visibilityKey = difficultyInfo.map(({ name }) => (shownSettings[name]?.isVisible ? '1' : '0')).join('');

  useEffect(() => {
    if (!scoresByDifficulty || Object.keys(scoresByDifficulty).length === 0) return;

    const rankRange_max = shownMax || 20000;
    const pixelsPerBin = window.innerWidth < 640 ? 3 : 10;
    const binAllCnt = (window.innerWidth - 50) / pixelsPerBin;
    // Share the bin budget among visible difficulties only, so hiding some widens the bins' resolution for the rest
    const visibleItemCnt = difficultyInfo.reduce((sum, { name }) => (shownSettings[name]?.isVisible ? sum + (scoresByDifficulty[name]?.length ?? 0) : sum), 0);
    const itemAllCnt = visibleItemCnt > 0 ? visibleItemCnt : rankRange_max - shownMin + 1;

    const newSettings = { ...difficultySettings };
    let hasChanges = false;

    for (const { name } of difficultyInfo) {
      const diffArray = scoresByDifficulty[name] ?? [];

      if (diffArray.length > 0) {
        const itemDiffCnt = diffArray.length;
        const dinDiffCnt = (binAllCnt * itemDiffCnt) / itemAllCnt;

        const scoreDiffp9 = (calculateTimeFromScore(diffArray[Math.floor(itemDiffCnt * 0.9)], boss, server, id) ?? 0) * 100;
        const scoreDiffp0 = (calculateTimeFromScore(diffArray[0], boss, server, id) ?? 0) * 100;
        const scoreDiffRange = (scoreDiffp9 - scoreDiffp0) / 0.9;

        const cleanBinSize = getCleanBinSize(scoreDiffRange / dinDiffCnt);
        const timeout = scoreDiffp0 + Math.max(scoreDiffRange, cleanBinSize);

        if (newSettings[name]?.binSize !== cleanBinSize || newSettings[name]?.timeout !== timeout) {
          newSettings[name] = {
            ...newSettings[name],
            binSize: cleanBinSize || 200,
            timeout,
            showTimeout: true,
          };
          hasChanges = true;
        }
      } else {
        if (newSettings[name]?.binSize !== 200 || newSettings[name]?.timeout !== 36000) {
          newSettings[name] = {
            ...newSettings[name],
            binSize: 200,
            timeout: 36000,
            showTimeout: true,
          };
          hasChanges = true;
        }
      }
    }

    // Prevent unnecessary re-renders and infinite loops by updating state only when there are actual changes
    if (hasChanges) {
      setScale(1);
      setDifficultySettings(newSettings);
    }
    // Depend on visibility only (not binSize/timeout, which this effect writes) to avoid update loops
  }, [scoresByDifficulty, shownMin, shownMax, visibilityKey]);

  const series = useMemo(() => {
    const groups: DifficultySeries[] = [];
    for (const { name: difficulty } of difficultyInfo) {
      const settings = shownSettings[difficulty];
      const values = scoresByDifficulty[difficulty];
      if (!values?.length) continue;
      const zero = calculateScoreFromTime(0, difficulty, boss, server, id);
      const one = calculateScoreFromTime(1, difficulty, boss, server, id);
      if (!settings.isVisible || zero === undefined || one === undefined || zero <= one) continue;

      const rate = zero - one;
      const timeout = settings.timeout / 100;
      groups.push({
        difficulty,
        scores: values,
        ranks: ranksByDifficulty[difficulty],
        zero,
        perSecond: rate,
        size: Math.max(1, (settings.binSize * rate) / 100),
        timeout,
        showTimeout: settings.showTimeout,
      });
    }
    return groups;
  }, [scoresByDifficulty, ranksByDifficulty, shownSettings, boss, server, id]);

  const { points, timeWidths, canHalve, canDouble } = useMemo(() => buildDifficultyBins(series, scale), [series, scale]);

  const record = markedRank === undefined || markedScore === undefined || !markedDifficulty ? undefined : { rank: markedRank, score: markedScore, difficulty: markedDifficulty };

  const handleRankChange = (type: 'min' | 'max', value: number) => {
    const numValue = value || 0;
    setRankRange((prev) => ({ ...prev, [type]: numValue }));
  };

  // Only the tiers shown by default (and that actually have data) get a legend chip - clicking one
  // flips the same `isVisible` setting the panel below edits.
  const legendDifficulties = useMemo(
    () => difficultyInfo.map(({ name }) => name).filter((name) => (DEFAULT_VISIBLE_DIFFICULTIES.includes(name) || name === markedDifficulty) && (scoresByDifficulty[name]?.length ?? 0) > 0),
    [scoresByDifficulty, markedDifficulty],
  );

  const activeDifficulties = useMemo(() => new Set(legendDifficulties.filter((name) => shownSettings[name]?.isVisible)), [legendDifficulties, shownSettings]);

  // Number of players per tier within the selected rank range.
  const legendCounts = useMemo(
    () => Object.fromEntries(legendDifficulties.map((name) => [name, scoresByDifficulty[name]?.length ?? 0])) as Partial<Record<DifficultyName, number>>,
    [legendDifficulties, scoresByDifficulty],
  );

  const toggleDifficultyVisibility = (name: DifficultyName) => {
    setDifficultySettings((prev) => ({
      ...prev,
      [name]: { ...prev[name], isVisible: !prev[name].isVisible },
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center mb-2">
        <div className="font-bold"></div>
        {/* Setting Panel toggle button */}
        <Button onClick={() => setIsSettingsVisible(!isSettingsVisible)}>{isSettingsVisible ? t('hideSettings') : t('showSettings')}</Button>
      </div>

      <div>
        <h3 className="text-xl font-bold text-center mb-2">{t('clearTimeDistribution')}</h3>
        <div className="mb-2">
          <DifficultyLegend difficulties={legendDifficulties} activeDifficulties={activeDifficulties} onToggle={toggleDifficultyVisibility} lockedDifficulty={markedDifficulty} counts={legendCounts} />
        </div>
        <div className="-mx-4 sm:mx-0">
          {points.length > 0 ? (
            <DifficultyHistogram overview record={record} height={500} chartData={points} controls={{ canHalve, canDouble, onScale: (factor) => setScale(scale * factor) }} />
          ) : (
            <div className="text-center text-neutral-500 py-10">{t('noData')}</div>
          )}
        </div>
      </div>

      {isSettingsVisible && (
        <div className="space-y-4">
          <div className="bg-neutral-50 dark:bg-neutral-800/50 p-3 rounded-lg border dark:border-neutral-700">
            <h3 className="font-bold mb-2 text-center">{t('rankRangeSettings')}</h3>
            <div className="flex items-center justify-center gap-2">
              <PlainNumberInput
                // type="number"
                value={rankRange.min}
                onChange={(e) => handleRankChange('min', e || 0)}
                className="w-24 p-1 text-center bg-transparent border dark:border-neutral-600 rounded-control"
                placeholder={t('minRankPlaceholder')}
              />
              <span className="font-bold">~</span>
              <PlainNumberInput
                // type="number"
                value={rankRange.max || Infinity}
                onChange={(e) => handleRankChange('max', e || 0)}
                className="w-24 p-1 text-center bg-transparent border dark:border-neutral-600 rounded-control"
                placeholder={t('maxRankPlaceholder')}
              />
            </div>
          </div>
          <DifficultySettingsPanel settings={difficultySettings} lockedDifficulty={markedDifficulty} timeWidths={timeWidths} onChange={setDifficultySettings} onWidthChange={() => setScale(1)} />
        </div>
      )}
    </div>
  );
}
