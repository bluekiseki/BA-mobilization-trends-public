import { FaArrowRight } from 'react-icons/fa6';
import { useTranslation } from 'react-i18next';
import { getFavorStatGain } from '~/utils/student/favorStats';
import { PLAN_STAT_KEYS, PLAN_STAT_LABEL_KEYS, parseStatStudent } from '~/utils/student/planStats';

/** `+base`, and past it `→ +value (+gain)` when the value is higher. */
export function BondStatValue({ base, value }: { base: number; value: number }) {
  return (
    <>
      +{base.toLocaleString()}
      {value > base && (
        <>
          <FaArrowRight className="mx-1 inline h-2.5 w-2.5 text-neutral-400" aria-hidden />
          <span className="text-blue-600 dark:text-blue-400">+{value.toLocaleString()}</span>
          <span className="ml-1 font-normal text-green-600 dark:text-green-400">(+{(value - base).toLocaleString()})</span>
        </>
      )}
    </>
  );
}

/** The stats a student's own bond rank adds at the current rank and at the target rank, with the gain between them. */
export function BondStatGain({ raw, from, to, className = '' }: { raw: unknown; from: number; to: number; className?: string }) {
  const { t: stat } = useTranslation('stat');
  const student = parseStatStudent(raw);
  if (!student) return null;
  const atCurrent = getFavorStatGain(student.FavorStatType, student.FavorStatValue, 1, from);
  const gain = getFavorStatGain(student.FavorStatType, student.FavorStatValue, from, Math.max(from, to));
  const entries = PLAN_STAT_KEYS.filter((key) => key in atCurrent);
  if (entries.length === 0) return null;
  return (
    <dl className={`flex flex-col gap-0.5 text-[11px] ${className}`}>
      {entries.map((key) => {
        const current = atCurrent[key] ?? 0;
        const up = gain[key] ?? 0;
        return (
          <div key={key} className="flex items-baseline gap-1.5">
            <dt className="text-neutral-500 dark:text-neutral-400">{stat(PLAN_STAT_LABEL_KEYS[key])}</dt>
            <dd className="ml-auto font-semibold tabular-nums">
              <BondStatValue base={current} value={current + up} />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
