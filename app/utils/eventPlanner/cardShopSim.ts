import type { CardShopItem } from '~/types/plannerData';
import type { CardShopRates, CardShopStrategy } from '~/types/minigame/cardShop';

/** Plays `rounds` card shop rounds (up to 4 flips each) and returns the average cost, rewards and flips per round. */
export function simulateCardShopRates(cardData: CardShopItem[], rounds: number, strategy: CardShopStrategy, random: () => number): CardShopRates {
  const costs: Record<string, number> = {};
  const rewards: Record<string, number> = {};
  let flips = 0;
  if (cardData.length === 0 || rounds <= 0) return { avgCosts: costs, avgRewards: rewards, avgFlips: 0 };

  // The nth flip without an SR (or better) draws from the nth refresh group.
  const groupPools: Record<number, CardShopItem[]> = {};
  for (const group of [1, 2, 3, 4]) groupPools[group] = cardData.filter((c) => c.RefreshGroup === group);

  const draw = (cards: CardShopItem[]): CardShopItem | null => {
    if (cards.length === 0) return null;
    const totalWeight = cards.reduce((sum, card) => sum + card.Prob, 0);
    let roll = random() * totalWeight;
    for (const card of cards) {
      if (roll < card.Prob) return card;
      roll -= card.Prob;
    }
    return cards[cards.length - 1];
  };

  const costArray = cardData[0].CostGoods.ConsumeExtraAmount;
  const costKey = `Item_${cardData[0].CostGoods.ConsumeParcelId[0]}`;
  for (let i = 0; i < rounds; i++) {
    let noSrCount = 0;
    for (let flipIndex = 0; flipIndex < 4; flipIndex++) {
      const card = draw(groupPools[noSrCount + 1] ?? []);
      if (!card) continue;
      flips++;
      costs[costKey] = (costs[costKey] ?? 0) + costArray[flipIndex];
      card.RewardParcelId.forEach((id, idx) => {
        const key = `${card.RewardParcelTypeStr[idx]}_${id}`;
        rewards[key] = (rewards[key] ?? 0) + card.RewardParcelAmount[idx];
      });
      if (strategy === 'one-open') break;
      if (strategy === 'sr-reset' && card.Rarity >= 2) break;
      if (card.Rarity < 2) noSrCount += 1;
      // 'all-open' always flips 4 times
    }
  }

  for (const key in costs) costs[key] /= rounds;
  for (const key in rewards) rewards[key] /= rounds;
  return { avgCosts: costs, avgRewards: rewards, avgFlips: flips / rounds };
}
