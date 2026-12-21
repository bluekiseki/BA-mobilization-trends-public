import { describe, expect, it } from 'vitest';
import defaultMatch from '~/utils/matchers/default';
import { estimateRaidClearTimes } from './calculateTimeFromScore';
import { searchSiteEntries, type SearchEntry } from './siteSearch';

const page = (path: string, name: string, aliases?: string[]): SearchEntry => ({ type: 'page', path, name, aliases });
const raid = (path: string, name: string, date: string): SearchEntry => ({ type: 'raid', path, name, date });
const pathsOf = (entries: SearchEntry[]) => entries.map((entry) => entry.path);

describe('searchSiteEntries', () => {
  const entries: SearchEntry[] = [
    page('/planner/inventory', 'Inventory', ['item', 'resource']),
    page('/planner/event', 'Event Planner', ['farming']),
    { type: 'student', path: '/students/10000', name: 'Aru', aliases: ['rikuhachima'] },
    raid('/dashboard/jp/R43', 'Chesed', '2022-12-07'),
    raid('/dashboard/jp/R58', 'Chesed', '2023-09-13'),
    { type: 'event', path: '/planner/event/701', name: 'Event Chesed', date: '2023-12-06' },
  ];

  it('lists the pages for an empty query', () => {
    expect(pathsOf(searchSiteEntries(entries, '  ', defaultMatch, 10))).toEqual(['/planner/inventory', '/planner/event']);
  });

  it('finds an entry by name or by alias, and ranks a name match above an alias match', () => {
    expect(pathsOf(searchSiteEntries(entries, 'rikuhachima', defaultMatch, 10))).toEqual(['/students/10000']);
    expect(pathsOf(searchSiteEntries(entries, 'item', defaultMatch, 10))).toEqual(['/planner/inventory']);
    expect(pathsOf(searchSiteEntries(entries, 'event', defaultMatch, 10))[0]).toBe('/planner/event');
  });

  it('puts an exact or prefix name match first, then newer seasons first among equals', () => {
    expect(pathsOf(searchSiteEntries(entries, 'chesed', defaultMatch, 10))).toEqual(['/dashboard/jp/R58', '/dashboard/jp/R43', '/planner/event/701']);
  });

  it('caps the result count and returns nothing for an unmatched query', () => {
    expect(searchSiteEntries(entries, 'chesed', defaultMatch, 1)).toHaveLength(1);
    expect(searchSiteEntries(entries, 'zzz', defaultMatch, 10)).toEqual([]);
  });

  it('returns all matches by default so scrolling does not stop at the old result cap', () => {
    const many = Array.from({ length: 30 }, (_, i) => raid(`/dashboard/jp/R${i}`, 'Chesed', '2022-12-07'));
    expect(searchSiteEntries(many, 'chesed', defaultMatch)).toHaveLength(30);
  });
});

describe('estimateRaidClearTimes', () => {
  it('groups possible clear times by boss time limit', () => {
    const times = estimateRaidClearTimes(54_393_000);
    expect(times[0]).toEqual({ limit: '4:00', seconds: 0 });
    expect(times[1]?.limit).toBe('4:30');
    expect(times).toHaveLength(2);
  });

  it('omits estimates above every single-clear maximum', () => {
    expect(estimateRaidClearTimes(100_000_000)).toEqual([]);
  });
});
