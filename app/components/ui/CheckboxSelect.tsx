import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { ChevronIcon } from '~/components/common/SvgIcons';

export interface CheckboxSelectOption<T extends string> {
  value: T;
  label: string;
  /** Optional swatch color (e.g. attack/defense type), applied via inline style. Shown next to
   * the label in the dropdown, and — when every selected option carries one — as a compact dot
   * row on the closed trigger button instead of the (often long) joined label text. */
  color?: string;
  /** Same swatch, but as a Tailwind bg-* class (e.g. rarity, which needs baked-in dark: variants)
   * instead of a raw hex value. Mutually exclusive with `color` in practice. */
  colorClassName?: string;
  /** Optional leading icon (e.g. StarRating badge for star grade), shown before the label. Mutually exclusive with `color`/`colorClassName` in practice. */
  icon?: ReactNode;
  /** Optional facet count (how many currently-matching items have this value), shown trailing the label. */
  count?: number;
}

// Same look as Select size md.
const DEFAULT_BUTTON_CLASS =
  'flex h-8 w-full min-w-32 items-center justify-between gap-2 rounded-control border border-neutral-300 bg-white px-2 text-left text-sm text-neutral-900 focus-visible:outline-2 focus-visible:outline-ba-btn-blue-dark dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100';

/**
 * The menu is as wide as its longest label, so near a screen edge it can run past the viewport. When it opens, it is
 * shifted sideways just enough to stay on screen. Module-level, so the ref callback runs once per opening.
 */
const keepMenuOnScreen = (menu: HTMLDivElement | null) => {
  if (!menu) return;
  const margin = 8;
  const viewport = document.documentElement.clientWidth;
  const { left, right } = menu.getBoundingClientRect();
  const shift = right > viewport - margin ? Math.max(margin - left, viewport - margin - right) : left < margin ? margin - left : 0;
  if (shift !== 0) menu.style.translate = `${shift}px 0`;
};

interface CheckboxSelectProps<T extends string> {
  ariaLabel: string;
  options: readonly CheckboxSelectOption<T>[];
  selectedValues: ReadonlySet<T>;
  onChange: (values: Set<T>) => void;
  allOption?: CheckboxSelectOption<T>;
  className?: string;
  /** Overrides the trigger button's classes entirely (default styling otherwise). Use to match a neighboring native <select>. */
  buttonClassName?: string;
  /** Set to false to keep the joined label text on the trigger even when every selected option has a color. Defaults to true. */
  colorDotsInTrigger?: boolean;
  /** Show the number of explicitly selected options on the trigger. */
  showSelectedCount?: boolean;
  /** Single-choice mode: radio inputs, picking an option replaces the selection and closes the dropdown. */
  single?: boolean;
  /** Edge of the trigger the menu lines up with. A menu that would still leave the screen is shifted back onto it. */
  menuAlign?: 'left' | 'right';
}

