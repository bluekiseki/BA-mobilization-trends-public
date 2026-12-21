import { useCallback, useMemo, useState } from 'react';

export const DEFAULT_PAGE_SIZES = [10, 50, 100, 200];

/**
 * Page state for a list: page navigation, page size and "load more" (which appends the next page instead of replacing the shown ones).
 * Pages are one-based. The view starts over from the first page whenever `items` (by reference) or the page size changes.
 */
export function usePagination<T>(items: readonly T[], pageSizes: readonly number[] = DEFAULT_PAGE_SIZES) {
  const [pageSize, setPageSize] = useState(pageSizes[0]);
  // The shown pages are firstPage..lastPage; "load more" only moves lastPage
  const [firstPage, setFirstPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);

  // Reset during render (not in an effect) so a changed list never renders once with the old page
  const [source, setSource] = useState({ items, pageSize });
  if (source.items !== items || source.pageSize !== pageSize) {
    setSource({ items, pageSize });
    setFirstPage(1);
    setLastPage(1);
  }

  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(lastPage, pageCount);
  const startPage = Math.min(firstPage, currentPage);
  const pageItems = useMemo(() => items.slice((startPage - 1) * pageSize, currentPage * pageSize), [items, startPage, currentPage, pageSize]);

  const goToPage = useCallback(
    (page: number) => {
      if (page < 1 || page > pageCount) return;
      setFirstPage(page);
      setLastPage(page);
    },
    [pageCount],
  );
  const loadMore = useCallback(() => setLastPage(Math.min(currentPage + 1, pageCount)), [currentPage, pageCount]);
  const reset = useCallback(() => {
    setFirstPage(1);
    setLastPage(1);
  }, []);

  return { pageItems, currentPage, pageCount, pageSize, setPageSize, goToPage, loadMore, reset };
}
