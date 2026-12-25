import { useTranslation } from 'react-i18next';
import { RESOURCE_GRID_CLASS, resourceGridStyle } from './resourceGridLayout';
import { useResourceIconSize } from './ResourceIconButton';

const TILES = 120;

/** Holds the place of the filter bar and the item grid while the catalog loads. */
export function InventorySkeleton() {
  const { t } = useTranslation('ui');
  const size = useResourceIconSize();
  return (
    <div role="status" aria-label={t('loading')} className="animate-pulse motion-reduce:animate-none">
      <div className="mb-3 flex h-45 flex-col gap-2 border-b border-neutral-200 sm:h-21 dark:border-neutral-800">
        <div className="h-7.5 rounded bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-7.5 w-2/3 rounded bg-neutral-100 dark:bg-neutral-800" />
      </div>
      <div className={RESOURCE_GRID_CLASS} style={resourceGridStyle(size)}>
        {Array.from({ length: TILES }, (_, index) => (
          <div key={index} className="p-0.5">
            <div className="rounded-md bg-neutral-100 dark:bg-neutral-800" style={{ height: `${size * 0.25}rem` }} />
          </div>
        ))}
      </div>
    </div>
  );
}
