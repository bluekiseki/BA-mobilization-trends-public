// app/components/planner/StudentGrowth/SkillDisplay.tsx

import { useTranslation } from 'react-i18next';
import type { Skill, Student } from '~/types/plannerData';
import { useIconSheet } from '~/components/common/SheetIcon';
import { iconSheetStyle, type IconSheet } from '~/utils/iconSheet';
import { EX_MAX_LEVEL, exSkillAtLevel } from '~/utils/student/engrave';
import { replaceSkillDescTags } from '~/utils/skillDescTags';

// --- Helper: Format Skill Descriptions (Buffs/Debuffs) ---
// `t` looks up stat names by key ("stat:..."), with the raw parameter as the fallback.
export const formatSkillBuffDesc = (str: string, t: (key: string, options: { defaultValue: string }) => string, buffSheet?: IconSheet | null) => {
  return replaceSkillDescTags(str, (statKey, param) => {
    const label = `<strong class="underline">${t(statKey, { defaultValue: param })}</strong>`;
    const icon = buffSheet ? buffIconHtml(buffSheet, statKey.slice('stat:'.length)) : '';
    // Keep the icon and its label on one line.
    return icon ? `<span class="whitespace-nowrap">${icon}${label}</span>` : label;
  }).replace(/\\n/g, '<br/>');
};

// Descriptions are HTML strings, so the sprite icon is emitted as an inline-styled span (same math as SheetIcon).
const buffIconHtml = (sheet: IconSheet, id: string): string => {
  const style = iconSheetStyle(sheet, id);
  if (!style) return '';
  const css = `background-image:${String(style.backgroundImage)};background-size:${String(style.backgroundSize)};background-position:${String(style.backgroundPosition)};background-repeat:no-repeat`;
  return `<span role="img" aria-hidden="true" class="mr-0.5 inline-block aspect-47/54 h-[1.2em] align-text-bottom" style="${css}"></span>`;
};

interface SkillDisplayProps {
  studentInfo: Student;
  /** Needed for the EX level past the normal cap, whose text differs. */
  studentId?: number | null;
  skillKey: 'Ex' | 'Public' | 'Passive' | 'ExtraPassive';
  skillLabel: string;
  currentLevel: number;
  targetLevel: number;
  currentUW: number;
  targetUW: number;
  skillData: Skill | undefined;
  currentRank: number; // Affection Rank
  targetRank: number; // Affection Rank
  currentGear?: number;
  targetGear?: number;
  /** Shows skillData as given, without the weapon and bond gear upgrades (used for summon skills). */
  fixed?: boolean;
}

