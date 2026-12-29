import { loadScheduleDataV2 } from './calender.data.v2';
import { getBossLabel } from './i18n/bossLabels';
import type { Locale } from './i18n/config';
import type { SearchEntry } from './siteSearch';

export function currentRaidSearch(entries: SearchEntry[], locale: Locale, labels: { raid: string; eraid: string }) {
  const now = Date.now();
  const { tracks } = loadScheduleDataV2({ server: 'jp', tracksToLoad: ['raid'], dateRangeMs: { start: now, end: now } });
  // GL/KR already links to an indexed JP season. Only the unarchived JP season needs a row.
  const results = entries.filter((entry) => entry.path !== '/live');
  for (const item of tracks.raid ?? []) {
    if ((item.type !== 'raid' && item.type !== 'eraid') || item.link !== '/live' || !item.season || !item.bossKey) continue;
    const id = (item.type === 'raid' ? 'R' : 'E') + String(item.season);
    if (results.some((entry) => entry.path === '/dashboard/jp/' + id)) continue;
    const date = new Date(Date.parse(item.startTime) + 9 * 3600000).toISOString().slice(0, 10);
    const armors = item.details?.bosses?.map((boss) => boss.armorType) ?? [item.details?.armorType];
    results.push({
      type: 'raid',
      path: item.link,
      name: getBossLabel(item.bossKey, locale) ?? item.bossKey,
      detail: [labels[item.type], 'JP', date].join(' · '),
      date,
      aliases: [id],
      armors: armors.filter((armor) => armor !== undefined),
    });
  }
  return results;
}
