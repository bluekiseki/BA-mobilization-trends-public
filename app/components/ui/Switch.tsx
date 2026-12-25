import type { ReactNode } from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Visible text before the track; clicking it toggles too. Without one, pass `aria-label`. */
  label?: ReactNode;
  'aria-label'?: string;
  /** Greyed out and ignores clicks. Uses aria-disabled rather than disabled so `title` still shows on hover. */
  disabled?: boolean;
  title?: string;
  size?: 'sm' | 'md';
  className?: string;
}

const SIZES = {
  sm: { track: 'h-5 w-9', knob: 'h-4 w-4', on: 'translate-x-4' },
  md: { track: 'h-6 w-11', knob: 'h-5 w-5', on: 'translate-x-5' },
};

/** On/off switch (track and sliding knob). For choosing among options, use SegmentedToggle or ToggleButton instead. */
export function Switch({ checked, onChange, label, 'aria-label': ariaLabel, disabled = false, title, size = 'sm', className = '' }: SwitchProps) {
  const { track, knob, on } = SIZES[size];
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      aria-label={ariaLabel}
      title={title}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap ${disabled ? 'cursor-not-allowed opacity-40' : ''} ${className}`}
    >
      {label}
      <span aria-hidden="true" className={`relative inline-flex shrink-0 rounded-full transition-colors ${track} ${checked ? 'bg-ba-btn-blue-dark' : 'bg-neutral-300 dark:bg-neutral-600'}`}>
        <span className={`absolute left-0.5 top-0.5 rounded-full bg-white transition-transform ${knob} ${checked ? on : ''}`} />
      </span>
    </button>
  );
}
