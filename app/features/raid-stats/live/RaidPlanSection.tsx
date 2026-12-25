import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useScheduleDay } from '~/utils/displayTime';
import { useTranslation } from 'react-i18next';
import { FiChevronDown, FiCopy, FiEdit2, FiExternalLink, FiPlus, FiTrash2, FiTrendingUp, FiX } from 'react-icons/fi';
import { getDifficultyFromScoreAndBoss } from '~/components/raid/Difficulty';
import { RaidIndicators } from '~/components/raid/RaidIndicators';
import { raidArmors } from '~/components/raid/raidArmor';
import { ConfirmDialog } from '~/components/ui/ConfirmDialog';
import { ArmorTypeTabs, RaidTeamsEditor } from '~/features/my/raids/RaidTeamsEditor';
import { buildInitialTeams, getDefaultArmorTypes, getRaidTypeFromId, hasStudents } from '~/features/my/raids/raidTeamUtils';
import { getRaidArmors, splitRaidOptionsByArmor } from '~/features/my/raids/raidOptions';
import type { RaidOption } from '~/features/my/raids/RaidHistoryTable';
import { MAX_RAID_PLAN_PARTIES, MAX_RAID_PLANS, useRaidPlanStore, createRaidPlanId } from '~/store/planner/useRaidPlanStore';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import type { Character } from '~/types/raidReport';
import type { RaidHistoryStudent, RaidHistoryTeam, RaidType, SuggestedStudentBuild } from '~/types/raidHistory';
import type { RaidPlan, RaidPlanParty } from '~/types/raidPlan';
import type { Student, StudentData } from '~/types/plannerData';
import { cdn } from '~/utils/cdn';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import type { PlanCollapse } from '~/components/student/ContentGroupedStudentView';
import { choiceOptions } from '~/features/raid-stats/common/AddToPartyPlanButton';
import { IconSelect } from '~/features/event-planner/components/IconSelect';
import { SearchableSelect } from '~/components/ui/SearchableSelect';
import { useRaidModeLabel } from '~/components/raid/RaidOptionContent';
import { PartyMetaFields, isHttpUrl } from '~/features/raid-stats/common/PartyMetaFields';
import { Switch } from '~/components/ui/Switch';
import { GrowthLine, PartyGrowthDialog, growingNames } from '~/features/raid-stats/live/PartyGrowthDialog';
import type { GrowthPlan } from '~/types/growthPlan';
import { RaidTypeTag } from '~/features/raid-stats/common/RaidTypeTag';
import { StudentIcon } from '~/components/student/studentIcon';
import { RAID_PLAN_SERVER_LABEL, buildPartyGrowth, getRaidPlanContentId, getRaidPlanPhase, gmt9Today, suggestPartyStudentBuild, type RaidPlanPhase } from '~/utils/raidPlanGoals';
import { Button } from '~/components/ui/Button';
import { CheckboxSelect } from '~/components/ui/CheckboxSelect';
import { armorColors } from '~/components/raid/raidArmor';
import { type_translation } from '~/components/raid/raidToString';
import { IconButton } from '~/components/ui/IconButton';

const PLAN_SERVERS = ['kr', 'jp'] as const;
type PlanServer = (typeof PLAN_SERVERS)[number];

const PHASE_KEY: Record<RaidPlanPhase, 'phaseUpcoming' | 'phaseOngoing' | 'phaseEnded'> = { upcoming: 'phaseUpcoming', ongoing: 'phaseOngoing', ended: 'phaseEnded' };

const ICON_BTN_CLS =
  'flex h-7 w-7 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 disabled:opacity-40';

function createParty(teams: RaidHistoryTeam[], label?: string): RaidPlanParty {
  return { id: createRaidPlanId(), label, included: true, teams };
}

export function StudentChip({ student, data }: { student: RaidHistoryStudent; data: Student | undefined }) {
  // The shared icon shows the stars, level, hand order and the unrecruited dim the same way as the record list
  const character: Character = {
    id: student.id,
    level: student.level ?? 0,
    star: student.star ?? data?.StarGrade ?? 1,
    hasWeapon: student.hasWeapon ?? false,
    weaponStar: student.weaponStar ?? 0,
    isAssist: student.isAssist ?? false,
    CombatStyleIndex: data?.StyleId,
  };
  return (
    <div className="min-w-0 max-w-14 flex-1 basis-0">
      <StudentIcon character={character} student={data} />
    </div>
  );
}

