import { useTranslation } from 'react-i18next';
import { RiInformationLine } from 'react-icons/ri';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import type { BondStep } from '~/utils/student/bondPlan';
import { StarRating } from './StarRating';
import { TableDialog } from './TableDialog';
import { STAT_SOURCES, type StatBreakdown } from '~/utils/student/planStats';

/**
 * The rank-up order of one bond stat, one rank-up per row: one column per outfit that has the stat, with the rank the raised outfit
 * reaches in its column, then the stat it adds, the EXP it costs, the stat total, the rise of the final stat and the EXP per point of stat.
 */
const formatPercent = (value: number) => `+${value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** Row spans for a column whose back-to-back equal values merge: the run length on a run's first row, 0 on the rows it covers. */
const spansOf = (values: readonly (string | number)[]): number[] => {
  const spans: number[] = [];
  let head = -1;
  values.forEach((value, r) => {
    if (head >= 0 && values[head] === value) {
      spans[head] += 1;
      spans.push(0);
    } else {
      head = r;
      spans.push(1);
    }
  });
  return spans;
};

export function BondPathDialog({
  onClose,
  title,
  steps,
  names,
  start,
  base,
  columns: shown,
  targetStars,
  finalStats,
}: {
  onClose: () => void;
  title: string;
  /** Single rank-ups in order */
  steps: readonly BondStep[];
  /** Outfit name per source index */
  names: readonly string[];
  /** Current rank per source */
  start: readonly number[];
  /** Stat total at the current ranks */
  base: number;
  /** Source indexes shown as columns: the outfits whose bond raises this stat */
  columns: readonly number[];
  /** Target star grade per source (StarRating value), which caps its rank; left out where no star grade caps the ranks */
  targetStars?: readonly number[];
  /** The student's final stat (all other growth at its targets) at the current ranks and at the given ranks */
  finalStats?: (ranks: readonly number[]) => { before: StatBreakdown; after: StatBreakdown } | null;
}) {
  const { t } = useTranslation('planner');
  const cell = 'px-2 py-1.5 text-right';
  // "(base + each non-zero flat bonus) × (1 + each non-zero % bonus) = total", with each part named
  const formula = (stat: StatBreakdown) => {
    const name = (source: (typeof STAT_SOURCES)[number]) => t(`affectionTab.statPlanner.parts.${source}`);
    const flat = [`${t('affectionTab.statPlanner.parts.base')} ${stat.base.toLocaleString()}`];
    const percent = ['1'];
    for (const source of STAT_SOURCES) {
      if (stat.flat[source] !== 0) flat.push(`${name(source)} ${stat.flat[source].toLocaleString()}`);
      if (stat.percent[source] !== 0) percent.push(`${name(source)} ${(stat.percent[source] * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`);
    }
    const factor = percent.length > 1 ? `(${percent.join(' + ')})` : '1';
    return `(${flat.join(' + ')}) × ${factor} = ${stat.total.toLocaleString()}`;
  };
  // Back-to-back rank-ups of different outfits with the same gain and EXP are interchangeable: they share one number.
  // spans[r] is the group size on a group's first row and 0 on the rows it covers.
  const spans: number[] = [];
  const numbers: number[] = [];
  let head = -1;
  steps.forEach((step, r) => {
    const group = head >= 0 ? steps.slice(head, r) : [];
    if (group.length > 0 && step.gain === steps[head].gain && step.exp === steps[head].exp && group.every((other) => other.source !== step.source)) {
      spans[head] += 1;
      spans.push(0);
      numbers.push(numbers[head]);
    } else {
      head = r;
      spans.push(1);
      numbers.push((numbers[r - 1] ?? 0) + 1);
    }
  });
  // The gain, EXP and efficiency cells each merge over back-to-back rows that show the same value
  const efficiency = steps.map((step) => (step.gain > 0 ? (step.exp / step.gain).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '-'));
  const gainSpans = spansOf(steps.map((step) => step.gain));
  const expSpans = spansOf(steps.map((step) => step.exp));
  const efficiencySpans = spansOf(efficiency);

  return (
    <TableDialog title={title} subtitle={t('affectionTab.statPlanner.orderHint')} onClose={onClose}>
      {/* Lines sit on the cells, so a merged cell draws its line only under its last row */}
      {(container) => (
        <table className="w-full border-collapse text-xs tabular-nums [&_td]:border-b [&_td]:border-neutral-200 dark:[&_td]:border-neutral-700">
          <thead className="sticky top-0 bg-white dark:bg-neutral-900">
            <tr className="border-b border-neutral-300 text-neutral-500 dark:border-neutral-600 dark:text-neutral-400">
              <th scope="col" className="w-8 py-1.5 pl-4 text-left font-normal">
                #
              </th>
              {shown.map((i) => (
                <th key={i} scope="col" className="max-w-28 truncate px-2 py-1.5 text-center font-semibold text-neutral-800 dark:text-neutral-100" title={names[i]}>
                  <span className="inline-flex max-w-full items-center gap-1">
                    <span className="truncate">{names[i]}</span>
                    {targetStars && <StarRating n={targetStars[i]} size={14} />}
                  </span>
                </th>
              ))}
              <th scope="col" className={`${cell} font-normal`}>
                {t('affectionTab.statPlanner.gain')}
              </th>
              <th scope="col" className={`${cell} font-normal`}>
                EXP
              </th>
              <th scope="col" className={`${cell} font-normal`}>
                {t('affectionTab.statPlanner.total')}
              </th>
              {finalStats && (
                <th scope="col" className={`${cell} font-normal`}>
                  <span className="inline-flex items-center justify-end gap-0.5">
                    {t('affectionTab.statPlanner.finalGain')}
                    {/* The tooltip renders inside the dialog, which sits in the top layer above the page */}
                    <Tooltip
                      placement="bottom"
                      trigger={['hover', 'click']}
                      getTooltipContainer={container}
                      overlay={<p className="w-64 text-left text-xs leading-relaxed whitespace-pre-line">{t('affectionTab.statPlanner.finalGainHelp')}</p>}
                    >
                      <button
                        type="button"
                        aria-label={t('affectionTab.statPlanner.finalGainHelp')}
                        className="flex h-5 w-5 items-center justify-center text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                      >
                        <RiInformationLine className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </Tooltip>
                  </span>
                </th>
              )}
              <th scope="col" className={`${cell} pr-4 font-normal`}>
                {t('affectionTab.statPlanner.efficiency')}
              </th>
            </tr>
          </thead>
          <tbody>
            {/* The current ranks the order starts from */}
            <tr className="text-neutral-400">
              <td className="py-1.5 pl-4" />
              {shown.map((i) => (
                <td key={i} className="px-2 py-1.5 text-center">
                  Lv.{start[i]}
                </td>
              ))}
              <td className={cell} />
              <td className={cell} />
              <td className={cell}>+{base.toLocaleString()}</td>
              {finalStats && <td className={cell} />}
              <td className={`${cell} pr-4`} />
            </tr>
            {steps.map((step, r) => (
              <tr key={r}>
                {spans[r] > 0 && (
                  <td rowSpan={spans[r]} className="py-1.5 pl-4 text-[10px] text-neutral-400">
                    {numbers[r]}
                  </td>
                )}
                {shown.map((i) => (
                  <td key={i} className="px-2 py-1.5 text-center">
                    {step.source === i && <span className="font-semibold">{step.to}</span>}
                  </td>
                ))}
                {gainSpans[r] > 0 && (
                  <td rowSpan={gainSpans[r]} className={`${cell} text-green-600 dark:text-green-400`}>
                    +{step.gain.toLocaleString()}
                  </td>
                )}
                {expSpans[r] > 0 && (
                  <td rowSpan={expSpans[r]} className={`${cell} text-neutral-500 dark:text-neutral-400`}>
                    {step.exp.toLocaleString()}
                  </td>
                )}
                <td className={`${cell} font-semibold`}>+{step.total.toLocaleString()}</td>
                {finalStats && (
                  <td className={cell}>
                    {(() => {
                      const final = finalStats(step.ranks);
                      if (!final || final.before.total <= 0) return '-';
                      const percent = formatPercent(((final.after.total - final.before.total) / final.before.total) * 100);
                      // How the final stat is made, at the current ranks and at this row, with this row's numbers
                      return (
                        <Tooltip
                          placement="left"
                          trigger={['hover', 'click']}
                          getTooltipContainer={container}
                          overlay={
                            <dl className="grid w-80 grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-left text-xs tabular-nums">
                              <dt className="text-neutral-400">{t('affectionTab.statPlanner.before')}</dt>
                              <dd>{formula(final.before)}</dd>
                              <dt className="text-neutral-400">{t('affectionTab.statPlanner.after')}</dt>
                              <dd>{formula(final.after)}</dd>
                              <dt className="text-neutral-400">{t('affectionTab.statPlanner.finalGain')}</dt>
                              <dd>
                                ({final.after.total.toLocaleString()} − {final.before.total.toLocaleString()}) ÷ {final.before.total.toLocaleString()} = {percent}
                              </dd>
                            </dl>
                          }
                        >
                          <button type="button" className="underline decoration-neutral-400 decoration-dotted underline-offset-2">
                            {percent}
                          </button>
                        </Tooltip>
                      );
                    })()}
                  </td>
                )}
                {/* EXP per point of the stat; lower is better */}
                {efficiencySpans[r] > 0 && (
                  <td rowSpan={efficiencySpans[r]} className={`${cell} pr-4 text-neutral-500 dark:text-neutral-400`}>
                    {efficiency[r]}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </TableDialog>
  );
}
