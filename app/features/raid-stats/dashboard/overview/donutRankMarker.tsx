import { Pie } from 'recharts';
import type { PieSectorShapeProps } from 'recharts';

/**
 * Where a rank falls on a donut ring, as a fraction of the full circle, or null when the ring does not contain it.
 * `players` are the ones the ring counts, in rank order; `sectors` are in drawing order.
 */
export function rankFraction<T extends { rank: number }>(players: T[], sectors: { name: string; value: number }[], sectorOf: (player: T) => string, rank: number): number | null {
  const target = players.find((player) => player.rank === rank);
  if (!target) return null;
  const name = sectorOf(target);
  const index = sectors.findIndex((sector) => sector.name === name);
  if (index < 0) return null;
  const total = sectors.reduce((sum, sector) => sum + sector.value, 0);
  const preceding = sectors.slice(0, index).reduce((sum, sector) => sum + sector.value, 0);
  const within = players.filter((player) => player.rank < rank && sectorOf(player) === name).length;
  return (preceding + within + 0.5) / total;
}

// How far the line sticks out of the outermost ring.
const OVERHANG = 11;

const MarkerLine = ({ cx, cy, innerRadius, outerRadius, startAngle }: PieSectorShapeProps) => {
  const radian = (-startAngle * Math.PI) / 180;
  const point = (radius: number) => ({ x: cx + radius * Math.cos(radian), y: cy + radius * Math.sin(radian) });
  // Starts just inside the first ring, which covers it, so nothing shows in the hole.
  const from = point(innerRadius + 2);
  const to = point(outerRadius + OVERHANG);
  return <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth={3} strokeLinecap="round" pointerEvents="none" className="stroke-blue-600 dark:stroke-blue-400" />;
};

/** A radial line behind the rings, showing in the gaps between them and just outside. It is a Pie so that percentage radii resolve exactly like the rings' own. */
export const DonutRankMarker = ({ fraction, innerRadius, outerRadius }: { fraction: number; innerRadius: string; outerRadius: string }) => (
  <Pie
    data={[{ value: 1 }]}
    dataKey="value"
    cx="50%"
    cy="50%"
    innerRadius={innerRadius}
    outerRadius={outerRadius}
    startAngle={fraction * 360}
    endAngle={fraction * 360 + 0.1}
    shape={MarkerLine}
    isAnimationActive={false}
    rootTabIndex={-1}
    // Below the rings, whose layer is 100.
    zIndex={50}
  />
);
