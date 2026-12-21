import type { ReactNode } from 'react';
import { hiddenColumnGroupsClass } from './columnGroups';
import { useTableColumnsStore } from './useTableColumnsStore';

/**
 * The growth table element, carrying the classes that hide column groups (app.css). It reads the store itself:
 * its rows come in as children created by the parent, so a change of columns redraws this element and leaves the rows alone.
 */
export function ColumnGroupTable({ children }: { children: ReactNode }) {
  const hidden = useTableColumnsStore((state) => state.hidden);
  return (
    <table className={`border-collapse text-xs ${hiddenColumnGroupsClass(hidden)}`} style={{ minWidth: 'min-content' }}>
      {children}
    </table>
  );
}
