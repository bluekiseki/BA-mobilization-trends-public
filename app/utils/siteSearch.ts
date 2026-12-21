type Matcher = (target: string, query: string) => boolean;

export type SearchEntryType = 'page' | 'student' | 'event' | 'raid';

/** One row of public/search-index/{locale}.json (see scripts/generate-search-index.mjs). */
export interface SearchEntry {
  type: SearchEntryType;
  /** Locale-agnostic path; add the locale prefix with localeLink. */
  path: string;
  name: string;
  /** Extra terms that find the entry but are not shown (nicknames, English names, boss IDs). */
  aliases?: string[];
  /** Kind label and disambiguation shown beside the name. */
  detail?: string;
  /** ISO date; newer seasons are listed first among equally good matches. */
  date?: string;
  /** Boss armor types available for the raid. */
  armors?: string[];
  raidClears?: Record<'Lunatic' | 'Torment', number>;
  student?: { attack: string; armor: string; recruit?: number[]; squad: string; stars: number };
  eventDates?: Partial<Record<'jp' | 'kr', { start: string; end: string; estimated?: boolean }>>;
}

// Breaks ties between equally good matches: pages first, then students, raids and events.
const TYPE_BONUS: Record<SearchEntryType, number> = { page: 40, student: 30, raid: 20, event: 10 };

/** 0 when the entry does not match; otherwise higher is better (name, then aliases). */
export function searchEntryScore(entry: SearchEntry, rawQuery: string, matcher: Matcher): number {
  const query = rawQuery.trim();
  if (!query) return 0;
  if (matcher(entry.name, query)) {
    const name = entry.name.toLowerCase();
    const lowered = query.toLowerCase();
    return 1000 + (name === lowered ? 500 : name.startsWith(lowered) ? 200 : 0) + TYPE_BONUS[entry.type];
  }
  if (entry.aliases?.some((alias) => matcher(alias, query))) return 100 + TYPE_BONUS[entry.type];
  return 0;
}

/** Best matches first; with no query, the pages in index order, so the empty palette lists where to go. */
export function searchSiteEntries(entries: readonly SearchEntry[], rawQuery: string, matcher: Matcher, limit = entries.length): SearchEntry[] {
  if (!rawQuery.trim()) return entries.filter((entry) => entry.type === 'page').slice(0, limit);
  return entries
    .map((entry) => ({ entry, score: searchEntryScore(entry, rawQuery, matcher) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || (b.entry.date ?? '').localeCompare(a.entry.date ?? ''))
    .slice(0, limit)
    .map(({ entry }) => entry);
}
