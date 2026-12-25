import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { DifficultyName } from '~/utils/difficultyPolicy';
import { placeBesidePointer } from '~/features/raid-stats/common/tooltipPlacement';
import { DifficultyNames } from './DifficultyNames';
import { GradeTooltipRows, gradeTooltipClassName, TooltipTotals } from './GradeTooltipRows';

export interface HeatmapCellSelection {
  row: number;
  column: number;
  x: number;
  y: number;
}

export interface HeatmapBarSelection {
  axis: 'top' | 'right';
  index: number;
  /** Hovered grade segment; undefined when the empty space above the bar is hovered. */
  grade?: number;
  x: number;
  y: number;
}

interface HeatmapCellTooltipProps {
  cell: HeatmapCellSelection;
  raid: string;
  rank: string;
  value: number;
  relative: boolean;
  breakdown: { grade: number; count: number }[];
  /** Grades included in the cell value; highlighted unless every listed grade is selected. */
  selectedGrades: readonly number[];
  /** Difficulties the cell's rank range covers in this raid (one, or several at a boundary) */
  difficulties?: readonly DifficultyName[];
}

interface HeatmapBarTooltipProps {
  bar: HeatmapBarSelection;
  title: ReactNode;
  /** Shown beside the title, e.g. a raid's highest difficulty */
  difficulties?: readonly DifficultyName[];
  /** True when the bar values are percentages; false when they are fielding counts. */
  percentUnit: boolean;
  totalLabel: string;
  values: { grade: number; value: number }[];
  /** Decimals of the values when they are fielding counts */
  countDigits?: number;
  /** Fieldings per grade, shown beside percentage subtotals */
  fieldings?: { grade: number; count: number }[];
}

export function formatHeatmapRank(rank: string, formatter: Intl.NumberFormat) {
  return rank
    .split('-')
    .map((boundary) => formatter.format(Number(boundary)))
    .join('–');
}

/** Its top-left corner follows the pointer; placed in the viewport, so it may leave the chart's area. Flips left or up near the screen's edges. */
export function FloatingTooltip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const positionTooltip = (element: HTMLDivElement | null) => {
    if (!element) return;
    const { left, top } = placeBesidePointer(x, y, element.offsetWidth, element.offsetHeight);
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  };

  return createPortal(
    <div ref={positionTooltip} role="tooltip" className={`pointer-events-none fixed z-50 ${gradeTooltipClassName}`}>
      {children}
    </div>,
    document.body,
  );
}

/** Cell details without positioning, shared by the floating heatmap tooltip and the 3D view. */
export function HeatmapCellTooltipContent({
  raid,
  rank,
  value,
  relative,
  breakdown,
  selectedGrades,
  difficulties = [],
  activeGrade,
}: Omit<HeatmapCellTooltipProps, 'cell'> & { activeGrade?: number }) {
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'heatmap.draw' });
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 1 });
  const ranks = new Intl.NumberFormat(i18n.language);
  const counts = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const total = breakdown.reduce((sum, { count }) => sum + count, 0);
  const allSelected = breakdown.every(({ grade, count }) => count === 0 || selectedGrades.includes(grade));
  const activeGrades = activeGrade !== undefined ? [activeGrade] : allSelected ? undefined : selectedGrades;

  return (
    <>
      <p className="font-semibold">{raid}</p>
      <p className="flex flex-wrap gap-x-1.5 tabular-nums text-neutral-600 dark:text-neutral-300">
        <span>
          {t('rank')} {formatHeatmapRank(rank, ranks)}
        </span>
        <DifficultyNames names={difficulties} />
      </p>
      <p>
        {/* The highlighted rows below already show which grades are selected */}
        {t(relative ? 'cellShare' : 'cellUsage')} <strong className="tabular-nums">{percent.format(value / 100)}</strong>
        {total > 0 && <span className="tabular-nums">{` · ${counts.format(total)}${t('unit.absolute')}`}</span>}
      </p>
      <div className="mt-1 border-t border-neutral-200 pt-1 dark:border-neutral-700">
        <GradeTooltipRows activeGrades={activeGrades} values={breakdown.map(({ grade, count }) => ({ grade, share: count / total }))} />
      </div>
    </>
  );
}

export function HeatmapCellTooltip({ cell, ...props }: HeatmapCellTooltipProps) {
  return (
    <FloatingTooltip x={cell.x} y={cell.y}>
      <HeatmapCellTooltipContent {...props} />
    </FloatingTooltip>
  );
}

/** Bar totals by grade without positioning, shared by the floating tooltip and the 3D view. */
export function HeatmapBarTooltipContent({
  activeGrade,
  title,
  difficulties = [],
  percentUnit,
  totalLabel,
  values,
  countDigits = 1,
  fieldings,
}: Omit<HeatmapBarTooltipProps, 'bar'> & { activeGrade?: number }) {
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'heatmap.draw' });
  const { t: tGrades } = useTranslation('students', { keyPrefix: 'usageSummary' });
  // Same precision as the grade rows, so the subtotals add up visibly
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 3 });
  const count = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: countDigits });
  const total = values.reduce((sum, { value }) => sum + value, 0);
  const format = (value: number) => (percentUnit ? percent.format(value / 100) : `${count.format(value)}${t('unit.absolute')}`);
  const sum = (items: readonly { grade: number; value: number }[], keep: (grade: number) => boolean) => items.reduce((acc, { grade, value }) => acc + (keep(grade) ? value : 0), 0);
  // Counts only add information beside percentages; absolute bars already are counts
  const counts = percentUnit ? fieldings?.map(({ grade, count: value }) => ({ grade, value })) : undefined;
  const subtotal = (label: string, keep: (grade: number) => boolean, isTotal = false) => ({
    label,
    value: format(sum(values, keep)),
    count: counts && `${count.format(sum(counts, keep))}${t('unit.absolute')}`,
    total: isTotal,
  });

  return (
    <>
      <p className="flex flex-wrap gap-x-1.5">
        <span className="font-semibold">{title}</span>
        <DifficultyNames names={difficulties} />
      </p>
      <div className="mt-1 border-t border-neutral-200 pt-1 dark:border-neutral-700">
        <GradeTooltipRows
          activeGrades={activeGrade === undefined ? undefined : [activeGrade]}
          values={values.map(({ grade, value }) => (percentUnit ? { grade, share: value / 100 } : { grade, share: total > 0 ? value / total : 0, label: format(value) }))}
        />
      </div>
      <TooltipTotals rows={[subtotal(tGrades('statGradesOwn'), (grade) => grade >= 0), subtotal(tGrades('statGradesAssist'), (grade) => grade < 0), subtotal(totalLabel, () => true, true)]} />
    </>
  );
}

/** Fieldings per grade behind a raid column ('top') or a rank row ('right'), summed from the heatmap cells. */
export function barFieldings(breakdowns: readonly { grade: number; counts: number[][] }[], grades: readonly number[], axis: 'top' | 'right', index: number) {
  return grades.map((grade) => {
    const counts = breakdowns.find((breakdown) => breakdown.grade === grade)?.counts ?? [];
    const count = axis === 'top' ? counts.reduce((acc, row) => acc + (row[index] ?? 0), 0) : (counts[index] ?? []).reduce((acc, value) => acc + value, 0);
    return { grade, count };
  });
}

export function HeatmapBarTooltip({ bar, ...props }: HeatmapBarTooltipProps) {
  return (
    <FloatingTooltip x={bar.x} y={bar.y}>
      <HeatmapBarTooltipContent activeGrade={bar.grade} {...props} />
    </FloatingTooltip>
  );
}
