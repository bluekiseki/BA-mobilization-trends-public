import { useTranslation } from 'react-i18next';
import { StarRating } from '~/components/student/StarRating';
import { useIsDarkState } from '~/store/isDarkState';
import { getBackgroundRatingColor } from '~/utils/raid/report';

// One step smaller on phones, where a full-size tooltip covers too much of the screen. There it is as wide as its
// rows need (a fixed width wraps counts like "1,061 times" beside the star icons), up to the screen's width.
export const gradeTooltipClassName =
  'w-max min-w-52 max-w-[calc(100vw-0.5rem)] rounded-md border border-neutral-300 bg-white p-2 text-xs text-neutral-700 sm:w-64 sm:text-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-200';

interface GradeTooltipValue {
  grade: number;
  /** Fraction used for the bar width; also shown as a percentage unless `label` is given. */
  share: number;
  label?: string;
}

/** `activeGrades` marks the hovered (or selected) grades; their rows are tinted with the grade color. */
export function GradeTooltipRows({ values, activeGrades, squareBars = false }: { values: GradeTooltipValue[]; activeGrades?: readonly number[]; squareBars?: boolean }) {
  const { t, i18n } = useTranslation('students', { keyPrefix: 'usageSummary' });
  const theme = useIsDarkState((state) => state.isDark);
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 3 });
  const shares = new Map(values.filter(({ share }) => share > 0).map(({ grade, share }) => [grade, share]));
  const labels = new Map(values.map(({ grade, label }) => [grade, label]));
  const levels = [...new Set(Array.from(shares.keys(), Math.abs))].sort((a, b) => b - a);
  const groups = [
    { label: t('statGradesOwn'), sign: 1 },
    { label: t('statGradesAssist'), sign: -1 },
  ].filter(({ sign }) => levels.some((level) => (level > 0 || sign > 0) && shares.has(level * sign)));

  return (
    <div className={groups.length === 2 ? 'grid grid-cols-2 gap-x-3' : undefined}>
      {groups.map(({ label, sign }) => (
        <ul key={sign} className="space-y-0.5" aria-label={label}>
          {levels.map((level) => {
            const grade = level * sign;
            const share = sign < 0 && level === 0 ? undefined : shares.get(grade);
            if (share === undefined) return <li key={level} aria-hidden="true" className="h-5.5 sm:h-6.5" />;
            const name = level === 6 ? t('gradeUnrated') : level > 6 ? t('gradeUe', { n: level - 6 }) : t('gradeStar', { n: level });
            const isActive = activeGrades?.includes(grade) ?? false;
            const color = getBackgroundRatingColor(grade, theme);
            const barHeight = squareBars || isActive ? 'h-1 sm:h-1.5' : 'h-0.5 sm:h-1';
            const barRadius = squareBars ? '' : 'rounded-full';
            return (
              <li
                key={level}
                aria-current={isActive ? 'true' : undefined}
                className={`h-5.5 sm:h-6.5 ${isActive ? `-mx-1 px-1 ${squareBars ? '' : 'rounded-sm'}` : ''}`}
                style={isActive ? { backgroundColor: `color-mix(in srgb, ${color} 22%, transparent)` } : undefined}
              >
                <div className="flex h-4.5 items-center sm:h-5 justify-between gap-2">
                  <span className="inline-flex items-center gap-1" title={name}>
                    <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                    <span className="sr-only">{name}</span>
                    <span aria-hidden>
                      <StarRating n={grade} size={18} />
                    </span>
                  </span>
                  <span className={`whitespace-nowrap tabular-nums ${isActive ? 'font-bold text-neutral-950 dark:text-white' : 'font-semibold'}`}>{labels.get(grade) ?? percent.format(share)}</span>
                </div>
                <div aria-hidden className={`${barHeight} ${barRadius} bg-neutral-200 dark:bg-neutral-600`}>
                  <div className={`h-full ${barRadius}`} style={{ width: `${Math.min(share, 1) * 100}%`, backgroundColor: color }} />
                </div>
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}

export interface TooltipTotal {
  label: string;
  value: string;
  /** Fielding count shown after the value in its own column */
  count?: string;
  total?: boolean;
}

/** Subtotals under the grade rows (recruited students, assists, total); values and counts each get a right-aligned column so the digits line up. */
export function TooltipTotals({ rows }: { rows: TooltipTotal[] }) {
  const withCounts = rows.some(({ count }) => count !== undefined);
  return (
    <dl className={`mt-1 grid ${withCounts ? 'grid-cols-[1fr_auto_auto_auto]' : 'grid-cols-[1fr_auto]'} gap-x-1.5 border-t border-neutral-200 pt-1 tabular-nums dark:border-neutral-700`}>
      {rows.map(({ label, value, count, total }) => (
        <div key={label} className={`contents ${total ? 'font-semibold' : ''}`}>
          <dt>{label}</dt>
          <dd className="text-right">{value}</dd>
          {withCounts && (
            <>
              <dd aria-hidden>{count === undefined ? '' : '·'}</dd>
              <dd className="text-right">{count}</dd>
            </>
          )}
        </div>
      ))}
    </dl>
  );
}
