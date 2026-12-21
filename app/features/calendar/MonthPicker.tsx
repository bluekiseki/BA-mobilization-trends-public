import { useEffect, useRef, useState } from 'react';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { ChevronIcon } from '~/components/common/SvgIcons';

/** A month is encoded as `year * 12 + monthIndex` (monthIndex is 0-11) so ranges compare as plain numbers. */
export const toMonthIndex = (ms: number): number => {
  const d = new Date(ms);
  return d.getFullYear() * 12 + d.getMonth();
};

interface MonthPickerProps {
  /** Currently shown month (see toMonthIndex). */
  value: number;
  /** Selectable range, inclusive. */
  min: number;
  max: number;
  onChange: (monthIndex: number) => void;
  ariaLabel: string;
  /** BCP 47 locale used for the trigger and month labels. */
  locale: string;
}

const buttonBase = 'rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm font-medium text-neutral-900 dark:text-white';

export function MonthPicker({ value, min, max, onChange, ariaLabel, locale }: MonthPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => Math.floor(value / 12));
  const rootRef = useRef<HTMLDivElement>(null);

  const minYear = Math.floor(min / 12);
  const maxYear = Math.floor(max / 12);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const triggerFormatter = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' });
  const monthFormatter = new Intl.DateTimeFormat(locale, { month: 'short' });
  const yearFormatter = new Intl.DateTimeFormat(locale, { year: 'numeric' });
  const monthLabel = (monthIndex: number) => monthFormatter.format(new Date(2000, monthIndex, 1));

  const toggle = () => {
    // Re-open on the year of the shown month
    if (!isOpen) setViewYear(Math.floor(value / 12));
    setIsOpen((open) => !open);
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={toggle}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`${buttonBase} flex items-center gap-2 py-2 pl-4 pr-3 hover:bg-neutral-50 dark:hover:bg-neutral-700`}
      >
        <span className="tabular-nums">{triggerFormatter.format(new Date(Math.floor(value / 12), value % 12, 1))}</span>
        <ChevronIcon className={`h-3! w-3! text-neutral-500 duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div role="dialog" aria-label={ariaLabel} className="absolute left-0 top-full z-50 mt-1 w-56 rounded-lg border border-neutral-300 bg-white p-2 dark:border-neutral-700 dark:bg-neutral-800">
          <div className="flex items-center justify-between pb-2">
            <button
              type="button"
              onClick={() => setViewYear((y) => y - 1)}
              disabled={viewYear <= minYear}
              aria-label={yearFormatter.format(new Date(viewYear - 1, 0, 1))}
              className="rounded p-1.5 text-neutral-700 hover:bg-neutral-100 disabled:opacity-30 disabled:hover:bg-transparent dark:text-neutral-300 dark:hover:bg-neutral-700"
            >
              <FiChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold tabular-nums">{yearFormatter.format(new Date(viewYear, 0, 1))}</span>
            <button
              type="button"
              onClick={() => setViewYear((y) => y + 1)}
              disabled={viewYear >= maxYear}
              aria-label={yearFormatter.format(new Date(viewYear + 1, 0, 1))}
              className="rounded p-1.5 text-neutral-700 hover:bg-neutral-100 disabled:opacity-30 disabled:hover:bg-transparent dark:text-neutral-300 dark:hover:bg-neutral-700"
            >
              <FiChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1 border-t border-neutral-200 pt-2 dark:border-neutral-700">
            {Array.from({ length: 12 }, (_, m) => {
              const monthIndex = viewYear * 12 + m;
              const selected = monthIndex === value;
              const disabled = monthIndex < min || monthIndex > max;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() => {
                    onChange(monthIndex);
                    setIsOpen(false);
                  }}
                  className={`rounded py-1.5 text-sm tabular-nums disabled:opacity-30 ${
                    selected ? 'bg-ba-btn-blue font-semibold text-neutral-900' : 'text-neutral-700 hover:bg-neutral-100 disabled:hover:bg-transparent dark:text-neutral-300 dark:hover:bg-neutral-700'
                  }`}
                >
                  {monthLabel(m)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
