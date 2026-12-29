import type { GameServer } from '~/types/data';
import type { TierCuts } from './fullData';

// The seasons rendered at build time, prepared by scripts/fetch-student-bundle.mjs: a slow read during the build would
// otherwise leave their page without the tier card until the next deployment.
const bundledTierCuts = import.meta.glob<TierCuts>('/app/data/studentBundle/tiers/*.json', { import: 'default' });

/** Null for the other seasons, and in development. */
export async function loadBundledTierCuts(server: GameServer, id: string): Promise<TierCuts | null> {
  if (import.meta.env.DEV) return null;
  return (await bundledTierCuts[`/app/data/studentBundle/tiers/${server}-${id}.json`]?.()) ?? null;
}
