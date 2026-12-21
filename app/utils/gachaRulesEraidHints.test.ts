import { describe, expect, it } from 'vitest';
import { eraidTicketHintsByBanner, getEraidTicketExpiry, getEraidTicketReceivedAt } from './gachaRules';

const NOW = Date.UTC(2026, 11, 9, 15, 0); // 2026-12-10 00:00 KST

describe('eraidTicketHintsByBanner', () => {
  const cocoro = { id: 'coco', startTime: '2026-12-08 11:00:00', endTime: '2026-12-22 10:59:00' };
  const ticket = (name: string, end: string) => ({ name, availableFrom: getEraidTicketReceivedAt(end), expiresAt: getEraidTicketExpiry(end) });

  it('flags a ticket that arrives in the middle of a planned banner', () => {
    expect(eraidTicketHintsByBanner([ticket('Binah', '2026-12-07')], NOW, [cocoro])).toEqual({ coco: ['Binah'] });
  });

  it('skips a ticket another planned banner can still spend before it expires', () => {
    const kasumi = { id: 'kasumi', startTime: '2026-12-22 11:00:00', endTime: '2027-01-05 10:59:00' };
    expect(eraidTicketHintsByBanner([ticket('Binah', '2026-12-07')], NOW, [cocoro, kasumi])).toEqual({});
  });

  it('ignores a ticket already held when the banner starts', () => {
    expect(eraidTicketHintsByBanner([ticket('Hod', '2026-11-09')], NOW, [cocoro])).toEqual({});
  });

  it('ignores expired tickets and banners that are not planned', () => {
    expect(eraidTicketHintsByBanner([ticket('Binah', '2026-12-07')], NOW, [])).toEqual({});
    expect(eraidTicketHintsByBanner([{ name: 'Old', availableFrom: 0, expiresAt: NOW - 1 }], NOW, [cocoro])).toEqual({});
  });
});
