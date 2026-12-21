// "Recommended Crafting Nodes" — ranks the gift-producing Cafe crafting nodes by the
// expected favor EXP one craft yields for the currently selected student, grouped by tier.
// Rendered inside AffectionTab. Gift names/descriptions are omitted on purpose: the ItemIcon
// hover tooltip already shows them.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { RiInformationLine } from 'react-icons/ri';
import { HiChevronRight } from 'react-icons/hi2';
import { useGrowthSectionsStore } from '~/store/planner/useGrowthSectionsStore';

import type { EventData, IconData } from '~/types/plannerData';
import type { CraftingGiftCountRange, CraftingGiftNode, CraftingGiftNodesData } from '~/types/crafting';
import type { Locale } from '~/utils/i18n/config';
import { getLocaleShortName } from '~/utils/i18n/config';
import { ItemIcon } from '../item/Icon';
import { getPreferenceIcon, type GiftEntry } from './GiftStudentSheet';
import { loadCraftingGiftNodes } from '../../utils/student/craftingGiftNodesData';
import { tierBestExpectedExp } from '../../utils/student/craftNodeTierBest';

interface RankedNode {
  node: CraftingGiftNode;
  gifts: CraftingGiftNode['gifts'];
  perCraft: number;
}

interface GiftInfo {
  ap: number;
  preferenceLevel: number;
  rarity: number;
}

interface Props {
  giftAffectionList: GiftEntry[];
  eventData: EventData;
  iconData: IconData;
  locale: Locale;
  /** Mirrors AffectionTab's "Convert to Favorite Gifts" toggle. */
  simulateCrafting: boolean;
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

export const CraftNodeRecommendations = ({ giftAffectionList, eventData, iconData, locale, simulateCrafting, compact = false }: Props) => {
  const { t } = useTranslation('planner');
  // The compact view stays open or closed across students, like the other parts of the growth editor
  const compactOpen = useGrowthSectionsStore((state) => !!state.open.craftNodes);
  const toggleSection = useGrowthSectionsStore((state) => state.toggle);
  const [fullTiers, setFullTiers] = useState<ReadonlySet<number>>(new Set());
  const [data, setData] = useState<CraftingGiftNodesData | null>(null);
  const shortLocale = getLocaleShortName(locale);

  useEffect(() => {
    let alive = true;
    loadCraftingGiftNodes()
      .then((d) => alive && setData(d))
      .catch(() => alive && setData({ nodes: [], tierOtherWeights: {} }));
    return () => {
      alive = false;
    };
  }, []);

  const giftInfoById = useMemo(() => {
    const map = new Map<number, GiftInfo>();
    for (const gift of giftAffectionList) {
      map.set(Number(gift.id), { ap: gift.affectionPoints, preferenceLevel: gift.preferenceLevel, rarity: gift.rarity });
    }
    return map;
  }, [giftAffectionList]);

  // Value of the best rarity-2 (SR) gift for this student — the payoff of one gift conversion,
  // matching AffectionTab's own crafting-simulation model.
  const targetUnitValue = useMemo(() => {
    const best = giftAffectionList.filter((g) => g.rarity === NORMAL_GIFT_RARITY).reduce((max, g) => Math.max(max, g.affectionPoints), 0);
    return best || 60;
  }, [giftAffectionList]);

  // tier -> { ranked nodes (desc by EXP per craft), best-pick expected EXP }
  const byTier = useMemo(() => {
    // With "Convert to Favorite Gifts" on, a low-value (fodder) gift is worth half a converted
    // gift instead of its raw EXP: 2 fodder -> 1 gift worth targetUnitValue.
    const giftValue = (itemId: number) => {
      const ap = giftInfoById.get(itemId)?.ap ?? 0;
      if (simulateCrafting && ap * 2 < targetUnitValue) return targetUnitValue / 2;
      return ap;
    };

    const groups = new Map<number, RankedNode[]>();
    for (const node of data?.nodes ?? []) {
      const gifts = node.giftsGlobal ?? node.gifts;
      const perCraft = gifts.reduce((sum, g) => sum + g.expectedCount * giftValue(g.itemId), 0);
      if (perCraft <= 0) continue;
      const list = groups.get(node.tier) ?? [];
      list.push({ node, gifts, perCraft });
      groups.set(node.tier, list);
    }

    const result: [number, { rows: RankedNode[]; bestExpected: number }][] = [];
    for (const [tier, list] of groups) {
      list.sort((a, b) => b.perCraft - a.perCraft);
      // Exact expected EXP if you always craft the best of the 5 nodes offered at this tier.
      const bestExpected = tierBestExpectedExp(
        list.map((r) => ({ weight: r.node.weight, perCraft: r.perCraft })),
        data?.tierOtherWeights[String(tier)] ?? [],
      );
      result.push([tier, { rows: list, bestExpected }]);
    }
    return result.sort((a, b) => a[0] - b[0]);
  }, [data, giftInfoById, targetUnitValue, simulateCrafting]);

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
          <Tooltip placement="top" trigger={['hover', 'click']} overlay={<span className="block max-w-64 text-xs leading-relaxed">{t('affectionTab.craftNodes.help')}</span>}>
            <button
              type="button"
              aria-label={t('affectionTab.craftNodes.help')}
              className="flex h-7 w-7 items-center justify-center text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
            >
              <RiInformationLine size={14} aria-hidden />
            </button>
          </Tooltip>
        </div>
      ) : (
        <>
          <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-100">{t('affectionTab.craftNodes.title')}</h3>
          <p className="mt-0.5 mb-4 text-xs text-neutral-400">{t('affectionTab.craftNodes.help')}</p>
        </>
      )}

      {compact && !compactOpen ? null : byTier.length === 0 ? (
        <p className="text-sm text-neutral-400 py-4 text-center">{t('affectionTab.craftNodes.empty')}</p>
      ) : (
        <div className={`flex flex-col ${compact ? 'mt-2 gap-5' : 'gap-8'}`}>
          {byTier.map(([tier, { rows: allRows, bestExpected }]) => {
            const rows = compact && !fullTiers.has(tier) ? allRows.slice(0, COMPACT_ROWS) : allRows;
            return (
              <section key={tier}>
                <h4 className="flex items-baseline gap-2 pb-1.5 border-b-2 border-neutral-300 dark:border-neutral-600">
                  <span className={`${compact ? 'text-sm' : 'text-base'} font-bold text-neutral-800 dark:text-neutral-100`}>{t('affectionTab.craftNodes.tierHeading', { tier })}</span>
                  <span className="ml-auto text-xs font-normal text-neutral-400 whitespace-nowrap">
                    {t('affectionTab.craftNodes.tierBest')} <span className="text-sm font-bold tabular-nums text-neutral-700 dark:text-neutral-200">+{bestExpected.toFixed(1)}</span>
                  </span>
                </h4>
                <table className="w-full table-fixed text-sm">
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
                {rows.length < allRows.length && (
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
