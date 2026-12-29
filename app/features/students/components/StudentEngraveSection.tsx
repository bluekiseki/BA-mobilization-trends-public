import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EngraveStatLabel } from '~/components/student/EngraveStatLabel';
import { Button } from '~/components/ui/Button';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import { ENGRAVE_MAX_LEVEL, ENGRAVE_TOPIC_ENDS } from '~/data/engraveData';
import { engraveGains } from '~/utils/student/engrave';

/** Stats raised by deep consultation, as the total reached at the chosen level and at the end of each counseling topic. */
export function StudentEngraveSection({ studentId }: { studentId: number }) {
  const { t } = useTranslation('game');
  const [level, setLevel] = useState<number>(ENGRAVE_MAX_LEVEL);
  const columns = [...new Set([...ENGRAVE_TOPIC_ENDS, level])].sort((a, b) => a - b).map((end) => ({ end, gains: engraveGains(studentId, 0, end) }));
  const stats = [...engraveGains(studentId, 0, ENGRAVE_MAX_LEVEL).keys()];
  if (stats.length === 0) return null;
  return (
    <section id="engrave" className="scroll-mt-24 space-y-3 border-t border-neutral-200 py-6 dark:border-neutral-700">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-xl font-bold">{t('engrave')}</h2>
        <label className="flex items-center gap-2 text-sm">
          {t('level')}
          <PlainNumberInput
            min={1}
            max={ENGRAVE_MAX_LEVEL}
            aria-label={t('level')}
            className="w-20 rounded border border-neutral-300 px-3 py-1 text-sm text-neutral-900 focus:border-ba-btn-blue-dark dark:border-neutral-600 dark:text-neutral-100"
            value={level}
            onChange={(value) => {
              // An emptied field or 0 keeps the last level; the input restores or clamps it on blur
              if (value !== null && value >= 1) setLevel(Math.min(ENGRAVE_MAX_LEVEL, value));
            }}
          />
        </label>
        <Button size="md" className="-ml-2" disabled={level === ENGRAVE_MAX_LEVEL} onClick={() => setLevel(ENGRAVE_MAX_LEVEL)}>
          M
        </Button>
      </div>
      <div className="overflow-x-auto">
        {/* As wide as its content on larger screens, so the values stay near the stat names */}
        <table className="w-full text-sm tabular-nums sm:w-auto">
          <thead>
            <tr className="border-b border-neutral-200 text-right dark:border-neutral-700">
              <td />
              {columns.map(({ end }) => (
                <th key={end} scope="col" className={`whitespace-nowrap py-1.5 pl-4 text-xs sm:pl-8 ${end === level ? 'font-semibold' : 'font-normal text-neutral-500 dark:text-neutral-400'}`}>
                  Lv.{end}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stats.map((stat) => (
              <tr key={stat} className="border-b border-neutral-100 text-right dark:border-neutral-800">
                <th scope="row" className="py-1.5 text-left font-medium">
                  <EngraveStatLabel stat={stat} />
                </th>
                {/* The chosen level stands out; the topic ends beside it are secondary */}
                {columns.map(({ end, gains }) => (
                  <td key={end} className={`py-1.5 pl-4 sm:pl-8 ${end === level ? 'font-semibold' : 'text-neutral-500 dark:text-neutral-400'}`}>
                    <span className="flex justify-end gap-x-2 max-sm:flex-col">
                      {(gains.get(stat) ?? ['-']).map((part) => (
                        <span key={part}>{part}</span>
                      ))}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
