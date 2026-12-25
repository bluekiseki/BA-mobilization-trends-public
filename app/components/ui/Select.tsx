import type { ComponentProps } from 'react';

const VARIANTS = {
  outline: 'rounded-control border border-neutral-300 bg-white text-neutral-900 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100',
  /** Text only, for a sort order beside a list. The options need their own colors, since the open list takes them from the select. */
  plain:
    'bg-transparent font-semibold text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 [&>option]:bg-white [&>option]:text-neutral-900 dark:[&>option]:bg-neutral-900 dark:[&>option]:text-neutral-100',
};

// Same heights as Button and SegmentedToggle, so they line up in one row.
const SIZES = {
  xs: 'h-6 px-1 text-xs',
  sm: 'h-7 px-1.5 text-xs',
  md: 'h-8 px-2 text-sm',
};

interface SelectProps extends Omit<ComponentProps<'select'>, 'size'> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

/**
 * Native dropdown that picks one of its <option> children. `className` is for placement (width, margin) only.
 * With two to four short options use SegmentedToggle, for several values at once CheckboxSelect, to search a long list SearchableDropdown.
 */
export function Select({ variant = 'outline', size = 'sm', className = '', ...props }: SelectProps) {
  return (
    <select
      className={`max-w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-ba-btn-blue-dark disabled:cursor-not-allowed disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    />
  );
}
