import type { LoaderFunctionArgs } from 'react-router';
import type { StudentUsagePreview } from '~/features/students/components/StudentUsageSummary';
import { loadStudentDetail } from '~/features/students/data/student.server';
import { loadUsageHighlight } from '~/features/students/data/usageSummary.server';
import { getLocale } from '~/middleware/i18next';
import { CACHE_CONTROL_CONFIG } from '~/utils/cacheControl';
import type { Locale } from '~/utils/i18n/config';

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const locale = getLocale(context) as Locale;
  // Throws a 404 response for an unknown student
  const { student, summons } = await loadStudentDetail(request, locale, params.studentId);
  const summary = await loadUsageHighlight(request, locale, student.Id);
  const {
    IsLimited,
    BulletType,
    TacticRole,
    Skills: { Ex, ExtraPassive, WeaponPassive },
    Summons,
  } = student;
  const preview: StudentUsagePreview = {
    student: { IsLimited, BulletType, TacticRole, Skills: { Ex, ExtraPassive, WeaponPassive }, Summons },
    summons,
    summary,
  };
  // Public so the Worker's edge cache keeps it (nothing here depends on the visitor); a missing summary may be a failed load, so it is not cached
  return Response.json(preview, { headers: summary ? { 'Cache-Control': CACHE_CONTROL_CONFIG } : undefined });
}
