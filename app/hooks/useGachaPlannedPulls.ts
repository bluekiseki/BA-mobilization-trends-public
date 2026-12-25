import { useMemo } from 'react';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import type { CustomBanners } from '~/schemas/customBanners';
import type { BannerStrategy } from '~/types/gacha';
import { plannedPulls } from '~/utils/gachaPlannedPulls';

/** The gacha planner's saved pickups for a server, as [KST start day, student ids]. */
export function useGachaPlannedPulls(server: 'kr' | 'jp'): [string, string[]][] {
  const [strategies] = useLocalStorage<Record<string, BannerStrategy>>('gacha_strategies_v3', {});
  const [gachaPrefs] = useLocalStorage<{ customBanners?: CustomBanners }>('gacha_prefs_v1', {});
  const customBanners = gachaPrefs.customBanners;
  return useMemo(() => plannedPulls(strategies, customBanners ?? {}, server), [strategies, customBanners, server]);
}
