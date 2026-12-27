// app/components/planner/inventory/ResourceGrid.tsx
import { useTranslation } from 'react-i18next';
import { memo, useEffect, useRef, useState } from 'react';
import type { ResourceEntry } from '~/utils/inventory/inventoryDashboard';
import { HiddenItemsTile } from '~/components/item/HiddenItemsTile';
import { RESOURCE_GRID_CLASS, resourceGridStyle } from './resourceGridLayout';
import { ResourceEntryButton, type ResourceDisplayProps } from './ResourceEntryButton';
import { useResourceIconSize } from './ResourceIconButton';

const PAGE_SIZE = 120;

interface ResourceGridProps extends ResourceDisplayProps {
  entries: ResourceEntry[];
  /** Shows the first page of items again when it changes (another filter or sort). */
  resetKey?: string;
  /** Items "needed only" hides: a "+N" tile after the list offers to show them all. */
  hidden?: { count: number; onShowAll: () => void };
}

// Flat list — no per-type section headers. Entries are already sorted by the caller (default:
// type order, then id), so items naturally cluster by type without needing a grouped layout.
export const ResourceGrid = memo(function ResourceGrid({ entries, resetKey, hidden, ...display }: ResourceGridProps) {
  const { t } = useTranslation('planner');
  const size = useResourceIconSize();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [shownResetKey, setShownResetKey] = useState(resetKey);
  if (shownResetKey !== resetKey) {
    setShownResetKey(resetKey);
    setVisibleCount(PAGE_SIZE);
  }
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (visibleCount >= entries.length || !sentinelRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setVisibleCount((count) => Math.min(count + PAGE_SIZE, entries.length));
      },
      { rootMargin: '600px' },
    );
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [visibleCount, entries.length]);

  const hiddenTile =
    hidden && hidden.count > 0 && visibleCount >= entries.length ? (
      <HiddenItemsTile count={hidden.count} onClick={hidden.onShowAll} className="m-0.5" style={{ width: `${size * 0.25}rem`, height: `${size * 0.25}rem` }} />
    ) : null;

  if (entries.length === 0 && !hiddenTile) {
    return <p className="text-sm text-neutral-400 dark:text-neutral-500 text-center py-10">{t('inventory.noResourcesToShow')}</p>;
  }

  return (
    <div className={RESOURCE_GRID_CLASS} style={resourceGridStyle(size)}>
      {entries.slice(0, visibleCount).map((entry) => (
        <ResourceEntryButton key={entry.key} entry={entry} size={size} {...display} />
      ))}
      {hiddenTile}
      {visibleCount < entries.length && <div ref={sentinelRef} className="col-span-full h-px" aria-hidden="true" />}
    </div>
  );
});
