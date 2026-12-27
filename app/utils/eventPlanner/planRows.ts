import type { JointStep } from './jointPlan';
import type { JointRefLabel } from './resourceApCost';

/** One line of a plan's "farming and purchases" list. */
export interface PlanRow {
  step: JointStep;
  /** Shop purchases paid with one currency, merged; set only for purchase rows. */
  purchases?: number;
  costKey?: string;
  /** Consecutive first clears, merged into one row. */
  clears?: JointStep[];
}

/**
 * The plan's steps as listed rows: shop purchases next to each other collapse into one row per payment currency,
 * rows are ordered by when they finish, and consecutive first clears merge into one row.
 */
export function groupPlanRows(steps: readonly JointStep[], labels: readonly JointRefLabel[]): PlanRow[] {
  const rows: PlanRow[] = [];
  let runStart = 0;
  for (const step of steps) {
    if (step.kind !== 'goal') {
      rows.push({ step });
      runStart = rows.length;
      continue;
    }
    const label = step.ref !== undefined ? labels[step.ref] : undefined;
    const source = label?.source;
    const range = source && (source.type === 'shop_tier' || source.type === 'shop_flat_limit') ? source.goal : undefined;
    const purchases = (range ? range.to - range.from + 1 : 1) * step.count;
    const index = rows.findIndex((row, i) => i >= runStart && row.costKey === label?.costKey);
    if (index >= 0) {
      const merged = rows[index].step;
      const last = step.apEnd > merged.apEnd || (step.apEnd === merged.apEnd && (step.doneOrder ?? 0) > (merged.doneOrder ?? 0)) ? step : merged;
      rows[index] = { ...rows[index], step: { ...merged, apEnd: last.apEnd, doneOrder: last.doneOrder }, purchases: (rows[index].purchases ?? 0) + purchases };
    } else rows.push({ step: { ...step, ap: 0 }, purchases, costKey: label?.costKey });
  }
  // Order by completion: purchases can occur during a farming interval. At the same AP, whatever finished first
  // (e.g. the roulette round whose currency a purchase spends) comes first. The open-ended farming never finishes, so
  // it stays last even when purchases share its AP (otherwise a purchase that spends another currency closes the list).
  rows.sort((a, b) => Number(a.step.forever === true) - Number(b.step.forever === true) || a.step.apEnd - b.step.apEnd || (a.step.doneOrder ?? 0) - (b.step.doneOrder ?? 0));
  const grouped: PlanRow[] = [];
  for (const row of rows) {
    const previous = grouped[grouped.length - 1];
    if (row.step.kind === 'clear' && previous?.step.kind === 'clear') {
      previous.clears = [...(previous.clears ?? [previous.step]), row.step];
      previous.step = { ...previous.step, ap: previous.step.ap + row.step.ap, apEnd: row.step.apEnd };
    } else {
      grouped.push({ ...row });
    }
  }
  return grouped;
}
