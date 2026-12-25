import type { ComponentProps } from 'react';

// Look while on.
const TONES = {
  blue: 'border-ba-btn-blue bg-ba-btn-blue text-neutral-900',
  yellow: 'border-ba-btn-yellow bg-ba-btn-yellow text-neutral-900',
};

interface ToggleButtonProps extends Omit<ComponentProps<'button'>, 'aria-pressed'> {
  active: boolean;
  /** `yellow` keeps chips apart from other blue controls beside them, such as a `primary` Button or a second group of chips. */
  tone?: keyof typeof TONES;
}

/**
 * Button that stays on or off, alone or as one of several chips; on is filled with the in-game blue.
 * To pick exactly one of a few short options use SegmentedToggle. `className` is for placement (width, margin) only.
 */
export function ToggleButton({ active, tone = 'blue', type = 'button', className = '', ...props }: ToggleButtonProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={`inline-flex min-h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border px-2.5 text-xs font-semibold shadow-control transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? TONES[tone] : 'border-neutral-300 text-neutral-700 enabled:hover:border-ba-btn-blue-dark dark:border-neutral-600 dark:text-neutral-200 dark:enabled:hover:border-ba-btn-blue'
      } ${className}`}
      {...props}
    />
  );
}
