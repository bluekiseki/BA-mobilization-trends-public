import { useSyncExternalStore } from 'react';
import type { Locale } from '~/utils/i18n/config';
import { localeLink } from '~/utils/localeLink';
import { readStudentListSearch, STUDENT_LIST_SEARCH_EVENT } from '~/utils/students/studentListQuery';

function subscribe(notify: () => void) {
  window.addEventListener(STUDENT_LIST_SEARCH_EVENT, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(STUDENT_LIST_SEARCH_EVENT, notify);
    window.removeEventListener('storage', notify);
  };
}

const serverSearch = () => '';

// The remembered search of the student list; empty in the server HTML, so cached pages stay the same for everyone
export function useStudentListSearch() {
  return useSyncExternalStore(subscribe, readStudentListSearch, serverSearch);
}

export function useStudentListLink(locale: Locale) {
  const search = useStudentListSearch();
  return localeLink(locale, '/students') + (search ? `?${search}` : '');
}
