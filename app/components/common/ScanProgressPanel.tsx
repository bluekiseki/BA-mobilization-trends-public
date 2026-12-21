import type { ReactNode } from 'react';

interface Props {
  step: string;
  percent: number | null;
  compact?: boolean;
  /** When set, a cancel button is shown (used by long-running video scans). */
  onCancel?: () => void;
  cancelLabel?: string;
  /** Optional content under the bar, e.g. a live preview of the frame being analysed. */
  children?: ReactNode;
}

export function ScanProgressPanel({ step, percent, onCancel, cancelLabel, children, compact }: Props) {
  return (
    <div className={compact ? 'space-y-1' : 'border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 p-2.5 sm:p-4 mb-3'}>
      <div className={`flex justify-between items-center gap-2 text-neutral-700 dark:text-neutral-300 ${compact ? 'text-xs' : 'text-sm mb-2'}`}>
        <span className="truncate" title={step}>
          {step}
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {percent != null && `${percent}%`}
          {onCancel && (
            <button
              onClick={onCancel}
              className="px-2 py-0.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 border border-neutral-300 dark:border-neutral-600 hover:border-neutral-500 dark:hover:border-neutral-400"
            >
              {cancelLabel}
            </button>
          )}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={step}
        aria-valuenow={percent ?? undefined}
        className={`bg-neutral-200 dark:bg-neutral-700 overflow-hidden ${compact ? 'h-1 rounded-sm' : 'h-2 rounded-full'}`}
      >
        <div
          className={`h-full transition-all duration-300 ${compact ? '' : 'rounded-full'} ${percent == null ? 'animate-pulse' : ''}`}
          style={{
            width: `${percent ?? 100}%`,
            backgroundColor: 'var(--color-ba-btn-blue)',
          }}
        />
      </div>
      {children}
    </div>
  );
}
