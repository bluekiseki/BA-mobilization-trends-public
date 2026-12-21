import { useState, useRef, useEffect, useSyncExternalStore } from 'react';
import { getCharacterStarValue } from '../../utils/raid/report';
import { SheetIcon } from '~/components/common/SheetIcon';
import type { Character } from '../../types/raidReport';
import { StarRating } from './StarRating';
import React from 'react';
import { getCombatStyleFormId, getCombatStyleGroupRosterIds, getCombatStylePlanGroupId, isCombatStyleMerged } from '~/utils/combatStyle';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import type { GrowthPlan } from '~/types/growthPlan';
import { BULLET_COLORS } from '~/utils/gameColors';

const subscribeNoop = () => () => {};
// One Set per plans array, shared by every icon on the page
const plannedGroupCache = new WeakMap<GrowthPlan[], Set<number>>();

function getPlannedGroupIds(plans: GrowthPlan[]): Set<number> {
  let ids = plannedGroupCache.get(plans);
  if (!ids) {
    ids = new Set();
    for (const plan of plans) if (plan.studentId != null) ids.add(getCombatStylePlanGroupId(plan.studentId));
    plannedGroupCache.set(plans, ids);
  }
  return ids;
}

/** True when the student has no plan at all (a plan with a recruit goal means a future recruit, so it is not dimmed) and the dim preference is on. */
export function useIsUnrecruited(studentId: number | undefined): boolean {
  // The persisted stores hydrate synchronously on the client, so wait for hydration to match the server markup
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const enabled = useAppPreferencesStore((s) => s.dimUnrecruitedStudents);
  const plans = useGlobalStore((s) => s.growthPlans);
  // With no plans at all (logged out or a fresh profile) every student would be dimmed, which says nothing
  if (!hydrated || !enabled || studentId == null || plans.length === 0) return false;
  return !getPlannedGroupIds(plans).has(getCombatStylePlanGroupId(studentId));
}