export function CheckboxSelect<T extends string>({
  ariaLabel,
  options,
  selectedValues,
  onChange,
  allOption,
  className,
  buttonClassName,
  colorDotsInTrigger = true,
  showSelectedCount = false,
  single = false,
  menuAlign = 'left',
}: CheckboxSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isAllSelected = allOption !== undefined && selectedValues.has(allOption.value);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) setIsOpen(false);
    };

    if (isOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const updateSelection = (value: T) => {
    if (single) {
      onChange(new Set([value]));
      setIsOpen(false);
      return;
    }
    if (allOption && value === allOption.value) {
      onChange(isAllSelected ? new Set() : new Set([allOption.value]));
      return;
    }

    const next = new Set(selectedValues);
    if (allOption) next.delete(allOption.value);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange(next);
  };

  // Double-click selects only that option (ignores the preceding single-click toggles).
  const selectOnly = (value: T) => {
    if (single) {
      updateSelection(value);
      return;
    }
    if (allOption && value === allOption.value) {
      onChange(new Set([allOption.value]));
      return;
    }
    onChange(new Set([value]));
  };

  const selectedOptions = isAllSelected ? [] : options.filter(({ value }) => selectedValues.has(value));
  const selectedLabels = isAllSelected ? allOption.label : selectedOptions.map(({ label }) => label).join(', ');
  // When every selected option carries a color, show compact dots instead of the (potentially
  // long) joined label text — the label is still available via the button's title tooltip.
  const showColorDots = colorDotsInTrigger && !isAllSelected && selectedOptions.length > 0 && selectedOptions.every((option) => option.color || option.colorClassName);

  return (
    <div
      className={`relative ${className ?? ''}`}
      ref={dropdownRef}
      onKeyDown={(event) => {
        // Escape closes the menu first, not the dialog around it.
        if (event.key !== 'Escape' || !isOpen) return;
        event.preventDefault();
        setIsOpen(false);
      }}
    >
      <button type="button" onClick={() => setIsOpen((open) => !open)} aria-label={ariaLabel} aria-expanded={isOpen} title={selectedLabels} className={buttonClassName ?? DEFAULT_BUTTON_CLASS}>
        {showColorDots ? (
          <span className="flex items-center gap-1">
            {selectedOptions.map((option) => (
              <span
                key={option.value}
                aria-hidden="true"
                className={`h-3 w-3 shrink-0 rounded-full ${option.colorClassName ?? ''}`}
                style={option.colorClassName ? undefined : { backgroundColor: option.color }}
              />
            ))}
          </span>
        ) : (
          <span className="truncate" title={selectedLabels}>
            {selectedLabels}
          </span>
        )}
        {showSelectedCount && selectedOptions.length > 0 && <span className="ml-auto shrink-0 text-xs tabular-nums text-neutral-600 dark:text-neutral-400">{selectedOptions.length}</span>}
        <ChevronIcon className={`h-3! w-3! shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen && (
        <div
          ref={keepMenuOnScreen}
          className={`absolute ${menuAlign === 'right' ? 'right-0' : 'left-0'} top-full z-10 mt-1 w-max min-w-40 max-w-[calc(100vw-2rem)] rounded-md border border-neutral-300 bg-white p-2 dark:border-neutral-600 dark:bg-neutral-700`}
        >
          {allOption && (
            <CheckboxSelectItem option={allOption} checked={isAllSelected} onChange={updateSelection} onSelectOnly={selectOnly} single={single} onPick={() => single && setIsOpen(false)} />
          )}
          {options.map((option) => (
            <CheckboxSelectItem
              key={option.value}
              option={option}
              checked={!isAllSelected && selectedValues.has(option.value)}
              onChange={updateSelection}
              onSelectOnly={selectOnly}
              single={single}
              onPick={() => single && setIsOpen(false)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CheckboxSelectItem<T extends string>({
  option,
  checked,
  onChange,
  onSelectOnly,
  single,
  onPick,
}: {
  single: boolean;
  /** Single mode only: called when the already checked option is clicked again, which fires no input change. */
  onPick: () => void;
  option: CheckboxSelectOption<T>;
  checked: boolean;
  onChange: (value: T) => void;
  onSelectOnly: (value: T) => void;
}) {
  return (
    <label
      className="flex cursor-pointer select-none items-center gap-2 rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-600"
      onClick={single && checked ? onPick : undefined}
      onDoubleClick={() => onSelectOnly(option.value)}
    >
      <input type={single ? 'radio' : 'checkbox'} checked={checked} onChange={() => onChange(option.value)} className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-600" />
      {option.colorClassName ? (
        <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${option.colorClassName}`} />
      ) : (
        option.color && <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />
      )}
      {option.icon}
      <span className="text-sm text-neutral-700 dark:text-neutral-300">{option.label}</span>
      {option.count !== undefined && <span className="ml-auto pl-2 text-xs tabular-nums text-neutral-500 dark:text-neutral-400">{option.count}</span>}
    </label>
  );
}
