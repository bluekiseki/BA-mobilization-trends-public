import { cdn } from '~/utils/cdn';
import type { CampaignData, IconInfos } from '~/types/plannerData';
import type { DungeonData } from '~/utils/dungeonFarming';
import type { CoinShopMonthly, MultifloorRewards, RaidSeasonRewards } from '~/utils/itemOutlook';

const cache = new Map<string, Promise<unknown>>();

/** Fetches a static JSON once per page session; a failed request is retried on the next call. */
function loadOnce<T>(path: string, fallback: T): Promise<T> {
  const cached = cache.get(path);
  if (cached) return cached as Promise<T>;
  const request = (async () => {
    try {
      const response = await fetch(cdn(path));
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
      return (await response.json()) as T;
    } catch (error) {
      console.error('Failed to load static data:', error);
      cache.delete(path);
      return fallback;
    }
  })();
  cache.set(path, request);
  return request;
}

/** The same file of both servers; null when either fails. */
async function loadBothServers<T>(file: string): Promise<{ jp: T; kr: T } | null> {
  const [jp, kr] = await Promise.all([loadOnce<T | null>(`/w/jp/${file}`, null), loadOnce<T | null>(`/w/kr/${file}`, null)]);
  return jp && kr ? { jp, kr } : null;
}

export const loadCampaigns = () => loadBothServers<CampaignData>('campaigns.json');

/** Bounty and scrimmage drops per ticket. */
export const loadDungeons = () => loadBothServers<DungeonData>('dungeons.json');

export const loadRaidSeasonRewards = () => loadOnce<RaidSeasonRewards | null>('/ew/raid_season_rewards.json', null);

export const loadMultifloorRewards = () => loadOnce<MultifloorRewards | null>('/ew/multifloor_floor_rewards.json', null);

export const loadCoinShopMonthly = () => loadOnce<CoinShopMonthly | null>('/ew/coin_shop_monthly.json', null);

/** Contents of the random boxes campaign stages drop, kept apart from the item catalog (JP data covers both servers). */
export const loadCampaignGachaGroups = () => loadOnce<Partial<IconInfos> | null>('/w/jp/campaign_icon_info.json', null).then((info) => info?.GachaGroup ?? {});
