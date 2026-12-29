import { z } from 'zod';
import { getCombatStyleGroupRosterIds } from '~/utils/combatStyle';
import { gameDataFor, type Locale } from '~/utils/i18n/config';
import { publicStudentSchema, studentSummary, summonDisplay, summonSchema, type PublicSummon } from './publicStudent';

// The profile of a student page is built from the same four files on the server (first load) and in the browser
// (moving between students), so both read them through these paths and schemas.
export const studentDetailPaths = (locale: Locale) => ({
  catalog: `/schaledb.com/${gameDataFor(locale).students}.students.min.json`,
  summons: `/schaledb.com/${gameDataFor(locale).students}.summons.min.json`,
  posters: '/schaledb.com/poster/index.json',
  fullArt: '/schaledb.com/img/student/full/index.json',
});

const posterIndexSchema = z.record(
  z.string(),
  z.array(z.object({ lang: z.enum(['kr', 'en', 'jp']), file: z.string(), thumb: z.string().optional(), date: z.string().nullable(), w: z.number(), h: z.number() })),
);
const fullArtIndexSchema = z.record(z.string(), z.object({ w: z.number(), h: z.number(), anim: z.boolean() }));
export type PosterIndex = z.infer<typeof posterIndexSchema>;
export type FullArtIndex = z.infer<typeof fullArtIndexSchema>;

// The files are read once and kept, so each parsed form is kept per file object instead of being validated per page
const parsedPosters = new WeakMap<object, PosterIndex>();
const parsedFullArt = new WeakMap<object, FullArtIndex>();
const parsedSummons = new WeakMap<object, PublicSummon[]>();
function parseOnce<T>(cache: WeakMap<object, T>, json: unknown, parse: (json: unknown) => T): T {
  if (typeof json !== 'object' || json === null) return parse(json);
  const cached = cache.get(json);
  if (cached) return cached;
  const value = parse(json);
  cache.set(json, value);
  return value;
}
export const parsePosterIndex = (json: unknown) => parseOnce(parsedPosters, json, (raw) => posterIndexSchema.parse(raw));
export const parseFullArtIndex = (json: unknown) => parseOnce(parsedFullArt, json, (raw) => fullArtIndexSchema.parse(raw));
export const parseSummonCatalog = (json: unknown) => parseOnce(parsedSummons, json, (raw) => z.array(summonSchema).parse(raw).map(summonDisplay));

export interface StudentDetailSources {
  catalog: Record<string, unknown>;
  // Optional enrichment: a missing file leaves its part of the page out instead of failing it
  posterIndex: PosterIndex | null;
  fullArtIndex: FullArtIndex | null;
  summons: PublicSummon[] | null;
}

/** The profile part of a student page; throws a 404 response for an id the catalog does not have. */
export function buildStudentDetail({ catalog, posterIndex, fullArtIndex, summons: summonCatalog }: StudentDetailSources, id: string) {
  if (!/^[1-9]\d*$/.test(id) || !(id in catalog)) throw new Response('Student not found', { status: 404 });
  const parsed = publicStudentSchema.safeParse(catalog[id]);
  if (!parsed.success) throw new Response('Student data unavailable', { status: 503 });
  const student = parsed.data;
  // Only the students this page shows are read from the catalog
  const read = (studentId: number) => publicStudentSchema.safeParse(catalog[studentId]).data;
  // Only some students have a full-body render; the page shows none for the rest
  const fullArt = fullArtIndex?.[id] ?? null;
  const posters = posterIndex?.[id] ?? [];
  // Summons keep their skill order. Plain attackers can contribute to the intro even without skill text.
  const summons = summonCatalog
    ? student.Summons.flatMap(({ Id }) => {
        const summon = summonCatalog.find((candidate) => candidate.Id === Id);
        return summon && (summon.skills.length || summon.combatSkills?.length) ? [summon] : [];
      })
    : [];
  const styleIds = getCombatStyleGroupRosterIds(student.Id);
  return {
    student,
    summons,
    // The other combat style of a student the game shows as one (the student themself included, in group order)
    styles: styleIds.length > 1 ? styleIds.flatMap((styleId) => studentSummaryOf(read(styleId))) : [],
    related: student.FavorAlts.flatMap((alt) => {
      const outfit = read(alt);
      return outfit ? [{ ...studentSummary(outfit), FavorStatType: outfit.FavorStatType, FavorStatValue: outfit.FavorStatValue }] : [];
    }),
    posters,
    fullArt,
  };
}

export type StudentDetail = ReturnType<typeof buildStudentDetail>;

const studentSummaryOf = (student: z.infer<typeof publicStudentSchema> | undefined) => (student ? [studentSummary(student)] : []);
