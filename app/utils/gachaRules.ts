// src/utils/gachaRules.ts

// Wakamo=10033, S.Hoshino=10045, Mika=10059
const WAKAMO_MIKA_BANNER_EXCL = [10033, 10045, 10059];
const WAKAMO_S_HANAKO_BANNER_EXCL = [10033, 10045, 10059, 10086, 10074];

export const FES_EXCLUSIONS_BY_PICKUP_ID: Record<number, number[]> = {
  // Aris(Battle)/Kei/Hoshino(Battle)/Shiroko*Terror banner — Wakamo, S.Hoshino, Mika, Hina(Dress) excluded
  10134: WAKAMO_MIKA_BANNER_EXCL,
  10135: WAKAMO_MIKA_BANNER_EXCL,
  10098: WAKAMO_MIKA_BANNER_EXCL,
  10100: WAKAMO_MIKA_BANNER_EXCL,
  10148: WAKAMO_S_HANAKO_BANNER_EXCL,
  20060: WAKAMO_S_HANAKO_BANNER_EXCL,
  10111: WAKAMO_S_HANAKO_BANNER_EXCL,
  20041: WAKAMO_S_HANAKO_BANNER_EXCL,
};

export const FES_EXCLUSIONS = FES_EXCLUSIONS_BY_PICKUP_ID;

// src/utils/gachaRules.ts

/* Archive Recruitment student IDs, excluded from the off-rate pool after its regional introduction. */
export const ARCHIVE_STUDENT_IDS = new Set([
  10000, // aru
  10001, // eimi
  10002, // haruna
  10003, // hifumi
  10004, // hina
  10005, // hoshino
  10006, // iori
  10007, // maki
  10008, // neru
  10009, // izumi
  10010, // shiroko
  10011, // shun
  10012, // sumire
  10013, // tsurugi
  10014, // izuna
  10015, // aris
  10016, // midori
  10017, // cherino
  10018, // yuzu
  10019, // azusa
  10020, // koharu
  10024, // shiroko_cycling
  10025, // shun_small
  10028, // asuna_bunnygirl
  10029, // natsu
  10030, // chinatsu_onsen

  20000, // hibiki
  20001, // karin
  20002, // saya
  20003, // mashiro
  20005, // hifumi_swimsuit
  20006, // saya_casual
  20008, // ako
  20009, // cherino_onsen
  20010, // nodoka_onsen
  20011, // serika_newyear
  20012, // sena
  20013, // chihiro
]);

/* Costume/combat-style variant student IDs — never obtainable via any gacha pool, no date gating (unlike ARCHIVE_STUDENT_IDS). */
export const STYLE_VARIANT_STUDENT_IDS = new Set([
  10099, // hoshino_battle
  10144, // shunling_swimsuit_small
]);

/**
 * ★3 students present in the normal off-rate pool from each server's actual launch day (KR and JP
 * share this roster). pickup.csv only starts tracking individual rate-up banners, so these students'
 * first CSV row is often a much later "spotlight" pickup — using that as their release date would
 * wrongly exclude them from any earlier banner's pool. Verified against real per-character
 * implementation dates (JP launch 2021-02-04).
 */
export const LAUNCH_DAY_STUDENT_IDS = new Set([
  10000, // aru
  10001, // eimi
  10002, // haruna
  10003, // hifumi
  10004, // hina
  10005, // hoshino
  10006, // iori
  10007, // maki
  10008, // neru
  10009, // izumi
  10010, // shiroko
  10011, // shun
  10012, // sumire
  10013, // tsurugi
  20000, // hibiki
  20001, // karin
  20002, // saya
]);

/** Archive Recruitment banner introduction date per region — before this, ARCHIVE_STUDENT_IDS were still part of the normal off-rate/fes pool. */
export const ARCHIVE_RECRUITMENT_START_MS: Record<'KR' | 'JP', number> = {
  JP: new Date('2025-07-22').getTime(),
  KR: new Date('2025-09-23').getTime(),
};

/**
 * Checks if a student can be included in the 'regular off-rate' pool.
 * @param studentId Student ID
 * @param isLimited Whether the student is a limited character
 * @param isFes Whether the student is a Fest character
 * @returns Returns true if included in the off-rate pool
 */
export const canSpook = (studentId: number, isLimited: boolean, isFes: boolean): boolean => {
  // Limited/FES characters cannot be off-rates (except during FES periods, handled separately by the engine)
  if (isLimited || isFes) return false;

  // Costume/style variants cannot be off-rates
  if (STYLE_VARIANT_STUDENT_IDS.has(studentId)) return false;

  return true;
};

/* "Recruitment Count Bonus" reward table (tickets + Eligma only, resets per banner) */
const FIRST_TIME_TICKET_COUNTS = new Set([70, 130, 150, 170, 270, 330, 350, 370]);
const FIRST_TIME_ELIGMA: Record<number, number> = { 30: 10, 110: 20, 230: 10, 310: 20 };
const REPEAT_ELIGMA_BY_RELATIVE: Record<number, number> = { 100: 10, 200: 10 };

