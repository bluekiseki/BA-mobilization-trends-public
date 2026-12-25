import { SheetIcon } from '~/components/common/SheetIcon';
import { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FiChevronDown, FiChevronUp, FiX } from 'react-icons/fi';
import { StarRating } from '~/components/student/StarRating';
import { SearchableDropdown } from '~/components/ui/SearchableDropdown';
import type { StudentConditionBase } from '~/types/raidReport';
import { createStudentFilter, hasStudentFilter, type StudentFilterState } from './studentFilter';

type FilterMode = 'exclude' | 'include';

const UNKNOWN_STAR_ORDER = 99;

function sortStars(stars: readonly number[]): number[] {
  return [...stars].sort((a, b) => (a || UNKNOWN_STAR_ORDER) - (b || UNKNOWN_STAR_ORDER));
}

interface StudentFilterBarProps {
  filter: StudentFilterState;
  onChange: (filter: StudentFilterState) => void;
  studentNames: Map<number, string>;
  /** How often each student appears at each star (raid-report scale, 0 = unknown); students without an entry cannot be narrowed by star. */
  starOptions?: Map<number, Map<number, number>>;
  searchFn: (query: string, excludedIds: Set<number>) => Array<[number, string]>;
  usageCounts?: Map<number, number>;
  filteredCount?: number;
  totalCount?: number;
  resultsPresentation?: 'dropdown' | 'inline';
  /** Match dense control panels (e.g. composition chart) instead of using touch-sized controls on mobile */
  compact?: boolean;
}

