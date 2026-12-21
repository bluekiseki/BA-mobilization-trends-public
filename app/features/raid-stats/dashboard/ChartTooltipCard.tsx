import type { ReactNode } from 'react';

/** Hover card shared by the dashboard charts; `className` adds layout (gap, spacing) only. */
export function ChartTooltipCard({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-lg border border-neutral-200 bg-white/90 p-3 text-sm backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-800/90 ${className}`}>{children}</div>;
}
