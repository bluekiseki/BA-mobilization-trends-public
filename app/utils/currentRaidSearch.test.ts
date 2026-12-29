import { afterEach, expect, it, vi } from 'vitest';
import { currentRaidSearch } from './currentRaidSearch';
import type { SearchEntry } from './siteSearch';

const entries: SearchEntry[] = [
  { type: 'page', name: '실시간 대시보드', path: '/live' },
  { type: 'raid', name: '시로&쿠로', path: '/dashboard/jp/E37' },
];
const labels = { raid: '총력전', eraid: '대결전' };
afterEach(() => {
  vi.useRealTimers();
});

it('lists the current JP raid like an archived season without a separate dashboard page', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-29T12:00:00+09:00'));
  expect(currentRaidSearch(entries, 'ko', labels)).toEqual([entries[1]]);
  vi.setSystemTime(new Date('2026-12-30T12:00:00+09:00'));
  const next = currentRaidSearch(entries, 'ko', labels);
  expect(next).toEqual([
    entries[1],
    expect.objectContaining({
      type: 'raid',
      name: '예로니무스',
      path: '/live',
      detail: '총력전 · JP · 2026-12-30',
      aliases: ['R96'],
    }),
  ]);
  const archived: SearchEntry = { type: 'raid', path: '/dashboard/jp/R96', name: '예로니무스' };
  expect(currentRaidSearch([...entries, archived], 'ko', labels)).toEqual([entries[1], archived]);
});
