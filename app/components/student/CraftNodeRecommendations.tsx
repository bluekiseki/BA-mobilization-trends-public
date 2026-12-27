// "Recommended Crafting Nodes" — ranks the gift-producing Cafe crafting nodes by the
// expected favor EXP one craft yields, grouped by tier. The EXP can be counted for the selected
// student alone, together with their other outfits, or for every student with a bond goal.
// Rendered inside AffectionTab. Gift names/descriptions are omitted on purpose: the ItemIcon
// hover tooltip already shows them.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { RiInformationLine } from 'react-icons/ri';
import { HiChevronRight } from 'react-icons/hi2';
import { useGrowthSectionsStore } from '~/store/planner/useGrowthSectionsStore';

import type { EventData, IconData, StudentData } from '~/types/plannerData';
import type { CraftingGiftCountRange, CraftingGiftNode } from '~/types/crafting';
import type { Locale } from '~/utils/i18n/config';
import { gameDataFor } from '~/utils/i18n/config';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { getCombatStylePlanGroupId } from '~/utils/combatStyle';
import { getGiftAffectionList } from '~/utils/student/giftAffectionList';
import type { GiftRule } from '~/utils/student/affectionCalc';
import { affectionDeficit } from '~/utils/student/jointAffection';
import { parseStatStudent } from '~/utils/student/planStats';
import { SegmentedToggle } from '../ui/SegmentedToggle';
import { SheetIcon } from '../common/SheetIcon';
import { ItemIcon } from '../item/Icon';
import { getPreferenceIcon, type GiftEntry } from './GiftStudentSheet';
import { useCraftNodeTiers, type GiftInfo } from './useCraftNodeTiers';

/** Whose bond EXP a craft is valued for */
type NodeScope = 'self' | 'outfits' | 'goals';

interface Props {
  giftAffectionList: GiftEntry[];
  /** The selected student; with `allStudents` it enables the choice of whose EXP is counted */
  studentId: number | null;
  allStudents?: StudentData;
  eventData: EventData;
  iconData: IconData;
  locale: Locale;
  /** Mirrors AffectionTab's "Convert to Favorite Gifts" toggle. */
  simulateCrafting: boolean;
  /** Mirrors AffectionTab's gift rule: only the gifts it allows count as EXP */
  giftRule: GiftRule;
  maxPointsById: Record<string, number>;
  /** The settings above in words, shown beside the scope choice */
  settingsLabel: string;
  /** Inside the growth editor: a closed disclosure with the top nodes of each tier; the favor calculator shows it all */
  compact?: boolean;
}

// How many nodes of a tier the compact view lists before "show all"
const COMPACT_ROWS = 3;

// Rarity values of gift items: 2 = normal (SR), 3 = premium (SSR).
const NORMAL_GIFT_RARITY = 2;
const PREMIUM_GIFT_RARITY = 3;

interface GiftIconsProps {
  gifts: CraftingGiftNode['gifts'];
  giftInfoById: Map<number, GiftInfo>;
  eventData: EventData;
  iconData: IconData;
  size: number;
  className: string;
}

// Gift icons with the selected student's preference badge, most preferred first.
const GiftIcons = ({ gifts, giftInfoById, eventData, iconData, size, className }: GiftIconsProps) => {
  const { t } = useTranslation('planner');
  const sorted = [...gifts].sort((a, b) => {
    const ia = giftInfoById.get(a.itemId);
    const ib = giftInfoById.get(b.itemId);
    return (ib?.ap ?? 0) - (ia?.ap ?? 0) || (ib?.rarity ?? 0) - (ia?.rarity ?? 0) || a.itemId - b.itemId;
  });
  return (
    <div className={className}>
      {sorted.map((g) => {
        const info = giftInfoById.get(g.itemId);
        return (
          <div key={g.itemId} className="relative">
            <ItemIcon
              type="Item"
              itemId={String(g.itemId)}
              amount={g.amount ? (g.amount.min === g.amount.max ? g.amount.min : t('affectionTab.craftNodes.amountRangeText', { min: g.amount.min, max: g.amount.max })) : ''}
              size={size}
              eventData={eventData}
              iconData={iconData}
            />
            {info && <img src={getPreferenceIcon(info.preferenceLevel, info.rarity)} alt="" className="pointer-events-none absolute -top-1 -right-1 w-4 h-4 object-contain" />}
          </div>
        );
      })}
    </div>
  );
};