export const SkillDisplay = ({
  studentInfo,
  studentId = null,
  skillKey,
  skillLabel,
  currentLevel,
  targetLevel,
  currentUW,
  targetUW,
  skillData,
  currentRank,
  targetRank,
  currentGear = 0,
  targetGear = 0,
  fixed = false,
}: SkillDisplayProps) => {
  const { t, i18n } = useTranslation(['planner', 'stat']);
  const buffSheet = useIconSheet('buff');

  // --- Logic: Determine Effective Skill Data (Weapon/Gear upgrades) ---
  let currentSkillData: Skill | undefined = skillData;
  let targetSkillData: Skill | undefined = skillData;
  let isDescriptionChanged = false;

  // 1. Unique Weapon Passive Upgrade (2-Star UW)
  if (!fixed && skillKey === 'Passive') {
    const hasWeaponPassive = !!studentInfo.Skills.WeaponPassive;
    if (hasWeaponPassive) {
      if (currentUW >= 2) currentSkillData = studentInfo.Skills.WeaponPassive;
      if (targetUW >= 2) targetSkillData = studentInfo.Skills.WeaponPassive;

      // Check if upgrading crosses the UW2 threshold
      if (currentUW >= 2 !== targetUW >= 2) {
        isDescriptionChanged = true;
      }
    }
  }

  // 2. Bond Gear Normal Skill Upgrade (Bond rank >= 20 AND T2 gear equipped)
  if (!fixed && skillKey === 'Public') {
    const hasGearPublic = !!studentInfo.Skills.GearPublic;
    if (hasGearPublic) {
      const currentMeetsGear = currentRank >= 20 && currentGear >= 2;
      const targetMeetsGear = targetRank >= 20 && targetGear >= 2;

      if (currentMeetsGear) currentSkillData = studentInfo.Skills.GearPublic;
      if (targetMeetsGear) targetSkillData = studentInfo.Skills.GearPublic;

      if (currentMeetsGear !== targetMeetsGear) {
        isDescriptionChanged = true;
      }
    }
  }

  if (!currentSkillData || !targetSkillData) return null;

  // 3. EX skill past the normal cap: the text itself changes
  if (!fixed && skillKey === 'Ex' && studentId !== null) {
    currentSkillData = exSkillAtLevel(studentId, currentSkillData, currentLevel, i18n.language);
    targetSkillData = exSkillAtLevel(studentId, targetSkillData, targetLevel, i18n.language);
    if (currentLevel > EX_MAX_LEVEL !== targetLevel > EX_MAX_LEVEL) isDescriptionChanged = true;
  }

  // --- Logic: Text Interpolation ---
  const formatSkillDesc = (data: Skill, level: number) => {
    if (!data.Desc || !data.Parameters) return '';
    const rawDesc = data.Desc.replace(/<\?(\d+)>/g, (match, paramIndexStr: string) => {
      const paramIndex = parseInt(paramIndexStr, 10) - 1;
      const levelIndex = level - 1;
      const val = data.Parameters?.[paramIndex]?.[levelIndex];

      return val !== undefined ? `<strong class="text-blue-600 dark:text-blue-400">${val}</strong>` : match;
    });
    return formatSkillBuffDesc(rawDesc, t, buffSheet);
  };

  // `before` is the skill the current side uses; an upgraded skill keeps the meaning of the parameters it shares with
  // the base one and only appends new ones, so a parameter missing on the current side is shown as the target value alone
  const formatSkillDiffDesc = (data: Skill, levels: [number, number], before: Skill = data) => {
    if (!data.Desc || !data.Parameters) return '';

    const rawDesc = data.Desc.replace(/<\?(\d+)>/g, (match, paramIndexStr: string) => {
      const paramIndex = parseInt(paramIndexStr, 10) - 1;
      const [curLvl, tarLvl] = levels;
      const curVal = before.Parameters?.[paramIndex]?.[curLvl - 1];
      const tarVal = data.Parameters?.[paramIndex]?.[tarLvl - 1];

      if (tarVal === undefined) return match;
      if (curVal === undefined) return `<strong class="font-bold text-blue-600 dark:text-blue-400">${tarVal}</strong>`;

      if (curVal === tarVal) {
        return `<strong class="text-neutral-700 dark:text-neutral-300 font-normal">${curVal}</strong>`;
      }

      return (
        `<strong class="font-bold whitespace-nowrap">` +
        `<span class="text-neutral-500 dark:text-neutral-400">${curVal}</span>` +
        `<span class="text-neutral-400 dark:text-neutral-500 mx-0.5">→</span>` +
        `<span class="text-blue-600 dark:text-blue-400">${tarVal}</span>` +
        `</strong>`
      );
    });
    return formatSkillBuffDesc(rawDesc, t, buffSheet);
  };

  const currentDesc = formatSkillDesc(currentSkillData, currentLevel);
  const targetDesc = formatSkillDiffDesc(targetSkillData, [currentLevel, targetLevel], currentSkillData);
  const changeDesc = formatSkillDiffDesc(targetSkillData, [currentLevel, targetLevel]);

  const currentCost = skillKey === 'Ex' ? currentSkillData.Cost?.[currentLevel - 1] : null;
  const targetCost = skillKey === 'Ex' ? targetSkillData.Cost?.[targetLevel - 1] : null;

  return (
    <div className="text-xs flex flex-col h-full">
      {/* Header */}
      <div className="flex justify-between items-baseline mb-2">
        <div className="flex items-center gap-2">
          <span className="bg-neutral-600 dark:bg-neutral-700 text-white text-[10px] font-bold px-1.5 py-0.5 rounded uppercase">{skillLabel}</span>
          <span className="font-bold text-neutral-900 dark:text-neutral-200 truncate pr-2">{targetSkillData.Name}</span>
        </div>

        {/* Cost (Ex Only) */}
        {skillKey === 'Ex' && currentCost !== undefined && targetCost !== undefined && (
          <div className="text-xs shrink-0 bg-yellow-50 dark:bg-yellow-900/20 px-1.5 py-0.5 rounded border border-yellow-100 dark:border-yellow-800/50">
            <span className="font-bold text-neutral-500 dark:text-neutral-400">Cost: </span>
            <span className="font-bold text-neutral-700 dark:text-neutral-300">{currentCost}</span>
            {targetCost !== currentCost && (
              <>
                <span className="text-neutral-400 mx-1">→</span>
                <span className="font-bold text-blue-600 dark:text-blue-400">{targetCost}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Description Body */}
      <div className="font-light text-neutral-600 dark:text-neutral-300 space-y-2 grow bg-neutral-50 dark:bg-neutral-700/30 p-2 rounded leading-relaxed">
        {currentLevel === targetLevel && !isDescriptionChanged ? (
          <div dangerouslySetInnerHTML={{ __html: currentDesc }} />
        ) : (
          <>
            {isDescriptionChanged ? (
              <div className="flex flex-col gap-1">
                <div className="opacity-70" dangerouslySetInnerHTML={{ __html: currentDesc }} />
                <div className="text-center text-blue-500 text-[10px] font-bold">▼ UPGRADE ▼</div>
                <div
                  className="p-1.5 bg-blue-50/50 dark:bg-blue-900/20 rounded border border-blue-100 dark:border-blue-800/30 text-neutral-800 dark:text-neutral-200"
                  dangerouslySetInnerHTML={{ __html: targetDesc }}
                />
              </div>
            ) : (
              <div dangerouslySetInnerHTML={{ __html: changeDesc }} />
            )}
          </>
        )}
      </div>
    </div>
  );
};
