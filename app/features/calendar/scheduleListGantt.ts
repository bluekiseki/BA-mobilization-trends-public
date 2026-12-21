/**
 * Layout of the thin Gantt beside the schedule list. Time runs down the page: each list row is pinned to its start
 * time, and positions between rows (an item's end, the current time) are interpolated between those pins.
 */

/** A point that ties a moment to a vertical position (px from the top of the list). */
export interface TimeAnchor {
  time: number;
  y: number;
  /** A list row starting at `time` (as opposed to a week boundary) */
  isRow?: boolean;
}

export interface GanttRowInput {
  id: string;
  /** Vertical position of the row */
  y: number;
  end: number;
  isPoint: boolean;
  /** Items of the same kind (e.g. campaigns) prefer to continue each other's lane */
  kind?: string;
}

export interface GanttLine {
  id: string;
  y1: number;
  y2: number;
  lane: number;
}

/** Vertical position of `time`, interpolated between the anchors (sorted by time, then position). */
export function timeToY(anchors: readonly TimeAnchor[], time: number): number | null {
  if (anchors.length === 0) return null;
  if (time <= anchors[0].time) return anchors[0].y;
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (time >= a.time && time <= b.time && b.time > a.time) return a.y + ((time - a.time) / (b.time - a.time)) * (b.y - a.y);
  }
  return anchors[anchors.length - 1].y;
}

/**
 * Where something ending at `time` reaches. Ends are inclusive (03:59 or 03:59:59 means up to 04:00), so they are read as
 * the next whole minute; when rows start at that moment the line runs down to the first of them, so back-to-back items touch
 * even across a week header.
 */
export function endTimeToY(anchors: readonly TimeAnchor[], time: number): number | null {
  // Ends are written as 03:59 or 03:59:59; both reach 04:00
  const reach = Math.floor(time / 60_000) * 60_000 + 60_000;
  const atReach = anchors.filter((anchor) => anchor.time === reach);
  const row = atReach.find((anchor) => anchor.isRow);
  if (row) return row.y;
  if (atReach.length > 0) return atReach[atReach.length - 1].y;
  return timeToY(anchors, reach);
}

const MIN_LINE_PX = 4;
// Zero: a line that ends where the next one starts shares its lane, so back-to-back items read as one track
const LANE_GAP_PX = 0;

/** Lines from each row down to its end, packed side by side into as few lanes as fit without overlapping. */
export function layoutGanttLines(rows: readonly GanttRowInput[], anchors: readonly TimeAnchor[]): { lines: GanttLine[]; laneCount: number } {
  const laneEnds: number[] = [];
  const laneKinds: (string | undefined)[] = [];
  const lines = [...rows]
    .sort((a, b) => a.y - b.y)
    .map((row) => {
      const endY = row.isPoint ? row.y : (endTimeToY(anchors, row.end) ?? row.y);
      const y2 = Math.max(endY, row.y + MIN_LINE_PX);
      // Continue a lane whose line ends exactly here, so back-to-back items join into one line; else the first free lane
      let lane = laneEnds.findIndex((laneEnd, index) => laneEnd === row.y && laneKinds[index] === row.kind);
      if (lane === -1) lane = laneEnds.indexOf(row.y);
      if (lane === -1) lane = laneEnds.findIndex((laneEnd) => laneEnd + LANE_GAP_PX <= row.y);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(y2);
      } else laneEnds[lane] = y2;
      laneKinds[lane] = row.kind;
      return { id: row.id, y1: row.y, y2, lane };
    });
  return { lines, laneCount: laneEnds.length };
}
