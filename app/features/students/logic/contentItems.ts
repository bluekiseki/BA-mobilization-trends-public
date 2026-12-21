import type { i18n as I18n } from 'i18next';
import type { ContentItem } from '~/types/plannerData';
import type { ContentRef } from '~/types/resourcePlan';
import type { Locale } from '~/utils/i18n/config';
import { gmt9Today } from '~/utils/raidPlanGoals';
import { getItemLabel, getItemTitle } from '~/utils/scheduleDisplay';

type ScheduleItem = Parameters<typeof getItemTitle>[0];

// Upcoming and running raid / multi-floor / joint firing drill items (not yet ended) as selectable goal deadlines, oldest first.
export function buildContentItems(items: readonly ScheduleItem[], today: string, locale: Locale, i18n: I18n): ContentItem[] {
  const result: ContentItem[] = [];
  for (const item of items) {
    const date = item.startTime.slice(0, 10);
    const endDate = item.endTime.slice(0, 10);
    // A running raid stays: goals written for it point at its end date
    if (endDate < today) continue;
    const idParts = item.id.split('-');
    const type = idParts[0] as ContentItem['type'];
    const season = parseInt(idParts[1]);
    const prefix = type === 'raid' ? 'R' : type === 'eraid' ? 'E' : type === 'jfd' ? 'J' : 'S';
    result.push({ id: item.id, type, prefix, season, typeLabel: getItemLabel(item, i18n) ?? type, bossTitle: getItemTitle(item, locale, i18n), date, endDate });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

// A goal tied to content picked from the list. A running content's start has already passed and a goal dated there
// would count as past, so it points at the content's end.
export function contentRefFor(items: readonly ContentItem[], id: string, timing?: ContentRef['timing'], today: string = gmt9Today()): ContentRef {
  const item = items.find((candidate) => candidate.id === id);
  if (item && item.date <= today) return { id, timing: 'end' };
  return timing ? { id, timing } : { id };
}
