import { FaArrowRight } from 'react-icons/fa6';
import { BondStatValue } from './BondStatGain';
import { HiChevronRight } from 'react-icons/hi2';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FiCheck } from 'react-icons/fi';
import { LuRoute, LuTable2 } from 'react-icons/lu';
import { useGlobalStore, type GrowthPlan } from '~/store/planner/useGlobalStore';
import type { EventData, IconData, StudentData } from '~/types/plannerData';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { bondStatAt, bondStatTotal, FAVOR_STAT_MAX_RANK, expandBondSteps, planBondPath, planBondRanks, type BondSource } from '~/utils/student/bondPlan';
import { computePlanStatBreakdown, PLAN_STAT_KEYS, PLAN_STAT_LABEL_KEYS, parseStatStudent, type PlanStatKey, type StatStudent } from '~/utils/student/planStats';
import { isUnrecruited } from '~/utils/student/recruitState';
import { getAffectionLimit } from '~/utils/student/const';
import { buildGrowthPlanForStudent } from '~/utils/growthPlanFactory';
import { isGivenGift, SELECTION_BOX_ID } from '~/utils/student/affectionCalc';
import { getGiftAffectionList } from '~/utils/student/giftAffectionList';
import { toStarValue } from '~/utils/student/starValue';
import { affectionDeficit, allocateSharedGifts, rankAfterExp } from '~/utils/student/jointAffection';
import { BondPathDialog } from './BondPathDialog';
import { GiftAllocationDialog } from './GiftAllocationDialog';
import { EditableLevelDisplay } from './EditableLevelDisplay';
import { StarRating } from './StarRating';
import type { AffectionGiftOptions } from './FaverTab';
import { IconButton } from '~/components/ui/IconButton';
import { Button } from '~/components/ui/Button';

const RANK_MAX = 100;

// A stand-in plan for an outfit in the standalone calculator: only its bond ranks matter
const localPlanFor = (studentId: number, ranks: { current: number; target: number } = { current: 1, target: 1 }): GrowthPlan => {
  const base = buildGrowthPlanForStudent(studentId, 5, 5, true, `local-${studentId}`);
  return { ...base, current: { ...base.current, affection: ranks.current, affectionExp: 0 }, target: { ...base.target, affection: ranks.target } };
};

// An outfit's name (with its target star grade, which caps the target rank) over the stats its bond raises
const OutfitName = ({ name, stats, star, muted = false }: { name: string; stats: string; star?: number; muted?: boolean }) => (
  <span className="flex min-w-0 flex-1 flex-col">
    <span className="flex min-w-0 items-center gap-1">
      <span className={`truncate text-xs ${muted ? 'text-neutral-500 dark:text-neutral-400' : 'font-semibold'}`} title={name}>
        {name}
      </span>
      {star !== undefined && <StarRating n={star} size={13} />}
    </span>
    <span className="truncate text-[10px] leading-3 text-neutral-400" title={stats}>
      {stats}
    </span>
  </span>
);

/**
 * Bond stats of the student, with the bonus of the character's other outfits included, and one slider per stat: moving it sets the target
 * ranks of this plan and of the other outfits' plans, raising first the rank-ups with the most stat per bond EXP.
 * The other outfits' ranks are the ones in their own plans, so editing them here edits those plans. `standalone` (the gift calculator)
 * keeps them in this component instead, without star grade caps, and leaves the saved plans alone.
 */
