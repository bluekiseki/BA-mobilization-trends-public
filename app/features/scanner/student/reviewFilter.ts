import type { ReviewChangeKind } from './reviewImpact';
import type { StudentReviewRow } from './reviewTypes';

export const REVIEW_FILTER_KEYS = ['new', 'changed', 'unconfirmed', 'excluded', 'unrecognized'] as const;
export type ReviewFilterKey = (typeof REVIEW_FILTER_KEYS)[number];

export interface ReviewFilter {
  kinds: ReadonlySet<ReviewFilterKey>;
  query: string;
}

export const EMPTY_REVIEW_FILTER: ReviewFilter = { kinds: new Set(), query: '' };

export const isReviewFilterActive = (filter: ReviewFilter): boolean => filter.kinds.size > 0 || filter.query.trim() !== '';

export const rowMatchesKind = (key: ReviewFilterKey, row: StudentReviewRow, changeKind: ReviewChangeKind | null, confirmed: boolean): boolean => {
  switch (key) {
    case 'new':
      return changeKind === 'new';
    case 'changed':
      return changeKind === 'changed';
    case 'unconfirmed':
      return !confirmed;
    case 'excluded':
      return !row.apply;
    case 'unrecognized':
      return row.studentId === null;
  }
};

/** Checked kinds combine with OR (none checked = all rows); the name search then narrows with AND. */
export const rowMatchesFilter = (filter: ReviewFilter, row: StudentReviewRow, changeKind: ReviewChangeKind | null, confirmed: boolean): boolean => {
  const query = filter.query.trim().toLowerCase();
  if (query && !row.name.toLowerCase().includes(query)) return false;
  if (filter.kinds.size === 0) return true;
  return [...filter.kinds].some((key) => rowMatchesKind(key, row, changeKind, confirmed));
};
