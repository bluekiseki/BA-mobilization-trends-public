export const STUDENT_LIST_SEARCH_KEY = 'students.lastListSearch';
export const STUDENT_LIST_SEARCH_EVENT = 'students:lastListSearch';

export function readStudentListSearch(): string {
  try {
    const search = localStorage.getItem(STUDENT_LIST_SEARCH_KEY) ?? '';
    return new URLSearchParams(search).toString() === search ? search : '';
  } catch {
    return '';
  }
}

export function rememberStudentListSearch(search: string) {
  try {
    if (localStorage.getItem(STUDENT_LIST_SEARCH_KEY) === search) return;
    localStorage.setItem(STUDENT_LIST_SEARCH_KEY, search);
    window.dispatchEvent(new Event(STUDENT_LIST_SEARCH_EVENT));
  } catch {
    // Storage can be unavailable.
  }
}