function PartySummary({
  growth,
  onCompare,
  party,
  students,
  summarizedArmor,
  armorLabels,
  difficultyOf,
}: {
  /** How many of the party's students still have to grow; null until the student list is known. */
  growth: { grow: number; total: number; recruit: number; names: string[] } | null;
  onCompare: () => void;
  party: RaidPlanParty;
  students: Record<string, Student>;
  summarizedArmor?: string;
  armorLabels: Map<string, string>;
  difficultyOf: (score: number | undefined) => string | null;
}) {
  const teams = party.teams.filter(hasStudents);
  return (
    <div className="space-y-2">
      {teams.map((team, index) => {
        const lines =
          team.armorType && team.armorType === summarizedArmor
            ? []
            : [team.armorType && (armorLabels.get(team.armorType) ?? team.armorType), difficultyOf(team.score), team.score?.toLocaleString()].filter(Boolean);
        return (
          <div key={index} className="space-y-1">
            {lines.length > 0 && <div className="text-xs text-neutral-500 dark:text-neutral-400">{lines.join(' · ')}</div>}
            <div className="flex w-full items-start gap-1">
              {team.m.map((student, i) => student && <StudentChip key={`m${i}`} student={student} data={students[String(student.id)]} />)}
              <div aria-hidden className="mx-1 w-px shrink-0 self-stretch bg-neutral-300 dark:bg-neutral-600" />
              {team.s.map((student, i) => student && <StudentChip key={`s${i}`} student={student} data={students[String(student.id)]} />)}
            </div>
          </div>
        );
      })}
      <GrowthLine growth={growth} onCompare={onCompare} />
    </div>
  );
}

