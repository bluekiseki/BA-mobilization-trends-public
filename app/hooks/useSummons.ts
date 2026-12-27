import { useEffect, useState } from 'react';
import type { Locale } from '~/utils/i18n/config';
import { fetchStaticJson } from '~/utils/students/clientStudentData';
import type { PublicSummon } from '~/utils/students/publicStudent';
import { parseSummonCatalog, studentDetailPaths } from '~/utils/students/studentDetail';

/** Summon catalog of the locale, or null until it has loaded (or when it is unavailable). Shared by the planner and the raid stats card. */
export function useSummonCatalog(locale: Locale): PublicSummon[] | null {
  const [catalog, setCatalog] = useState<PublicSummon[] | null>(null);
  useEffect(() => {
    let alive = true;
    // The same request (and parsed result) the student page uses when it is opened in the browser
    fetchStaticJson(studentDetailPaths(locale).summons)
      .then(parseSummonCatalog)
      .then(
        (loaded) => {
          if (alive) setCatalog(loaded);
        },
        () => undefined,
      );
    return () => {
      alive = false;
    };
  }, [locale]);
  return catalog;
}

/** The student's summons that have skill text, in the order of the student's skills. */
export function summonsOf(student: { Summons?: { Id: number }[] }, catalog: PublicSummon[] | null): PublicSummon[] {
  if (!catalog) return [];
  return (student.Summons ?? []).flatMap(({ Id }) => {
    const summon = catalog.find((entry) => entry.Id === Id);
    return summon && summon.skills.length ? [summon] : [];
  });
}