export const StudentIcon: React.FC<{
  character?: Character;
  student?: { Name?: string; BulletType: string };
  grayscale?: boolean;
  teamMemberCount?: 6 | 10;
  size?: 'default' | 'responsive' | 'compact';
  combinedPortrait?: boolean;
  fallback?: React.ReactNode;
}> = React.memo(({ character, student, grayscale = false, teamMemberCount = 6, size = 'default', combinedPortrait = false, fallback }) => {
  const portraitIds = character && combinedPortrait && isCombatStyleMerged(character.id) ? getCombatStyleGroupRosterIds(character.id) : [];
  const isBackHalfMulligan = typeof character?.mulliganIndex === 'number' && character.mulliganIndex >= (teamMemberCount === 10 ? 5 : 3);
  const isFrontHalfMulligan = character?.isMulligan || (typeof character?.mulliganIndex === 'number' && character.mulliganIndex >= 0 && character.mulliganIndex < (teamMemberCount === 10 ? 5 : 3));
  const outerSizeClassName = {
    default: 'basis-14 min-w-10',
    responsive: 'basis-12 min-w-12 sm:basis-14 sm:min-w-10 xl:basis-16 xl:min-w-16',
    compact: 'min-w-0',
  }[size];
  const innerSizeClassName = {
    default: 'max-w-14 max-h-14',
    responsive: 'max-w-12 max-h-12 sm:max-w-14 sm:max-h-14 xl:max-w-16 xl:max-h-16',
    compact: 'max-w-9 max-h-9',
  }[size];
  const hasTooltip = Boolean(student?.Name);
  const unowned = useIsUnrecruited(character?.id);

  const [showTooltip, setShowTooltip] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasTooltip) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setShowTooltip(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [hasTooltip]);

  return (
    <div
      ref={ref}
      className={`relative w-full flex flex-col items-center grow-0 shrink rounded-sm ${outerSizeClassName}`}
      // onClick={() => setShowTooltip(!showTooltip)}
      onMouseEnter={hasTooltip ? () => setShowTooltip(true) : undefined}
      onFocus={hasTooltip ? () => setShowTooltip(true) : undefined}
      onMouseLeave={hasTooltip ? () => setShowTooltip(false) : undefined}
      onBlur={hasTooltip ? () => setShowTooltip(false) : undefined}
    >
      <div
        className={`relative w-full aspect-square rounded-sm ${innerSizeClassName} ${
          isBackHalfMulligan
            ? 'ring-2 dark:ring-1 ring-blue-400 dark:ring-[#71fdff]'
            : isFrontHalfMulligan
              ? 'ring-2 dark:ring-1 ring-yellow-500 dark:ring-yellow-200'
              : 'border-0 border-neutral-400 dark:border-neutral-500'
        } z-5 overflow-hidden ${grayscale ? 'grayscale opacity-50' : ''}`}
        style={{}}
      >
        {portraitIds.length === 2 ? (
          <>
            <SheetIcon
              sheet="student"
              id={portraitIds[0]}
              alt={student?.Name ?? ''}
              className="absolute top-0 left-0 h-[72%] w-[72%] bg-neutral-50 [clip-path:polygon(0_0,100%_0,100%_39%,39%_100%,0_100%)] dark:bg-neutral-700"
            />
            <SheetIcon
              sheet="student"
              id={portraitIds[1]}
              alt=""
              className="absolute right-0 bottom-0 h-[72%] w-[72%] bg-neutral-50 [clip-path:polygon(61%_0,100%_0,100%_100%,0_100%,0_61%)] dark:bg-neutral-700"
            />
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <line x1="100" y1="0" x2="0" y2="100" stroke="white" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            </svg>
          </>
        ) : (
          <SheetIcon
            sheet="student"
            id={character ? getCombatStyleFormId(character.id, character.CombatStyleIndex) : 0}
            alt={student?.Name ?? ''}
            className="w-full h-full mb-0.5 rounded-sm bg-neutral-50 dark:bg-neutral-700"
            fallback={fallback ?? <span className="block w-full h-full mb-0.5 rounded-sm bg-neutral-50 dark:bg-neutral-700" />}
          />
        )}
        <div
          className="h-1 w-full absolute bottom-0 "
          style={{
            backgroundColor: student ? BULLET_COLORS[student.BulletType] : undefined,
          }}
        ></div>
        {character && character.star > 0 && (
          <div className="absolute bottom-0 left-0">
            <StarRating n={getCharacterStarValue(character)} size={size === 'compact' ? 14 : undefined} />
          </div>
        )}
        {character && character.level > 0 && (
          <div
            className="absolute top-0 left-0.5 text-xs font-medium text-white italic"
            style={{
              textShadow: `
                        +0.7px 0 #444,
                        -0.7px 0 #444,
                        +0 +0.7px #444,
                        +0 -0.7px #444,
                        +0.5px +0.5px #444,
                        -0.5px -0.5px #444,
                        +0.5px -0.5px #444,
                        -0.5px +0.5px #444,
                        0 0 1px #000
                        `,
            }}
          >
            Lv.{character.level}
          </div>
        )}
        {/* Like the in-game roster, a student the player lacks gets a darker portrait, level, stars and type bar; the frame and the hand-order badge stay bright */}
        {unowned && <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/50" />}
        {character && typeof character.CombatStyleIndex == 'number' && (
          <div className="absolute -bottom-0.5 right-0 flex items-center">
            <div className="h-3.5 w-2.5 bg-white text-black text-[0.6em] flex justify-center items-center font-bold italic">{character.CombatStyleIndex + 1}</div>
            <div className="text-yellow-600 flex justify-center items-center">⤸</div>
          </div>
        )}
      </div>

      {character && typeof character.mulliganIndex === 'number' && (
        <div
          className="absolute z-5 font-bold"
          style={{
            top: '-2px',
            right: '-2px',
            fontSize: '10px',
            lineHeight: 1,
            padding: '2px 2.5px',
            borderRadius: '2px',
            color: isBackHalfMulligan ? '#153f5b' : '#80522d',
            backgroundColor: isBackHalfMulligan ? '#5cc8fa' : '#fff26a',
            border: `1px solid ${isBackHalfMulligan ? '#377dcf' : '#ec9c4e'}`,
            boxShadow: '0 1px 2px rgba(0,0,0,0.35)',
          }}
        >
          {character.mulliganIndex + 1}
        </div>
      )}
      {showTooltip && student?.Name && (
        <div className="absolute bottom-full left-1/2 z-100 mb-2 w-max -translate-x-1/2 rounded bg-neutral-800 px-2 py-1 text-xs text-white dark:bg-black">
          {student.Name}
          <div className="absolute top-full left-1/2 -translate-x-1/2 border-x-4 border-x-transparent border-t-4 border-t-neutral-800 dark:border-t-black"></div>
        </div>
      )}
    </div>
  );
});
