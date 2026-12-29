import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Locale } from '~/utils/i18n/config';

type Shortcut = { to: string; label: string };
type Pages = { favorites: Shortcut[]; recent: Shortcut[] };
type State = {
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  pages: Partial<Record<Locale, Pages>>;
  visit: (locale: Locale, page: Shortcut) => void;
  toggle: (locale: Locale, page: Shortcut) => void;
};

export const emptyPages: Pages = { favorites: [], recent: [] };

export const useHomeShortcuts = create<State>()(
  persist(
    (set) => ({
      searchOpen: false,
      setSearchOpen: (searchOpen) => set({ searchOpen }),
      pages: {},
      visit: (locale, page) =>
        set(({ pages }) => {
          const current = pages[locale] ?? emptyPages;
          const recent = [page, ...current.recent.filter((item) => item.to !== page.to)].slice(0, 8);
          return { pages: { ...pages, [locale]: { ...current, recent } } };
        }),
      toggle: (locale, page) =>
        set(({ pages }) => {
          const current = pages[locale] ?? emptyPages;
          const rest = current.favorites.filter((item) => item.to !== page.to);
          const favorites = rest.length === current.favorites.length ? [page, ...rest] : rest;
          return { pages: { ...pages, [locale]: { ...current, favorites } } };
        }),
    }),
    { name: 'home-shortcuts-v1', partialize: ({ pages }) => ({ pages }) },
  ),
);
