import { cdn } from '~/utils/cdn';
import { gameDataFor, type Locale } from '~/utils/i18n/config';
import { gzipDecodeStream } from '~/utils/xorProcess';
import { studentSummarySchema, type StudentSummary } from '~/utils/students/publicStudent';
import { buildStudentDetail, parseFullArtIndex, parsePosterIndex, parseSummonCatalog, studentDetailPaths, type StudentDetail } from '~/utils/students/studentDetail';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
// The catalog is kept as it was read: checking every student against the schema costs more CPU than a request may use,
// so only the students a page shows are checked.
// The caches hold finished values, never a pending read: the request that started a read can end (and cancel it) first.
const CACHE_TTL = 300000;
const summaryCache = new Map<string, { expires: number; value: StudentSummary[] }>();

const assetCache = new Map<string, { expires: number; value: unknown }>();
// Reads in flight by URL, so concurrent cold requests do not each download and parse the same file. Another request
// waits on one only for a bounded time, then reads for itself: a cancelled read would otherwise leave it hanging.
const inflightReads = new Map<string, Promise<unknown>>();
const SHARED_READ_WAIT_MS = 3000;

// The shared read's value, or null when it failed or did not settle in time.
async function waitForSharedRead(read: Promise<unknown>): Promise<{ value: unknown } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SHARED_READ_WAIT_MS);
  });
  try {
    return await Promise.race([
      read.then(
        (value) => ({ value }),
        () => null,
      ),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Reads through the CDN_BUCKET binding, which skips the public CDN domain's uncached round trip; null when the object is unavailable.
async function readFromBucket(path: string): Promise<Response | null> {
  try {
    const { env } = await import('cloudflare:workers');
    const object = await env.CDN_BUCKET?.get(`assets${path}`);
    return object ? new Response(object.body) : null;
  } catch {
    return null;
  }
}

export async function fetchStudentAsset(request: Request, path: string, compressed = false): Promise<Response> {
  // cdn() picks the CDN or the local path; the base only resolves the local one
  const url = new URL(cdn(path), request.url).href;
  const response = (!import.meta.env.DEV ? await readFromBucket(path) : null) ?? (await fetch(url, { signal: AbortSignal.timeout(15000), cf: { cacheEverything: true, cacheTtl: 300 } }));
  if (!response.ok || !response.body) throw new Response('Student data unavailable', { status: 503 });
  return compressed ? new Response(gzipDecodeStream(response.body)) : response;
}

// Files scripts/fetch-student-bundle.mjs prepared before the build: finished profiles and listings, so a request does not
// parse a whole catalog. Each is its own module, read when first asked for; these are as new as the last deployment.
// What is not here (a student published after it) is built at runtime from the catalog.
const bundledDetails = import.meta.glob<Record<string, StudentDetail>>('/app/data/studentBundle/detail/*.json', { import: 'default' });
const bundledLists = import.meta.glob<StudentSummary[]>('/app/data/studentBundle/list/*.json', { import: 'default' });

export async function fetchStudentJson(request: Request, path: string, compressed = false): Promise<unknown> {
  const url = new URL(path, request.url).href;
  const cached = assetCache.get(url);
  if (cached && cached.expires > Date.now()) return cached.value;
  const shared = inflightReads.get(url);
  if (shared) {
    const result = await waitForSharedRead(shared);
    if (result) return result.value;
  }
  const read = (async (): Promise<unknown> => (await fetchStudentAsset(request, path, compressed)).json())();
  inflightReads.set(url, read);
  let value: unknown;
  try {
    value = await read;
  } catch {
    throw new Response('Student data unavailable', { status: 503 });
  } finally {
    if (inflightReads.get(url) === read) inflightReads.delete(url);
  }
  assetCache.set(url, { expires: Date.now() + CACHE_TTL, value });
  return value;
}

// Cached by fetchStudentJson.
async function loadStudentCatalog(request: Request, locale: Locale): Promise<Record<string, unknown>> {
  const json = await fetchStudentJson(request, studentDetailPaths(locale).catalog);
  if (!isRecord(json)) throw new Response('Student data unavailable', { status: 503 });
  return json;
}

/** The listing fields of every student, read once per cache period. */
export async function loadStudentSummaries(request: Request, locale: Locale): Promise<StudentSummary[]> {
  const language = gameDataFor(locale).students;
  const bundled = import.meta.env.DEV ? undefined : bundledLists[`/app/data/studentBundle/list/${language}.json`];
  if (bundled) return bundled();
  const key = `${new URL(request.url).origin}:${language}`;
  const cached = summaryCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  const catalog = await loadStudentCatalog(request, locale);
  // Concurrent requests that waited on the same catalog read resume one by one; only the first one parses it.
  const filled = summaryCache.get(key);
  if (filled && filled.expires > Date.now()) return filled.value;
  const value = Object.values(catalog).flatMap((raw) => studentSummarySchema.safeParse(raw).data ?? []);
  summaryCache.set(key, { expires: Date.now() + CACHE_TTL, value });
  return value;
}

export async function loadStudentDetail(request: Request, locale: Locale, id: string | undefined): Promise<StudentDetail> {
  if (!id || !/^[1-9]\d*$/.test(id)) throw new Response('Student not found', { status: 404 });
  const bundled = import.meta.env.DEV ? undefined : (await bundledDetails[`/app/data/studentBundle/detail/${id}.json`]?.())?.[gameDataFor(locale).students];
  if (bundled) return bundled;
  // The catalog and the small enrichment files are independent, so they are fetched together instead of one after the other.
  // Optional enrichment must not prevent the public profile from loading. The large ones (stories, jukebox, item icons) are
  // read in the browser, see studentExtras.ts.
  const paths = studentDetailPaths(locale);
  const [catalog, [posterIndex, fullArtIndex, summons]] = await Promise.all([
    loadStudentCatalog(request, locale),
    Promise.allSettled([
      fetchStudentJson(request, paths.posters).then(parsePosterIndex),
      fetchStudentJson(request, paths.fullArt).then(parseFullArtIndex),
      fetchStudentJson(request, paths.summons).then(parseSummonCatalog),
    ]),
  ]);
  const settled = <T>(result: PromiseSettledResult<T>) => (result.status === 'fulfilled' ? result.value : null);
  return buildStudentDetail({ catalog, posterIndex: settled(posterIndex), fullArtIndex: settled(fullArtIndex), summons: settled(summons) }, id);
}
