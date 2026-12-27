import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { raidToStringDated, raidToStringTsx, useRaidDateSetting } from '~/components/raid/raidToString';
import { ToggleButton } from '~/components/ui/ToggleButton';
import TooltipSlider from '~/components/ui/TooltipSlider';
import type { GameServer, RaidInfo } from '~/types/data';
import type { Locale } from '~/utils/i18n/config';
import { monthsBefore } from '~/utils/students/usageSummary';
import 'rc-slider/assets/index.css';
import { globalFutureRaidIndex } from './globalFutureRaidIndex';
import { RaidPicker, type RaidPickerOption } from './ranking/RaidPicker';

const RECENT = [
  { months: 6, amount: 6, unit: 'month' },
  { months: 12, amount: 1, unit: 'year' },
  { months: 24, amount: 2, unit: 'year' },
] as const;

/**
 * Season range of a raid chart: quick ranges beside the title, then the two season pickers and the slider. `range`, `bounds`, `selectable` and `onSelect` are positions in `raids`.
 */
export function RaidRangeSection({
  raids,
  range: [start, end],
  bounds: [min, max],
  selectable,
  onSelect,
  server,
  liveDrag = false,
  titleAction,
  separator = '—',
}: {
  /** Seasons passing the chart's filters, oldest first; `index` is the position in the unfiltered list */
  raids: readonly (RaidInfo & { index: number })[];
  range: [number, number];
  bounds: [number, number];
  /** Positions the pickers and quick ranges may land on, ascending; every position when omitted */
  selectable?: readonly number[];
  onSelect: (start: number, end: number) => void;
  server: GameServer;
  /** Apply the range while dragging instead of on release */
  liveDrag?: boolean;
  titleAction?: ReactNode;
  separator?: ReactNode;
}) {
  const gmt9 = useRaidDateSetting();
  const { i18n } = useTranslation();
  const { t: t_ui } = useTranslation('ui');
  const { t: t_charts } = useTranslation('charts');
  const locale = i18n.language as Locale;
  const [draft, setDraft] = useState<[number, number] | null>(null);

  const positions = selectable ?? raids.map((_, position) => position);
  const first = positions[0];
  const last = positions.at(-1);
  const latestDate = last === undefined ? undefined : raids[last]?.Date?.slice(0, 10);
  // Parses the schedule files, so not on every slider step
  const futureRaidIndex = useMemo(() => globalFutureRaidIndex(server, locale), [server, locale]);
  const future = futureRaidIndex === undefined ? undefined : positions.find((position) => (raids[position]?.index ?? -1) >= futureRaidIndex);
  const endsAtLatest = last !== undefined && end >= last;

  const labelMap: Record<number, ReactNode> = Object.fromEntries(raids.map((raid, position) => [position, raidToStringDated(raid, locale, gmt9)]));
  const options: RaidPickerOption[] = positions.flatMap((position) => {
    const raid = raids[position];
    if (!raid) return [];
    const name = raidToStringDated(raid, locale, gmt9);
    return [
      {
        index: position,
        text: `${raid.Id} ${name}`,
        label: (
          <>
            <span className="font-bold text-blue-600 dark:text-blue-400">{raid.Id}</span> {name}
          </>
        ),
      },
    ];
  });

  const picker = (position: number, other: number, align: 'left' | 'right', ariaLabel: string, onPick: (next: number) => void) => (
    <RaidPicker options={options} value={position} otherValue={other} onSelect={onPick} align={align} ariaLabel={ariaLabel}>
      {(chevron) => (
        <span>
          <span className="font-semibold text-blue-600 dark:text-blue-400">{raids[position]?.Id}</span>
          {chevron}
          <span className="ml-1 text-xs text-neutral-500 dark:text-neutral-400">{raids[position] && raidToStringTsx(raids[position], locale, true, false, gmt9)}</span>
        </span>
      )}
    </RaidPicker>
  );

  const preset = (key: string, label: string, from: number, active: boolean) => (
    <ToggleButton key={key} active={endsAtLatest && active} onClick={() => last !== undefined && onSelect(from, last)}>
      {label}
    </ToggleButton>
  );

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{t_charts('heatmap.control.raidRange.title')}</h3>
          {titleAction}
        </div>
        {first !== undefined && latestDate && (
          <div className="flex flex-wrap gap-1">
            {preset('all', t_ui('all'), first, start <= first)}
            {future !== undefined && future > first && preset('future', t_ui('notInGlobalYet'), future, start === future)}
            {RECENT.map(({ months, amount, unit }) => {
              const since = monthsBefore(latestDate, months);
              const from = positions.find((position) => (raids[position]?.Date ?? '') >= since) ?? first;
              // A period covering every season is the whole range, which the "all" button already stands for
              return preset(`${unit}${amount}`, new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(amount), from, from > first && start === from);
            })}
          </div>
        )}
      </div>

      {raids.length > 0 && (
        <>
          <div className="mb-2 flex flex-col justify-center text-center text-sm text-neutral-700 sm:flex-row dark:text-neutral-400">
            {picker(start, end, 'left', t_ui('start'), (next) => onSelect(next, Math.max(next, end)))}
            <span className="mx-2 font-medium">{separator}</span>
            {picker(end, start, 'right', t_ui('end'), (next) => onSelect(Math.min(next, start), next))}
          </div>
          <div className="px-2 select-none">
            <TooltipSlider
              range
              showAllTipsWhileDragging
              min={min}
              max={max}
              step={1}
              labelMap={labelMap}
              value={draft ?? [start, end]}
              tipProps={{ overlayInnerStyle: { minHeight: 'auto' } }}
              onChange={(value) => {
                if (!Array.isArray(value)) return;
                if (liveDrag) onSelect(value[0], value[1]);
                else setDraft([value[0], value[1]]);
              }}
              // Commit on release so a range without records can be snapped before it is applied
              onChangeComplete={(value) => {
                setDraft(null);
                if (Array.isArray(value)) onSelect(value[0], value[1]);
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}
