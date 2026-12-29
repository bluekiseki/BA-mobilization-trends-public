// app/components/planner/StudentGrowth/StudentGrowthPlanCard.tsx

import { useState, useCallback, useMemo, useEffect, type ReactNode } from 'react';
import { useGrowthSectionsStore, type GrowthSection } from '~/store/planner/useGrowthSectionsStore';
import { useTranslation } from 'react-i18next';
import { useGlobalStore, type GrowthPlan } from '~/store/planner/useGlobalStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { useCurrentLockStore } from '~/store/planner/useCurrentLockStore';
import { CurrentLockToggle } from './CurrentLockToggle';
import { SheetIcon } from '~/components/common/SheetIcon';
import type { ContentItem, EventData, IconData, IconInfos, Student, StudentData } from '~/types/plannerData';
import eventListJsonRaw from '~/data/jp/eventList.json';
import type { EventListData } from '~/types/eventList';
const eventList = eventListJsonRaw as unknown as EventListData;

// Sub-components
import { StudentPlanStatTable } from './StudentPlanStatTable';
import { GrowthAccordion } from './GrowthAccordion';
import { BasicStatsTab } from './BasicStatsTab';
import { SkillsTab } from './SkillsTab';
import { EquipmentTab } from './EquipmentTab';
import { PotentialTab } from './PotentialTab';
import { EngraveTab } from './EngraveTab';
import { ENGRAVE_EX_LIMIT_BREAK } from '~/data/engraveData';
import { engraveMaxOf, exMaxLevelOf, lacksExLimitBreak } from '~/utils/student/engrave';
import { AffectionTab } from './FaverTab';
import { AltOutfitBonds } from './AltOutfitBonds';
import StudentSearchDropdown from '~/components/student/StudentSearchDropdown';
import { getAffectionLimit, MAX_LEVEL, uwMaxLevelMap } from '../../utils/student/const';

// Icons
import { FiChevronsUp, FiTarget, FiTrash2, FiX, FiSearch, FiChevronsDown, FiHelpCircle, FiInfo, FiPlus } from 'react-icons/fi';
import { IoSync } from 'react-icons/io5';
import { StarRating } from '~/components/student/StarRating';
import { isUnrecruited, normalizePlan } from '~/utils/student/recruitState';
import { getStarValue } from '~/utils/raid/report';
import { getGiftAffectionList } from '../../utils/student/giftAffectionList';
import { getCombatStyleGroupRosterIds, getCombatStyleRepresentativeId, getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { Link } from 'react-router';
import { ContentSelect } from '~/components/student/ContentSelect';
import { contentRefFor } from '~/utils/students/contentItems';
import type { ContentRef } from '~/types/resourcePlan';
import { StudentChip } from '~/components/raidPlan/RaidPlanSection';
import { hasStudents } from '~/utils/raid/raidTeamUtils';
import { useRaidPlanStore } from '~/store/planner/useRaidPlanStore';
import { useTargetGoalsWithRaidPlans } from '~/hooks/useRaidPlanTargetGoals';
import {
  findRaidPlanGoalParties,
  findRaidPlanPeriod,
  changedGearOf,
  maxEquipment,
  maxSkills,
  raiseGrowthPlansToRaidGoals,
  RAID_GOAL_PREFIX,
  type RaidPeriodOf,
  type RaidPlanSkills,
} from '~/utils/raidPlanGoals';
import { formatSkills } from '~/components/student/StudentGridCard';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import { localeLink } from '~/utils/localeLink';
import { IconButton } from '~/components/ui/IconButton';
import { Button } from '~/components/ui/Button';

// --- Types ---
interface StudentGrowthPlanCardProps {
  plan: GrowthPlan;
  allStudents: StudentData;
  studentOptions: [string, Student][];
  contentItems?: ContentItem[];
  eventData?: EventData;
  iconData?: IconData;
  iconInfos?: IconInfos;
  onClose: () => void;
  // Hosted in a fixed-student page: laid out as a page section rather than a card, without delete/close and the
  // student switcher, and the open sections are remembered across students
  embedded?: boolean;
  /** Extra controls at the end of the embedded toolbar */
  toolbarEnd?: ReactNode;
}

// Linear star-value helpers (same as StudentElephCard)
const ALL_STAR_VALUES_CARD = [1, 2, 3, 4, 5, 7, 8, 9, 10] as const;
function toSV(star: number, uw: number): number {
  return uw === 0 ? star : uw + 6;
}
function fromSV(n: number): { star: number; uw: number } {
  return n <= 5 ? { star: n, uw: 0 } : { star: 5, uw: n - 6 };
}

// --- FinalGoalDeadlineRowCard: sets deadline for the final (plan.target) goal ---
type FinalGoalScheduleCard = { date?: string; contentRef?: ContentRef };

interface FinalGoalDeadlineRowCardProps {
  schedule: FinalGoalScheduleCard | undefined;
  contentItems: ContentItem[];
  onChange: (schedule: FinalGoalScheduleCard | null) => void;
}

function FinalGoalDeadlineRowCard({ schedule, contentItems, onChange }: FinalGoalDeadlineRowCardProps) {
  const { t: tg } = useTranslation(['planner', 'resources', 'ui']);
  const [mode, setMode] = useState<'event' | 'date'>(() => (schedule?.contentRef ? 'event' : 'date'));

  const handleSwitchMode = (m: 'event' | 'date') => {
    setMode(m);
    onChange(null);
  };

  return (
    <div className="flex items-center gap-1.5">
      <SegmentedToggle
        options={[
          { value: 'event', label: tg('resources:elephCard.contentMode') },
          { value: 'date', label: tg('ui:date') },
        ]}
        value={mode}
        onChange={handleSwitchMode}
        size="xs"
      />
      {mode === 'event' ? (
        <ContentSelect
          className="min-w-0 flex-1"
          value={schedule?.contentRef?.id ?? ''}
          onChange={(id) => onChange(id ? { contentRef: contentRefFor(contentItems, id) } : null)}
          contentItems={contentItems}
          emptyLabel={`— ${tg('ui:none')} —`}
        />
      ) : (
        <input
          type="date"
          value={schedule?.date ?? ''}
          onChange={(e) => onChange(e.target.value ? { date: e.target.value } : null)}
          className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-blue-400"
        />
      )}
    </div>
  );
}

// --- PendingGoalRowCard: draft goal committed only when date/contentRef is set ---
interface PendingGoalRowCardProps {
  minStar: number;
  maxStar: number;
  defaultStar: number;
  defaultUw: number;
  contentItems: ContentItem[];
  starBtnCls: (active: boolean) => string;
  onAdd: (goal: Omit<import('~/types/resourcePlan').StudentTargetGoal, 'id'>) => void;
  onCancel: () => void;
}

function PendingGoalRowCard({ minStar, maxStar, defaultStar, defaultUw, contentItems, starBtnCls, onAdd, onCancel }: PendingGoalRowCardProps) {
  const { t: tg } = useTranslation(['planner', 'resources', 'ui']);
  const [star, setStar] = useState(defaultStar);
  const [uw, setUw] = useState(defaultUw);
  const [mode, setMode] = useState<'event' | 'date'>('event');
  const goalSV = toSV(star, uw);
  const visibleSVs = ALL_STAR_VALUES_CARD.filter((n) => n >= minStar && n <= maxStar);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-neutral-400 dark:text-neutral-500 w-10 shrink-0">{tg('ui:target')}</span>
        <div className="flex flex-wrap gap-0.5 flex-1">
          {visibleSVs.map((n) => (
            <button
              key={n}
              onClick={() => {
                const { star: s, uw: u } = fromSV(n);
                setStar(s);
                setUw(u);
              }}
              className={starBtnCls(goalSV === n)}
            >
              <StarRating n={n} />
            </button>
          ))}
        </div>
        <IconButton onClick={onCancel} label={tg('ui:cancel')} variant="danger" size="xs">
          <FiTrash2 size={11} />
        </IconButton>
      </div>
      <div className="flex items-center gap-1.5">
        <SegmentedToggle
          options={[
            { value: 'event', label: tg('resources:elephCard.contentMode') },
            { value: 'date', label: tg('ui:date') },
          ]}
          value={mode}
          onChange={setMode}
          size="xs"
        />
        {mode === 'event' ? (
          <ContentSelect
            className="min-w-0 flex-1"
            value=""
            onChange={(id) => {
              if (id) onAdd({ targetStar: star, targetUw: uw, contentRef: contentRefFor(contentItems, id) });
            }}
            contentItems={contentItems}
            emptyLabel={tg('resources:elephCard.selectContent')}
          />
        ) : (
          <input
            type="date"
            className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-blue-400"
            onChange={(e) => {
              if (e.target.value) onAdd({ targetStar: star, targetUw: uw, date: e.target.value });
            }}
          />
        )}
      </div>
    </div>
  );
}

