import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchableDropdown } from '~/components/ui/SearchableDropdown';
import { useSearchMatcher } from '~/hooks/useSearchMatcher';
import type { Locale } from '~/utils/i18n/config';

export interface SearchableSelectOption {
  id: string;
  /** Plain text shown in the input once picked, and what the typed search matches against. */
  label: string;
  /** How the option looks in the list. */
  content: ReactNode;
  /** Listed but greyed out and not pickable (e.g. an item that is already taken). */
  disabled?: boolean;
}

interface SearchableSelectProps {
  options: readonly SearchableSelectOption[];
  /** Id of the picked option, or null for none. */
  value: string | null;
  onSelect: (id: string) => void;
  placeholder?: string;
  noResultsText?: string;
  inputId?: string;
  listboxId?: string;
  /** Placement of the wrapper (width, positioning). Replaces the default `relative`, so keep it positioned. */
  className?: string;
  inputClassName?: string;
  itemClassName?: string;
}

/** Single-choice dropdown with a text box to search a long list; the list rows are free-form. For a short list use Select. */
export function SearchableSelect({ options, value, onSelect, placeholder, noResultsText, inputId, listboxId, className, inputClassName, itemClassName }: SearchableSelectProps) {
  const { i18n } = useTranslation();
  const matcher = useSearchMatcher(i18n.language as Locale);
  // `query` null shows the picked option's label, otherwise the text being typed
  const [query, setQuery] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const selectedLabel = options.find((option) => option.id === value)?.label ?? '';
  const visibleOptions = useMemo(() => {
    const text = query?.trim().toLowerCase();
    return text ? options.filter((option) => matcher(option.label, text)) : options;
  }, [options, query, matcher]);

  return (
    <SearchableDropdown
      inputId={inputId}
      listboxId={listboxId}
      className={className}
      value={query ?? selectedLabel}
      onChange={setQuery}
      isOpen={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) setQuery(null);
      }}
      placeholder={placeholder}
      inputClassName={
        inputClassName ?? 'w-full rounded-control border border-neutral-300 bg-white py-2 pl-4 pr-8 text-sm outline-none focus:border-blue-500 dark:border-neutral-600 dark:bg-neutral-900'
      }
      items={visibleOptions.map((option) => ({ id: option.id, content: option.content, disabled: option.disabled }))}
      onSelectIndex={(index) => {
        const option = visibleOptions[index];
        if (!option || option.disabled) return;
        onSelect(option.id);
        setQuery(null);
        setIsOpen(false);
      }}
      itemClassName={
        itemClassName ??
        'flex min-h-9 w-full items-center gap-3 border-b border-neutral-100 px-3 py-1.5 text-left text-sm text-neutral-800 hover:bg-neutral-100 disabled:hover:bg-transparent dark:border-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700 dark:disabled:hover:bg-transparent'
      }
      noResultsText={noResultsText}
    />
  );
}
