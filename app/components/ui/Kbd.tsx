import type { ComponentProps } from 'react';

/** Key cap for a keyboard shortcut. It takes the text color around it, so it also fits on buttons and colored panels. `className` is for placement, visibility and text color only. */
export function Kbd({ className = '', ...props }: ComponentProps<'kbd'>) {
  return <kbd className={`inline-block whitespace-nowrap rounded border border-current/40 px-1 font-mono text-[10px] font-normal leading-4 ${className}`} {...props} />;
}