// --- GoalRow subcomponent (must be a proper component to allow useState) ---
interface GoalRowCardProps {
  goal: import('~/types/resourcePlan').StudentTargetGoal;
  visibleSVs: readonly number[];
  contentItems: ContentItem[];
  starBtnCls: (active: boolean) => string;
  onUpdate: (patch: Partial<import('~/types/resourcePlan').StudentTargetGoal>) => void;
  onRemove: () => void;
}

function GoalRowCard({ goal, visibleSVs, contentItems, starBtnCls, onUpdate, onRemove }: GoalRowCardProps) {
  const { t: tg } = useTranslation(['planner', 'resources', 'ui']);
  const goalSV = toSV(goal.targetStar, goal.targetUw);
  const [goalMode, setGoalMode] = useState<'event' | 'date'>(() => (goal.contentRef ? 'event' : 'date'));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-neutral-400 dark:text-neutral-500 w-10 shrink-0">{tg('ui:target')}</span>
        <div className="flex flex-wrap gap-0.5 flex-1">
          {visibleSVs.map((n) => (
            <button
              key={n}
              onClick={() => {
                const { star, uw } = fromSV(n);
                onUpdate({ targetStar: star, targetUw: uw });
              }}
              className={starBtnCls(goalSV === n)}
            >
              <StarRating n={n} />
            </button>
          ))}
        </div>
        <IconButton onClick={onRemove} label={tg('ui:delete')} variant="danger" size="xs">
          <FiTrash2 size={11} />
        </IconButton>
      </div>
      <div className="flex items-center gap-1.5">
        <SegmentedToggle
          options={[
            { value: 'event', label: tg('resources:elephCard.contentMode') },
            { value: 'date', label: tg('ui:date') },
          ]}
          value={goalMode}
          onChange={(m) => {
            setGoalMode(m);
            if (m === 'event') onUpdate({ date: undefined });
            else onUpdate({ contentRef: undefined });
          }}
          size="xs"
        />
        {goalMode === 'event' ? (
          <ContentSelect
            className="min-w-0 flex-1"
            value={goal.contentRef?.id ?? ''}
            onChange={(id) => onUpdate({ contentRef: id ? contentRefFor(contentItems, id) : undefined })}
            contentItems={contentItems}
            emptyLabel={tg('resources:elephCard.selectContent')}
          />
        ) : (
          <input
            type="date"
            className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-blue-400"
            value={goal.date ?? ''}
            onChange={(e) => onUpdate({ date: e.target.value || undefined })}
          />
        )}
      </div>
    </div>
  );
}

