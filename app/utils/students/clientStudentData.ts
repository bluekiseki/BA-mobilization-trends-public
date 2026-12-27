import { cdn } from '~/utils/cdn';
import type { Locale } from '~/utils/i18n/config';
import { parseFullArtIndex, parsePosterIndex, parseSummonCatalog, studentDetailPaths, type StudentDetailSources } from './studentDetail';

// Static data files the browser reads, each fetched once per session. A failed request is forgotten so the next use retries.
const requests = new Map<string, Promise<unknown>>();

/** JSON of a URL; rejects on an error status. */
async function readJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

export function fetchStaticJson(path: string): Promise<unknown> {
  let request = requests.get(path);
  if (!request) {
    request = readJson(cdn(path));
    request.catch(() => requests.delete(path));
    requests.set(path, request);
  }
  return request;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The student catalog of a locale, shared by the list filters and the student page. */
export async function fetchStudentCatalog(locale: Locale): Promise<Record<string, unknown>> {
  const json = await fetchStaticJson(studentDetailPaths(locale).catalog);
  if (!isRecord(json)) throw new Error('Unexpected student catalog');
  return json;
}

// An enrichment file that is missing or malformed leaves its part of the page out, as on the server
const optional = <T>(request: Promise<unknown>, parse: (json: unknown) => T): Promise<T | null> => request.then(parse).catch(() => null);

/** The files a student page is built from in the browser; rejects only when the catalog itself is unavailable. */
export async function loadClientStudentSources(locale: Locale): Promise<StudentDetailSources> {
  const paths = studentDetailPaths(locale);
  const [catalog, posterIndex, fullArtIndex, summons] = await Promise.all([
    fetchStudentCatalog(locale),
    optional(fetchStaticJson(paths.posters), parsePosterIndex),
    optional(fetchStaticJson(paths.fullArt), parseFullArtIndex),
    optional(fetchStaticJson(paths.summons), parseSummonCatalog),
  ]);
  return { catalog, posterIndex, fullArtIndex, summons };
}

/** Starts loading the student page files ahead of a likely click; errors surface when the page itself asks. */
export function warmStudentSources(locale: Locale): void {
  loadClientStudentSources(locale).catch(() => undefined);
}
