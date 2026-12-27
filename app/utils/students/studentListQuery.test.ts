import { afterEach, describe, expect, it, vi } from 'vitest';
import { readStudentListSearch, rememberStudentListSearch, STUDENT_LIST_SEARCH_EVENT, STUDENT_LIST_SEARCH_KEY } from './studentListQuery';

afterEach(() => vi.unstubAllGlobals());

describe('student list search', () => {
  it('saves the list query, notifies the current tab, and clears the query', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: storage.set.bind(storage) });
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });

    expect(readStudentListSearch()).toBe('');
    rememberStudentListSearch('q=Hoshino+%28Swimsuit%29&view=content');
    expect(readStudentListSearch()).toBe('q=Hoshino+%28Swimsuit%29&view=content');
    expect(dispatchEvent.mock.calls[0]?.[0]).toHaveProperty('type', STUDENT_LIST_SEARCH_EVENT);
    rememberStudentListSearch('');
    expect(storage.get(STUDENT_LIST_SEARCH_KEY)).toBe('');
    expect(readStudentListSearch()).toBe('');
  });

  it('falls back when storage contains an invalid search or is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: () => '?view=content#invalid' });
    expect(readStudentListSearch()).toBe('');
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Storage blocked');
      },
    });
    expect(readStudentListSearch()).toBe('');
    expect(() => rememberStudentListSearch('view=content')).not.toThrow();
  });
});
