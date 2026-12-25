// app/components/planner/inventory/ResourceMatrix.tsx
import { Fragment } from 'react';
import type { ResourceEntry } from '~/features/inventory/logic/inventoryDashboard';
import type { MatrixConfig } from '~/features/inventory/logic/matrixConfig';
import { ResourceEntryButton, type ResourceDisplayProps } from './ResourceEntryButton';
import { useResourceIconSize } from './ResourceIconButton';

// A long matrix with few columns leaves most of a wide page empty, so its rows go in two halves side by side there.
const SPLIT_MIN_ROWS = 10;
const SPLIT_MAX_COLS = 4;

interface ResourceMatrixProps extends ResourceDisplayProps {
  matrix: MatrixConfig;
  entriesByKey: ReadonlyMap<string, ResourceEntry>;
}

export function ResourceMatrix({ matrix: { rows, cols, getItemKey }, entriesByKey, ...display }: ResourceMatrixProps) {
  // Slightly larger than the shared default — the matrix's grid cells have room to spare and
  // small equipment-tier icons are hard to tell apart at the default size.
  const size = useResourceIconSize() + 1;
  const split = rows.length >= SPLIT_MIN_ROWS && cols.length <= SPLIT_MAX_COLS;
  const half = Math.ceil(rows.length / 2);
  const parts = split ? [rows.slice(0, half), rows.slice(half)] : [rows];
  const columns = `auto repeat(${cols.length}, minmax(max-content, 1fr))`;

  return (
    <div className={`overflow-x-auto pr-1 ${split ? '@container' : ''}`}>
      {/* The halves share the columns through subgrid, so they line up as one matrix when stacked on a narrow page. */}
      <div
        className={`inline-grid items-start gap-1 grid-cols-(--columns) ${split ? '@4xl:grid-cols-(--split-columns)' : ''}`}
        style={{ '--columns': columns, '--split-columns': `${columns} ${columns}` } as React.CSSProperties}
      >
        {parts.map((partRows, part) => {
          const headClass = part > 0 ? 'hidden @4xl:block' : '';
          return (
            <div key={part} className={`grid grid-cols-subgrid items-center ${part > 0 ? '@4xl:pl-10' : ''}`} style={{ gridColumn: `span ${cols.length + 1}` }}>
              <div className={headClass} />
              {cols.map((col) => (
                // Takes no width of its own, so a long header wraps instead of widening its column
                <div key={col.key} className={`w-0 min-w-full self-end text-center text-xs leading-tight font-medium text-neutral-400 dark:text-neutral-500 pb-1 ${headClass}`}>
                  {col.label}
                </div>
              ))}
              {partRows.map((row) => (
                <Fragment key={row.key}>
                  <div className="flex items-center text-xs text-neutral-500 dark:text-neutral-400 pr-3 whitespace-nowrap">{row.label}</div>
                  {cols.map((col) => {
                    const entry = entriesByKey.get(getItemKey(row.key, col.key) ?? '');
                    return (
                      <div key={col.key} className="flex justify-center">
                        {entry && <ResourceEntryButton entry={entry} size={size} {...display} />}
                      </div>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
