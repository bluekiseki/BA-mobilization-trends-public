import type { GameServer } from '~/types/data';
import { loadScheduleDataV2 } from '~/utils/calender.data.v2';
import type { Locale } from '~/utils/i18n/config';
import { loadRaidFullInfos } from '~/utils/loadRaidInfo';
import { usageRaidKey } from '~/utils/studentUsageAssets';
import type { StudentTab } from '~/utils/students/studentTab';
import { loadEventRewards, loadRecruitHistory } from './recruitHistory';
import { loadJpUsageSummary } from './usageSummary.server';

const platinumRanksFor = (server: GameServer) => Object.fromEntries(loadRaidFullInfos(server).flatMap((raid) => (raid.Tier?.['4'] ? [[usageRaidKey(raid), raid.Tier['4']] as const] : [])));
const growthTracks = (server: GameServer) => {
  const { tracks } = loadScheduleDataV2({ server, tracksToLoad: ['raid', 'multifloor', 'event'] });
  return { raid: tracks.raid, multifloor: tracks.multifloor, event: tracks.event };
};

/**
 * The parts of a student page that come from the schedules and raid data bundled with the server, not from the student catalog.
 * A page opened in the browser builds the profile itself and receives these from the same loader, after the profile is shown.
 */
export function loadStudentPageExtras(locale: Locale, studentId: number, tab: StudentTab) {
  const recruitHistory = loadRecruitHistory(studentId);
  const eventRewards = loadEventRewards(studentId, locale);
  return {
    recruitHistory,
    eventRewards,
    // Only the stats tab compares ranks against the platinum cut
    platinumRanks: tab === 'stats' ? { jp: platinumRanksFor('jp'), kr: platinumRanksFor('kr') } : null,
    // Goal deadlines come from the schedules of both servers; only needed by the growth tab
    growthSchedules: tab === 'growth' ? { kr: growthTracks('kr'), jp: growthTracks('jp') } : null,
  };
}
export type StudentPageExtras = ReturnType<typeof loadStudentPageExtras>;

/** The JP statistics highlight; null for the story tab, which does not show it. */
export function loadStudentUsageHighlight(request: Request, locale: Locale, studentId: number, tab: StudentTab, extras: Pick<StudentPageExtras, 'recruitHistory' | 'eventRewards'>) {
  if (tab === 'story') return null;
  const jpReleaseDate = [...extras.recruitHistory.jp, ...extras.eventRewards.jp]
    .filter((entry) => !entry.prediction)
    .map((entry) => entry.startTime)
    .sort()[0];
  return loadJpUsageSummary(request, locale, studentId, jpReleaseDate);
}
