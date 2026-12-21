import type { ShouldRevalidateFunctionArgs } from 'react-router';

// The locale-like first path segment ('ko', 'zh-Hant', also unsupported ones such as 'zh-TW' that the root redirects
// or the layout rejects); '' for unprefixed paths such as /students
const localeSegment = (url: URL) => {
  const first = url.pathname.split('/')[1] ?? '';
  return /^[a-z]{2}(-[A-Za-z]+)?$/.test(first) ? first : '';
};

// The root and layout loaders read the locale (path prefix or `?lang=`) only, so moving between pages of the same locale
// or changing any other search param (filters, sorting) has nothing to reload. Without this every navigation asks the
// server for both loaders again, a round trip even for pages that load their own data in the browser.
export function shouldRevalidateOnPathOrLang({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  if (formMethod) return defaultShouldRevalidate;
  return localeSegment(currentUrl) !== localeSegment(nextUrl) || currentUrl.searchParams.get('lang') !== nextUrl.searchParams.get('lang');
}
