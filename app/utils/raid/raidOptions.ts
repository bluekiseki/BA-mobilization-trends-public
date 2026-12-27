import type { RaidOption } from '~/components/raidPlan/RaidHistoryTable';
import type { RaidHistoryServer } from '~/types/raidHistory';
import type { Locale } from '~/utils/i18n/config';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { bossArmors } from '~/components/raid/raidArmor';
import { getArmorDisplayName, getItemTitle, type I18nInput } from '~/utils/scheduleDisplay';

function buildRaidLabel(item: ScheduleItemV2, id: string, locale: Locale, i18n: I18nInput): string {
  const rawTitle = getItemTitle(item, locale, i18n);
  const armorLabel = getArmorDisplayName(item.details?.armorType, locale) ?? item.details?.armorType;
  // JFD's translated title already embeds "#{season}" (e.g. "#55 Shooting Test"), so use a short
  // "J{season}" display id instead of repeating the season twice. The real `id`/raidId ("JFD{season}")
  // used for storage/matching is untouched — only this display string is affected.
  const isJfd = item.type === 'jointFiringDrill' && item.season != null;
  const displayId = isJfd ? `J${item.season}` : id;
  const title = isJfd ? rawTitle.replace(`#${item.season} `, '') : rawTitle;

  if ((item.type === 'multifloor' || item.type === 'jointFiringDrill') && armorLabel) {
    return `${displayId} ${title} (${armorLabel})`;
  }

  if (item.type === 'eraid' && item.details?.bosses?.length) {
    const armorLabels = item.details.bosses
      .map((boss) => getArmorDisplayName(boss.armorType, locale) ?? boss.armorType)
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .join(' / ');

    if (armorLabels) {
      return `${displayId} ${title} (${armorLabels})`;
    }
  }

  return `${displayId} ${title}`;
}

function totalAssaultArmors(item: ScheduleItemV2): string[] {
  const past = bossArmors(item.bossKey);
  if (past.length > 0) return past;
  return item.details?.armorType ? [item.details.armorType] : [];
}

function toRaidOption(server: RaidHistoryServer, item: ScheduleItemV2, locale: Locale, i18n: I18nInput): RaidOption | null {
  if (item.type !== 'raid' && item.type !== 'eraid' && item.type !== 'jointFiringDrill' && item.type !== 'multifloor') return null;
  const [, season] = item.id.split('-');
  const type = item.type === 'jointFiringDrill' ? 'jfd' : item.type;
  const id = `${item.type === 'eraid' ? 'E' : item.type === 'jointFiringDrill' ? 'JFD' : item.type === 'multifloor' ? 'F' : 'R'}${season}`;
  const boss = getItemTitle(item, locale, i18n);
  return {
    id,
    type,
    server,
    startDate: item.startTime.slice(0, 10),
    endDate: item.endTime.slice(0, 10),
    startTime: item.startTime,
    endTime: item.endTime,
    boss,
    label: buildRaidLabel(item, id, locale, i18n),
    prediction: item.details?.prediction === true,
    bossKey: item.bossKey,
    armors: item.type === 'raid' ? totalAssaultArmors(item) : item.details?.armorType && (item.type === 'jointFiringDrill' || item.type === 'multifloor') ? [item.details.armorType] : undefined,
    armorTypes:
      item.type === 'eraid'
        ? item.details?.bosses
            ?.map((bossInfo) => {
              const label = getArmorDisplayName(bossInfo.armorType, locale) ?? bossInfo.armorType;
              return label ? { value: bossInfo.armorType ?? label, label } : null;
            })
            .filter((value): value is { value: string; label: string } => value !== null)
        : undefined,
  };
}

export function buildRaidOptions(server: RaidHistoryServer, items: ScheduleItemV2[], locale: Locale, i18n: I18nInput) {
  const seen = new Set<string>();
  const options: RaidOption[] = [];
  for (const item of items) {
    const option = toRaidOption(server, item, locale, i18n);
    if (!option || seen.has(option.id)) continue;
    seen.add(option.id);
    options.push(option);
  }
  return options.sort((a, b) => b.startDate.localeCompare(a.startDate));
}

/** A raid to plan for. Grand assault seasons are split per armor type, because the parties of one armor type are independent. */
export interface RaidPlanChoice {
  /** Same server and raid id as the schedule option, plus the armor type when split. */
  key: string;
  option: RaidOption;
  armorType?: string;
  label: string;
}

export const raidPlanChoiceKey = (raidId: string, armorType: string | undefined) => (armorType ? `${raidId}:${armorType}` : raidId);

export function splitRaidOptionsByArmor(options: readonly RaidOption[]): RaidPlanChoice[] {
  return options.flatMap((option): RaidPlanChoice[] => {
    if (option.type !== 'eraid' || !option.armorTypes?.length) return [{ key: option.id, option, label: option.label }];
    return option.armorTypes.map((armor) => ({
      key: raidPlanChoiceKey(option.id, armor.value),
      option: { ...option, armorTypes: [armor] },
      armorType: armor.value,
      label: `${option.id} ${option.boss} (${armor.label})`,
    }));
  });
}

/** Armor types of a raid for filtering and coloring: every boss of a grand assault, the single armor of the others. */
export function getRaidArmors(option: RaidOption): string[] {
  return option.armorTypes?.map((armor) => armor.value) ?? option.armors ?? [];
}
