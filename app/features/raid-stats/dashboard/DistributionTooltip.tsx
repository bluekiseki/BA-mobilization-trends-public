import { useTranslation } from 'react-i18next';
import type { TooltipContentProps } from 'recharts';
import type { DifficultyName } from '~/components/raid/Difficulty';
import { DIFFICULTY_COLORS } from '~/data/raidInfo';
import { ChartTooltipCard } from './ChartTooltipCard';

interface DistributionRange {
  minScore: number;
  maxScore: number;
  fastest: string;
  slowest: string;
}

export interface DistributionBucket extends DistributionRange {
  difficulty: DifficultyName;
  count: number;
  observed?: DistributionRange & { minRank: number; maxRank: number };
}

export function DistributionTooltip({ active, payload }: Partial<TooltipContentProps<number, string>>) {
  const { t, i18n } = useTranslation('dashboard');
  const { t: tRaid } = useTranslation('raidInfo');
  const point = active ? (payload?.[0]?.payload as DistributionBucket | undefined) : undefined;
  if (!point) return null;

  const { difficulty, count, observed } = point;
  const separator = i18n.language.startsWith('ko') ? ' ~ ' : ' - ';
  const range = (a: string, b: string) => (a === b ? t('singleHistogramValue', { value: a }) : a + separator + b);
  const scores = ({ minScore, maxScore }: DistributionRange) => range(minScore.toLocaleString(), maxScore.toLocaleString());
  const times = ({ fastest, slowest }: DistributionRange) => range(fastest, slowest);
  const score = point.minScore <= point.maxScore && t('tooltipScore', { name: scores(point) });
  const time = point.fastest && point.slowest && t('tooltipTime', { time: times(point) });

  return (
    <ChartTooltipCard className="tabular-nums">
      {score && <p className="font-bold">{score}</p>}
      {time && <p>{time}</p>}
      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
        <span aria-hidden="true" className="size-2.5 rounded-full" style={{ backgroundColor: DIFFICULTY_COLORS[difficulty] }} />
        {tRaid(difficulty, difficulty)}
        <span className="ml-auto">{t('tooltipPlayers', { count: count.toLocaleString() })}</span>
      </p>
      {observed && (
        <div className="mt-1.5 border-t border-neutral-200 pt-1.5 text-xs text-neutral-600 dark:border-neutral-600 dark:text-neutral-400">
          <p>
            {t('byRank')}: {observed.minRank.toLocaleString()}
            {observed.minRank !== observed.maxRank && separator + observed.maxRank.toLocaleString()}
          </p>
          <p>{t('observedScoreRange', { range: scores(observed) })}</p>
          {observed.fastest && observed.slowest && <p>{t('observedTimeRange', { range: times(observed) })}</p>}
        </div>
      )}
    </ChartTooltipCard>
  );
}
