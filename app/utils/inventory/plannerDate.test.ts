import { describe, expect, it } from 'vitest';
import { contentTodayGmt9Date, dailyResetGmt9Date, gmt9Date, scheduleMs } from './plannerDate';

describe('scheduleMs', () => {
  it('reads times without an offset as KST and keeps explicit offsets', () => {
    expect(scheduleMs('2026-12-08 10:59:59')).toBe(Date.parse('2026-12-08T01:59:59Z'));
    expect(scheduleMs('2026-12-08')).toBe(Date.parse('2026-12-07T15:00:00Z'));
    expect(scheduleMs('2026-12-08T03:59:59+09:00')).toBe(Date.parse('2026-12-07T18:59:59Z'));
    expect(scheduleMs('2026-12-08T00:00:00Z')).toBe(Date.parse('2026-12-08T00:00:00Z'));
  });
});

describe('gmt9Date', () => {
  it('gives the KST calendar day', () => {
    expect(gmt9Date(Date.parse('2026-12-07T15:00:00Z'))).toBe('2026-12-08');
    expect(gmt9Date(Date.parse('2026-12-07T14:59:59Z'))).toBe('2026-12-07');
  });
});

it('turns the daily refill day at 04:00 KST, before the 11:00 content day', () => {
  // 2026-12-02 03:59 KST is still the 1st's refill; 04:00 starts the 2nd's while the content day is still the 1st.
  expect(dailyResetGmt9Date(Date.parse('2026-12-01T18:59:00Z'))).toBe('2026-12-01');
  expect(dailyResetGmt9Date(Date.parse('2026-12-01T19:00:00Z'))).toBe('2026-12-02');
  expect(contentTodayGmt9Date(Date.parse('2026-12-01T19:00:00Z'))).toBe('2026-12-01');
});
