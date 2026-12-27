import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

/** A dashed, icon-sized tile standing for the items "needed only" hides; clicking it offers to show them all. */
export function HiddenItemsTile({ count, onClick, style, className = '' }: { count: number; onClick: () => void; style?: CSSProperties; className?: string }) {
  const { t } = useTranslation('planner');
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('ui.inventoryFilterAll')}
      style={style}
      className={`flex shrink-0 items-center justify-center rounded border border-dashed border-neutral-300 text-xs font-semibold tabular-nums text-neutral-500 hover:border-ba-btn-blue-dark hover:text-neutral-800 dark:border-neutral-600 dark:text-neutral-400 dark:hover:border-ba-btn-blue dark:hover:text-neutral-100 ${className}`}
    >
      +{count}
    </button>
  );
}