export const getRecruitCountReward = (count: number): { ticket: number; eligma: number } => {
  if (count <= 390) {
    return { ticket: FIRST_TIME_TICKET_COUNTS.has(count) ? 1 : 0, eligma: FIRST_TIME_ELIGMA[count] ?? 0 };
  }
  // Repeat tier: cycles every 200 counts starting at 391, with rewards at relative positions 100 and 200.
  const relative = ((count - 391) % 200) + 1;
  return { ticket: 0, eligma: REPEAT_ELIGMA_BY_RELATIVE[relative] ?? 0 };
};

/**
 * Smallest FIRST_TIME_TICKET_COUNTS threshold strictly greater than `count`, or undefined once none remain.
 * Both `count` and every threshold are multiples of 10 (pulls always advance in 10s from 0), so the caller
 * can rely on `next - count >= 10` whenever a value is returned — no rounding/overshoot is possible.
 */
export const getNextTicketThreshold = (count: number): number | undefined => {
  let next: number | undefined;
  for (const t of FIRST_TIME_TICKET_COUNTS) {
    if (t > count && (next === undefined || t < next)) next = t;
  }
  return next;
};

const GMT9_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/* GMT+9 midnight for YYYY-MM-DD (pinned +9, not UTC or local) */
const gmt9Midnight = (dateStr: string): number => {
  const [year, month, day] = dateStr.split(/[-T: ]/).map(Number);
  return Date.UTC(year, month - 1, day) - GMT9_OFFSET_MS;
};

/** Expiry for a "Recruitment Count Bonus" 10-pull ticket: banner start + 40 days, 11:00 GMT+9. */
export const getRecruitBonusTicketExpiry = (bannerStartTime: string): number => gmt9Midnight(bannerStartTime) + 40 * DAY_MS + 11 * 60 * 60 * 1000;

/**
 * Expiry for an eraid 10-pull ticket: the last day of the month *following* the raid's end
 * month, 23:59 GMT+9. (Month lengths vary, so unlike the +40-day case above this needs real calendar math —
 * done in GMT+9 via the same Date.UTC-then-subtract-offset trick.)
 */
export const getEraidTicketExpiry = (eraidEndTime: string): number => {
  const [year, month] = eraidEndTime.split(/[-T: ]/).map(Number);
  return Date.UTC(year, month + 1, 0, 23, 59) - GMT9_OFFSET_MS; // day 0 of (month+1) = the month right after `month`'s last day
};

/**
 * When an Eraid ticket is actually received: the raid ends at 03:59 GMT+9 the day after its UTC end date, and the
 * ticket reaches the player at the next midnight. Only used to tell tickets granted during a banner from ones already
 * held; the simulation keeps its own (earlier) availableFrom.
 */
export const getEraidTicketReceivedAt = (eraidEndTime: string): number => gmt9Midnight(eraidEndTime) + 2 * DAY_MS;

/**
 * Eraid tickets that arrive in the middle of a planned banner: tickets already held when the banner starts are spent
 * first anyway, but one granted mid-banner means the player should time their pulls for after it arrives.
 * Tickets another planned banner can still spend before they expire are left out, as are expired tickets and ones
 * arriving outside every planned banner. Returns banner id -> ticket names.
 */
export const eraidTicketHintsByBanner = (
  tickets: { name: string; availableFrom: number; expiresAt: number }[],
  nowMs: number,
  plannedBanners: { id: string; startTime: string; endTime: string }[],
): Record<string, string[]> => {
  const hints: Record<string, string[]> = {};
  for (const ticket of tickets) {
    if (ticket.expiresAt <= nowMs) continue;
    const banner = plannedBanners.find(
      (candidate) => gmt9Midnight(candidate.startTime) < ticket.availableFrom && ticket.availableFrom < gmt9Midnight(candidate.endTime) + DAY_MS && gmt9Midnight(candidate.endTime) + DAY_MS > nowMs,
    );
    if (!banner) continue;
    // Another planned banner still open before the ticket expires spends it anyway, so there is nothing to time.
    const spentElsewhere = plannedBanners.some((other) => other.id !== banner.id && gmt9Midnight(other.endTime) + DAY_MS > ticket.availableFrom && gmt9Midnight(other.startTime) <= ticket.expiresAt);
    if (!spentElsewhere) (hints[banner.id] ??= []).push(ticket.name);
  }
  return hints;
};

/* Eraid ticket available from 11:00 GMT+9 one day before nominal end date (buffer for banner timing mismatches) */
export const getEraidTicketAvailableFrom = (eraidEndTime: string): number => gmt9Midnight(eraidEndTime) - DAY_MS + 11 * 60 * 60 * 1000;
