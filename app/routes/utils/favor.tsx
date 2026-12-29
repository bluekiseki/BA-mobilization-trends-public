import { SheetIcon } from '~/components/common/SheetIcon';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { FaExternalLinkAlt, FaHeart } from 'react-icons/fa';
import { data, useLocation, useNavigate, type LoaderFunctionArgs } from 'react-router';

// Utils & Stores
import { useGlobalStore, type GrowthPlan } from '~/store/planner/useGlobalStore';
import { gameDataFor, type Locale } from '~/utils/i18n/config';
import { cdn } from '~/utils/cdn';
import { getInstance } from '~/middleware/i18next';
import { createLinkHreflang, createLocalizedUrl, createMetaDescriptor } from '~/components/shell/head';
import { PageHeader } from '~/components/ui/PageHeader';
import { localeLink } from '~/utils/localeLink';
import { getGiftAffectionList } from '~/utils/student/giftAffectionList';

// Components
import { AffectionTab } from '~/components/student/FaverTab';
import { AltOutfitBonds } from '~/components/student/AltOutfitBonds';
import { CurrentLockToggle } from '~/components/student/CurrentLockToggle';
import { useCurrentLockStore } from '~/store/planner/useCurrentLockStore';
import StudentSearchDropdown from '~/components/student/StudentSearchDropdown';

// Types
import type { EventData, IconData, Student } from '~/types/plannerData';
import type { Route } from './+types/favor';
import type { AppHandle } from '~/types/link';
import { studentSheetPreloadLinks } from '~/utils/iconSheet';
import { Button } from '~/components/ui/Button';

const BULLET_TYPE_COLORS: Record<string, string> = {
  Explosion: '#b62915',
  Pierce: '#bc8800',
  Mystic: '#206d9b',
  Sonic: '#9a46a8',
  Chemical: '#137973',
};

interface PlanTemplate {
  current: { affection: number; affectionExp: number };
  target: { affection: number };
}

const DEFAULT_PLAN_TEMPLATE: PlanTemplate = {
  current: { affection: 1, affectionExp: 0 },
  target: { affection: 25 },
};

export function loader({ context }: LoaderFunctionArgs) {
  const i18n = getInstance(context);
  const locale = i18n.language as Locale;
  return data({
    locale,
    siteTitle: i18n.t('common:title'),
    title: i18n.t('planner:page.favorCalculator'),
    description: i18n.t('planner:page.description.favorCalculator'),
    canonicalUrl: createLocalizedUrl(locale, '/utils/favor'),
  });
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    ...createMetaDescriptor(loaderData.title + ' | ' + loaderData.siteTitle, loaderData.description, '/img/favorcalc.webp', loaderData.canonicalUrl),
    { tagName: 'link', rel: 'canonical', href: loaderData.canonicalUrl },
  ];
}

export function links() {
  return [
    {
      rel: 'preload',
      href: cdn(`/ew/icon_img.json`),
      as: 'fetch',
      crossOrigin: 'anonymous',
    },
    {
      rel: 'preload',
      href: cdn(`/ew/icon_info.json`),
      as: 'fetch',
      crossOrigin: 'anonymous',
    },
    ...createLinkHreflang('/utils/favor'),
  ];
}

export const handle: AppHandle = {
  preload: (data: unknown) => {
    const d = data as Record<string, unknown> | undefined;
    if (!d?.locale) return [];
    const locale = d.locale as Locale;
    return [
      ...studentSheetPreloadLinks(),
      {
        rel: 'preload',
        href: cdn(`/schaledb.com/${gameDataFor(locale).students}.students.min.json`),
        as: 'fetch',
        crossOrigin: 'anonymous',
      },
    ];
  },
};

