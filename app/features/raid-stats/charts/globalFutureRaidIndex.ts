import { getCurrentGlobalraid } from '~/data/globalRaidDates';
import type { GameServer } from '~/types/data';
import type { Locale } from '~/utils/i18n/config';

/** Raid list index of the current global raid, where JP's future sight starts. Undefined for the KR server and Japanese readers, who have none, or when the schedule lists no upcoming raid. */
export function globalFutureRaidIndex(server: GameServer, locale: Locale): number | undefined {
  if (locale === 'ja' || server === 'kr') return undefined;
  const id = getCurrentGlobalraid().at(0);
  if (id === undefined) return undefined;
  return Number(id.substring(1)) * 4 + (id.startsWith('R') ? -211 : 10);
}
