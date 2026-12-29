import { localeLink } from '~/utils/localeLink';
import type { Locale } from '~/utils/i18n/config';
import type { StudentUsagePreview } from '../components/StudentUsageSummary';

/** The JP statistics highlight of a student with what it is shown from; null when it is unavailable. */
export async function fetchUsagePreview(locale: Locale, studentId: number, signal: AbortSignal): Promise<StudentUsagePreview | null> {
  try {
    const response = await fetch(localeLink(locale, `/students/${studentId}/usage-preview`), { signal, headers: { Accept: 'application/json' } });
    return response.ok ? await response.json<StudentUsagePreview>() : null;
  } catch {
    return null;
  }
}
