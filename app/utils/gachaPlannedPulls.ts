import { virtualIdStart, type CustomBanners } from '~/schemas/customBanners';
import type { BannerStrategy } from '~/types/gacha';

/** Gacha-planned banners as [KST start day, student ids]: active banners and their students not set to skip. Saved
 *  strategies are keyed `${server}_${bannerType}_${roster}_${startMs}` (see the gacha planner); custom banners are keyed
 *  `custom:${GL|JP}:${id}` and take their start day from the saved custom banner definition. */
export function plannedPulls(strategies: Readonly<Record<string, BannerStrategy>>, customBanners: CustomBanners, server: 'kr' | 'jp'): [string, string[]][] {
  const prefix = `${server.toUpperCase()}_`;
  const customPrefix = `custom:${server === 'jp' ? 'JP' : 'GL'}:`;
  const customStart = new Map((customBanners[server === 'jp' ? 'JP' : 'GL'] ?? []).map((banner) => [banner.id, banner.startDate]));
  return Object.entries(strategies).flatMap(([key, strategy]) => {
    const isCustom = key.startsWith(customPrefix);
    if ((!isCustom && !key.startsWith(prefix)) || !strategy.isActive) return [];
    // Virtual (custom) pickups have no growth plan, so they never count toward the bonus.
    const ids = Object.values(strategy.studentConfigs).flatMap((config) => (config.mode === 'skip' || config.studentId >= virtualIdStart ? [] : [String(config.studentId)]));
    if (ids.length === 0) return [];
    if (isCustom) {
      const day = customStart.get(key.slice(customPrefix.length));
      return day ? [[day, ids] as [string, string[]]] : [];
    }
    const startMs = Number(key.slice(key.lastIndexOf('_') + 1));
    if (!Number.isFinite(startMs)) return [];
    // The gacha planner makes the start ms by reading the pickup's KST wall time ("2026-12-01 11:00") in the viewer's
    // timezone, so the local calendar day of that ms gives back the KST day.
    const at = new Date(startMs);
    const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    return [[day, ids] as [string, string[]]];
  });
}
