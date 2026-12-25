import type { ReactNode } from 'react';

const SIZES = {
  sm: 'min-h-8 px-3 text-xs',
  md: 'min-h-9 px-4 text-sm',
};

/** Look of one tab. Tabs applies it by itself; call it only for tabs that are links. */
export const tabClass = (active: boolean, size: keyof typeof SIZES = 'md') =>
  `-mb-px flex items-center justify-center gap-1.5 whitespace-nowrap border-b-2 font-semibold transition-colors ${SIZES[size]} ${
    active
      ? 'border-ba-btn-blue-dark text-neutral-900 dark:border-ba-btn-blue dark:text-neutral-100'
      : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
  }`;

interface TabsProps<T extends string | number> {
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  /** null when nothing is picked. */
  value: T | null;
  onChange: (value: T) => void;
  /** Accessible name of the group. */
  label?: string;
  size?: keyof typeof SIZES;
  /** Shares the full width equally among the tabs. */
  fill?: boolean;
  /** Pass false when the row around the tabs already draws the grey line. */
  line?: boolean;
  className?: string;
  /** Other controls in the same row, after the tabs. */
  children?: ReactNode;
}

/** Underlined tabs that switch the content below. To pick a setting use SegmentedToggle. */
export function Tabs<T extends string | number>({ options, value, onChange, label, size = 'md', fill = false, line = true, className = '', children }: TabsProps<T>) {
  return (
    <div role="group" aria-label={label} className={`flex flex-wrap ${line ? 'border-b border-neutral-200 dark:border-neutral-700' : ''} ${className}`}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`${tabClass(value === option.value, size)} ${fill ? 'flex-1' : ''}`}
        >
          {option.label}
        </button>
      ))}
      {children}
    </div>
  );
}
