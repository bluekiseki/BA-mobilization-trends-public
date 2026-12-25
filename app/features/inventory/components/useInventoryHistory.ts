import { useEffect, useMemo, useState } from 'react';
import { buildDisplayInventory } from '~/features/inventory/logic/inventoryView';
import { gmt9Date } from '~/features/inventory/logic/plannerDate';
import type { ResourceSnapshot } from '~/features/inventory/logic/resourceTimeline';
import { useSyncStore } from '~/store/syncStore';
import type { IconInfos } from '~/types/plannerData';
import { gqlFetch } from '~/utils/gqlFetch';

/** Local development only for now: reading every recorded save is heavy on the production database. */
const INVENTORY_HISTORY_ENABLED = import.meta.env.DEV;

interface InventorySave {
  recordedAt: number;
  materialInventory: Record<string, number>;
  ownedGifts: Record<string, number>;
}

const NO_SNAPSHOTS: ResourceSnapshot[] = [];

/** Past inventories of the signed-in profile from its server edit history, oldest first. Requested once per profile, when first `active`. */
export function useInventoryHistory(active: boolean, iconInfos: IconInfos | null): ResourceSnapshot[] {
  const profileId = useSyncStore((state) => state.currentProfileId);
  const [loaded, setLoaded] = useState<{ profileId: string; saves: InventorySave[] } | null>(null);
  const saves = loaded && loaded.profileId === profileId ? loaded.saves : null;
  const wanted = INVENTORY_HISTORY_ENABLED && active && saves === null;

  useEffect(() => {
    if (!wanted || !profileId) return;
    let cancelled = false;
    gqlFetch<{ inventoryHistory: InventorySave[] }>('query($id:ID!){inventoryHistory(id:$id){recordedAt materialInventory ownedGifts}}', { id: profileId })
      .then((result) => {
        if (!cancelled) setLoaded({ profileId, saves: result.inventoryHistory });
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error('Failed to load inventory history:', error);
      });
    return () => {
      cancelled = true;
    };
  }, [wanted, profileId]);

  return useMemo(() => {
    if (!saves || !iconInfos) return NO_SNAPSHOTS;
    return saves.map(({ recordedAt, materialInventory, ownedGifts }) => ({
      date: gmt9Date(recordedAt),
      inventory: buildDisplayInventory({ materialInventory, ownedGifts, draftInventory: {}, iconInfos }),
    }));
  }, [saves, iconInfos]);
}
