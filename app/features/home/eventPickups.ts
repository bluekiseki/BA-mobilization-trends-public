import { getGmt9Time } from '~/data/globalRaidDates';
import { parseCsvString } from '~/utils/calender.data';
import jpPickupCsvRaw from '~/data/jp/schedule/pickup.csv?raw';
import krPickupCsvRaw from '~/data/kr/schedule/pickup.csv?raw';

interface PickupRow {
  studentId: number;
  startTime: string;
  endTime: string;
}

const PICKUP_ROWS = {
  jp: parseCsvString<PickupRow>(jpPickupCsvRaw),
  kr: parseCsvString<PickupRow>(krPickupCsvRaw),
};

// A banner counts as part of the event when it opens inside the event window.
// The small lead tolerates a banner that opens a few hours before the event itself.
const START_TOLERANCE_MS = 6 * 60 * 60 * 1000;

/** Student ids of the pickup banners that open during [startMs, endMs) on the given server, without duplicates. */
export function getEventPickupStudentIds(server: 'jp' | 'kr', startMs: number, endMs: number): number[] {
  const ids = new Set<number>();
  for (const row of PICKUP_ROWS[server]) {
    if (!row.startTime || typeof row.studentId !== 'number') continue;
    const openMs = getGmt9Time(row.startTime);
    if (openMs >= startMs - START_TOLERANCE_MS && openMs < endMs) ids.add(row.studentId);
  }
  return [...ids];
}
