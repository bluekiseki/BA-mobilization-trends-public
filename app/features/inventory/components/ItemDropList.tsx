import { useTranslation } from 'react-i18next';
import { useScheduleMonthDay } from '~/utils/displayTime';
import { Link } from 'react-router';
import type { ItemSourceKind } from '~/features/event-planner/logic/eventAutoIncome';
import { renderSourceLabel } from '~/features/event-planner/logic/sourceLabel';
import type { EventItemSources } from '~/hooks/useAutoEventIncome';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { localeLink } from '~/utils/localeLink';

// Kinds written out per event; the rest are counted and listed in the hover text.
const SHOWN_KINDS = 3;

const formatAp = (ap: number, locale: string) => ap.toLocaleString(locale, { maximumFractionDigits: ap < 10 ? 2 : ap < 100 ? 1 : 0 });

/**
 * One line per upcoming event that yields the item, linking to that event's planner, with the kinds of sources the
 * event planner's resource efficiency model finds (stages, shops, card draws, boxes, minigames). A kind shows its AP
 * per item from the cheapest run (early rounds, first clears) to the rate that repeats without end.
 */
export function ItemDropList({ rows, pending, getTitle }: { rows: EventItemSources[]; pending: boolean; getTitle: (item: ScheduleItemV2) => string }) {
  const monthDay = useScheduleMonthDay();
  const { t, i18n } = useTranslation(['planner', 'game', 'ui']);
  const { t: t_ui } = useTranslation('ui');
  const kindText = (kind: ItemSourceKind) => {
    const name = renderSourceLabel(kind.label, t, (key) => key);
    const parts: string[] = [];
    const { minApPerUnit: min, repeatApPerUnit: repeat } = kind;
    if (min !== null) {
      // A range when the early runs are clearly cheaper than the endless repeat.
      const low = formatAp(min, i18n.language);
      const high = formatAp(repeat ?? min, i18n.language);
      const range = repeat !== null && repeat > min * 1.01 && low !== high ? `${low}~${high}` : high;
      // Credits and the like cost so little AP each that the rate reads 0, which says nothing.
      if (high !== '0') parts.push(t('ui.resourceEfficiencyApPerItem', { ap: `${kind.isApproximated ? '≈' : ''}${range}` }));
    }
    if (kind.fixedAmount > 0) parts.push(`${t('ui.resourceEfficiencyOneTimeTag')} ×${kind.fixedAmount.toLocaleString(i18n.language, { maximumFractionDigits: 1 })}`);
    return [name, ...parts].join(' ');
  };
  return (
    <div className="flex flex-col gap-1 text-xs text-neutral-600 dark:text-neutral-300">
      <span className="font-semibold text-neutral-500 dark:text-neutral-400">
        {t('itemOutlook.dropSources')}
        {pending && <span className="ml-2 font-normal text-neutral-400 dark:text-neutral-500">{t_ui('history.loading')}</span>}
      </span>
      {rows.map(({ item, eventId, summary }) => {
        const name = getTitle(item);
        const texts = summary.kinds.map(kindText);
        const shown = texts.slice(0, SHOWN_KINDS).join(' · ');
        const rest = texts.length - SHOWN_KINDS;
        const detail = rest > 0 ? `${shown} · +${rest}` : shown;
        return (
          <Link key={item.id} to={localeLink(i18n.language, `/planner/event/${eventId}`)} className="flex flex-col hover:text-blue-500">
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate" title={name}>
                {name}
              </span>
              <span className="shrink-0 tabular-nums">{monthDay(item.startTime)}</span>
            </span>
            <span className="truncate text-[11px] text-neutral-500 dark:text-neutral-400" title={texts.join('\n')}>
              {detail}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