export const CraftNodeRecommendations = ({
  giftAffectionList,
  studentId,
  allStudents,
  eventData,
  iconData,
  locale,
  simulateCrafting,
  giftRule,
  maxPointsById,
  settingsLabel,
  compact = false,
}: Props) => {
  const { t } = useTranslation('planner');
  // The compact view stays open or closed across students, like the other parts of the growth editor
  const compactOpen = useGrowthSectionsStore((state) => !!state.open.craftNodes);
  const toggleSection = useGrowthSectionsStore((state) => state.toggle);
  const [fullTiers, setFullTiers] = useState<ReadonlySet<number>>(new Set());
  const [closedTiers, setClosedTiers] = useState<ReadonlySet<number>>(new Set());
  const toggleTier = (tier: number) =>
    setClosedTiers((closed) => {
      const next = new Set(closed);
      if (!next.delete(tier)) next.add(tier);
      return next;
    });
  const shortLocale = gameDataFor(locale).textKey;

  const growthPlans = useGlobalStore((state) => state.growthPlans);
  const [chosenScope, setChosenScope] = useState<NodeScope>('self');

  // The other outfits of the selected character
  const outfitIds = useMemo(() => {
    if (studentId === null || !allStudents) return [];
    const self = parseStatStudent(allStudents[String(getCombatStylePlanGroupId(studentId))]);
    return (self?.FavorAlts ?? []).filter((id) => allStudents[String(id)]);
  }, [studentId, allStudents]);

  // Students whose plan still needs bond EXP to reach its target rank
  const goalIds = useMemo(() => {
    if (!allStudents) return [];
    const ids = growthPlans.flatMap((p) => (p.studentId !== null && allStudents[String(p.studentId)] && affectionDeficit(p) > 0 ? [getCombatStylePlanGroupId(p.studentId)] : []));
    return [...new Set(ids)];
  }, [growthPlans, allStudents]);

  // A choice that the selected student or the plans no longer allow falls back to the student alone
  const scope: NodeScope = (chosenScope === 'outfits' && outfitIds.length === 0) || (chosenScope === 'goals' && goalIds.length === 0) ? 'self' : chosenScope;

  // Who else the chosen scope counts besides the selected student
  const otherIds = useMemo(() => {
    if (scope === 'self' || studentId === null) return [];
    const selfId = getCombatStylePlanGroupId(studentId);
    return (scope === 'outfits' ? outfitIds : goalIds).filter((id) => id !== selfId);
  }, [scope, studentId, outfitIds, goalIds]);

  // The goal scope's size includes the selected student, with or without a goal of their own
  const goalCount = studentId === null ? goalIds.length : new Set([getCombatStylePlanGroupId(studentId), ...goalIds]).size;

  // The gift lists of everyone the crafted gifts can go to
  const giftLists = useMemo<GiftEntry[][]>(
    () => [giftAffectionList, ...otherIds.map((id) => (allStudents ? getGiftAffectionList(allStudents[String(id)], eventData) : []))],
    [giftAffectionList, otherIds, allStudents, eventData],
  );

  const { data, byTier, giftInfoById } = useCraftNodeTiers(giftLists, simulateCrafting, giftRule, maxPointsById);

  if (!data) return null;

  // Node spawn chance as a readable percentage (e.g. 0.024 -> "2.4%", 0.94 -> "94%").
  const pct = (c: number) => `${(c * 100).toFixed(c < 0.1 ? 1 : 0)}%`;

  // Describes a random pool by gift rarity and how many items one craft yields,
  // e.g. "35 normal gifts, 1-2 pcs" or "35 normal + 13 premium, 1 pc".
  const poolLabel = (gifts: CraftingGiftNode['gifts'], count: CraftingGiftCountRange | null) => {
    let normal = 0;
    let premium = 0;
    for (const g of gifts) {
      const rarity = giftInfoById.get(g.itemId)?.rarity;
      if (rarity === PREMIUM_GIFT_RARITY) premium++;
      else if (rarity === NORMAL_GIFT_RARITY) normal++;
    }
    // Without a yield range the label ends after the gift count, so it never carries a dangling separator.
    const amount = !count ? '' : count.min === count.max ? t('affectionTab.craftNodes.amountSingle', { min: count.min }) : t('affectionTab.craftNodes.amountRange', { min: count.min, max: count.max });
    const suffix = amount ? 'WithAmount' : '';
    if (normal > 0 && premium > 0) return t(`affectionTab.craftNodes.randomPoolMixed${suffix}`, { normal, premium, amount });
    if (premium > 0) return t(`affectionTab.craftNodes.randomPoolPremium${suffix}`, { count: premium, amount });
    return t(`affectionTab.craftNodes.randomPoolNormal${suffix}`, { count: normal, amount });
  };

  const help = scope === 'self' ? t('affectionTab.craftNodes.help') : `${t('affectionTab.craftNodes.help')} ${t('affectionTab.craftNodes.sharedHelp')}`;
  const scopeToggle = allStudents && studentId !== null && (
    <SegmentedToggle
      value={scope}
      onChange={setChosenScope}
      size="xs"
      options={[
        { value: 'self', label: t('affectionTab.craftNodes.scopeSelf') },
        { value: 'outfits', label: `${t('affectionTab.craftNodes.scopeOutfits')}${outfitIds.length > 0 ? ` (${outfitIds.length + 1})` : ''}`, disabled: outfitIds.length === 0 },
        { value: 'goals', label: `${t('affectionTab.craftNodes.scopeGoals')}${goalIds.length > 0 ? ` (${goalCount})` : ''}`, disabled: goalIds.length === 0 },
      ]}
    />
  );

  const scopeBar = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {scopeToggle}
      <span className="text-xs text-neutral-500 dark:text-neutral-400">{settingsLabel}</span>
    </div>
  );

  // Everyone counted, the selected student first; hover or tap a portrait for the name
  const scopeStudents = studentId !== null && (
    <ul className="mt-2 flex flex-wrap gap-1">
      {[studentId, ...otherIds].map((id) => {
        const name = allStudents?.[String(id)]?.Name ?? String(id);
        return (
          <li key={id}>
            <Tooltip placement="top" trigger={['hover', 'click']} overlay={<span className="text-xs">{name}</span>}>
              <button type="button" aria-label={name} className="block h-8 w-8">
                <SheetIcon sheet="student" id={id} alt="" className="h-8 w-8 rounded-full" />
              </button>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className={`mt-4 border-t border-neutral-200 dark:border-neutral-700 ${compact ? 'pt-3' : 'pt-6'}`}>
      {compact ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-expanded={compactOpen}
            onClick={() => toggleSection('craftNodes')}
            className="-ml-1 flex min-h-7 items-center gap-1 rounded px-1 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <HiChevronRight className={`h-3.5 w-3.5 text-neutral-400 transition-transform ${compactOpen ? 'rotate-90' : ''}`} aria-hidden />
            {t('affectionTab.craftNodes.title')}
          </button>
          <Tooltip placement="top" trigger={['hover', 'click']} overlay={<span className="block max-w-64 text-xs leading-relaxed">{help}</span>}>
            <button type="button" aria-label={help} className="flex h-7 w-7 items-center justify-center text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
              <RiInformationLine size={14} aria-hidden />
            </button>
          </Tooltip>
        </div>
      ) : (
        <>
          <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-100">{t('affectionTab.craftNodes.title')}</h3>
          <p className="mt-0.5 mb-2 text-xs text-neutral-400">{help}</p>
          <div className="mb-4">
            {scopeBar}
            {scopeToggle && scopeStudents}
          </div>
        </>
      )}

      {compact && compactOpen && (
        <div className="mt-2">
          {scopeBar}
          {scopeToggle && scopeStudents}
        </div>
      )}

      {compact && !compactOpen ? null : byTier.length === 0 ? (
        <p className="text-sm text-neutral-400 py-4 text-center">{t('affectionTab.craftNodes.empty')}</p>
      ) : (
        <div className={`flex flex-col ${compact ? 'mt-2 gap-5' : 'gap-8'}`}>
          {byTier.map(([tier, { rows: allRows, bestExpected, cumulativeExpected }]) => {
            const rows = compact && !fullTiers.has(tier) ? allRows.slice(0, COMPACT_ROWS) : allRows;
            return (
              <section key={tier}>
                <h4 className="border-b-2 border-neutral-300 dark:border-neutral-600">
                  <button type="button" aria-expanded={!closedTiers.has(tier)} onClick={() => toggleTier(tier)} className="flex min-h-7 w-full items-baseline gap-2 pb-1.5 text-left">
                    <HiChevronRight className={`h-3.5 w-3.5 shrink-0 self-center text-neutral-400 transition-transform ${closedTiers.has(tier) ? '' : 'rotate-90'}`} aria-hidden />
                    <span className={`${compact ? 'text-sm' : 'text-base'} font-bold text-neutral-800 dark:text-neutral-100`}>{t('affectionTab.craftNodes.tierHeading', { tier })}</span>
                    <span className="ml-auto text-xs font-normal text-neutral-400 whitespace-nowrap">
                      {t('affectionTab.craftNodes.tierBest')} <span className="text-sm font-bold tabular-nums text-neutral-700 dark:text-neutral-200">+{bestExpected.toFixed(1)}</span>
                      {tier > 1 && (
                        <>
                          {' · '}
                          {t('affectionTab.craftNodes.cumulative')} <span className="text-sm font-bold tabular-nums text-neutral-700 dark:text-neutral-200">+{cumulativeExpected.toFixed(1)}</span>
                        </>
                      )}
                    </span>
                  </button>
                </h4>
                <table hidden={closedTiers.has(tier)} className="w-full table-fixed text-sm">
                  <colgroup>
                    <col className="w-18 sm:w-24" />
                    <col className="w-14 sm:w-16" />
                    <col />
                    <col className="w-14 sm:w-24" />
                  </colgroup>
                  <thead>
                    <tr className="text-[11px] text-neutral-400 text-left">
                      <th className="font-medium pt-1.5 pb-1 pr-2 truncate" title={t('affectionTab.craftNodes.colNode')}>
                        {t('affectionTab.craftNodes.colNode')}
                      </th>
                      <th className="font-medium pt-1.5 pb-1 pr-2 whitespace-nowrap">
                        <span className="inline-flex items-center gap-0.5">
                          {t('affectionTab.craftNodes.colSpawn')}
                          <Tooltip placement="top" trigger={['hover', 'click']} overlay={<span className="text-xs leading-relaxed">{t('affectionTab.craftNodes.spawnHelp')}</span>}>
                            <span className="text-neutral-400 cursor-help">
                              <RiInformationLine size={13} />
                            </span>
                          </Tooltip>
                        </span>
                      </th>
                      <th className="font-medium pt-1.5 pb-1 pr-2 truncate" title={t('affectionTab.craftNodes.colGifts')}>
                        {t('affectionTab.craftNodes.colGifts')}
                      </th>
                      <th className="font-medium pt-1.5 pb-1 text-right leading-tight">{t('affectionTab.craftNodes.colExp')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ node, gifts, perCraft }) => {
                      const name = node.name[shortLocale];
                      return (
                        <tr key={node.nodeId} className="border-t border-neutral-100 dark:border-neutral-800">
                          <td className="py-2 pr-2 font-medium text-neutral-700 dark:text-neutral-200 truncate" title={name}>
                            {name}
                          </td>
                          <td className="py-2 pr-2 text-neutral-400 tabular-nums whitespace-nowrap">{pct(node.chance.global)}</td>
                          <td className="py-2 pr-2">
                            {node.targeted ? (
                              <GiftIcons gifts={gifts} giftInfoById={giftInfoById} eventData={eventData} iconData={iconData} size={8} className="flex flex-wrap gap-1" />
                            ) : (
                              <Tooltip
                                placement="top"
                                trigger={['hover', 'click']}
                                // Fully opaque: the gift icons would otherwise mix with the table rows behind them
                                styles={{ root: { opacity: 1 } }}
                                overlay={
                                  <GiftIcons gifts={gifts} giftInfoById={giftInfoById} eventData={eventData} iconData={iconData} size={9} className="grid grid-cols-6 sm:grid-cols-8 gap-1.5 p-1" />
                                }
                              >
                                <span className="text-xs text-neutral-500 dark:text-neutral-400 border-b border-dashed border-neutral-400/60 cursor-help">
                                  {poolLabel(gifts, (node.giftsGlobal ? node.countGlobal : node.count) ?? null)}
                                </span>
                              </Tooltip>
                            )}
                          </td>
                          <td className="py-2 text-right font-bold tabular-nums text-neutral-700 dark:text-neutral-200 whitespace-nowrap">+{perCraft.toFixed(1)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!closedTiers.has(tier) && rows.length < allRows.length && (
                  <button
                    type="button"
                    onClick={() => setFullTiers((shown) => new Set(shown).add(tier))}
                    className="mt-1 min-h-7 text-xs text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                  >
                    {`${t('ui.showAll')} (${allRows.length})`}
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
