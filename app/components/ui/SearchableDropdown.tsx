import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router';
import { ClearableInput } from '~/components/ui/ClearableInput';

type RenderChildren = (highlightedIndex: number, onHighlight: (i: number) => void) => React.ReactNode;

interface SearchableDropdownProps {
  value: string;
  onChange: (value: string) => void;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  placeholder?: string;
  inputClassName?: string;
  inputLeading?: React.ReactNode;
  inputId?: string;
  listboxId?: string;
  className?: string;
  // Provide itemCount + onSelectIndex to enable arrow-key / Enter navigation
  itemCount?: number;
  onSelectIndex?: (index: number) => void;
  // trailing: a control placed beside the row button; expanded: extra content shown under the row
  items?: ReadonlyArray<{ id: string; content: React.ReactNode; trailing?: React.ReactNode; expanded?: React.ReactNode; to?: string; reloadDocument?: boolean; disabled?: boolean }>;
  resultsPresentation?: 'dropdown' | 'inline';
  itemClassName?: string;
  noResultsText?: string;
  loadMoreText?: string;
  infiniteScroll?: boolean;
  beforeResults?: React.ReactNode;
  // Render prop when keyboard nav is enabled; plain ReactNode otherwise
  children?: RenderChildren | React.ReactNode;
}

export function SearchableDropdown({
  value,
  onChange,
  isOpen,
  onOpenChange,
  placeholder,
  inputClassName,
  inputLeading,
  inputId,
  listboxId,
  className = 'relative',
  itemCount: providedItemCount,
  onSelectIndex,
  items,
  resultsPresentation = 'dropdown',
  itemClassName = 'flex min-h-11 w-full items-center gap-2 px-2 py-2 text-left text-sm text-neutral-800 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-700',
  noResultsText,
  loadMoreText,
  infiniteScroll,
  beforeResults,
  children,
}: SearchableDropdownProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLLIElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [visibleCount, setVisibleCount] = useState(8);
  const inline = resultsPresentation === 'inline';
  const visibleItems = inline ? items?.slice(0, visibleCount) : items;
  const hasMore = inline && visibleCount < (items?.length ?? 0);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!isOpen || !infiniteScroll || !hasMore || !sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setVisibleCount(visibleCount + 8);
      },
      { root: wrapperRef.current, rootMargin: '0px 0px 24px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isOpen, infiniteScroll, hasMore, visibleCount]);

  const itemCount = visibleItems?.length ?? providedItemCount;
  const selectIndex = (index: number) => {
    if (items?.[index]?.disabled) return;
    onSelectIndex?.(index);
    setVisibleCount(8);
    setHighlightedIndex(-1);
  };

  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        onOpenChangeRef.current(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Reset highlight when dropdown closes or search changes
  useEffect(() => {
    if (!isOpen) setHighlightedIndex(-1);
  }, [isOpen]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (highlightedIndex < 0 || !containerRef.current) return;
    const item = containerRef.current.querySelector<HTMLElement>(`[data-index="${highlightedIndex}"]`);
    item?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
      return;
    }
    if (!itemCount) return;

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        onOpenChange(true);
        setHighlightedIndex(nextEnabledIndex(-1, 1));
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => nextEnabledIndex(prev, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => nextEnabledIndex(prev, -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < itemCount) {
        selectIndex(highlightedIndex);
      }
    }
  };

  // Step to the next row that is not disabled, wrapping around; stays put when every row is disabled
  const nextEnabledIndex = (from: number, step: 1 | -1) => {
    const count = itemCount ?? 0;
    let index = from;
    for (let i = 0; i < count; i++) {
      index = step === 1 ? (index + 1) % count : index <= 0 ? count - 1 : index - 1;
      if (!visibleItems?.[index]?.disabled) return index;
    }
    return from;
  };

  const renderedChildren = items ? (
    <>
      {beforeResults}
      <ul
        id={listboxId}
        role="listbox"
        className={
          inline
            ? 'mt-2 divide-y divide-neutral-200 dark:divide-neutral-700'
            : 'absolute z-50 mt-1 max-h-64 w-full overflow-y-auto border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-800'
        }
      >
        {visibleItems?.map((item, index) => (
          <li
            key={item.id}
            id={listboxId ? `${listboxId}-${index}` : undefined}
            role="option"
            aria-selected={highlightedIndex === index}
            data-index={index}
            onMouseEnter={() => setHighlightedIndex(index)}
            aria-disabled={item.disabled || undefined}
            className={item.disabled ? 'cursor-not-allowed opacity-40' : highlightedIndex === index ? 'bg-neutral-100 dark:bg-neutral-700' : ''}
          >
            <div className="flex items-center">
              {item.to && !item.disabled ? (
                <Link
                  to={item.to}
                  reloadDocument={item.reloadDocument}
                  onClick={(event) => {
                    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onOpenChange(false);
                  }}
                  className={itemClassName}
                >
                  {item.content}
                </Link>
              ) : (
                <button type="button" tabIndex={-1} disabled={item.disabled} onMouseDown={(event) => event.preventDefault()} onClick={() => selectIndex(index)} className={itemClassName}>
                  {item.content}
                </button>
              )}
              {item.trailing}
            </div>
            {item.expanded}
          </li>
        ))}
        {visibleItems?.length === 0 && noResultsText && (
          <li role="presentation" className="py-3 text-sm text-neutral-500 dark:text-neutral-400">
            {noResultsText}
          </li>
        )}
        {infiniteScroll && hasMore && <li ref={sentinelRef} role="presentation" aria-hidden="true" className="h-px" />}
      </ul>
      {hasMore && !infiniteScroll && (
        <button type="button" onClick={() => setVisibleCount((count) => count + 8)} className="min-h-11 w-full text-sm text-neutral-700 dark:text-neutral-200">
          {loadMoreText}
        </button>
      )}
    </>
  ) : typeof children === 'function' ? (
    children(highlightedIndex, setHighlightedIndex)
  ) : (
    children
  );

  return (
    <div className={className} ref={wrapperRef}>
      <ClearableInput
        id={inputId}
        role={listboxId ? 'combobox' : undefined}
        aria-label={listboxId ? placeholder : undefined}
        aria-controls={listboxId && isOpen ? listboxId : undefined}
        aria-expanded={listboxId ? isOpen : undefined}
        aria-autocomplete={listboxId ? 'list' : undefined}
        aria-activedescendant={listboxId && isOpen && highlightedIndex >= 0 && highlightedIndex < (itemCount ?? 0) ? `${listboxId}-${highlightedIndex}` : undefined}
        type="text"
        value={value}
        placeholder={placeholder}
        onValueChange={(next) => {
          onChange(next);
          setVisibleCount(8);
          if (infiniteScroll) wrapperRef.current?.scrollTo({ top: 0 });
          onOpenChange(true);
          setHighlightedIndex(-1);
        }}
        onFocus={() => onOpenChange(true)}
        // The input keeps focus after a pick closes the list, so a second click fires no focus event
        onClick={() => onOpenChange(true)}
        onKeyDown={handleKeyDown}
        className={inputClassName}
      >
        {inputLeading}
      </ClearableInput>
      {isOpen && <div ref={containerRef}>{renderedChildren}</div>}
    </div>
  );
}
