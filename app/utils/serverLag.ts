import krPatchCsvRaw from '~/data/kr/schedule/patch.csv?raw';
import { parseCsvString } from '~/utils/calender.data';

type PatchRow = { startTime?: string; titleEn?: string };

let cached: Map<string, string> | null = null;

/**
 * KR game day (actual or predicted) of a patch in the KR schedule's patch list, by its English title (the title the
 * JP and KR lists share). Null when KR does not list it yet.
 */
export function krPatchDay(titleEn: string): string | null {
  cached ??= new Map(parseCsvString<PatchRow>(krPatchCsvRaw).flatMap((row) => (row.titleEn && row.startTime ? [[row.titleEn, row.startTime.slice(0, 10)] as const] : [])));
  return cached.get(titleEn) ?? null;
}
