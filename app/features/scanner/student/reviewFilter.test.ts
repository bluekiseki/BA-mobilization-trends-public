import { describe, expect, it } from 'vitest';
import { EMPTY_REVIEW_FILTER, isReviewFilterActive, rowMatchesFilter } from './reviewFilter';
import type { StudentReviewRow } from './reviewTypes';

const row = (patch: Partial<StudentReviewRow>) => ({ studentId: 1, name: 'Hifumi', apply: true, ...patch }) as StudentReviewRow;

describe('review filter', () => {
  it('shows every row when nothing is checked and the query is empty', () => {
    expect(isReviewFilterActive(EMPTY_REVIEW_FILTER)).toBe(false);
    expect(rowMatchesFilter(EMPTY_REVIEW_FILTER, row({}), null, false)).toBe(true);
  });

  it('combines checked kinds with OR', () => {
    const filter = { kinds: new Set(['new', 'excluded'] as const), query: '' };
    expect(rowMatchesFilter(filter, row({}), 'new', true)).toBe(true);
    expect(rowMatchesFilter(filter, row({ apply: false }), null, true)).toBe(true);
    expect(rowMatchesFilter(filter, row({}), 'changed', true)).toBe(false);
  });

  it('matches unconfirmed and unrecognized rows', () => {
    expect(rowMatchesFilter({ kinds: new Set(['unconfirmed'] as const), query: '' }, row({}), null, false)).toBe(true);
    expect(rowMatchesFilter({ kinds: new Set(['unconfirmed'] as const), query: '' }, row({}), null, true)).toBe(false);
    expect(rowMatchesFilter({ kinds: new Set(['unrecognized'] as const), query: '' }, row({ studentId: null }), null, true)).toBe(true);
  });

  it('narrows by name with AND and ignores case and surrounding spaces', () => {
    const filter = { kinds: new Set(['new'] as const), query: ' hifu ' };
    expect(rowMatchesFilter(filter, row({}), 'new', false)).toBe(true);
    expect(rowMatchesFilter(filter, row({ name: 'Mika' }), 'new', false)).toBe(false);
    expect(rowMatchesFilter({ kinds: new Set(), query: 'mika' }, row({}), null, false)).toBe(false);
  });
});