// --- Main Component ---
export const StudentGrowthPlanCard = ({ plan, allStudents, contentItems = [], eventData, iconData, onClose, embedded = false, toolbarEnd }: StudentGrowthPlanCardProps) => {
  // Selected one by one so edits of other plans, gifts or the inventory do not re-render the card
  const updatePlan = useGlobalStore((state) => state.updatePlan);
  const updatePlanFields = useGlobalStore((state) => state.updatePlanFields);
  const removePlan = useGlobalStore((state) => state.removePlan);
  const toggleEventInclusion = useGlobalStore((state) => state.toggleEventInclusion);
  const setPlanRecruited = useGlobalStore((state) => state.setPlanRecruited);
  const targetGoals = useResourcePlanStore((state) => state.targetGoals);
  const addTargetGoal = useResourcePlanStore((state) => state.addTargetGoal);
  const updateTargetGoal = useResourcePlanStore((state) => state.updateTargetGoal);
  const removeTargetGoal = useResourcePlanStore((state) => state.removeTargetGoal);
  const setFinalGoal = useResourcePlanStore((state) => state.setFinalGoal);
  const { t } = useTranslation(['planner', 'game', 'common', 'resources']);
  const { t: t_ui } = useTranslation('ui');
  const { t: t_mypage, i18n } = useTranslation('mypage');
  // Party plan goals are derived from the plans and the schedule, so they are shown here but edited in the content view
  const raidPlanPeriodOf = useMemo<RaidPeriodOf>(() => {
    const items = contentItems.map((item) => ({ id: item.id, startTime: item.date, endTime: item.endDate ?? item.date }));
    return (raidPlan) => findRaidPlanPeriod(raidPlan, items);
  }, [contentItems]);
  const goalsWithPlans = useTargetGoalsWithRaidPlans(raidPlanPeriodOf);
  const raidPlans = useRaidPlanStore((state) => state.plans);
  const [openPartyGoals, setOpenPartyGoals] = useState<ReadonlySet<string>>(new Set());
  const resourceServer = useResourcePlanStore((state) => state.server);
  const { t: t_students } = useTranslation('students');

  const [localSections, setLocalSections] = useState<Partial<Record<GrowthSection, boolean>>>({});
  const savedSections = useGrowthSectionsStore((state) => state.open);
  const toggleSavedSection = useGrowthSectionsStore((state) => state.toggle);
  const openSections = embedded ? savedSections : localSections;
  const toggleSection = (section: GrowthSection) => (embedded ? toggleSavedSection(section) : setLocalSections((open) => ({ ...open, [section]: !open[section] })));
  const [showTargetPending, setShowTargetPending] = useState(false);
  const [activeHelp, setActiveHelp] = useState<string | null>(null);
  // Unrecruited plans keep `current` at the recruit baseline (enforced by the store); only the goal side is edited
  const currentLocked = isUnrecruited(plan);
  // The device-wide guard against editing the current state by mistake; the values stay visible, only goals change
  const currentReadOnly = useCurrentLockStore((state) => state.locked);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const representativeId = plan.studentId === null ? null : getCombatStyleRepresentativeId(plan.studentId);
  const combatStyleIds = representativeId === null ? [] : getCombatStyleGroupRosterIds(representativeId);
  const [displayFormId, setDisplayFormId] = useState<number | null>(representativeId);

  useEffect(() => {
    setDisplayFormId(representativeId);
  }, [plan.uuid, representativeId]);

  // Growth data always uses the representative form, including legacy secondary-form plans.
  const studentInfo = representativeId ? allStudents[representativeId] : null;
  const displayStudentInfo = displayFormId ? (allStudents[displayFormId] ?? studentInfo) : studentInfo;
  const alternateFormId = combatStyleIds.find((id) => id !== displayFormId);

  // --- Logic Hooks ---
  const rankOptions = useMemo(
    () => [
      ...Array.from({ length: 5 }, (_, i) => ({ value: `star_${i + 1}`, label: `${i + 1}★` })),
      ...Array.from({ length: 4 }, (_, i) => ({ value: `uw_${i + 1}`, label: `${t('game:ue', 'UE')} ${i + 1}★` })),
    ],
    [],
  );

  const giftAffectionList = useMemo(() => {
    if (!plan.studentId || !studentInfo || !eventData?.icons.Item) return [];
    const gifts = getGiftAffectionList(studentInfo, eventData);
    return gifts;
  }, [plan.studentId, studentInfo, eventData]);

  // --- Handlers ---
  const handlePlanChange = useCallback(
    (field: string, value: string | number | boolean, isNumeric = false) => {
      updatePlan(plan.uuid, field, isNumeric ? Number(value) || 0 : value);
    },
    [updatePlan, plan.uuid],
  );

  const handleRecruitedChange = (recruited: boolean) => {
    // Recruit state stays editable under the current-value lock
    if (recruited !== currentLocked) return;
    // Switching to unrecruited discards the entered current values, so confirm when anything would be lost
    if (!recruited) {
      const reset = normalizePlan({ ...plan, recruited: false });
      if (JSON.stringify(reset.current) !== JSON.stringify(plan.current) && !window.confirm(t('growthCard.unrecruitedConfirm'))) return;
    }
    setPlanRecruited(plan.uuid, recruited);
  };

  // --- Action Generators ---
  // Each action queues its writes, and the queue is saved as one store change instead of one per field
  const generateActions = (section: string, queue?: [string, unknown][]) => {
    const run = (action: (update: (field: string, val: unknown) => void) => void) => (): void => {
      const writes = queue ?? [];
      action((field, val) => writes.push([field, val]));
      if (!queue) updatePlanFields(plan.uuid, writes);
    };
    const sides = currentLocked || currentReadOnly ? (['target'] as const) : (['current', 'target'] as const);
    return {
      onTargetMax: run((update) => {
        if (section === 'stats') {
          update('target.level', MAX_LEVEL);
          update('target.star', 5);
          update('target.uw', 4);
          update('target.uwLevel', uwMaxLevelMap[4]);
          update('target.affection', Math.max(plan.target.affection, 50));
          update('target.gear', 2);
        } else if (section === 'skills') {
          update('target.ex', exMaxLevelOf(plan.studentId));
          update('target.normal', 10);
          update('target.passive', 10);
          update('target.sub', 10);
        } else if (section === 'equipment') {
          update('target.equipment', [10, 10, 10]);
        } else if (section === 'potential') {
          update('target.potential', { hp: 25, atk: 25, heal: 25 });
        } else if (section === 'engrave') {
          update('target.engrave', engraveMaxOf(plan.studentId));
        } else if (section === 'affection') {
          update('target.affection', Math.max(plan.target.affection, 50));
        }
      }),
      onResetTarget: run((update) => {
        if (section === 'stats') {
          update('target.level', plan.current.level);
          update('target.star', plan.current.star);
          update('target.uw', plan.current.uw);
          update('target.uwLevel', plan.current.uwLevel);
          update('target.affection', plan.current.affection);
          update('target.gear', plan.current.gear ?? 0);
        } else if (section === 'skills') {
          update('target.ex', plan.current.ex);
          update('target.normal', plan.current.normal);
          update('target.passive', plan.current.passive);
          update('target.sub', plan.current.sub);
        } else if (section === 'equipment') {
          update('target.equipment', [...plan.current.equipment]);
        } else if (section === 'potential') {
          update('target.potential', { ...plan.current.potential });
        } else if (section === 'engrave') {
          update('target.engrave', plan.current.engrave ?? 0);
        } else if (section === 'affection') {
          update('target.affection', plan.current.affection);
        }
      }),
      onFullMax: run((update) => {
        if (section === 'stats') {
          sides.forEach((t) => {
            update(`${t}.level`, MAX_LEVEL);
            update(`${t}.star`, 5);
            update(`${t}.uw`, 4);
            update(`${t}.uwLevel`, uwMaxLevelMap[4]);
            update(`${t}.affection`, Math.max(plan[t].affection, 50));
            update(`${t}.gear`, 2);
          });
        } else if (section === 'skills') {
          sides.forEach((t) => {
            update(`${t}.ex`, exMaxLevelOf(plan.studentId));
            update(`${t}.normal`, 10);
            update(`${t}.passive`, 10);
            update(`${t}.sub`, 10);
          });
        } else if (section === 'equipment') {
          sides.forEach((t) => update(`${t}.equipment`, [10, 10, 10]));
        } else if (section === 'potential') {
          sides.forEach((t) => update(`${t}.potential`, { hp: 25, atk: 25, heal: 25 }));
        } else if (section === 'engrave') {
          sides.forEach((t) => update(`${t}.engrave`, engraveMaxOf(plan.studentId)));
        } else if (section === 'affection') {
          sides.forEach((t) => update(`${t}.affection`, Math.max(plan[t].affection, 50)));
        }
      }),
      onFullReset: run((update) => {
        if (section === 'stats') {
          sides.forEach((t) => {
            update(`${t}.level`, 1);
            update(`${t}.star`, studentInfo?.StarGrade || 1);
            update(`${t}.uw`, 0);
            update(`${t}.uwLevel`, 1);
            update(`${t}.affection`, 1);
            update(`${t}.gear`, 0);
          });
        } else if (section === 'skills') {
          sides.forEach((t) => {
            update(`${t}.ex`, 1);
            update(`${t}.normal`, 1);
            update(`${t}.passive`, 1);
            update(`${t}.sub`, 1);
          });
        } else if (section === 'equipment') {
          sides.forEach((t) => update(`${t}.equipment`, [0, 0, 0]));
        } else if (section === 'potential') {
          sides.forEach((t) => update(`${t}.potential`, { hp: 0, atk: 0, heal: 0 }));
        } else if (section === 'engrave') {
          sides.forEach((t) => update(`${t}.engrave`, 0));
        } else if (section === 'affection') {
          sides.forEach((t) => update(`${t}.affection`, 1));
        }
      }),
    };
  };

  const handleGlobalAction = (action: 'min' | 'targetMax' | 'max' | 'reset') => {
    const queue: [string, unknown][] = [];
    (['stats', 'skills', 'equipment', 'potential', 'engrave', 'affection'] as const).forEach((section) => {
      const actions = generateActions(section, queue);
      if (action === 'min') actions.onFullReset();
      if (action === 'targetMax') actions.onTargetMax();
      if (action === 'max') actions.onFullMax();
      if (action === 'reset') actions.onResetTarget();
    });
    updatePlanFields(plan.uuid, queue);
  };

  const UNLOCK_LEVELS = [1, 10, 20];

  const warnings = {
    // Skills: EX level past the normal cap without the deep consultation step that raises it
    skills: lacksExLimitBreak(plan.target) || lacksExLimitBreak(plan.current),

    // Equipment: Case where tier exists but level is insufficient for either (Target OR Current)
    equipment:
      plan.target.equipment.some((tier, i) => {
        const requiredLvl = UNLOCK_LEVELS[i] ?? 1;
        return tier > 0 && plan.target.level < requiredLvl;
      }) ||
      plan.current.equipment.some((tier, i) => {
        const requiredLvl = UNLOCK_LEVELS[i] ?? 1;
        return tier > 0 && plan.current.level < requiredLvl;
      }),

    // Potential: Case where potential is allocated but (level < 90 OR unique weapon missing) for either (Target OR Current)
    potential:
      ((plan.target.level < 90 || plan.target.uw === 0) && Object.values(plan.target.potential).some((v) => v > 0)) ||
      ((plan.current.level < 90 || plan.current.uw === 0) && Object.values(plan.current.potential).some((v) => v > 0)),
  };

  // A section whose current and target match shows one value; a locked current is never "the same"
  const same = (a: unknown, b: unknown) => !currentLocked && JSON.stringify(a) === JSON.stringify(b);
  const unchanged = {
    stats: same([plan.current.level, plan.current.star, plan.current.uw], [plan.target.level, plan.target.star, plan.target.uw]),
    skills: same([plan.current.ex, plan.current.normal, plan.current.passive, plan.current.sub], [plan.target.ex, plan.target.normal, plan.target.passive, plan.target.sub]),
    eq: same(plan.current.equipment, plan.target.equipment),
    pot: same(plan.current.potential, plan.target.potential),
    engrave: same(plan.current.engrave ?? 0, plan.target.engrave ?? 0),
    affection: same(plan.current.affection, plan.target.affection),
  };
  const summaries = {
    stats: {
      // Return JSX instead of a string
      cur: (
        <div className="flex items-center gap-1.5">
          <span>Lv.{currentLocked ? '-' : plan.current.level}</span>
          <span className="text-neutral-300 dark:text-neutral-450">/</span>
          <div className="-mt-0.5">
            <StarRating n={getStarValue(plan.current.star, plan.current.uw)} />
          </div>
        </div>
      ),
      tar: (
        <div className="flex items-center gap-1.5">
          <span>Lv.{plan.target.level}</span>
          <span className="text-neutral-300 dark:text-neutral-450">/</span>
          <div className="-mt-0.5">
            <StarRating n={getStarValue(plan.target.star, plan.target.uw)} />
          </div>
        </div>
      ),
    },
    skills: {
      cur: currentLocked ? '-' : formatSkills(plan.current, plan.studentId),
      tar: formatSkills(plan.target, plan.studentId),
    },
    eq: { cur: currentLocked ? '-' : `T${plan.current.equipment.join('/')}`, tar: `T${plan.target.equipment.join('/')}` },
    pot: {
      cur: currentLocked ? '-' : `${plan.current.potential.hp}/${plan.current.potential.atk}/${plan.current.potential.heal}`,
      tar: `${plan.target.potential.hp}/${plan.target.potential.atk}/${plan.target.potential.heal}`,
    },
  };

  const sortedEvents = useMemo(
    () =>
      Object.entries(eventList)
        .filter(([, details]) => details.Planable != false)
        .map(([id, details]) => ({ id: Number(id), name: `${Number(id) > 10000 ? `[${t('game:rerun')}] ` : ''}${details.Kr}` }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [],
  );
  const filteredEvents = useMemo(
    () => sortedEvents.filter((e) => !plan.includedInEvents.includes(e.id) && e.name.toLowerCase().includes(searchTerm.toLowerCase())),
    [searchTerm, sortedEvents, plan.includedInEvents],
  );

  const bulletColor = studentInfo?.BulletType ? { Explosion: '#b62915', Pierce: '#bc8800', Mystic: '#206d9b', Sonic: '#9a46a8', Chemical: '#137973' }[studentInfo.BulletType] : '#e5e7eb';

  // --- Global Actions Configuration ---
  const globalActions = [
    {
      action: 'targetMax' as const,
      icon: <FiTarget size={14} />,
      label: t('growthCard.btnMaxTargets', 'Goal Max'),
      desc: t('growthCard.tooltipMaxTargets'),
    },
    {
      action: 'min' as const,
      icon: <FiChevronsDown size={14} />,
      label: t('accordion.btnMin'),
      desc: t('growthCard.tooltipMinAll'),
    },
    {
      action: 'reset' as const,
      icon: <IoSync size={14} />,
      label: t('growthCard.btnResetTargets', 'Sync'),
      desc: t('growthCard.tooltipResetTargets'),
    },
    {
      action: 'max' as const,
      icon: <FiChevronsUp size={14} />,
      label: t('growthCard.btnMaxAll', 'All Max'),
      desc: t('growthCard.tooltipMaxAll'),
    },
  ];

  // The pieces of the card: laid out as one card in the planners, and as a plain page section when embedded
  const recruitToggle = plan.studentId !== null && (
    <SegmentedToggle
      options={[
        { value: true, label: t('growthCard.recruited') },
        { value: false, label: t('growthCard.unrecruited') },
      ]}
      value={!currentLocked}
      onChange={handleRecruitedChange}
      size="xs"
    />
  );
  const formSwitch = alternateFormId !== undefined && displayStudentInfo && (
    <Button onClick={() => setDisplayFormId(alternateFormId)} aria-label={t('growthCard.switchCombatStyle', { name: allStudents[alternateFormId]?.Name ?? '' })} className="mt-2">
      <span>{t('growthCard.switchForm')}</span>
      <SheetIcon sheet="student" id={alternateFormId} alt="" className="h-5 w-5 rounded-full" />
    </Button>
  );
  const notes = (
    <>
      {currentLocked && (
        <p className="mt-3 rounded border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800/50 dark:text-neutral-300">
          {t('growthCard.unrecruitedNote')}
        </p>
      )}
      {currentReadOnly && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">{t_students('currentLock.notice')}</p>}
    </>
  );
  const quickActionChips = (
    <div className="flex flex-wrap gap-2">
      {globalActions.map((btn) => {
        const isActive = activeHelp === btn.action;

        return (
          <div
            key={btn.action}
            className={`
                      inline-flex items-center rounded-md border transition-all duration-200
                      ${
                        isActive
                          ? 'border-blue-300 ring-1 ring-blue-300/50 bg-blue-50/30 dark:border-blue-700 dark:bg-blue-900/20'
                          : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800'
                      }
                    `}
          >
            {/* Action Part (Left) */}
            <button
              onClick={() => handleGlobalAction(btn.action)}
              title={btn.desc}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-l-md transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-700 ${btn.action === 'targetMax' ? 'font-semibold text-neutral-800 dark:text-neutral-100' : 'font-medium text-neutral-600 dark:text-neutral-300'}`}
            >
              {btn.icon}
              <span>{btn.label}</span>
            </button>

            {/* Separator */}
            <div className="w-px h-3.5 bg-neutral-200 dark:bg-neutral-700" />

            {/* Help Part (Right) */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setActiveHelp(isActive ? null : btn.action);
              }}
              className={`
                        px-1.5 py-1.5 transition-colors text-neutral-400 hover:text-blue-500 cursor-help
                        ${isActive ? 'bg-blue-100 text-blue-600 dark:bg-blue-800 dark:text-blue-200' : 'hover:bg-neutral-50 dark:hover:bg-neutral-700'}
                      `}
              title={btn.desc}
            >
              <FiHelpCircle size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
  const helpPanel = activeHelp && (
    <div className="mt-2 text-xs text-neutral-600 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-700/50 rounded-md p-2.5 animate-in fade-in slide-in-from-top-1 duration-200 flex gap-2 items-start">
      <FiInfo className="shrink-0 mt-0.5 text-blue-500" size={14} />
      <div>
        <span className="font-semibold text-neutral-800 dark:text-neutral-200 mr-1">{globalActions.find((a) => a.action === activeHelp)?.label}:</span>
        <span className="leading-relaxed opacity-90">{globalActions.find((a) => a.action === activeHelp)?.desc}</span>
      </div>
    </div>
  );
  const sectionsBody = (
    <>
      {studentInfo ? (
        <>
          <StudentPlanStatTable plan={plan} allStudents={allStudents} />
          <GrowthAccordion
            title={t('growthCard.stats')}
            isOpen={!!openSections.stats}
            onToggle={() => toggleSection('stats')}
            currentSummary={summaries.stats.cur}
            targetSummary={summaries.stats.tar}
            unchanged={unchanged.stats}
            {...generateActions('stats')}
          >
            <BasicStatsTab
              plan={plan}
              studentInfo={studentInfo}
              handlePlanChange={handlePlanChange}
              rankOptions={rankOptions}
              iconData={iconData}
              eventData={eventData}
              currentLocked={currentLocked}
              currentReadOnly={currentReadOnly}
            />
          </GrowthAccordion>
          <GrowthAccordion
            title={t('game:skills')}
            isOpen={!!openSections.skills}
            onToggle={() => toggleSection('skills')}
            currentSummary={summaries.skills.cur}
            targetSummary={summaries.skills.tar}
            unchanged={unchanged.skills}
            {...generateActions('skills')}
            isWarning={warnings.skills}
            warningText={t('skillsTab.exLimitBreakTarget', { level: ENGRAVE_EX_LIMIT_BREAK })}
          >
            <SkillsTab
              plan={plan}
              studentInfo={displayStudentInfo}
              handlePlanChange={handlePlanChange}
              iconData={iconData}
              eventData={eventData}
              currentLocked={currentLocked}
              currentReadOnly={currentReadOnly}
            />
          </GrowthAccordion>

          <GrowthAccordion
            title={t('game:equipment')}
            isOpen={!!openSections.equipment}
            onToggle={() => toggleSection('equipment')}
            currentSummary={summaries.eq.cur}
            targetSummary={summaries.eq.tar}
            unchanged={unchanged.eq}
            {...generateActions('equipment')}
            isWarning={warnings.equipment}
            warningText={t('equipmentTab.levelLockWarning')}
          >
            <EquipmentTab plan={plan} studentInfo={studentInfo} iconData={iconData} eventData={eventData} currentLocked={currentLocked} currentReadOnly={currentReadOnly} />
          </GrowthAccordion>

          <GrowthAccordion
            title={t('game:potential')}
            isOpen={!!openSections.potential}
            onToggle={() => toggleSection('potential')}
            currentSummary={summaries.pot.cur}
            targetSummary={summaries.pot.tar}
            unchanged={unchanged.pot}
            {...generateActions('potential')}
            isWarning={warnings.potential}
            warningText={t('potentialTab.unlockCondition')}
          >
            <PotentialTab plan={plan} iconData={iconData} eventData={eventData} studentInfo={studentInfo} currentLocked={currentLocked} currentReadOnly={currentReadOnly} />
          </GrowthAccordion>

          <GrowthAccordion
            title={t('game:engrave')}
            isOpen={!!openSections.engrave}
            onToggle={() => toggleSection('engrave')}
            currentSummary={currentLocked ? '-' : (plan.current.engrave ?? 0)}
            targetSummary={plan.target.engrave ?? 0}
            unchanged={unchanged.engrave}
            {...generateActions('engrave')}
          >
            <EngraveTab plan={plan} studentInfo={studentInfo} iconData={iconData} eventData={eventData} currentLocked={currentLocked} currentReadOnly={currentReadOnly} />
          </GrowthAccordion>

          <GrowthAccordion
            title={t('game:affection')}
            isOpen={!!openSections.affection}
            onToggle={() => toggleSection('affection')}
            currentSummary={currentLocked ? '-' : `Rank ${plan.current.affection}`}
            targetSummary={`Rank ${plan.target.affection}`}
            unchanged={unchanged.affection}
            {...generateActions('affection')}
          >
            {eventData?.icons.Item && iconData ? (
              <AffectionTab
                plan={plan}
                giftAffectionList={giftAffectionList}
                eventData={eventData}
                iconData={iconData}
                handlePlanChange={handlePlanChange}
                allStudents={allStudents}
                currentLocked={currentLocked}
                currentReadOnly={currentReadOnly}
                compactCraftNodes
                showStatGain={false}
                affectionLimit={getAffectionLimit(plan.target.star, plan.target.uw)}
                outfitBonds={(giftOptions) => (
                  <AltOutfitBonds
                    plan={plan}
                    allStudents={allStudents}
                    eventData={eventData}
                    iconData={iconData}
                    giftOptions={giftOptions}
                    currentReadOnly={currentReadOnly}
                    onSelfChange={(field, value) => handlePlanChange(field, value, true)}
                  />
                )}
              />
            ) : (
              <div className="p-6 text-center text-xs text-neutral-400">Loading Affection Data...</div>
            )}
          </GrowthAccordion>

          {plan.studentId != null &&
            (() => {
              const studentId = plan.studentId;
              const allGoals = targetGoals[studentId] ?? [];
              const finalGoal = allGoals.find((g) => g.id === 'final');
              const goals = allGoals.filter((g) => g.id !== 'final');
              const planGoals = Object.entries(goalsWithPlans)
                .filter(([id]) => getCombatStylePlanGroupId(Number(id)) === studentId)
                .flatMap(([, list]) => list.filter((g) => g.id.startsWith(RAID_GOAL_PREFIX)))
                .sort((a, b) => (contentItems.find((c) => c.id === a.contentRef?.id)?.date ?? '').localeCompare(contentItems.find((c) => c.id === b.contentRef?.id)?.date ?? ''));
              const changedGear = changedGearOf(planGoals, plan.current);
              // The party plans may ask for more than the student's own target
              const raisedTarget = planGoals.length > 0 ? raiseGrowthPlansToRaidGoals([plan], { [studentId]: planGoals }, {})[0].target : plan.target;
              // Equipment and skills only come from party plans: the highest of each, like the star
              const highestEquipment = planGoals.reduce<[number, number, number] | undefined>((acc, goal) => maxEquipment(acc, goal.targetEquipment), undefined);
              const highestSkills = planGoals.reduce<RaidPlanSkills | undefined>((acc, goal) => maxSkills(acc, goal.targetSkills), undefined);
              const targetBelowPlans = JSON.stringify(raisedTarget) !== JSON.stringify(plan.target);
              const minStar = toSV(plan.current.star, plan.current.uw);
              const targetSV = toSV(plan.target.star, plan.target.uw);
              const visibleSVs = ALL_STAR_VALUES_CARD.filter((n) => n >= minStar && n <= targetSV);
              const starBtnCls = (active: boolean) =>
                `p-0.5 rounded transition-colors ${active ? 'bg-neutral-200 dark:bg-neutral-700 ring-1 ring-amber-400' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'}`;
              const sortedGoals = [...goals].sort((a, b) => {
                const dA = a.date ?? contentItems.find((c) => c.id === a.contentRef?.id)?.date ?? '';
                const dB = b.date ?? contentItems.find((c) => c.id === b.contentRef?.id)?.date ?? '';
                return dA.localeCompare(dB);
              });

              return (
                <GrowthAccordion
                  title={t('growthCard.goalSchedule')}
                  unchanged
                  isOpen={!!openSections.targets}
                  onToggle={() => toggleSection('targets')}
                  currentSummary={
                    <span className="inline-flex flex-wrap items-center gap-x-1">
                      {finalGoal?.date ?? (finalGoal?.contentRef ? t('resources:elephCard.finalGoal') : null)}
                      {(finalGoal?.date || finalGoal?.contentRef) && goals.length + planGoals.length > 0 && ' · '}
                      {goals.length + planGoals.length > 0 && (
                        <>
                          {`${t('resources:elephCard.intermediateGoals')} ${goals.length + planGoals.length}`}
                          {/* The highest star among the intermediate goals, to tell at a glance how far they go */}
                          <StarRating n={Math.max(...[...goals, ...planGoals].map((goal) => getStarValue(goal.targetStar, goal.targetUw)))} size={16} />
                          {highestEquipment && <span>{`T${highestEquipment.join('/')}`}</span>}
                          {highestSkills && <span>{formatSkills(highestSkills, plan.studentId)}</span>}
                        </>
                      )}
                    </span>
                  }
                  targetSummary=""
                >
                  <div className="space-y-2 p-3">
                    {/* Final Goal */}
                    <div className="space-y-1.5 pb-2 border-b border-neutral-100 dark:border-neutral-800">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-neutral-400 dark:text-neutral-500 w-16 shrink-0">{t('resources:elephCard.finalGoal')}</span>
                        <div className="flex flex-wrap gap-0.5">
                          {visibleSVs.map((n) => (
                            <button
                              key={n}
                              onClick={() => {
                                const { star, uw } = fromSV(n);
                                updatePlan(plan.uuid, 'target.star', star);
                                updatePlan(plan.uuid, 'target.uw', uw);
                              }}
                              className={starBtnCls(toSV(plan.target.star, plan.target.uw) === n)}
                            >
                              <StarRating n={n} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <FinalGoalDeadlineRowCard
                        schedule={finalGoal}
                        contentItems={contentItems}
                        onChange={(s) => setFinalGoal(studentId, s ? { targetStar: plan.target.star, targetUw: plan.target.uw, ...s } : null)}
                      />
                    </div>
                    {/* Intermediate Goals */}
                    <p className="text-[10px] text-neutral-400 dark:text-neutral-500 font-medium pt-1">{t('resources:elephCard.intermediateGoals')}</p>
                    {sortedGoals.length === 0 && !showTargetPending && <p className="text-[11px] text-neutral-400 dark:text-neutral-500 italic">{t('growthCard.noIntermediateGoals')}</p>}

                    {(sortedGoals.length > 0 || showTargetPending) && (
                      <div className="relative">
                        <div className="absolute left-2.5 top-2 bottom-2 w-px bg-neutral-200 dark:bg-neutral-700" />
                        {sortedGoals.map((goal) => (
                          <div key={goal.id} className="flex mb-2.5">
                            <div className="w-5 shrink-0 flex justify-center pt-1.5 relative z-10">
                              <div className="w-2 h-2 rounded-full bg-neutral-400 dark:bg-neutral-500 ring-2 ring-white dark:ring-neutral-900" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <GoalRowCard
                                goal={goal}
                                visibleSVs={visibleSVs}
                                contentItems={contentItems}
                                starBtnCls={starBtnCls}
                                onUpdate={(patch) => updateTargetGoal(studentId, goal.id, patch)}
                                onRemove={() => removeTargetGoal(studentId, goal.id)}
                              />
                            </div>
                          </div>
                        ))}
                        {showTargetPending && (
                          <div className="flex">
                            <div className="w-5 shrink-0 flex justify-center pt-1.5 relative z-10">
                              <div className="w-2 h-2 rounded-full border-2 border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <PendingGoalRowCard
                                minStar={minStar}
                                maxStar={targetSV}
                                defaultStar={plan.target.star}
                                defaultUw={plan.target.uw}
                                contentItems={contentItems}
                                starBtnCls={starBtnCls}
                                onAdd={(goal) => {
                                  addTargetGoal(studentId, goal);
                                  setShowTargetPending(false);
                                }}
                                onCancel={() => setShowTargetPending(false)}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {!showTargetPending && (
                      <button
                        onClick={() => setShowTargetPending(true)}
                        className="flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                      >
                        <FiPlus size={10} />
                        {t('resources:elephCard.addGoal')}
                      </button>
                    )}
                    {planGoals.length > 0 && (
                      <div className="space-y-1 border-t border-neutral-100 pt-2 dark:border-neutral-800">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10px] font-medium text-neutral-400 dark:text-neutral-500">{t_mypage('raids.plan.title')}</p>
                          <Link to={localeLink(i18n.language, '/students?view=content')} className="text-[11px] text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300">
                            {t_mypage('gacha.records.edit')}
                          </Link>
                        </div>
                        {targetBelowPlans && (
                          <div className="flex flex-wrap items-center gap-2 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/10 dark:text-amber-300">
                            <span className="min-w-0 flex-1">{t_mypage('raids.plan.raiseTarget')}</span>
                            <button
                              type="button"
                              className="shrink-0 font-semibold underline"
                              onClick={() =>
                                updatePlanFields(
                                  plan.uuid,
                                  Object.entries(raisedTarget).map(([key, value]) => [`target.${key}`, value] as const),
                                )
                              }
                            >
                              {t_mypage('raids.plan.raiseTargetAction')}
                            </button>
                          </div>
                        )}
                        {planGoals.map((goal) => {
                          const item = contentItems.find((c) => c.id === goal.contentRef?.id);
                          // The included parties that bring the student into this goal; their members unfold below
                          const parties = goal.contentRef ? findRaidPlanGoalParties(raidPlans, resourceServer, goal.contentRef.id, studentId) : [];
                          const partiesOpen = openPartyGoals.has(goal.id);
                          return (
                            <div key={goal.id} className="space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2">
                                <StarRating n={toSV(goal.targetStar, goal.targetUw)} />
                                {goal.targetLevel ? <span className="text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">Lv.{goal.targetLevel}</span> : null}
                                {changedGear[goal.id]?.equipment ? (
                                  <span className="text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">
                                    {changedGear[goal.id]?.equipment?.map((tier) => (tier ? `T${tier}` : '-')).join(' ')}
                                  </span>
                                ) : null}
                                {changedGear[goal.id]?.gear !== undefined ? (
                                  <span className="text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">{`${t('game:gear')} ${changedGear[goal.id]?.gear ? `T${changedGear[goal.id]?.gear}` : '-'}`}</span>
                                ) : null}
                                {changedGear[goal.id]?.skills ? (
                                  <span className="text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">
                                    {changedGear[goal.id]?.skills?.ex}/{changedGear[goal.id]?.skills?.normal}/{changedGear[goal.id]?.skills?.passive}/{changedGear[goal.id]?.skills?.sub}
                                  </span>
                                ) : null}
                                {changedGear[goal.id]?.engrave !== undefined ? (
                                  <span className="text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">{`${t('game:engrave')} ${changedGear[goal.id]?.engrave}`}</span>
                                ) : null}
                                {item && (
                                  <span className="min-w-0 truncate text-[11px] text-neutral-500 dark:text-neutral-400" title={`${item.prefix}${item.season} ${item.bossTitle}`}>
                                    {item.prefix}
                                    {item.season} {item.bossTitle}
                                  </span>
                                )}
                                {parties.length > 0 && (
                                  <button
                                    type="button"
                                    aria-expanded={partiesOpen}
                                    onClick={() =>
                                      setOpenPartyGoals((prev) => {
                                        const next = new Set(prev);
                                        if (!next.delete(goal.id)) next.add(goal.id);
                                        return next;
                                      })
                                    }
                                    className="ml-auto flex shrink-0 items-center gap-0.5 text-[11px] text-neutral-400 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300"
                                  >
                                    {parties.map(({ party, index }) => party.label || t_mypage('raids.plan.partyName', { n: index + 1 })).join(', ')}
                                    <FiChevronsDown size={12} className={partiesOpen ? 'rotate-180' : undefined} aria-hidden />
                                  </button>
                                )}
                              </div>
                              {partiesOpen &&
                                parties.map(({ party, index }) => (
                                  <div key={party.id} className="space-y-1 pl-1">
                                    <p className="text-[10px] text-neutral-400 dark:text-neutral-500">{party.label || t_mypage('raids.plan.partyName', { n: index + 1 })}</p>
                                    {party.teams.filter(hasStudents).map((team, teamIndex) => (
                                      <div key={teamIndex} className="flex items-start gap-1">
                                        {team.m.map((member, i) => member && <StudentChip key={`m${i}`} student={member} data={allStudents[member.id]} />)}
                                        <div aria-hidden className="mx-1 h-14 w-px shrink-0 bg-neutral-300 dark:bg-neutral-600" />
                                        {team.s.map((member, i) => member && <StudentChip key={`s${i}`} student={member} data={allStudents[member.id]} />)}
                                      </div>
                                    ))}
                                  </div>
                                ))}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </GrowthAccordion>
              );
            })()}
        </>
      ) : (
        <div className="py-20 flex flex-col items-center justify-center text-neutral-400 opacity-60">
          <FiSearch size={32} className="mb-2" />
          <span className="text-sm font-light">{t('growthCard.selectStudentPrompt')}</span>
        </div>
      )}
    </>
  );
  const eventsBody = (
    <>
      <div className="mt-2 relative">
        <h4 className="font-bold text-xs text-neutral-400 uppercase tracking-wider ml-2 mb-2">{t('growthCard.includeInEventsQuestion')}</h4>
        <div className="relative group">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" size={14} />
          <input
            type="text"
            placeholder={t('growthCard.searchEvents', 'Add Event...')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)}
            className="w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg pl-9 pr-3 py-1.5 text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all outline-none"
          />
        </div>
        {isSearchFocused && searchTerm && filteredEvents.length > 0 && (
          <div className="absolute bottom-full left-0 right-0 mb-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg shadow-xl max-h-48 overflow-y-auto z-50 animate-in slide-in-from-bottom-2 fade-in">
            {filteredEvents.map((e) => (
              <button
                key={e.id}
                onMouseDown={() => {
                  toggleEventInclusion(plan.uuid, e.id);
                  setSearchTerm('');
                }}
                className="w-full text-left px-4 py-2.5 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-700 border-b border-neutral-50 dark:border-neutral-700/50 last:border-0 truncate transition-colors flex items-center gap-2"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                {e.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={`flex flex-wrap gap-1.5 mt-2 transition-all`}>
        {plan.includedInEvents.map((id) => (
          <span
            key={id}
            className="inline-flex items-center gap-1.5 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 px-2.5 py-1 rounded-full text-[11px] shadow-sm"
          >
            <span className="truncate max-w-30">{sortedEvents.find((e) => e.id === id)?.name || id}</span>
            <IconButton onClick={() => toggleEventInclusion(plan.uuid, id)} label={t_ui('close')} size="xs">
              <FiX size={10} />
            </IconButton>
          </span>
        ))}
      </div>
    </>
  );

  if (embedded) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {studentInfo && quickActionChips}
          <div className="ml-auto flex items-center gap-2">
            {formSwitch}
            {recruitToggle}
            <CurrentLockToggle />
            {toolbarEnd}
          </div>
        </div>
        {helpPanel}
        {notes}
        {/* A plain list between rules on the page, not a card: the tab is already the section */}
        <div className="border-y border-neutral-200 dark:border-neutral-700">{sectionsBody}</div>
        <div className="relative">{eventsBody}</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col bg-white dark:bg-neutral-900 rounded-xl shadow-lg border border-neutral-200 dark:border-neutral-800 overflow-hidden transition-all duration-200">
      {/* 1. macOS Style Top Header (Compact) */}
      <div className="relative">
        {/* Top accent border: uses the provided bulletColor */}
        <div className="absolute top-0 left-0 right-0 h-0.75 z-10" style={{ backgroundColor: bulletColor || '#3b82f6' }} />

        <div className="flex items-center justify-between px-3 pt-3 pb-2 bg-neutral-50/50 dark:bg-neutral-800/30">
          {/* Left: macOS Signal Colors with Permanent Icons */}
          {embedded ? (
            <span />
          ) : (
            <div className="flex items-center gap-2">
              {/* Delete Button (Yellow/Amber) */}
              <IconButton
                onClick={() => {
                  // if (confirm(t('common.confirmRemove')))
                  removePlan(plan.uuid);
                }}
                label={t('common.remove')}
                variant="danger"
                size="xs"
              >
                <FiTrash2 size={11} strokeWidth={2.5} />
              </IconButton>
              {/* Close Button (Red) */}
              <IconButton onClick={onClose} label={t_ui('close')} size="xs">
                <FiX size={11} strokeWidth={2.5} />
              </IconButton>
            </div>
          )}

          {/* Right: Cost Hint Toggle + Student ID */}
          <div className="flex items-center gap-2">
            <CurrentLockToggle />
            {recruitToggle}
            {plan.studentId && <div className="px-2 py-0.5 rounded text-[10px] font-bold bg-neutral-200/50 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400">ID: {plan.studentId}</div>}
          </div>
        </div>
      </div>

      {/* 2. Main Content Area (Dropdown focused) */}
      <div className="px-4 pb-4">
        <div className="flex items-center gap-4">
          {/* Portrait: Keep portrait image small to save space */}
          <div className="shrink-0">
            {displayFormId ? (
              <div className="w-10 h-10 rounded-full object-cover ring-2 ring-neutral-50 dark:ring-neutral-800 shrink-0 overflow-hidden" style={{ backgroundColor: bulletColor || '#f3f4f6' }}>
                <SheetIcon sheet="student" id={displayFormId} alt="" />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-full bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
            )}
          </div>

          {/* Student Search Dropdown: Secure maximum horizontal width */}
          <div className="flex-1 min-w-0 text-xs">
            {embedded ? (
              <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{displayStudentInfo?.Name}</p>
            ) : (
              <StudentSearchDropdown
                students={allStudents}
                selectedStudentId={plan.studentId}
                setSelectedStudentId={(id) => {
                  const representativeStudentId = getCombatStyleRepresentativeId(id);
                  updatePlan(plan.uuid, 'studentId', representativeStudentId);
                  setDisplayFormId(representativeStudentId);
                  const newStudent = allStudents[representativeStudentId];
                  if (newStudent && !('Name' in (newStudent.Gear ?? {}))) {
                    updatePlan(plan.uuid, 'current.gear', 0);
                    updatePlan(plan.uuid, 'target.gear', 0);
                  }
                }}
                hideLavel={true}
                mergeCombatStyleForms
              />
            )}
            {formSwitch}
          </div>
        </div>

        {notes}

        {/* 3. Global Actions Toolbar (Redesigned) */}

        {/* 3. Global Actions (Horizontal Split-Chips) */}
        {studentInfo && (
          <div className="mt-4 pt-3 border-t border-dashed border-neutral-100 dark:border-neutral-800">
            {/* Header Label */}
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">{t('growthCard.globalActions', 'Quick Actions')}</span>
              {activeHelp && (
                <button onClick={() => setActiveHelp(null)} className="text-[10px] text-neutral-400 hover:text-neutral-600 underline decoration-dotted">
                  {t('common.closeHelp', 'Close Help')}
                </button>
              )}
            </div>

            {quickActionChips}

            {helpPanel}
          </div>
        )}
      </div>

      {/* 2. Content: Scrollable Area */}
      <div className="flex-1 overflow-y-auto min-h-0 divide-y divide-neutral-50 dark:divide-neutral-800 bg-white dark:bg-neutral-900 custom-scrollbar border-t border-neutral-100 dark:border-neutral-800">
        {sectionsBody}
      </div>

      {/* 3. Footer: Event Tags */}
      <div className="relative bg-neutral-50 dark:bg-neutral-950/50 border-t border-neutral-200 dark:border-neutral-800 p-2 z-10">{eventsBody}</div>
    </div>
  );
};
