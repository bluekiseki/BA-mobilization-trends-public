import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EventData, IconData, IconInfos, StudentData } from '~/types/plannerData';
import { cdn } from '~/utils/cdn';
import { EMPTY_EVENT_SEASON } from '~/utils/emptyEventSeason';
import { withEngraveIcons, withEngraveInfos } from '~/utils/engraveItems';
import { fetchJson } from '~/utils/fetchJson';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { buildSheetIconData, type ItemIconSheets } from '~/utils/iconImage';

const EMPTY_STUDENTS: StudentData = {};
const EMPTY_ICONS: IconData = {};

/** The student and item catalog the inventory is built from. `failed` is set when it could not be loaded. */
export function useInventoryCatalog(locale: Locale) {
  const [students, setStudents] = useState<StudentData>(EMPTY_STUDENTS);
  const [iconInfos, setIconInfos] = useState<IconInfos | null>(null);
  const [iconData, setIconData] = useState<IconData>(EMPTY_ICONS);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    let active = true;
    setFailed(false);
    // The page works without pictures, so their index failing does not fail the page.
    const icons = fetchJson<ItemIconSheets>(cdn('/ew/icon_sheets/index.json')).then(buildSheetIconData, (error: unknown) => {
      console.error('Failed to fetch item icons:', error);
      return EMPTY_ICONS;
    });
    void Promise.all([fetchJson<StudentData>(cdn(`/schaledb.com/${getLocaleShortName(locale)}.students.min.json`)), fetchJson<IconInfos>(cdn('/ew/icon_info.json')), icons])
      .then(([studentData, infoData, iconsByKey]) => {
        if (!active) return;
        setStudents(studentData);
        setIconInfos(withEngraveInfos(infoData));
        setIconData(withEngraveIcons(iconsByKey));
      })
      .catch((error: unknown) => {
        console.error('Failed to fetch inventory data:', error);
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [locale, attempt]);

  // The catalog in the event planner's shape, which the shared item components read.
  const eventData = useMemo(
    (): EventData | null =>
      iconInfos && {
        season: EMPTY_EVENT_SEASON,
        icons: iconInfos,
      },
    [iconInfos],
  );

  return { students, iconInfos, iconData, eventData, failed, retry };
}
