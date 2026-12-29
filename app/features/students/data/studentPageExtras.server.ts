import type { GameServer } from '~/types/data';
import { loadScheduleDataV2 } from '~/utils/calender.data.v2';
import type { Locale } from '~/utils/i18n/config';
import { loadRaidFullInfos } from '~/utils/loadRaidInfo';
import { usageRaidKey } from '~/utils/studentUsageAssets';
import type { StudentTab } from '~/utils/students/studentTab';
import { loadEventRewards, loadRecruitHistory } from './recruitHistory';
import { loadPageUsageHighlight } from './usageSummary.server';

const platinumRanksFor = (server: GameServer) => Object.fromEntries(loadRaidFullInfos(server).flatMap((raid) => (raid.Tier?.['4'] ? [[usageRaidKey(raid), raid.Tier['4']] as const] : [])));
const growthTracks = (server: GameServer) => {
  const { tracks } = loadScheduleDataV2({ server, tracksToLoad: ['raid', 'multifloor', 'event'] });
  return { raid: tracks.raid, multifloor: tracks.multifloor, event: tracks.event };
};

/**
 * The parts of a student page that come from the schedules and raid data bundled with the server, not from the student catalog.
 * A page opened in the browser builds the profile itself and receives these from the same loader, after the profile is shown.
 */
export async function loadStudentPageExtras(request: Request, locale: Locale, studentId: number, tab: StudentTab) {
  const recruitHistory = loadRecruitHistory(studentId);
  const eventRewards = loadEventRewards(studentId, locale);
  return {
    recruitHistory,
    eventRewards,
    // Null when it was not prepared before the build; the browser then asks for it (usage-preview.ts)
    usageSummary: await loadPageUsageHighlight(request, locale, studentId),
    // Only the stats tab compares ranks against the platinum cut
    platinumRanks: tab === 'stats' ? { jp: platinumRanksFor('jp'), kr: platinumRanksFor('kr') } : null,
    // Goal deadlines come from the schedules of both servers; only needed by the growth tab
    growthSchedules: tab === 'growth' ? { kr: growthTracks('kr'), jp: growthTracks('jp') } : null,
  };
}
export type StudentPageExtras = Awaited<ReturnType<typeof loadStudentPageExtras>>;