function PartyEditor({
  plan,
  party,
  option,
  students,
  index,
  suggestBuild,
  renderNeeds,
}: {
  plan: RaidPlan;
  party: RaidPlanParty;
  option: RaidOption | undefined;
  students: Record<string, Student>;
  index: number;
  suggestBuild: (studentId: number) => SuggestedStudentBuild;
  renderNeeds?: (plans: GrowthPlan[], title: string) => ReactNode;
}) {
  const { t } = useTranslation('mypage');
  const growthPlans = useGlobalStore((s) => s.growthPlans);
  const [compareOpen, setCompareOpen] = useState(false);
  // Wait for the student list: without it nobody's growth can be told
  const growthRows = useMemo(() => (Object.keys(students).length > 0 ? buildPartyGrowth(plan, party, growthPlans, students) : []), [plan, party, growthPlans, students]);
  const growth =
    growthRows.length > 0
      ? { grow: growthRows.filter((row) => row.grow).length, total: growthRows.length, recruit: growthRows.filter((row) => row.recruitMissing).length, names: growingNames(growthRows, students) }
      : null;
  const { t: t_ui } = useTranslation('ui');
  const updateParty = useRaidPlanStore((s) => s.updateParty);
  const addParty = useRaidPlanStore((s) => s.addParty);
  const deleteParty = useRaidPlanStore((s) => s.deleteParty);
  const raidType = getRaidTypeFromId(plan.raidId);
  const armorTypes = useMemo(() => getDefaultArmorTypes(option), [option]);
  const [activeArmorType, setActiveArmorType] = useState(party.teams.find((team) => team.armorType)?.armorType ?? armorTypes[0]?.value);
  // An empty candidate opens for editing; a filled one stays a one-line summary
  const [open, setOpen] = useState(() => !hasStudents(party.teams[0]) && party.teams.length === 1);

  const onTeamsChange = (updater: (teams: RaidHistoryTeam[]) => RaidHistoryTeam[]) => {
    // Read the latest party so rapid edits never apply to a stale copy
    const latest = useRaidPlanStore
      .getState()
      .plans.find((p) => p.id === plan.id)
      ?.parties.find((p) => p.id === party.id);
    if (latest) updateParty(plan.id, party.id, { teams: updater(latest.teams) });
  };
  const scoreChange = (value: number | undefined) => {
    if (raidType === 'eraid') {
      // A grand assault score belongs to one armor type; the party total is their sum
      onTeamsChange((teams) => {
        const target = teams.findIndex((team) => team.armorType === activeArmorType);
        return teams.map((team, i) => (i === target ? { ...team, score: value } : team));
      });
      return;
    }
    updateParty(plan.id, party.id, { score: value });
  };
  const activeArmorScore = party.teams.find((team) => team.armorType === activeArmorType)?.score;
  const teamScores = party.teams.flatMap((team) => (team.score !== undefined ? [team.score] : []));
  const totalScore = raidType === 'eraid' ? (teamScores.length > 0 ? teamScores.reduce((sum, value) => sum + value, 0) : undefined) : party.score;
  // Difficulty follows from the score, so it is shown instead of stored
  const difficultyOf = (score: number | undefined) => (score === undefined ? null : getDifficultyFromScoreAndBoss(score, plan.server === 'jp' ? 'jp' : 'kr', plan.raidId).toUpperCase());
  const summarizedArmor = raidType === 'eraid' && teamScores.length <= 1 && party.teams.every((team) => team.armorType === plan.armorType) ? plan.armorType : undefined;
  const details = [
    raidType === 'raid' || summarizedArmor ? difficultyOf(totalScore) : null,
    totalScore !== undefined && (raidType !== 'eraid' || summarizedArmor || teamScores.length > 1) ? totalScore.toLocaleString() : null,
    party.rank !== undefined ? `#${party.rank.toLocaleString()}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const hasLink = isHttpUrl(party.guideUrl);
  const partyName = party.label || t('raids.plan.partyName', { n: index + 1 });

  return (
    <div
      className={`min-w-0 space-y-2 border-t border-neutral-200 pt-3 first:border-t-0 first:pt-0 md:w-[26rem] md:shrink-0 md:border-l md:first:border-l-0 md:border-t-0 md:px-4 md:pt-0 md:first:pl-0 dark:border-neutral-800`}
    >
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={party.included}
          onChange={(event) => updateParty(plan.id, party.id, { included: event.currentTarget.checked })}
          title={t('raids.plan.included')}
          aria-label={t('raids.plan.included')}
          className="h-4 w-4 shrink-0 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
        />
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="truncate text-sm font-semibold" title={partyName}>
            {partyName}
          </span>
          {details && <span className="text-xs font-normal tabular-nums text-neutral-500 dark:text-neutral-400">{details}</span>}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {hasLink && (
            <a href={party.guideUrl} target="_blank" rel="noopener noreferrer" title={party.guideUrl} aria-label={t('raids.modal.guideLink')} className={ICON_BTN_CLS}>
              <FiExternalLink aria-hidden size={14} />
            </a>
          )}
          {growth && (
            <IconButton onClick={() => setCompareOpen(true)} label={t('raids.plan.growthCompare')}>
              <FiTrendingUp aria-hidden size={14} />
            </IconButton>
          )}
          <IconButton
            onClick={() => addParty(plan.id, createParty(structuredClone(party.teams), party.label))}
            disabled={plan.parties.length >= MAX_RAID_PLAN_PARTIES}
            label={t('raids.plan.duplicateParty')}
          >
            <FiCopy aria-hidden size={14} />
          </IconButton>
          <IconButton onClick={() => deleteParty(plan.id, party.id)} label={t('raids.plan.deleteParty')} variant="danger">
            <FiTrash2 aria-hidden size={14} />
          </IconButton>
          <IconButton onClick={() => setOpen((value) => !value)} label={open ? t_ui('close') : t('gacha.records.edit')}>
            {open ? <FiX aria-hidden size={14} /> : <FiEdit2 aria-hidden size={14} />}
          </IconButton>
        </div>
      </div>
      {!open && (
        <PartySummary
          growth={growth}
          onCompare={() => setCompareOpen(true)}
          summarizedArmor={summarizedArmor}
          party={party}
          students={students}
          armorLabels={new Map(armorTypes.map((armor) => [armor.value, armor.label]))}
          difficultyOf={difficultyOf}
        />
      )}
      {open && (
        <div className="space-y-3">
          <PartyMetaFields
            name={party.label}
            namePlaceholder={partyName}
            onNameChange={(value) => updateParty(plan.id, party.id, { label: value })}
            score={raidType === 'eraid' ? activeArmorScore : party.score}
            rank={party.rank}
            guideUrl={party.guideUrl}
            notes={party.notes}
            onScoreChange={scoreChange}
            onRankChange={(value) => updateParty(plan.id, party.id, { rank: value })}
            onGuideUrlChange={(value) => updateParty(plan.id, party.id, { guideUrl: value })}
            onNotesChange={(value) => updateParty(plan.id, party.id, { notes: value })}
          />
          {raidType === 'eraid' && armorTypes.length > 1 && <ArmorTypeTabs armorTypes={armorTypes} value={activeArmorType ?? ''} onChange={setActiveArmorType} />}
          <RaidTeamsEditor
            teams={party.teams}
            onTeamsChange={onTeamsChange}
            students={students}
            raidType={raidType}
            activeArmorType={activeArmorType}
            getSuggestedStudentBuild={suggestBuild}
            compact
          />
          <GrowthLine growth={growth} onCompare={() => setCompareOpen(true)} />
          <div className="flex justify-end border-t border-neutral-100 pt-2 dark:border-neutral-800">
            <Button variant="primary" onClick={() => setOpen(false)}>
              {t_ui('done')}
            </Button>
          </div>
        </div>
      )}
      <PartyGrowthDialog open={compareOpen} onClose={() => setCompareOpen(false)} title={partyName} rows={growthRows} students={students} renderNeeds={renderNeeds} />
    </div>
  );
}

function PlanBlock({
  plan,
  option,
  students,
  today,
  resourceServer,
  collapse,
  suggestBuild,
  renderNeeds,
}: {
  /** Default growth of a student picked into one of the plan's parties. */
  suggestBuild: (studentId: number) => SuggestedStudentBuild;
  renderNeeds?: (plans: GrowthPlan[], title: string) => ReactNode;
  collapse?: PlanCollapse;
  plan: RaidPlan;
  option: RaidOption | undefined;
  students: Record<string, Student>;
  today: string;
  resourceServer: PlanServer;
}) {
  const { t } = useTranslation('mypage');
  const addParty = useRaidPlanStore((s) => s.addParty);
  const deletePlan = useRaidPlanStore((s) => s.deletePlan);
  const setPlanIncluded = useRaidPlanStore((s) => s.setPlanIncluded);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // The period always comes from the schedule: a copy in the plan would go stale when the schedule changes
  const period = option ? { startDate: option.startDate, endDate: option.endDate } : undefined;
  const day = useScheduleDay();
  const phase = getRaidPlanPhase(period, today);
  // A grand assault plan holds one armor type: its option only knows that one, so the editor never offers the others
  const armor = plan.armorType ? (option?.armorTypes?.find((item) => item.value === plan.armorType) ?? { value: plan.armorType, label: plan.armorType }) : undefined;
  const scopedOption = option && armor ? { ...option, armorTypes: [armor] } : option;
  const title = option && armor ? `${plan.raidId} ${option.boss} (${armor.label})` : (option?.label ?? plan.raidId);
  const serverMismatch = plan.server !== resourceServer;

  const raidType = getRaidTypeFromId(plan.raidId);
  const partiesFull = plan.parties.length >= MAX_RAID_PLAN_PARTIES;
  const addCandidate = () => addParty(plan.id, createParty(buildInitialTeams(undefined, raidType, scopedOption)));

  // Without a checked candidate nothing is counted, so the switch has nothing to turn on
  const hasIncluded = plan.parties.some((party) => party.included);
  // Everything but the delete button dims, which stays fully usable on an ended plan
  const dimCls = phase === 'ended' || plan.included === false || !hasIncluded ? 'opacity-60' : '';
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1 rounded-md bg-neutral-100 px-2 py-2.5 sm:gap-2 dark:bg-neutral-800">
        {collapse && (
          <IconButton onClick={collapse.toggle} aria-expanded={!collapse.collapsed} label={t('raids.plan.toggleParty')}>
            <FiChevronDown aria-hidden size={22} className={collapse.collapsed ? '-rotate-90' : ''} />
          </IconButton>
        )}
        <div className={`min-w-0 flex-1 ${dimCls}`}>
          <div className="break-keep text-base font-bold leading-snug" title={title}>
            <RaidIndicators armors={plan.armorType ? [plan.armorType] : option?.armors?.length ? option.armors : raidArmors({ Id: plan.raidId })} terrains={[]} />
            <RaidTypeTag type={raidType} />
            {title}
          </div>
          <div className="mt-0.5 text-xs font-normal text-neutral-600 dark:text-neutral-400">
            {RAID_PLAN_SERVER_LABEL[plan.server] ?? plan.server} ·{' '}
            {period && (
              <>
                {option ? day(option.startTime) : period.startDate}
                <span className="hidden sm:inline">~{option ? day(option.endTime) : period.endDate}</span>
                {' · '}
              </>
            )}
            {t(`raids.plan.${PHASE_KEY[phase]}`)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex ${dimCls}`}>
            <Switch
              checked={hasIncluded && plan.included !== false}
              disabled={!hasIncluded}
              onChange={(next) => setPlanIncluded(plan.id, next)}
              title={t('raids.plan.included')}
              aria-label={t('raids.plan.included')}
            />
          </span>
          <IconButton onClick={() => setConfirmDelete(true)} label={t('raids.plan.deletePlan')} variant="danger">
            <FiTrash2 aria-hidden size={14} />
          </IconButton>
        </div>
      </div>
      {!collapse?.collapsed && serverMismatch && phase !== 'ended' && (
        <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('raids.plan.serverMismatch', { server: RAID_PLAN_SERVER_LABEL[plan.server] ?? plan.server })}</p>
      )}
      {!collapse?.collapsed && phase === 'ended' && <p className={`text-xs text-neutral-500 dark:text-neutral-400 ${dimCls}`}>{t('raids.plan.endedNote')}</p>}

      {!collapse?.collapsed && (
        <div className={`space-y-3 pl-3 md:pl-8 ${dimCls}`}>
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-0 md:-ml-2 md:-mt-2 md:overflow-x-auto md:pb-2 md:pl-2 md:pt-2">
            {plan.parties.map((party, index) => (
              <PartyEditor key={party.id} plan={plan} party={party} option={scopedOption} students={students} index={index} suggestBuild={suggestBuild} renderNeeds={renderNeeds} />
            ))}
            {/* Beside the parties on wide screens, level with the student icons (the party header above is one icon-button row tall plus a gap); below them on narrow ones */}
            <Button className="shrink-0 self-start max-md:hidden md:ml-4 md:mt-9" onClick={addCandidate} disabled={partiesFull}>
              <FiPlus aria-hidden size={14} />
              {t('raids.plan.addParty')}
            </Button>
          </div>
          {/* Narrow screens only */}
          <Button className="md:hidden" onClick={addCandidate} disabled={partiesFull}>
            <FiPlus aria-hidden size={14} />
            {t('raids.plan.addParty')}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        danger
        message={t('raids.plan.deletePlan')}
        confirmLabel={t('raids.plan.deletePlan')}
        onConfirm={() => {
          setConfirmDelete(false);
          deletePlan(plan.id);
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

/** DOM id of a plan's block, so the overview can scroll to it. */
export const raidPlanAnchorId = (planId: string): string => `raid-plan-${planId}`;

export function useRaidPlanLayout({
  raidOptions,
  locale,
  contentIds,
  renderPartyNeeds,
}: {
  raidOptions: RaidOption[];
  locale: Locale;
  contentIds: ReadonlySet<string>;
  /** Renders the materials a candidate party still needs (the page owns the schedule and assets the calculation takes). */
  renderPartyNeeds?: (plans: GrowthPlan[], title: string) => ReactNode;
}) {
  const day = useScheduleDay();
  const { t } = useTranslation('mypage');
  const { t: t_c } = useTranslation('common');
  const { t: t_ui } = useTranslation('ui');
  const { t: t_g } = useTranslation('game');
  const modeLabel = useRaidModeLabel();
  const plans = useRaidPlanStore((s) => s.plans);
  const addPlan = useRaidPlanStore((s) => s.addPlan);
  const resourceServer = useResourcePlanStore((s) => s.server);
  const [students, setStudents] = useState<Record<string, Student>>({});
  const [server, setServer] = useState<PlanServer>(resourceServer);
  const [choiceKey, setChoiceKey] = useState('');
  // The type and armor filters narrow the plans listed below and, through `matchesOption` and `matchesPlan`, the overview of them
  const [typeFilter, setTypeFilter] = useState<Set<RaidType | 'all'>>(new Set(['all']));
  const [armorFilter, setArmorFilter] = useState<Set<string>>(new Set(['all']));
  const today = gmt9Today();

  // The student list is only needed once a plan exists
  const needStudents = plans.length > 0;
  useEffect(() => {
    if (!needStudents) return;
    let cancelled = false;
    void fetch(cdn(`/schaledb.com/${getLocaleShortName(locale)}.students.min.json`))
      .then<StudentData>((res) => res.json())
      .then((data) => {
        if (!cancelled) setStudents(data);
      });
    return () => {
      cancelled = true;
    };
  }, [needStudents, locale]);

  const optionByKey = useMemo(() => new Map(raidOptions.map((option) => [`${option.server}:${option.id}`, option])), [raidOptions]);

  // Grand assault seasons are listed per armor type, each its own plan
  const available = useMemo(
    () =>
      splitRaidOptionsByArmor(raidOptions.filter((option) => option.server === server && option.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))).filter(
        (choice) => !plans.some((plan) => plan.server === server && plan.raidId === choice.option.id && plan.armorType === choice.armorType),
      ),
    [raidOptions, plans, server, today],
  );

  const matchesFilters = useCallback(
    (type: RaidType, armors: readonly string[]) => (typeFilter.has('all') || typeFilter.has(type)) && (armorFilter.has('all') || armors.some((armor) => armorFilter.has(armor))),
    [typeFilter, armorFilter],
  );
  const matchesOption = useCallback((option: RaidOption) => matchesFilters(option.type, getRaidArmors(option)), [matchesFilters]);
  const matchesPlan = useCallback(
    (plan: RaidPlan) => {
      const option = optionByKey.get(`${plan.server}:${plan.raidId}`);
      return matchesFilters(getRaidTypeFromId(plan.raidId), plan.armorType ? [plan.armorType] : option ? getRaidArmors(option) : []);
    },
    [matchesFilters, optionByKey],
  );
  // The picker follows the filters too, so a plan just added is never hidden by them
  const choices = available.filter((choice) => matchesOption(choice.option));
  const selected = choices.find((choice) => choice.key === choiceKey) ?? choices[0];

  const create = () => {
    if (!selected) return;
    addPlan({
      id: createRaidPlanId(),
      server,
      raidId: selected.option.id,
      ...(selected.armorType ? { armorType: selected.armorType } : {}),
      parties: [createParty(buildInitialTeams(undefined, selected.option.type, selected.option))],
    });
  };

  const armorOptions = useMemo(() => {
    const values = new Set(raidOptions.flatMap(getRaidArmors));
    return Object.keys(armorColors).filter((armor) => values.has(armor));
  }, [raidOptions]);

  // Plans missing from the schedule (already ended) go last
  const sorted = useMemo(() => {
    const startOf = (plan: RaidPlan) => optionByKey.get(`${plan.server}:${plan.raidId}`)?.startDate ?? '9999-12-31';
    return [...plans].sort((a, b) => startOf(a).localeCompare(startOf(b)));
  }, [plans, optionByKey]);

  // A plan shows inside the group of its raid when the resource plan server has that raid in the schedule
  const contentIdOf = (plan: RaidPlan) => (plan.server === resourceServer ? getRaidPlanContentId(plan.raidId) : null);
  const planContentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const plan of plans) {
      const id = plan.server === resourceServer ? getRaidPlanContentId(plan.raidId) : null;
      if (id && contentIds.has(id)) ids.add(id);
    }
    return [...ids];
  }, [plans, resourceServer, contentIds]);

  // Plans listed on their own (their raid has no group, e.g. ended) fold per plan
  const [foldedPlans, setFoldedPlans] = useState<ReadonlySet<string>>(new Set());
  const collapseOf = (planId: string): PlanCollapse => ({
    collapsed: foldedPlans.has(planId),
    toggle: () =>
      setFoldedPlans((prev) => {
        const next = new Set(prev);
        if (!next.delete(planId)) next.add(planId);
        return next;
      }),
  });
  // Runs when a student is picked, so it reads the latest stores instead of subscribing to them
  const suggestBuild = (plan: RaidPlan, studentId: number) => {
    const periodOf = (item: RaidPlan) => optionByKey.get(`${item.server}:${item.raidId}`);
    return suggestPartyStudentBuild(studentId, {
      server: plan.server,
      startDate: periodOf(plan)?.startDate,
      plans: useRaidPlanStore.getState().plans,
      growthPlans: useGlobalStore.getState().growthPlans,
      today,
      periodOf,
    });
  };
  const block = (plan: RaidPlan, collapse?: PlanCollapse) => (
    <div key={plan.id} id={raidPlanAnchorId(plan.id)} className="scroll-mt-20">
      <PlanBlock
        collapse={collapse}
        plan={plan}
        option={optionByKey.get(`${plan.server}:${plan.raidId}`)}
        students={students}
        today={today}
        resourceServer={resourceServer}
        suggestBuild={(studentId) => suggestBuild(plan, studentId)}
        renderNeeds={renderPartyNeeds}
      />
    </div>
  );
  const renderPlans = (contentId: string, collapse: PlanCollapse) => {
    const own = sorted.filter((plan) => contentIdOf(plan) === contentId && matchesPlan(plan));
    return own.length > 0 ? <div className="space-y-4">{own.map((plan) => block(plan, collapse))}</div> : null;
  };
  const rest = sorted.filter((plan) => {
    const id = contentIdOf(plan);
    return !(id && contentIds.has(id)) && matchesPlan(plan);
  });

  const addBar = (
    <div className="space-y-2">
      <div className="space-y-1">
        <h2 className="text-base font-bold">{t('raids.plan.title')}</h2>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('raids.plan.hint')}</p>
      </div>
      <div className="relative flex flex-wrap items-center gap-2">
        {/* On narrow screens the menus anchor to this row, so a long option list stays inside the screen */}
        <IconSelect
          className="w-[5.5rem] shrink-0"
          value={server}
          onChange={(value) => setServer(value as PlanServer)}
          groups={[{ options: PLAN_SERVERS.map((item) => ({ value: item, label: RAID_PLAN_SERVER_LABEL[item] })) }]}
        />
        {selected ? (
          <SearchableSelect
            className="relative min-w-0 max-w-full flex-1 max-sm:static! sm:max-w-md"
            options={choiceOptions(choices, modeLabel, t_c('pred'), day)}
            value={selected.key}
            onSelect={setChoiceKey}
            inputId="raid-plan-raid"
            listboxId="raid-plan-raid-list"
            placeholder={t_g('raid')}
            noResultsText={t_ui('noResults')}
          />
        ) : (
          <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('raids.plan.noRaidToAdd')}</span>
        )}
        <Button variant="primary" onClick={create} disabled={!selected || plans.length >= MAX_RAID_PLANS}>
          {t('raids.plan.addPlan')}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('raids.stats.content')}</span>
          <CheckboxSelect<RaidType | 'all'>
            ariaLabel={t('raids.stats.content')}
            options={(['raid', 'eraid', 'jfd', 'multifloor'] as const).map((type) => ({ value: type, label: t_g(type) }))}
            selectedValues={typeFilter}
            onChange={(next) => setTypeFilter(next.size === 0 ? new Set(['all']) : next)}
            allOption={{ value: 'all', label: t_ui('all') }}
            className="w-40"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t('raids.stats.armor')}</span>
          <CheckboxSelect
            ariaLabel={t('raids.stats.armor')}
            options={armorOptions.map((armor) => ({
              value: armor,
              label: armor in type_translation ? type_translation[armor as keyof typeof type_translation][getLocaleShortName(locale)] : armor,
              color: armorColors[armor],
            }))}
            selectedValues={armorFilter}
            onChange={(next) => setArmorFilter(next.size === 0 ? new Set(['all']) : next)}
            allOption={{ value: 'all', label: t_ui('all') }}
            className="w-40"
          />
        </label>
      </div>
    </div>
  );
  const restPlans =
    rest.length > 0 ? (
      <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {rest.map((plan) => (
          <div key={plan.id} className="py-4">
            {block(plan, collapseOf(plan.id))}
          </div>
        ))}
      </div>
    ) : null;

  return { addBar, planContentIds, renderPlans, restPlans, server, matchesOption, matchesPlan };
}
