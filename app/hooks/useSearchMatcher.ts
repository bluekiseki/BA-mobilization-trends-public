// hooks/useSearchMatcher.ts
import { useState, useEffect } from 'react';
import defaultMatch from '../utils/matchers/default';
import { selectedGameLocale, type Locale } from '../utils/i18n/config';

type MatcherFunction = (target: string, query: string) => boolean;

// Download only the files required by the language code.
async function loadMatcher(locale: Locale): Promise<MatcherFunction> {
  if (locale === 'ko') return (await import('../utils/matchers/ko')).default;
  if (locale === 'ja') return (await import('../utils/matchers/ja')).default;
  if (locale === 'en') return (await import('../utils/matchers/en')).default;
  return defaultMatch;
}

export function useSearchMatcher(locale: Locale) {
  const [matcher, setMatcher] = useState<MatcherFunction>(() => defaultMatch);

  useEffect(() => {
    let isMounted = true;

    // Lists mix page labels (site language) with game names (game language), so a hit in either counts.
    void Promise.all([...new Set([locale, selectedGameLocale(locale)])].map(loadMatcher))
      .then((matchers) => {
        if (isMounted) setMatcher(() => (target: string, query: string) => matchers.some((match) => match(target, query)));
      })
      .catch((e: unknown) => console.error('Matcher loading failed', e));

    return () => {
      isMounted = false;
    };
  }, [locale]);

  return matcher;
}