export function StudentFilterBar({
  filter,
  onChange,
  studentNames,
  starOptions,
  searchFn,
  usageCounts,
  filteredCount,
  totalCount,
  resultsPresentation = 'dropdown',
  compact = false,
}: StudentFilterBarProps) {
  const { t } = useTranslation('dashboard');
  const { t: t_ui } = useTranslation('ui');
  const listboxId = useId();
  const hintId = useId();
  const searchRef = useRef<HTMLDivElement>(null);
  const [addMode, setAddMode] = useState<FilterMode>('exclude');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  // The result row whose star picker is open, with the stars ticked so far
  const [starPick, setStarPick] = useState<{ id: number; stars: number[] } | null>(null);
  const inline = resultsPresentation === 'inline';
  const touchHeight = compact ? 'min-h-7' : 'min-h-11 sm:min-h-7';
  // Students that already have an all-stars condition are hidden from the results; a narrowed one can be added again for other stars.
  const results = useMemo(
    () => searchFn(search, new Set([...filter.exclude, ...filter.include].filter((condition) => condition.starValues.length === 0).map((condition) => condition.id))),
    [searchFn, search, filter.exclude, filter.include],
  );
  const hasFilter = hasStudentFilter(filter);

  function updateList(mode: FilterMode, next: StudentConditionBase[]) {
    const exclude = mode === 'exclude' ? next : filter.exclude;
    onChange({ exclude, include: mode === 'include' ? next : filter.include, allowAssist: exclude.length > 0 && filter.allowAssist });
  }

  function addStudent(id: number, starValues: number[] = []) {
    updateList(addMode, [...filter[addMode], { id, starValues: sortStars(starValues) }]);
    setSearch('');
    setStarPick(null);
    setOpen(inline);
    if (inline) searchRef.current?.querySelector('input')?.focus({ preventScroll: true });
  }

  function removeCondition(mode: FilterMode, index: number) {
    updateList(
      mode,
      filter[mode].filter((_, i) => i !== index),
    );
  }

  function toggleStarPick(star: number) {
    setStarPick((current) => (current ? { ...current, stars: current.stars.includes(star) ? current.stars.filter((value) => value !== star) : [...current.stars, star] } : current));
  }

  function renderStar(star: number, size: number) {
    return star === 0 ? <span className="text-xs">{t_ui('etc')}</span> : <StarRating n={star} size={size} />;
  }

  function starLabel(star: number): string {
    if (star === 0) return t_ui('etc');
    if (star <= 5) return `${star}★`;
    return star === 6 ? 'UE' : `UE${star - 6}`;
  }

  return (
    <div className={inline ? 'space-y-3' : 'flex flex-wrap items-center gap-x-3 gap-y-2'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`text-neutral-700 dark:text-neutral-200 ${compact ? '' : 'font-medium'}`}>
          {t('composition.mopup_filter')}
          {hasFilter && filteredCount !== undefined && totalCount !== undefined && (
            <span className="ml-2 text-xs font-mono text-neutral-500">
              {filteredCount}/{totalCount}
            </span>
          )}
        </span>
        {hasFilter && (
          <button
            type="button"
            onClick={() => {
              onChange(createStudentFilter());
            }}
            className={`${touchHeight} px-2 text-sm text-neutral-600 dark:text-neutral-300`}
          >
            {t_ui('reset')}
          </button>
        )}
      </div>
      {(['exclude', 'include'] as const).map((mode) => {
        const conditions = filter[mode];
        if (conditions.length === 0) return null;
        const modeLabel = mode === 'exclude' ? t('tagHardExclude') : t_ui('include');
        const chipColor =
          mode === 'exclude'
            ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-700 dark:bg-red-900/20 dark:text-red-300'
            : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-900/20 dark:text-blue-300';
        return (
          <div key={mode} className={`flex flex-wrap items-center gap-2 ${inline ? '' : 'order-3 w-full'}`}>
            <span className="text-xs text-neutral-600 dark:text-neutral-300">{modeLabel}:</span>
            {conditions.map((condition, index) => {
              const name = studentNames.get(condition.id) ?? String(condition.id);
              const summary = sortStars(condition.starValues).map(starLabel).join(' ');
              return (
                <button
                  key={`${condition.id}-${index}`}
                  type="button"
                  aria-label={`${name}${summary ? ` ${summary}` : ''}, ${modeLabel}, ${t_ui('delete')}`}
                  onClick={() => removeCondition(mode, index)}
                  className={`flex ${touchHeight} items-center gap-1.5 rounded-full border px-2 text-xs ${chipColor}`}
                >
                  <SheetIcon sheet="student" id={condition.id} alt="" className="h-6 w-6 rounded-full" />
                  <span>{name}</span>
                  {condition.starValues.length > 0 && (
                    <span className="flex items-center">
                      {sortStars(condition.starValues).map((star) => (
                        <span key={star}>{renderStar(star, 16)}</span>
                      ))}
                    </span>
                  )}
                  <FiX size={14} />
                </button>
              );
            })}
          </div>
        );
      })}
      <div className={inline ? 'space-y-3' : 'contents'}>
        <div className={inline ? undefined : 'order-2'}>
          <label
            title={t('composition.allow_assist_hint')}
            className={`flex ${touchHeight} items-center gap-2 text-sm ${filter.exclude.length === 0 ? 'text-neutral-500 dark:text-neutral-400' : 'cursor-pointer text-neutral-800 dark:text-neutral-100'}`}
          >
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={filter.allowAssist}
              disabled={filter.exclude.length === 0}
              aria-describedby={hintId}
              onChange={(event) => onChange({ ...filter, allowAssist: event.target.checked })}
            />
            {t('composition.allow_assist')}
          </label>
          <p id={hintId} className={inline ? 'text-xs text-neutral-500 dark:text-neutral-400' : 'sr-only'}>
            {t('composition.allow_assist_hint')}
          </p>
        </div>
        <div className={`flex gap-2 ${inline ? 'flex-col' : 'order-1 flex-wrap items-center'}`}>
          <div className={`flex shrink-0 overflow-hidden rounded-control ${compact ? 'border border-neutral-200 dark:border-neutral-700' : ''}`}>
            {(['exclude', 'include'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={addMode === mode}
                onClick={() => {
                  setAddMode(mode);
                  setStarPick(null);
                }}
                className={
                  compact
                    ? `flex-1 whitespace-nowrap border-r px-3 py-1.5 text-xs font-medium last:border-r-0 border-neutral-200 dark:border-neutral-700 ${addMode === mode ? 'bg-ba-btn-blue text-black' : 'cursor-pointer bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700'}`
                    : `min-h-11 sm:min-h-7 flex-1 whitespace-nowrap border px-3 text-sm ${addMode === mode ? 'border-ba-btn-blue bg-ba-btn-blue text-neutral-950' : 'border-neutral-300 bg-ba-btn-gray text-neutral-950 dark:border-neutral-600'}`
                }
              >
                {mode === 'exclude' ? t('tagHardExclude') : t_ui('include')}
              </button>
            ))}
          </div>
          <div ref={searchRef} className={inline ? 'w-full' : compact ? 'min-w-0 flex-1 sm:w-64 sm:flex-none' : 'w-64'}>
            <SearchableDropdown
              value={search}
              onChange={(value) => {
                setSearch(value);
                setStarPick(null);
              }}
              isOpen={open}
              onOpenChange={(value) => {
                setOpen(value);
                if (!value) setStarPick(null);
              }}
              placeholder={t('searchStudentByName')}
              listboxId={listboxId}
              onSelectIndex={(index) => addStudent(results[index][0])}
              resultsPresentation={resultsPresentation}
              noResultsText={t_ui('noResults')}
              loadMoreText={t_ui('loadMore')}
              itemClassName="flex min-h-11 sm:min-h-7 w-full items-center gap-2 px-2 py-2 sm:py-1 text-left text-sm text-neutral-800 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-700"
              items={results.map(([id, name]) => {
                const counts = starOptions?.get(id);
                const options = sortStars(Array.from(counts?.keys() ?? []));
                const picking = starPick?.id === id ? starPick : null;
                return {
                  id: String(id),
                  content: (
                    <>
                      <SheetIcon sheet="student" id={id} alt="" className="h-7 w-7 sm:h-6 sm:w-6 shrink-0 rounded-full" />
                      <span className="min-w-0 flex-1 truncate" title={name}>
                        {name}
                      </span>
                      {usageCounts && <span className="shrink-0 font-mono text-xs text-neutral-500 dark:text-neutral-400">{usageCounts.get(id) || ''}</span>}
                    </>
                  ),
                  trailing:
                    options.length > 0 ? (
                      <button
                        type="button"
                        aria-label={`${name}, ${t('selectStar')}`}
                        aria-expanded={picking !== null}
                        title={t('selectStar')}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => setStarPick(picking ? null : { id, stars: [] })}
                        className={`flex ${touchHeight} shrink-0 items-center px-2 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-700 ${picking ? 'bg-neutral-100 dark:bg-neutral-700' : ''}`}
                      >
                        {picking ? <FiChevronUp size={16} /> : <FiChevronDown size={16} />}
                      </button>
                    ) : undefined,
                  expanded: picking ? (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-neutral-200 px-2 py-2 dark:border-neutral-700">
                      {options.map((star) => {
                        const selected = picking.stars.includes(star);
                        return (
                          <button
                            key={star}
                            type="button"
                            aria-pressed={selected}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => toggleStarPick(star)}
                            aria-label={starLabel(star)}
                            className={`flex ${touchHeight} items-center gap-1 rounded-control border px-1.5 ${selected ? 'border-ba-btn-blue-dark bg-ba-btn-blue/30' : 'border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-900'}`}
                          >
                            {renderStar(star, 20)}
                            <span className="font-mono text-xs text-neutral-600 dark:text-neutral-300">{counts?.get(star)}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        disabled={picking.stars.length === 0}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => addStudent(id, picking.stars)}
                        className={`${touchHeight} ml-auto rounded-control border border-ba-btn-blue bg-ba-btn-blue px-3 text-xs text-neutral-950 disabled:opacity-40`}
                      >
                        {t_ui('add')}
                      </button>
                    </div>
                  ) : undefined,
                };
              })}
              inputClassName={
                compact
                  ? 'w-full rounded-control border border-neutral-300 bg-white py-1 pl-2 pr-8 text-sm text-neutral-900 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100'
                  : 'min-h-11 sm:min-h-7 w-full rounded-control border border-neutral-300 bg-white pl-3 pr-8 text-base sm:text-sm text-neutral-900 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100'
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
