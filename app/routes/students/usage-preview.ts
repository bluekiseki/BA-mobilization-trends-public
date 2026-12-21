import type { LoaderFunctionArgs } from 'react-router';
import type { StudentUsagePreview } from '~/features/students/components/StudentUsageSummary';
import { loadStudentPageExtras, loadStudentUsageHighlight } from '~/features/students/data/studentPageExtras.server';
import { buildStudentDetail, parseSummonCatalog, studentDetailPaths } from '~/features/students/data/studentDetail';
import { fetchStudentJson, loadStudentCatalog } from '~/features/students/data/student.server';
import { getLocale } from '~/middleware/i18next';
import { CACHE_CONTROL_CONFIG } from '~/utils/cacheControl';
import type { Locale } from '~/utils/i18n/config';

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const id = params.studentId;
  if (!id || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) return Response.json(null, { status: 404 });

  const locale = getLocale(context) as Locale;
  const catalog = await loadStudentCatalog(request, locale);
  if (!(id in catalog)) return Response.json(null, { status: 404 });

  const studentId = Number(id);
  const paths = studentDetailPaths(locale);
  const [summonCatalog, summary] = await Promise.all([
    fetchStudentJson(request, paths.summons)
      .then(parseSummonCatalog)
      .catch(() => null),
    loadStudentUsageHighlight(request, locale, studentId, 'info', loadStudentPageExtras(locale, studentId, 'info')),
  ]);
  const { student, summons } = buildStudentDetail({ catalog, posterIndex: null, fullArtIndex: null, summons: summonCatalog }, id);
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
