import krRaidCsvRaw from '~/data/kr/schedule/raid.csv?raw';
import krEraidCsvRaw from '~/data/kr/schedule/eraid.csv?raw';
import jpRaidCsvRaw from '~/data/jp/schedule/raid.csv?raw';
import jpEraidCsvRaw from '~/data/jp/schedule/eraid.csv?raw';
import { parseCsvString } from '~/utils/calender.data';
import type { GameServer } from '~/types/data';

const DIFF_ID_GL_JP = 3;

export const getGmt9Time = (dateString: string, timeZoneString = '+09:00') => {
  // Convert to ISO 8601 format by replacing spaces with 'T' and appending '+09:00' for browser compatibility.
  const isoString = dateString.trim().replace(' ', 'T') + timeZoneString; //'+09:00';
  return new Date(isoString).getTime();
};

export function getCurrentGlobalraid(): string[] {
  const now = Date.now(); // Absolute timestamp of the current time

  // 1. Parse Total Assault (Raid) data
  const raids = parseCsvString<{
    season: number;
    startTime: string;
    endTime: string;
    boss: string;
    maxDifficulty: string;
    prediction?: string;
  }>(krRaidCsvRaw);

  // 2. Parse Elimination Raid (E-Raid) data
  const eRaids = parseCsvString<{
    season: number;
    startTime: string;
    endTime: string;
    boss1: string;
    boss2: string;
    boss3: string;
    difficulty1: string;
    difficulty2: string;
    difficulty3: string;
    prediction?: string;
  }>(krEraidCsvRaw);

  const upcomingEvents: { id: string; startTime: number }[] = [];

  // 3. Find the nearest Total Assault that is ongoing or scheduled
  // Filter items where endTime is in the future based on GMT+9, and sort in ascending order
  const nextRaid = raids.filter((r) => getGmt9Time(r.endTime) > now).sort((a, b) => getGmt9Time(a.startTime) - getGmt9Time(b.startTime))[0];

  if (nextRaid) {
    upcomingEvents.push({
      id: `R${nextRaid.season + DIFF_ID_GL_JP}`,
      startTime: getGmt9Time(nextRaid.startTime),
    });
  }

  // 4. Find the nearest Elimination Raid that is ongoing or scheduled
  const nextERaid = eRaids.filter((r) => getGmt9Time(r.endTime) > now).sort((a, b) => getGmt9Time(a.startTime) - getGmt9Time(b.startTime))[0];

  if (nextERaid) {
    upcomingEvents.push({
      id: `E${nextERaid.season}`,
      startTime: getGmt9Time(nextERaid.startTime),
    });
  }

  // 5. Sort both schedules by start time (ascending) and return only the ID string array
  return upcomingEvents.sort((a, b) => a.startTime - b.startTime).map((event) => event.id);
}

type SeasonRow = { season: number; startTime: string; boss?: string; boss1?: string };

/** Start of the same raid on the other server, or undefined when it has none that already started. */
export function getOtherServerRaidStart(server: GameServer, raidId: string): number | undefined {
  const isTotal = raidId.startsWith('R');
  const jp = parseCsvString<SeasonRow>(isTotal ? jpRaidCsvRaw : jpEraidCsvRaw);
  const kr = parseCsvString<SeasonRow>(isTotal ? krRaidCsvRaw : krEraidCsvRaw);
  const [own, other] = server === 'jp' ? [jp, kr] : [kr, jp];
  // Raid ids follow the season numbers of their own server
  const season = Number(raidId.slice(1));
  const boss = (row: SeasonRow) => row.boss ?? row.boss1;
  const ownRow = own.find((row) => row.season === season);
  if (!ownRow) return undefined;
  // The servers do not always run bosses in the same order, so take the nearest season with the same boss
  const offset = isTotal ? DIFF_ID_GL_JP : 0;
  const expected = server === 'jp' ? season - offset : season + offset;
  const distance = (row: SeasonRow) => Math.abs(row.season - expected);
  const match = other.filter((row) => boss(row) === boss(ownRow) && distance(row) <= DIFF_ID_GL_JP).sort((a, b) => distance(a) - distance(b))[0];
  const start = match && getGmt9Time(match.startTime);
  return start !== undefined && start <= Date.now() ? start : undefined;
}
