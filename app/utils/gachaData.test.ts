import { describe, it, expect } from 'vitest';
import { parseAndGroupBanners, withPickupFallbackStudents } from './gachaData';
import type { BannerPeriod, Student } from './gachaData';

// Makoto (Swimsuit, studentId 10146) is the earliest banner (per region) the "recruit charge" system applies from.
const CHARGE_SYSTEM_TRIGGER_ID = 10146;

describe('parseAndGroupBanners — recruit charge system cutoff', () => {
  it('marks JP banners at/after the Makoto (Swimsuit) pickup as useChargeSystem, and earlier ones as legacy', () => {
    const banners = parseAndGroupBanners('JP', null);
    const trigger = banners.find((b) => b.pickupStudents.some((s) => s.id === CHARGE_SYSTEM_TRIGGER_ID));
    expect(trigger).toBeDefined();
    expect(trigger?.useChargeSystem).toBe(true);

    if (!trigger) throw new Error('trigger must be defined');
    const cutoff = new Date(trigger.startTime).getTime();
    for (const b of banners) {
      expect(b.useChargeSystem).toBe(new Date(b.startTime).getTime() >= cutoff);
    }
  });

  it('marks KR banners using its own (later) Makoto (Swimsuit) pickup date, independent of JP', () => {
    const jpBanners = parseAndGroupBanners('JP', null);
    const krBanners = parseAndGroupBanners('KR', null);

    const jpTrigger = jpBanners.find((b) => b.pickupStudents.some((s) => s.id === CHARGE_SYSTEM_TRIGGER_ID));
    const krTrigger = krBanners.find((b) => b.pickupStudents.some((s) => s.id === CHARGE_SYSTEM_TRIGGER_ID));
    expect(jpTrigger).toBeDefined();
    expect(krTrigger).toBeDefined();
    expect(krTrigger?.useChargeSystem).toBe(true);

    if (!jpTrigger || !krTrigger) throw new Error('triggers must be defined');
    // KR's trigger banner is later than JP's, so KR's own cutoff must not leak into JP's timeline or vice versa.
    expect(new Date(krTrigger.startTime).getTime()).toBeGreaterThan(new Date(jpTrigger.startTime).getTime());

    const krCutoff = new Date(krTrigger.startTime).getTime();
    for (const b of krBanners) {
      expect(b.useChargeSystem).toBe(new Date(b.startTime).getTime() >= krCutoff);
    }
  });

  it("normalizes the predicted 'x'-prefixed studentId so the trigger banner's pickup id is a real number", () => {
    const banners = parseAndGroupBanners('JP', null);
    const trigger = banners.find((b) => b.pickupStudents.some((s) => s.id === CHARGE_SYSTEM_TRIGGER_ID));
    const student = trigger?.pickupStudents.find((s) => s.id === CHARGE_SYSTEM_TRIGGER_ID);
    expect(student?.id).toBe(CHARGE_SYSTEM_TRIGGER_ID);
    expect(Number.isNaN(student?.id)).toBe(false);
  });

  it('groups a concurrent normal + limited swimsuit event (Kasumi/Seia) into one charge-system banner with mixed pickup types', () => {
    // KR 2026-12-29: Kasumi (Swimsuit, 20061) is a normal-recruitment pickup, Seia (Swimsuit, 10123) is
    // limited — same window, so they share one BannerPeriod that must expose both pickup types.
    const banner = parseAndGroupBanners('KR', null).find((b) => b.pickupStudents.some((s) => s.id === 20061) && b.pickupStudents.some((s) => s.id === 10123));
    expect(banner).toBeDefined();
    expect(banner?.useChargeSystem).toBe(true);
    expect(banner?.isLimitedBanner).toBe(true);
    expect(banner?.pickupStudents.some((s) => !s.isLimited)).toBe(true); // Kasumi (Swimsuit)
    expect(banner?.pickupStudents.some((s) => s.isLimited)).toBe(true); // Seia (Swimsuit)
  });
});

describe('parseAndGroupBanners — explicit free pulls', () => {
  it('grants 200 free pulls to the KR Makoto/Satsuki (Swimsuit) banner instead of the automatic 100', () => {
    const banner = parseAndGroupBanners('KR', null).find((b) => b.pickupStudents.some((s) => s.id === CHARGE_SYSTEM_TRIGGER_ID));
    expect(banner?.freePulls).toBe(200);
  });

  it('keeps the automatic 100 free pulls for banners without an explicit value', () => {
    const jpTrigger = parseAndGroupBanners('JP', null).find((b) => b.pickupStudents.some((s) => s.id === CHARGE_SYSTEM_TRIGGER_ID));
    expect(jpTrigger?.freePulls).toBe(100);
  });
});

describe('parseAndGroupBanners — schedule date validity', () => {
  // A malformed time (e.g. "10:590") parses to an Invalid Date, which never compares as past,
  // so an ended banner would stay visible forever and split off from its real group.
  it.each(['KR', 'JP'] as const)('parses every %s banner start/end time to a valid date', (region) => {
    for (const b of parseAndGroupBanners(region, null)) {
      expect(Number.isNaN(new Date(b.startTime).getTime()), `${b.id} startTime`).toBe(false);
      expect(Number.isNaN(new Date(b.endTime).getTime()), `${b.id} endTime`).toBe(false);
    }
  });
});

describe('withPickupFallbackStudents', () => {
  const makeStudent = (id: number, name: string): Student => ({ id, name, isLimited: false, isFes: false, isRerun: false, isRecall: false });
  const makeBanner = (pickupStudents: Student[]): BannerPeriod => ({
    id: `${pickupStudents[0]?.id ?? 0}`,
    startTime: '2026-01-01 00:00',
    endTime: '2026-01-08 00:00',
    bannerType: '',
    isFes: false,
    isLimitedBanner: true,
    isRerunBanner: false,
    isRecall: false,
    freePulls: 0,
    useChargeSystem: true,
    pickupStudents,
  });

  it('fills in a pickup student missing from the base (SchaleDB-derived) roster', () => {
    const base = [makeStudent(1, 'known')];
    const unreleased = makeStudent(10146, 'Makoto (Swimsuit)');
    const banners = [makeBanner([unreleased])];

    const merged = withPickupFallbackStudents(base, banners);

    expect(merged).toHaveLength(2);
    expect(merged.find((s) => s.id === 10146)).toEqual(unreleased);
  });

  it('does not duplicate a pickup student already present in the base roster', () => {
    const known = makeStudent(1, 'known');
    const banners = [makeBanner([known])];

    const merged = withPickupFallbackStudents([known], banners);

    expect(merged).toHaveLength(1);
  });
});
