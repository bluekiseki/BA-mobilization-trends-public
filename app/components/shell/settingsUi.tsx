import type { ReactNode } from 'react';

/** Row that can be pressed (an action or a link). Sits in a `-mx-2` list so its hover background reaches past the text. */
export const settingsAction =
  'flex min-h-10 items-center gap-3 rounded px-2 text-left text-sm font-normal text-neutral-800 enabled:hover:bg-neutral-100 enabled:active:bg-neutral-200 data-[pressed=true]:bg-neutral-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ba-btn-blue disabled:cursor-default disabled:text-neutral-400 dark:text-neutral-100 dark:enabled:hover:bg-neutral-800 dark:enabled:active:bg-neutral-700 dark:data-[pressed=true]:bg-neutral-700 dark:disabled:text-neutral-500';

/** Row with a label on the left and a control on the right. */
export const settingsRow = 'flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-1';

/** One titled group of a settings tab; groups are told apart by a divider, so every tab reads the same way. */
export function SettingsSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="border-t border-neutral-200 px-4 py-4 first:border-t-0 dark:border-neutral-700">
      {title && <h4 className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">{title}</h4>}
      {children}
    </section>
  );
}
