import { useEffect, useMemo, useState } from 'react';

import type { CraftingGiftNode, CraftingGiftNodesData } from '~/types/crafting';
import { isFodderGift, isGivenGift, normalGiftUnitValue, type GiftRule } from '~/utils/student/affectionCalc';
import { loadCraftingGiftNodes } from '~/utils/student/craftingGiftNodesData';
import { tierBestExpectedExp } from '~/utils/student/craftNodeTierBest';
import type { GiftEntry } from './GiftStudentSheet';

interface RankedNode {
  node: CraftingGiftNode;
  gifts: CraftingGiftNode['gifts'];
  perCraft: number;
}

export interface GiftInfo {
  ap: number;
  preferenceLevel: number;
  rarity: number;
}

/** The gift-producing crafting nodes ranked by the bond EXP one craft yields for the owners of `giftLists`, counting only the gifts `giftRule` allows. */
export function useCraftNodeTiers(giftLists: GiftEntry[][], simulateCrafting: boolean, giftRule: GiftRule, maxPointsById: Record<string, number>) {
  const [data, setData] = useState<CraftingGiftNodesData | null>(null);

  useEffect(() => {
    let alive = true;
    loadCraftingGiftNodes()
      .then((d) => alive && setData(d))
      .catch(() => alive && setData({ nodes: [], tierOtherWeights: {} }));
    return () => {
      alive = false;
    };
  }, []);

  // Each gift goes to whoever gains the most from it
  const giftInfoById = useMemo(() => {
    const map = new Map<number, GiftInfo>();
    for (const list of giftLists) {
      for (const gift of list) {
        const id = Number(gift.id);
        if ((map.get(id)?.ap ?? -1) < gift.affectionPoints) map.set(id, { ap: gift.affectionPoints, preferenceLevel: gift.preferenceLevel, rarity: gift.rarity });
      }
    }
    return map;
  }, [giftLists]);

  // EXP of each gift for the best owner the rule lets it go to
  const givenExpById = useMemo(() => {
    const map = new Map<number, number>();
    for (const list of giftLists) {
      for (const gift of list) {
        const id = Number(gift.id);
        if (isGivenGift(gift, giftRule, maxPointsById)) map.set(id, Math.max(map.get(id) ?? 0, gift.affectionPoints));
      }
    }
    return map;
  }, [giftLists, giftRule, maxPointsById]);

  // Value of the best rarity-2 (SR) gift of each student — the payoff of one gift conversion,
  // matching AffectionTab's own crafting-simulation model.
  const unitValues = useMemo(() => giftLists.map(normalGiftUnitValue), [giftLists]);

  // tier -> { ranked nodes (desc by EXP per craft), best-pick expected EXP }
  const byTier = useMemo(() => {
    // With "Convert to Favorite Gifts" on, two gifts can become one converted gift for whoever
    // values it most, so a gift is never worth less than half of that.
    const unitValue = Math.max(...unitValues);
    const convertedValue = simulateCrafting ? unitValue / 2 : 0;
    const giftValue = (itemId: number) => {
      const given = givenExpById.get(itemId);
      if (given !== undefined) return Math.max(given, convertedValue);
      // A withheld gift is worth something only as conversion material
      const info = giftInfoById.get(itemId);
      if (info && !isFodderGift({ id: String(itemId), rarity: info.rarity, given: false, points: info.ap }, unitValue)) return 0;
      return convertedValue;
    };

    const groups = new Map<number, RankedNode[]>();
    for (const node of data?.nodes ?? []) {
      const gifts = node.giftsGlobal ?? node.gifts;
      const perCraft = gifts.reduce((sum, g) => sum + g.expectedCount * giftValue(g.itemId), 0);
      const list = groups.get(node.tier) ?? [];
      list.push({ node, gifts, perCraft });
      groups.set(node.tier, list);
    }

    const result: [number, { rows: RankedNode[]; bestExpected: number }][] = [];
    for (const [tier, list] of groups) {
      // A node worth nothing is not listed, but it still takes up one of the offered slots
      const rows = list.filter((r) => r.perCraft > 0).sort((a, b) => b.perCraft - a.perCraft);
      if (rows.length === 0) continue;
      // Exact expected EXP if you always craft the best of the 5 nodes offered at this tier.
      const bestExpected = tierBestExpectedExp(
        list.map((r) => ({ weight: r.node.weight, perCraft: r.perCraft })),
        data?.tierOtherWeights[String(tier)] ?? [],
      );
      result.push([tier, { rows, bestExpected }]);
    }
    // A craft taken to a stage also yields every earlier stage's node, so those averages add up
    let cumulative = 0;
    return result.sort((a, b) => a[0] - b[0]).map(([tier, ranked]) => [tier, { ...ranked, cumulativeExpected: (cumulative += ranked.bestExpected) }] as const);
  }, [data, giftInfoById, givenExpById, unitValues, simulateCrafting]);

  return { data, byTier, giftInfoById };
}
