import type { ComponentProps } from 'react';

const VARIANTS = {
  youtube: 'border-transparent bg-red-600 text-white not-disabled:hover:bg-red-700 disabled:opacity-40',
  /** The main action of a section, filled with the in-game blue. */
  primary:
    'border-transparent bg-ba-btn-blue text-neutral-900 not-disabled:hover:bg-ba-btn-blue-dark disabled:bg-neutral-300 disabled:text-neutral-600 dark:disabled:bg-neutral-700 dark:disabled:text-neutral-300',
  /** Runs a simulation or an automatic calculation to see its result. Green, so it is not taken for `primary`, which changes or saves something. */
  run: 'border-transparent bg-green-500 text-white not-disabled:hover:bg-green-600 dark:bg-green-600 dark:not-disabled:hover:bg-green-700 disabled:bg-neutral-300 disabled:text-neutral-600 dark:disabled:bg-neutral-700 dark:disabled:text-neutral-300',
  /** Overwrites your current values with ones worked out or saved for you: the most you can afford, a recommendation, a restore point. */
  apply:
    'border-transparent bg-ba-btn-yellow text-neutral-900 not-disabled:hover:brightness-95 disabled:bg-neutral-300 disabled:text-neutral-600 dark:disabled:bg-neutral-700 dark:disabled:text-neutral-300',
  /** Every other action. Filled, not outlined, so it is not mistaken for an input. */
  secondary:
    'border-transparent bg-neutral-200 text-neutral-800 not-disabled:hover:bg-neutral-300 disabled:opacity-40 dark:bg-neutral-700 dark:text-neutral-200 dark:not-disabled:hover:bg-neutral-600',
  /** A low-emphasis action alongside content. */
  plain: 'border-transparent bg-transparent text-neutral-600 not-disabled:hover:text-neutral-950 disabled:opacity-40 dark:text-neutral-400 dark:not-disabled:hover:text-neutral-100',
  /** Deletes or resets something. */
  danger: 'border-red-300 text-red-600 not-disabled:hover:bg-red-50 disabled:opacity-40 dark:border-red-800 dark:text-red-300 dark:not-disabled:hover:bg-red-950',
};

const SIZES = {
  sm: 'min-h-7 px-2.5 text-xs',
  md: 'min-h-8 px-3 text-sm',
  /** Full-width submit buttons, e.g. sign-in. */
  lg: 'min-h-10 px-4 text-base',
};

/** The look of a Button, for a <label> around a file input or a link that must look like one. */
export const buttonClass = (variant: keyof typeof VARIANTS = 'secondary', size: keyof typeof SIZES = 'sm') =>
  `inline-flex items-center justify-center gap-1.5 rounded-control border font-semibold transition-colors disabled:cursor-not-allowed ${variant === 'plain' ? '' : 'shadow-control'} ${SIZES[size]} ${VARIANTS[variant]}`;

interface ButtonProps extends ComponentProps<'button'> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

/**
 * Button that runs an action. `className` is for placement (width, margin) only; add a variant for a new look.
 * To choose among options use SegmentedToggle, for on/off use Switch or ToggleButton, with only an icon use IconButton.
 */
export function Button({ variant = 'secondary', size = 'sm', type = 'button', className = '', ...props }: ButtonProps) {
  return <button type={type} className={`${buttonClass(variant, size)} ${className}`} {...props} />;
}
