import { initReactI18next } from 'react-i18next';
import { createCookie } from 'react-router';
import { createI18nextMiddleware } from 'remix-i18next';
import resources from '~/locales'; // Import your locales
import 'i18next';
import { DEFAULT_LOCALE, SUPORTED_LOCALES, type Locale } from '~/utils/i18n/config';

// This cookie will be used to store the user locale preference
export const localeCookie = createCookie('lng', {
  path: '/',
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  httpOnly: true,
});

export const [i18nextMiddleware, getLocale, getInstance] = createI18nextMiddleware({
  detection: {
    supportedLanguages: [...SUPORTED_LOCALES], // Your supported languages, the fallback should be last
    fallbackLanguage: DEFAULT_LOCALE, // Your fallback language
    findLocale(request) {
      const url = new URL(request.url);
      let locale = url.searchParams.get('lang') || url.pathname.split('/').at(1);
      locale = locale?.replace(/\.data$/, '');

      return Promise.resolve(locale && SUPORTED_LOCALES.includes(locale as Locale) ? locale : DEFAULT_LOCALE);
    },
    cookie: localeCookie, // The cookie to store the user preference
  },
  // Keys missing in a language (pt_BR gets no new ones) are shown in English, as in entry.client.tsx
  // React already escapes rendered strings; i18next escaping would double-escape (e.g. "&" -> "&amp;" in titles)
  // An empty string is a deliberate translation (e.g. a unit that one language leaves out); since i18next 27 it would otherwise fall back to the key
  i18next: { resources, fallbackLng: DEFAULT_LOCALE, interpolation: { escapeValue: false }, returnEmptyString: true },
  plugins: [initReactI18next], // Plugins you may need, like react-i18next
});

// This adds type-safety to the `t` function
declare module 'i18next' {
  interface CustomTypeOptions {
    // defaultNS: "translation";
    // defaultNS: "common";
    resources: typeof resources.en; // Use `en` as source of truth for the types
  }
}
