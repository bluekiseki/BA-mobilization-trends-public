import { ShortcutPills } from '~/components/shell/ShortcutPills';
import { useTranslation } from 'react-i18next';
import { HiOutlineMagnifyingGlass } from 'react-icons/hi2';
import { Kbd } from '~/components/ui/Kbd';
import { useHomeShortcuts } from '~/store/homeShortcuts';
import type { Locale } from '~/utils/i18n/config';

export function HomeSearch({ locale }: { locale: Locale }) {
  const { t: ui } = useTranslation('ui');
  const open = useHomeShortcuts((s) => s.setSearchOpen);
  return (
    <div className="space-y-2">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => open(true)}
        className="flex h-12 w-full items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-600 hover:border-ba-btn-blue-dark sm:text-base dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-ba-btn-blue"
      >
        <HiOutlineMagnifyingGlass className="shrink-0 text-xl" />
        <span className="truncate" title={ui('siteSearchPlaceholder')}>
          {ui('siteSearchPlaceholder')}
        </span>
        <Kbd aria-hidden className="ml-auto max-sm:hidden">
          /
        </Kbd>
      </button>
      <ShortcutPills locale={locale} />
    </div>
  );
}
