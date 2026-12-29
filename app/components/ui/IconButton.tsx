import type { ComponentProps, ReactNode } from 'react';

const VARIANTS = {
  /** Icon only, e.g. to close or expand something. */
  ghost: 'border-transparent text-neutral-500 dark:text-neutral-400 enabled:hover:bg-neutral-100 enabled:hover:text-neutral-900 dark:enabled:hover:bg-neutral-700 dark:enabled:hover:text-neutral-100',
  /** Ghost in a circle, e.g. inside a rounded chip. */
  round: 'border-transparent text-neutral-500 dark:text-neutral-400 enabled:hover:bg-neutral-100 enabled:hover:text-neutral-900 dark:enabled:hover:bg-neutral-700 dark:enabled:hover:text-neutral-100',
  /** With a border, beside other bordered controls. */
  outline:
    'border-neutral-300 text-neutral-500 dark:text-neutral-400 enabled:hover:bg-neutral-100 enabled:hover:text-neutral-900 dark:border-neutral-600 dark:enabled:hover:bg-neutral-700 dark:enabled:hover:text-neutral-100',
  /** Filled and fully rounded, in a row of pill labels such as the one above a raid title. */
  pill: 'border-transparent bg-neutral-200 text-neutral-800 enabled:hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-200 dark:enabled:hover:bg-neutral-600',
  /** Deletes something. */
  danger: 'border-transparent text-neutral-500 dark:text-neutral-400 enabled:hover:bg-red-50 enabled:hover:text-red-600 dark:enabled:hover:bg-red-950 dark:enabled:hover:text-red-300',
};

// Same heights as Button. xs is for dense rows.
const SIZES = {
  xs: 'size-6',
  sm: 'size-7',
  md: 'size-8',
};

// Pills are wider than they are tall.
const PILL_SIZES = {
  xs: 'h-6 px-2',
  sm: 'h-7 px-3',
  md: 'h-8 w-12',
};

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label' | 'aria-pressed'> {
  /** What the button does: read by screen readers and shown as the tooltip, unless `title` gives another one. */
  label: string;
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  /** Set only on a button that stays on or off. */
  active?: boolean;
  activeStyle?: 'filled' | 'subtle';
  children: ReactNode;
}

/** Button with only an icon, square unless it is a `pill`. `className` is for placement (margin, position) only. With text use Button. */
export function IconButton({ label, title = label, variant = 'ghost', size = 'sm', active, activeStyle = 'filled', type = 'button', className = '', ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={active}
      title={title}
      className={`inline-flex shrink-0 items-center justify-center border transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${variant === 'pill' ? `rounded-full ${PILL_SIZES[size]}` : `${variant === 'round' ? 'rounded-full' : 'rounded-control'} ${SIZES[size]}`} ${active && activeStyle === 'filled' ? 'border-ba-btn-blue bg-ba-btn-blue text-neutral-900' : VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
