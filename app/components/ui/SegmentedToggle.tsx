import type { ReactNode } from 'react';

// With the container's border the control is 24, 28 or 32px tall, like Button and Select.
// The top and left borders of each button sit under that border.
const SIZES = {
  xs: 'h-[23px] px-2 text-xs',
  sm: 'h-[27px] px-2.5 text-xs',
  md: 'h-[31px] px-3 text-sm',
};

// Fill of the picked option.
const TONES = {
  blue: 'bg-ba-btn-blue text-neutral-900',
  red: 'bg-red-500 text-white',
  green: 'bg-green-500 text-white dark:bg-green-600',
};

interface SegmentedToggleProps<T extends string | number | boolean> {
  /** `tone` is only for a pair with opposite meanings, such as spend (red) and gain (green). */
  options: ReadonlyArray<{ value: T; label: ReactNode; disabled?: boolean; tone?: keyof typeof TONES }>;
  /** null when nothing is picked. */
  value: T | null;
  onChange: (value: T) => void;
  /** xs is for chart headers and dense cards. */
  size?: keyof typeof SIZES;
  /** Takes the full width, with equal buttons. */
  fill?: boolean;
  className?: string;
  /** Text at the left edge of a full-width row, with the buttons at the right. */
  label?: string;
  disabled?: boolean;
}

/** Choose-one buttons joined into a single control; the picked one is filled with the in-game blue. To switch the content below use Tabs. */
export function SegmentedToggle<T extends string | number | boolean>({ options, value, onChange, size = 'sm', fill = false, className = '', label, disabled = false }: SegmentedToggleProps<T>) {
  const buttons = (
    <div
      role="group"
      aria-label={label}
      className={`flex flex-wrap overflow-hidden rounded-control border border-neutral-300 dark:border-neutral-700 ${fill ? 'w-full' : 'w-fit shrink-0'} ${disabled ? 'opacity-40' : ''} ${className}`}
    >
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled || option.disabled}
          onClick={() => onChange(option.value)}
          className={`-ml-px -mt-px flex items-center justify-center gap-1.5 whitespace-nowrap border-l border-t border-neutral-300 font-semibold dark:border-neutral-700 ${SIZES[size]} ${fill ? 'flex-1' : ''} ${option.disabled ? 'opacity-40' : ''} ${value === option.value ? TONES[option.tone ?? 'blue'] : 'text-neutral-800 dark:text-neutral-200'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
  if (!label) return buttons;
  return (
    <div className="flex w-full items-center justify-between">
      <span className="break-keep pr-2 text-sm font-medium text-neutral-600 dark:text-neutral-400">{label}</span>
      {buttons}
    </div>
  );
}
