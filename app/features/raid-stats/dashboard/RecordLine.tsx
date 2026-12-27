import { ReferenceLine } from 'recharts';

interface RecordLineProps {
  x: string | number;
  rank: number;
  /** Puts the label on the left of the line, so that it stays inside the chart near the right edge. */
  labelLeft: boolean;
}

/** Guides the eye to the bar of the looked-up record. */
export const RecordLine = ({ x, rank, labelLeft }: RecordLineProps) => (
  <>
    {/* Below the bars (zIndex 300), so that no bar is cut by the line. */}
    <ReferenceLine x={x} stroke="currentColor" strokeWidth={1.5} strokeDasharray="4 3" zIndex={250} />
    {/* A second, invisible line carries the label above the bars. */}
    <ReferenceLine x={x} stroke="none" label={{ value: `#${rank.toLocaleString()}`, position: labelLeft ? 'insideTopRight' : 'insideTopLeft', fill: 'currentColor', fontSize: 11, fontWeight: 700 }} />
  </>
);
