import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GoalCell, CELL_CLS, HEAD_CLS, uwLevelToShow } from '~/components/student/ContentGoalMatrix';
import { StudentIcon } from '~/components/student/studentIcon';
import { VideoDialog } from '~/components/raidPlan/VideoDialog';
import type { GrowthPlan } from '~/types/growthPlan';
import type { StudentData } from '~/types/plannerData';
import type { Character } from '~/types/raidReport';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import type { RaidPlan, RaidPlanParty } from '~/types/raidPlan';
import { buildPartyGrowth, type PartyGrowthRow } from '~/utils/raidPlanGoals';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  rows: PartyGrowthRow[];
  students: StudentData;
  /** Renders the materials the students that still grow need, with the shared needs section. */
  renderNeeds?: (plans: GrowthPlan[], title: string) => ReactNode;
}

const potentialOf = (block: { potential: { hp: number; atk: number; heal: number } }) => [block.potential.hp, block.potential.atk, block.potential.heal];
const differs = (a: readonly number[], b: readonly number[]) => a.some((value, index) => value !== b[index]);

/** One candidate party against the player's current state: each student's current and required level, then the materials still needed. */
export function PartyGrowthDialog({ open, onClose, title, rows, students, renderNeeds }: Props) {
  const { t } = useTranslation('mypage');
  const { t: t_r } = useTranslation('resources');
  const { t: t_p } = useTranslation('planner');
  const [onlyGrowing, setOnlyGrowing] = useState(true);
  const needPlans = useMemo(() => rows.filter((row) => row.grow).map((row) => row.plan), [rows]);
  // Students that still have to grow come first; the others are listed (faded) only when asked for
  const listed = useMemo(() => [...rows].filter((row) => row.grow || !onlyGrowing).sort((a, b) => Number(b.grow) - Number(a.grow)), [rows, onlyGrowing]);
  const hasDone = rows.some((row) => !row.grow);
  return (
    <VideoDialog open={open} onClose={onClose} title={title}>
      <div className="space-y-4">
        {hasDone && needPlans.length > 0 && (
          <label className="flex w-fit items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={onlyGrowing}
              onChange={(event) => setOnlyGrowing(event.currentTarget.checked)}
              className="h-3.5 w-3.5 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
            />
            {t('raids.plan.onlyGrowing')}
          </label>
        )}
        {listed.length > 0 && (
          <div className="max-h-[50vh] overflow-auto rounded border border-neutral-200 dark:border-neutral-700">
            <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className={`${HEAD_CLS} left-0 z-40 border-l-0 text-left`}> </th>
                  <th className={HEAD_CLS}>{t_r('elephCard.current')}</th>
                  <th className={HEAD_CLS}>{t('raids.plan.partyGoal')}</th>
                </tr>
              </thead>
              <tbody>
                {listed.map(({ studentId, plan, unrecruited, recruitMissing, grow }) => {
                  const student = students[studentId];
                  const { current, target } = plan;
                  const character: Character = { id: studentId, level: 0, star: current.star, hasWeapon: current.uw > 0, weaponStar: current.uw, isAssist: false };
                  // Equipment and skills are optional on a party student: shown on both cells only when the party raises them
                  const skillsOf = (block: Pick<typeof current, 'ex' | 'normal' | 'passive' | 'sub'>) => [block.ex, block.normal, block.passive, block.sub];
                  const equipmentRaised = differs(target.equipment, current.equipment);
                  const gearRaised = (target.gear ?? 0) > (current.gear ?? 0);
                  const skillsRaised = differs(skillsOf(target), skillsOf(current));
                  // Level is shown the same way: only when the party raises it
                  const levelRaised = target.level !== current.level;
                  const uwLevelRaised = target.uw > 0 && target.uwLevel !== current.uwLevel;
                  const affectionRaised = target.affection > current.affection;
                  const engraveRaised = (target.engrave ?? 0) > (current.engrave ?? 0);
                  const potentialRaised = differs(potentialOf(target), potentialOf(current));
                  return (
                    <tr key={studentId}>
                      <th scope="row" className="sticky left-0 z-30 border-b border-neutral-100 bg-white px-2 py-1 text-left font-normal dark:border-neutral-800 dark:bg-neutral-900">
                        <span className="flex items-center gap-2">
                          <span className="w-9 shrink-0">
                            <StudentIcon character={character} student={student ? { BulletType: student.BulletType } : undefined} size="compact" />
                          </span>
                          <span className="max-w-32 truncate text-xs" title={student?.Name}>
                            {student?.Name}
                          </span>
                        </span>
                      </th>
                      <td className={CELL_CLS}>
                        {unrecruited ? (
                          // Only the star is set by the player for a recruit-planned student; the rest of the state does not exist yet
                          <span className="inline-flex flex-col items-center gap-0.5">
                            <GoalCell star={current.star} uw={current.uw} />
                            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">{recruitMissing ? t('raids.plan.recruitMissing') : t_p('growthCard.unrecruited')}</span>
                          </span>
                        ) : (
                          <GoalCell
                            star={current.star}
                            uw={current.uw}
                            level={levelRaised ? current.level : undefined}
                            uwLevel={uwLevelToShow(current.uw, uwLevelRaised ? current.uwLevel : undefined)}
                            affection={affectionRaised ? current.affection : undefined}
                            potential={potentialRaised ? current.potential : undefined}
                            engrave={engraveRaised ? (current.engrave ?? 0) : undefined}
                            equipment={equipmentRaised ? current.equipment : undefined}
                            gear={gearRaised ? (current.gear ?? 0) : undefined}
                            skills={skillsRaised ? { ex: current.ex, normal: current.normal, passive: current.passive, sub: current.sub } : undefined}
                          />
                        )}
                      </td>
                      <td className={CELL_CLS}>
                        <GoalCell
                          star={target.star}
                          uw={target.uw}
                          level={levelRaised ? target.level : undefined}
                          uwLevel={uwLevelToShow(target.uw, uwLevelRaised ? target.uwLevel : undefined)}
                          affection={affectionRaised ? target.affection : undefined}
                          potential={potentialRaised ? target.potential : undefined}
                          engrave={engraveRaised ? target.engrave : undefined}
                          equipment={equipmentRaised ? target.equipment : undefined}
                          gear={gearRaised ? target.gear : undefined}
                          skills={skillsRaised ? { ex: target.ex, normal: target.normal, passive: target.passive, sub: target.sub } : undefined}
                          dim={!grow}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {needPlans.length > 0 ? (
          renderNeeds?.(needPlans, `${t('raids.plan.totalNeeds')} (${needPlans.length})`)
        ) : (
          <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('raids.plan.growthDone')}</p>
        )}
      </div>
    </VideoDialog>
  );
}

/** Names of the students that still have to grow. */
export const growingNames = (rows: PartyGrowthRow[], students: StudentData): string[] => rows.filter((row) => row.grow).map((row) => students[String(row.studentId)]?.Name ?? String(row.studentId));

/** Up to this many students to grow are listed by name beside the count. */
const MAX_NAMED = 3;

/** How many of a party's students still have to grow; opens the comparison when some do. */
export function GrowthLine({ growth, onCompare }: { growth: { grow: number; total: number; recruit: number; names: string[] } | null; onCompare: () => void }) {
  const { t } = useTranslation('mypage');
  // Nothing to say when nobody has to grow or be recruited
  if (!growth || (growth.grow === 0 && growth.recruit === 0)) return null;
  // A block of its own: in the editors it follows an inline link
  return (
    <div className="text-xs">
      {growth.grow > 0 && (
        <button type="button" onClick={onCompare} className="text-blue-600 hover:underline dark:text-blue-400">
          {t('raids.plan.growthNeeded', { count: growth.grow, total: growth.total })}
        </button>
      )}
      {/* With only a few students to grow, naming them saves opening the comparison */}
      {growth.grow > 0 && growth.grow <= MAX_NAMED && <span className="ml-1 text-neutral-500 dark:text-neutral-400">{`(${growth.names.join(', ')})`}</span>}
      {/* Assists are borrowed and a planned recruit is already counted: only students with no plan at all still have to be recruited */}
      {growth.recruit > 0 && <span className="ml-2 font-medium text-amber-600 dark:text-amber-400">{t('raids.plan.recruitNeeded', { count: growth.recruit })}</span>}
    </div>
  );
}

/** The growth line of a party that is not stored yet (e.g. one about to be added), with its comparison. */
export function PartyGrowthLine({ plan, party, students, title, renderNeeds }: { plan: RaidPlan; party: RaidPlanParty; students: StudentData; title: string; renderNeeds?: Props['renderNeeds'] }) {
  const growthPlans = useGlobalStore((s) => s.growthPlans);
  const [open, setOpen] = useState(false);
  const hasStudentList = Object.keys(students).length > 0;
  const rows = useMemo(() => (hasStudentList ? buildPartyGrowth(plan, party, growthPlans, students) : []), [hasStudentList, plan, party, growthPlans, students]);
  if (rows.length === 0) return null;
  return (
    <>
      <GrowthLine
        growth={{ grow: rows.filter((row) => row.grow).length, total: rows.length, recruit: rows.filter((row) => row.recruitMissing).length, names: growingNames(rows, students) }}
        onCompare={() => setOpen(true)}
      />
      <PartyGrowthDialog open={open} onClose={() => setOpen(false)} title={title} rows={rows} students={students} renderNeeds={renderNeeds} />
    </>
  );
}
