import { useTranslation } from 'react-i18next';
import { HiOutlineStar, HiStar } from 'react-icons/hi2';
import { Link } from 'react-router';
import { IconButton } from '~/components/ui/IconButton';
import { needsDocumentLoad } from '~/hooks/isolatedRoutes';
import { emptyPages, useHomeShortcuts } from '~/store/homeShortcuts';
import type { Locale } from '~/utils/i18n/config';
import { localeLink } from '~/utils/localeLink';

export function ShortcutStar({ locale, to, label }: { locale: Locale; to: string; label: string }) {
  const { t } = useTranslation('ui');
  const toggle = useHomeShortcuts((s) => s.toggle);
  const pinned = useHomeShortcuts((s) => s.pages[locale]?.favorites.some((item) => item.to === to) ?? false);
  return (
    <IconButton size="md" variant="round" label={t('shortcutFavorite', { name: label })} active={pinned} activeStyle="subtle" onClick={() => toggle(locale, { to, label })}>
      {pinned ? <HiStar /> : <HiOutlineStar />}
    </IconButton>
  );
}

export function ShortcutPills({ locale, onNavigate }: { locale: Locale; onNavigate?: () => void }) {
  const { t } = useTranslation('common');
  const { favorites, recent } = useHomeShortcuts((s) => s.pages[locale] ?? emptyPages);
  const suggested = [
    { to: '/dashboard/jp', label: t('navigation.dashboard') },
    { to: '/planner/gacha', label: t('navigation.gachaPlanner') },
    { to: '/planner/event', label: t('navigation.eventPlanner') },
    { to: '/students', label: t('navigation.students') },
    { to: '/calendar', label: t('home.schedule') },
  ].map((item) => ({ ...item, to: localeLink(locale, item.to) }));
  const pages = [...favorites, ...recent, ...(onNavigate ? [] : suggested)]
    .filter((page, index, all) => /^\/(?![\/\\])/.test(page.to) && all.findIndex((item) => item.to === page.to) === index)
    .slice(0, onNavigate ? undefined : Math.max(5, favorites.length + 2));

  if (!pages.length) return null;
  return (
    <div className="mt-2 flex h-11 items-start gap-2 overflow-x-auto">
      {pages.map((page) => {
        const label = page.to === localeLink(locale, '/dashboard/kr') ? t('navigation.dashboard') + ' (KR)' : (suggested.find((item) => item.to === page.to)?.label ?? page.label);
        return (
          <div key={page.to} className="flex shrink-0 items-center rounded-full bg-neutral-100 dark:bg-neutral-800">
            <ShortcutStar locale={locale} to={page.to} label={label} />
            <Link
              onClick={onNavigate}
              to={page.to}
              reloadDocument={needsDocumentLoad(page.to)}
              title={label}
              className="min-w-0 truncate py-1.5 pl-1 pr-3 text-sm font-medium hover:underline"
              style={{ maxWidth: 'min(60vw, 16rem)' }}
            >
              {label}
            </Link>
          </div>
        );
      })}
    </div>
  );
}