export const FavorPlannerPage = () => {
  // 1. Data Loading State
  const [allStudents, setAllStudents] = useState<Record<string, Student>>({});
  const [iconData, setIconData] = useState<IconData>({});
  const [iconInfoData, setIconInfoData] = useState<EventData['icons'] | null>(null);
  const [loading, setLoading] = useState(true);

  // 2. Local UI State (Independent of Global Store)
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [localPlan, setLocalPlan] = useState<PlanTemplate>(DEFAULT_PLAN_TEMPLATE);

  const { t, i18n } = useTranslation('planner');
  const locale = i18n.language as Locale;
  const navigate = useNavigate();
  const location = useLocation();
  const { growthPlans, addPlan, updatePlan } = useGlobalStore();
  const currentReadOnly = useCurrentLockStore((state) => state.locked);

  // Fetch Data
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [studentsRes, iconImgRes, iconInfoRes] = await Promise.all([
          fetch(cdn(`/schaledb.com/${gameDataFor(locale).students}.students.min.json`)),
          fetch(cdn(`/ew/icon_img.json`)),
          fetch(cdn(`/ew/icon_info.json`)),
        ]);
        const students: Record<string, Student> = await studentsRes.json();

        setAllStudents(students);
        setIconData(await iconImgRes.json());
        setIconInfoData(await iconInfoRes.json());
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    void fetchData();
  }, [locale]);

  // Handlers
  const handleStudentSelect = useCallback(
    (studentId: number) => {
      setSelectedStudentId(studentId);
      // Keep the selection in the URL (#<id>) without adding history entries; going through the
      // router keeps useLocation() (e.g. the item scanner's returnTo) in sync.
      void navigate({ search: location.search, hash: String(studentId) }, { replace: true, preventScrollReset: true });
    },
    [navigate, location.search],
  );

  // Copy the selected student's saved plan into the calculator. Keyed on the plan's uuid so a plan that
  // arrives later (e.g. from cloud sync after a #<id> restore) is picked up, while local edits survive
  // unrelated store updates.
  const savedPlanUuid = selectedStudentId === null ? undefined : growthPlans.find((p) => p.studentId === selectedStudentId)?.uuid;
  useEffect(() => {
    if (selectedStudentId === null) return;
    const savedPlan = useGlobalStore.getState().growthPlans.find((p) => p.uuid === savedPlanUuid);
    setLocalPlan(
      savedPlan
        ? {
            current: { affection: savedPlan.current.affection, affectionExp: savedPlan.current.affectionExp },
            target: { affection: savedPlan.target.affection },
          }
        : DEFAULT_PLAN_TEMPLATE,
    );
  }, [selectedStudentId, savedPlanUuid]);

  // Once the student data has loaded, restore the selection from #<id>, or pick a random student.
  useEffect(() => {
    if (selectedStudentId !== null) return;
    const ids = Object.keys(allStudents);
    if (ids.length === 0) return;
    const hashId = Number(window.location.hash.slice(1));
    handleStudentSelect(allStudents[hashId] ? hashId : Number(ids[Math.floor(Math.random() * ids.length)]));
  }, [allStudents, selectedStudentId, handleStudentSelect]);

  const handlePlanChange = useCallback((field: string, value: string | number | boolean) => {
    setLocalPlan((prev) => {
      const next: PlanTemplate = { ...prev };
      const numValue = typeof value === 'number' ? value : Number(value);
      if (field.includes('.')) {
        const [p, c] = field.split('.');
        if (p === 'current' || p === 'target') {
          // @ts-expect-error - dynamic nested object update
          next[p] = { ...next[p], [c]: numValue };
        }
      } else {
        // @ts-expect-error - dynamic object update
        next[field as keyof PlanTemplate] = numValue;
      }
      if (field == 'target.affection' && numValue < prev.current.affection) next.current.affection = numValue;
      if (field == 'current.affection' && numValue > prev.target.affection) next.target.affection = numValue;

      return next;
    });
  }, []);

  const handleGoToPlanner = () => {
    if (!selectedStudentId) return;

    let targetUuid = growthPlans.find((p) => p.studentId === selectedStudentId)?.uuid;

    // Create new plan if not exists
    if (!targetUuid) {
      targetUuid = addPlan(null);
      if (targetUuid) updatePlan(targetUuid, 'studentId', selectedStudentId);
      else {
        // Handle case where addPlan returns null (e.g. max plans reached, reuse empty)
        const empty = useGlobalStore.getState().growthPlans.find((p) => p.studentId === null);
        if (empty) {
          targetUuid = empty.uuid;
          updatePlan(targetUuid, 'studentId', selectedStudentId);
        }
      }
    }

    // Update Global Store with Local Calculation
    if (targetUuid) {
      updatePlan(targetUuid, 'current.affection', localPlan.current.affection);
      updatePlan(targetUuid, 'target.affection', localPlan.target.affection);
      void navigate(localeLink(locale, '/students'));
    }
  };

  const giftAffectionList = useMemo(() => {
    if (!selectedStudentId || !allStudents[selectedStudentId] || !iconInfoData || !iconInfoData.Item) return [];
    return getGiftAffectionList(allStudents[selectedStudentId], { icons: iconInfoData });
  }, [selectedStudentId, allStudents, iconInfoData]);

  const isSelected = selectedStudentId !== null;

  return (
    <div className="px-4 py-8 md:py-10 w-full mx-auto">
      <PageHeader icon={<span className="text-red-400">♥</span>} title={t('page.favorCalculator')} description={t('page.description.favorCalculator')} />

      {loading ? (
        <div className="flex flex-col justify-center items-center py-32 gap-3">
          <FaHeart className="text-pink-400 animate-pulse" size={28} />
          <p className="text-neutral-400 text-sm">Loading...</p>
        </div>
      ) : !isSelected ? (
        /* Student Selection Bar */
        <div className="w-full relative z-10">
          <StudentSearchDropdown students={allStudents} selectedStudentId={selectedStudentId} setSelectedStudentId={handleStudentSelect} hideLavel={true} />
        </div>
      ) : (
        <>
          {/* Selected Student Bar */}
          <div className="flex items-center gap-3 mb-5 animate-fadeIn">
            <div
              className="flex items-center justify-center rounded-full shrink-0"
              style={{ width: '44px', height: '44px', backgroundColor: BULLET_TYPE_COLORS[allStudents[selectedStudentId].BulletType] || '#888' }}
            >
              <SheetIcon sheet="student" id={selectedStudentId} alt="icon" className="h-[38px] w-[38px] rounded-full" />
            </div>
            <div className="flex-1 relative z-20">
              <StudentSearchDropdown students={allStudents} selectedStudentId={selectedStudentId} setSelectedStudentId={handleStudentSelect} hideLavel={true} />
            </div>
          </div>

          {/* Calculator Content */}
          <div className="animate-fadeIn w-full">
            <AffectionTab
              plan={{ ...localPlan, studentId: selectedStudentId } as GrowthPlan}
              giftAffectionList={giftAffectionList}
              eventData={{ icons: iconInfoData } as EventData}
              iconData={iconData}
              handlePlanChange={handlePlanChange}
              allStudents={allStudents}
              currentReadOnly={currentReadOnly}
              // The same device-wide lock as the growth plans (the owned gifts and the current rank are the same data), placed by
              // the reset it guards. It also locks the current level on the left.
              giftActions={<CurrentLockToggle />}
              // The other outfits' bond ranks live in the calculator only, without star grade caps
              showStatGain={false}
              outfitBonds={(giftOptions) => (
                <AltOutfitBonds
                  key={selectedStudentId}
                  standalone
                  plan={{ ...localPlan, studentId: selectedStudentId } as GrowthPlan}
                  allStudents={allStudents}
                  eventData={{ icons: iconInfoData } as EventData}
                  iconData={iconData}
                  giftOptions={giftOptions}
                  currentReadOnly={currentReadOnly}
                  onSelfChange={handlePlanChange}
                />
              )}
            />

            {/* Open in Planner Button */}
            <div className="mt-6 flex justify-end">
              <Button onClick={handleGoToPlanner} variant="primary">
                <span>{t('ui.openInPlanner', 'Open in Planner')}</span>
                <FaExternalLinkAlt className="text-xs" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default FavorPlannerPage;
