// app/components/LocaleSwitcher.tsx
import LocaleSwitcherSelect, { changePathLanguage } from './LocaleSwitcherSelect';

import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineLanguage } from 'react-icons/hi2';
import { useLocation, useNavigate } from 'react-router';
import { SUPORTED_LOCALES, type Locale } from '~/utils/i18n/config';
import { languageName as englishName } from '~/locales/en/ui.json';
import { languageName as japaneseName } from '~/locales/ja/ui.json';
import { languageName as koreanName } from '~/locales/ko/ui.json';
import { languageName as traditionalChineseName } from '~/locales/zh_Hant/ui.json';
import { languageName as brazilianPortugueseName } from '~/locales/pt_BR/ui.json';
import { useOutsideClick } from '~/hooks/useOutsideClick';

export const languageNames: Record<Locale, string> = {
  en: englishName,
  ko: koreanName,
  ja: japaneseName,
  'zh-Hant': traditionalChineseName,
  'pt-BR': brazilianPortugueseName,
};

export const LOCALES = SUPORTED_LOCALES.map((value) => ({ value, label: languageNames[value] }));

export default function LocaleSwitcher() {
  // const {t, i18n} = useTranslation('LocaleSwitcher');
  const { t, i18n } = useTranslation('common', { keyPrefix: 'LocaleSwitcher' });
  const locale = i18n.language;

  return <LocaleSwitcherSelect defaultValue={locale} items={LOCALES} label={t('label')} />;
}

/** Switches the page language: the same page under the other locale's path. */
export function useSelectLocale(currentLocale: Locale) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (val: Locale) => {
    if (val === currentLocale) return;
    document.documentElement.lang = val;
    void navigate(changePathLanguage(currentLocale, val, pathname) + search);
  };
}

// Language dropdown
export const LocaleDropdown = ({ currentLocale }: { currentLocale: Locale }) => {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { t: t_ui } = useTranslation('ui');
  const selectLocale = useSelectLocale(currentLocale);
  useOutsideClick(ref, () => setIsOpen(false));

  const handleSelect = (val: Locale) => {
    setIsOpen(false);
    selectLocale(val);
  };

  return (
    <div className="relative flex items-center" ref={ref}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        title={t_ui('language')}
        aria-label={t_ui('language')}
        className="flex items-center text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white transition-colors"
      >
        <HiOutlineLanguage className="text-xl" strokeWidth={1.5} />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-32 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg shadow-lg py-1 z-50">
          {LOCALES.map((loc) => (
            <button
              key={loc.value}
              onClick={() => handleSelect(loc.value)}
              className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${currentLocale === loc.value ? 'font-bold text-neutral-900 dark:text-white bg-neutral-50 dark:bg-neutral-800/50' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
            >
              {loc.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