export function AltOutfitBonds({
  plan,
  allStudents,
  eventData,
  iconData,
  giftOptions,
  currentReadOnly,
  onSelfChange,
  standalone = false,
}: {
  plan: GrowthPlan;
  allStudents: StudentData;
  eventData: EventData;
  iconData: IconData;
  /** The affection tab's gift rule and conversion settings, applied to every outfit in the shared calculation */
  giftOptions: AffectionGiftOptions;
  currentReadOnly: boolean;
  /** Writes a field of `plan` itself */
  onSelfChange: (field: string, value: number) => void;
  /** The other outfits' ranks live here, not in saved plans, and no star grade caps them; the final stat column is left out */
  standalone?: boolean;
}) {
  const { t } = useTranslation('planner');
  const { t: t_ui } = useTranslation('ui');
  const { t: stat } = useTranslation('stat');
  const { t: t_students } = useTranslation('students');
  const growthPlans = useGlobalStore((state) => state.growthPlans);
  const updatePlan = useGlobalStore((state) => state.updatePlan);
  const addPlanForStudent = useGlobalStore((state) => state.addPlanForStudent);
  const ownedGifts = useGlobalStore((state) => state.ownedGifts);
  // Off by default: the tab above hands every gift to this student alone, as the gift calculator does
  const [joint, setJoint] = useState(false);
  const [orderStat, setOrderStat] = useState<PlanStatKey | null>(null);
  const [allocationOpen, setAllocationOpen] = useState(false);
  const [open, setOpen] = useState(false);
  // Standalone ranks of the other outfits by student id
  const [localRanks, setLocalRanks] = useState<Record<number, { current: number; target: number }>>({});

  // Each side is capped by its own star grade, except in the standalone calculator
  const capOf = (p: GrowthPlan, side: 'current' | 'target') => (standalone ? RANK_MAX : getAffectionLimit(p[side].star, p[side].uw));
  const self = useMemo(() => (plan.studentId === null ? null : parseStatStudent(allStudents[String(getCombatStylePlanGroupId(plan.studentId))])), [plan.studentId, allStudents]);
  const outfits = useMemo(
    () =>
      (self?.FavorAlts ?? []).map((altId) => ({
        altId,
        name: allStudents[String(altId)]?.Name ?? String(altId),
        student: parseStatStudent(allStudents[String(altId)]),
        plan: standalone
          ? localPlanFor(altId, localRanks[altId])
          : growthPlans.find((candidate) => candidate.studentId !== null && getCombatStylePlanGroupId(candidate.studentId) === getCombatStylePlanGroupId(altId)),
      })),
    [self, allStudents, growthPlans, standalone, localRanks],
  );
  if (!self) return null;

  // This plan first, then each other outfit that has a plan
  const planned = [{ plan, student: self }, ...outfits.flatMap((outfit) => (outfit.plan && outfit.student ? [{ plan: outfit.plan, student: outfit.student }] : []))];
  const sources: BondSource[] = planned.map(({ plan: p, student }) => ({
    types: student.FavorStatType,
    values: student.FavorStatValue,
    from: p.current.affection,
    max: capOf(p, 'target'),
  }));
  const currentRanks = planned.map(({ plan: p }) => p.current.affection);
  const targetRanks = planned.map(({ plan: p }) => p.target.affection);
  // Ranks stop at the cap of each plan's target star grade
  const maxRanks = sources.map((source) => Math.max(source.from, Math.min(source.max, FAVOR_STAT_MAX_RANK)));
  const stats = PLAN_STAT_KEYS.filter((key) => bondStatTotal(sources, key, maxRanks) > 0);
  const nameOf = (studentId: number | null) => (studentId === null ? '' : (allStudents[String(studentId)]?.Name ?? String(studentId)));
  const plannedNames = planned.map(({ plan: p }) => nameOf(p.studentId));
  // Which stats an outfit's bond raises, for outfits shown without ranks
  const statLabels = (student: StatStudent | null) =>
    PLAN_STAT_KEYS.filter((key) => student?.FavorStatType.some((type) => type.split('_')[0] === key))
      .map((key) => stat(PLAN_STAT_LABEL_KEYS[key]))
      .join(' · ');

  // A rank edit goes to this plan, to the standalone ranks or to the other outfit's saved plan; target stays at or above current
  const update = (p: GrowthPlan, field: 'current.affection' | 'target.affection', value: number) => {
    if (p === plan) onSelfChange(field, value);
    else if (standalone && p.studentId !== null) {
      const id = p.studentId;
      setLocalRanks((prev) => {
        const { current, target } = prev[id] ?? { current: 1, target: 1 };
        return { ...prev, [id]: field === 'current.affection' ? { current: value, target: Math.max(target, value) } : { current: Math.min(current, value), target: value } };
      });
    } else updatePlan(p.uuid, field, value);
  };

  const setGoal = (key: string, goal: number) => {
    const ranks = planBondRanks(sources, key, goal);
    planned.forEach(({ plan: p }, i) => {
      if (p.target.affection !== ranks[i]) update(p, 'target.affection', ranks[i]);
    });
  };

  // The owned gifts shared between this student and the other outfits' plans, each up to its target rank
  const jointAllocation = joint
    ? (() => {
        const lists = planned.map(({ plan: p }) => (p.studentId === null || !allStudents[p.studentId] ? [] : getGiftAffectionList(allStudents[p.studentId], eventData)));
        const deficits = planned.map(({ plan: p }) => affectionDeficit(p));
        const allocation = allocateSharedGifts(lists, deficits, (giftId) => ownedGifts[giftId] ?? 0, ownedGifts[SELECTION_BOX_ID] ?? 0, {
          isGiven: (gift) => isGivenGift(gift, giftOptions.giftRule, giftOptions.maxPointsById),
          convert: giftOptions.convertMode !== 'off',
          stoneLimit: giftOptions.stoneLimit,
        });
        return { ...allocation, deficits };
      })()
    : null;

  const jointResult =
    jointAllocation &&
    planned.map(({ plan: p }, i) => ({
      plan: p,
      deficit: jointAllocation.deficits[i],
      filled: jointAllocation.filledByStudent[i] ?? 0,
      reached: rankAfterExp(p.current.affection, p.current.affectionExp, jointAllocation.filledByStudent[i] ?? 0, p.target.affection),
      target: p.target.affection,
    }));

  return (
    <div className="flex flex-col gap-3 border-t border-neutral-200 px-1 pt-3 dark:border-neutral-700">
      {/* Folded by default, like the calculation options: most visitors only need the gifts */}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-7 w-fit items-center gap-1.5 rounded text-xs font-bold text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
      >
        <HiChevronRight className={`h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden />
        {t('affectionTab.outfits.section')}
      </button>
      {open && stats.length > 0 && (
        <div className="flex flex-col gap-2">
          {stats.map((key) => {
            const min = bondStatTotal(sources, key, currentRanks);
            const max = bondStatTotal(sources, key, maxRanks);
            const value = bondStatTotal(sources, key, targetRanks);
            return (
              <div key={key} className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1 text-[11px]">
                  <span className="text-neutral-500 dark:text-neutral-400">{stat(PLAN_STAT_LABEL_KEYS[key])}</span>
                  <IconButton onClick={() => setOrderStat(key)} label={t('affectionTab.statPlanner.order')} size="xs">
                    <LuRoute className="h-3.5 w-3.5" aria-hidden />
                  </IconButton>
                  <span className="ml-auto font-semibold tabular-nums">
                    <BondStatValue base={min} value={value} />
                  </span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  value={Math.max(min, value)}
                  disabled={max <= min}
                  onChange={(e) => setGoal(key, Number(e.target.value))}
                  aria-label={stat(PLAN_STAT_LABEL_KEYS[key])}
                  className="h-1 w-full cursor-pointer appearance-none rounded-lg bg-blue-100 accent-blue-500 disabled:cursor-default disabled:opacity-50 dark:bg-blue-900/30"
                />
              </div>
            );
          })}
        </div>
      )}

      {open && outfits.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex min-h-6 items-center gap-2">
            <h3 className="flex-1 text-xs font-bold text-neutral-500">{t_students('outfits')}</h3>
            {outfits.length > 0 && (
              <IconButton onClick={() => setAllocationOpen(true)} label={t('affectionTab.outfits.allocation')} size="xs">
                <LuTable2 className="h-3.5 w-3.5" aria-hidden />
              </IconButton>
            )}
          </div>
          {/* Off by default: the tab hands every gift to this student alone, as the gift calculator does */}
          {planned.length > 1 && (
            <label className="-mt-1 flex w-fit cursor-pointer items-center gap-1.5 text-[11px] text-neutral-600 select-none dark:text-neutral-300" title={t('affectionTab.outfits.jointHint')}>
              <input type="checkbox" checked={joint} onChange={(e) => setJoint(e.target.checked)} className="accent-neutral-700 dark:accent-neutral-300" />
              {t('affectionTab.outfits.joint')}
            </label>
          )}
          {[
            { id: plan.studentId ?? 0, name: plannedNames[0], student: self, rowPlan: plan as GrowthPlan | undefined },
            ...outfits.map((outfit) => ({ id: outfit.altId, name: outfit.name, student: outfit.student, rowPlan: outfit.plan })),
          ].map(({ id, name, student, rowPlan }) => {
            const result = rowPlan && jointResult?.find((row) => row.plan === rowPlan);
            // Each side is capped by its own star grade
            const currentCap = rowPlan ? capOf(rowPlan, 'current') : RANK_MAX;
            const targetCap = rowPlan ? capOf(rowPlan, 'target') : RANK_MAX;
            return (
              <div key={id} className="flex items-center gap-1 text-xs">
                <OutfitName name={name} stats={statLabels(student)} star={rowPlan && !standalone ? toStarValue(rowPlan.target.star, rowPlan.target.uw) : undefined} muted={!rowPlan} />
                {rowPlan ? (
                  <span className="flex shrink-0 flex-col items-end">
                    {/* Fixed-width columns so the ranks line up from row to row, with or without a cap */}
                    <span className="flex items-center">
                      <span className="flex w-12 justify-end">
                        <EditableLevelDisplay
                          value={rowPlan.current.affection}
                          max={currentCap}
                          min={1}
                          prefix="Lv."
                          disabled={isUnrecruited(rowPlan)}
                          readOnly={currentReadOnly}
                          onChange={(val) => update(rowPlan, 'current.affection', val)}
                          textClassName="text-xs text-neutral-800 dark:text-white"
                        />
                      </span>
                      <FaArrowRight className="h-2.5 w-2.5 shrink-0 text-neutral-400" aria-hidden />
                      <span className="flex w-12">
                        <EditableLevelDisplay
                          value={rowPlan.target.affection}
                          max={targetCap}
                          min={1}
                          prefix="Lv."
                          onChange={(val) => update(rowPlan, 'target.affection', val)}
                          textClassName={`text-xs ${rowPlan.target.affection > targetCap ? 'text-amber-600 dark:text-amber-400' : 'text-blue-600 dark:text-blue-400'}`}
                        />
                      </span>
                      {/* With shared gifts on: a check when the gifts reach the target */}
                      {jointResult && (
                        <span className="flex w-4 justify-center">
                          {result && result.reached >= result.target && <FiCheck className="h-3.5 w-3.5 text-green-600 dark:text-green-400" aria-label={`Lv.${result.reached}`} />}
                        </span>
                      )}
                    </span>
                    {/* Where the shared gifts fall short: the rank they reach and the EXP still missing */}
                    {result && result.reached < result.target && (
                      <span className="pr-5 text-[10px] leading-3 text-red-500 tabular-nums">
                        Lv.{result.reached} · −{(result.deficit - result.filled).toLocaleString()} EXP
                      </span>
                    )}
                  </span>
                ) : (
                  <Button onClick={() => addPlanForStudent(id, 1, 1)} className="shrink-0">
                    {t_ui('add')}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {allocationOpen && plan.studentId !== null && (
        <GiftAllocationDialog
          onClose={() => setAllocationOpen(false)}
          studentIds={[plan.studentId, ...outfits.map((outfit) => outfit.altId)]}
          allStudents={allStudents}
          eventData={eventData}
          iconData={iconData}
        />
      )}

      {orderStat && (
        <BondPathDialog
          onClose={() => setOrderStat(null)}
          title={`${t('affectionTab.result.statGain')} · ${stat(PLAN_STAT_LABEL_KEYS[orderStat])}`}
          steps={expandBondSteps(sources, orderStat, planBondPath(sources, orderStat))}
          names={plannedNames}
          targetStars={standalone ? undefined : planned.map(({ plan: p }) => toStarValue(p.target.star, p.target.uw))}
          start={currentRanks}
          base={bondStatTotal(sources, orderStat, currentRanks)}
          columns={sources.flatMap((source, i) => (bondStatAt(source, orderStat, FAVOR_STAT_MAX_RANK) > 0 ? [i] : []))}
          finalStats={
            standalone
              ? undefined
              : (ranks) => {
                  const statsAt = (at: readonly number[]) =>
                    computePlanStatBreakdown(
                      self,
                      { ...plan.target, affection: at[0] },
                      planned.slice(1).map(({ student }, i) => ({ student, rank: at[i + 1] })),
                    )[orderStat];
                  return { before: statsAt(currentRanks), after: statsAt(ranks) };
                }
          }
        />
      )}
    </div>
  );
}
