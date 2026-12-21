import { useEffect, useRef, useState } from 'react';
import { ClearableInput } from '~/components/common/ClearableInput';
import { useTranslation } from 'react-i18next';
import { FiFilter, FiSearch } from 'react-icons/fi';
import { EMPTY_REVIEW_FILTER, isReviewFilterActive, REVIEW_FILTER_KEYS, type ReviewFilter, type ReviewFilterKey } from './reviewFilter';

interface Props {
  filter: ReviewFilter;
  onChange: (filter: ReviewFilter) => void;
  counts: Record<ReviewFilterKey, number>;
}

export function ReviewFilterMenu({ filter, onChange, counts }: Props) {
  const { t } = useTranslation('planner', { keyPrefix: 'studentScanner' });
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const active = isReviewFilterActive(filter);
  const activeCount = filter.kinds.size + (filter.query.trim() ? 1 : 0);

  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const toggleKind = (key: ReviewFilterKey) => {
    const kinds = new Set(filter.kinds);
    if (kinds.has(key)) kinds.delete(key);
    else kinds.add(key);
    onChange({ ...filter, kinds });
  };

  return (
    <div className="relative shrink-0" ref={rootRef}>
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={`flex items-center gap-1 border px-2 py-1.5 text-xs ${active ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400' : 'border-neutral-200 text-neutral-600 hover:text-neutral-800 dark:border-neutral-700 dark:text-neutral-300 dark:hover:text-neutral-100'}`}
      >
        <FiFilter aria-hidden />
        <span>{t('filter')}</span>
        {active && <span className="min-w-4 bg-blue-600 px-1 text-center text-[10px] leading-4 text-white dark:bg-blue-400 dark:text-neutral-900">{activeCount}</span>}
      </button>
      {isOpen && (
        <div role="dialog" aria-label={t('filter')} className="absolute right-0 top-full z-20 mt-1 w-56 border border-neutral-300 bg-white p-2 dark:border-neutral-600 dark:bg-neutral-700">
          <label className="mb-2 flex items-center gap-1.5 border border-neutral-300 px-1.5 py-1 dark:border-neutral-500">
            <FiSearch aria-hidden className="h-3.5 w-3.5 shrink-0 text-neutral-500 dark:text-neutral-300" />
            <ClearableInput
              wrapperClassName="relative min-w-0 flex-1"
              type="search"
              value={filter.query}
              onValueChange={(query) => onChange({ ...filter, query })}
              placeholder={t('filterSearchPlaceholder')}
              aria-label={t('filterSearchPlaceholder')}
              className="w-full bg-transparent pr-7 text-sm text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-white"
            />
          </label>
          {REVIEW_FILTER_KEYS.map((key) => (
            <label key={key} className="flex cursor-pointer select-none items-center gap-2 p-1 hover:bg-neutral-100 dark:hover:bg-neutral-600">
              <input type="checkbox" checked={filter.kinds.has(key)} onChange={() => toggleKind(key)} className="h-4 w-4" />
              <span className="text-sm text-neutral-700 dark:text-neutral-200">{t(`filterKind.${key}`)}</span>
              <span className="ml-auto pl-2 text-xs tabular-nums text-neutral-500 dark:text-neutral-400">{counts[key]}</span>
            </label>
          ))}
          <button
            type="button"
            onClick={() => onChange(EMPTY_REVIEW_FILTER)}
            disabled={!active}
            className="mt-1 w-full border-t border-neutral-200 pt-1.5 text-left text-xs text-neutral-600 hover:text-neutral-900 disabled:opacity-40 dark:border-neutral-600 dark:text-neutral-300 dark:hover:text-white"
          >
            {t('filterClear')}
          </button>
        </div>
      )}
    </div>
  );
}
