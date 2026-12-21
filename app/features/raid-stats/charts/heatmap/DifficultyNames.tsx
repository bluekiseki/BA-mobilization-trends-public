import { useTranslation } from 'react-i18next';
import type { RaidInfo } from '~/types/data';
import { difficultyInfo, type DifficultyName } from '~/utils/difficultyPolicy';

/**
 * Ranks in a raid run from the hardest difficulty down, so a rank range covers the difficulties whose clears fall
 * inside it. Only difficulties in `include` (the ones the chart counts) are returned.
 */
export function difficultiesInRankRange(cnt: RaidInfo['Cnt'] | undefined, rank: string, include: ReadonlySet<DifficultyName>): DifficultyName[] {
  if (!cnt) return [];
  const [rankStart, rankEnd] = rank.split('-').map(Number);
  const names: DifficultyName[] = [];
  let preceding = 0;
  for (const { name } of difficultyInfo) {
    const clears = cnt[name] ?? 0;
    const last = preceding + clears;
    if (clears > 0 && last >= rankStart && preceding < rankEnd && include.has(name)) names.push(name);
    if (last >= rankEnd) break;
    preceding = last;
  }
  return names;
}

/** Every difficulty cleared in the raid, hardest first, limited to the ones the chart counts. */
export function raidDifficulties(cnt: RaidInfo['Cnt'] | undefined, include: ReadonlySet<DifficultyName>): DifficultyName[] {
  if (!cnt) return [];
  return difficultyInfo.filter(({ name }) => (cnt[name] ?? 0) > 0 && include.has(name)).map(({ name }) => name);
}

/** Difficulty names for chart tooltips; plain text, since colors there already stand for grades. */
export function DifficultyNames({ names }: { names: readonly DifficultyName[] }) {
  const { t } = useTranslation('raidInfo');
  if (names.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-x-1.5">
      {names.map((name) => (
        <span key={name} className="font-semibold text-neutral-800 dark:text-neutral-100">
          {t(name, name)}
        </span>
      ))}
    </span>
  );
}
