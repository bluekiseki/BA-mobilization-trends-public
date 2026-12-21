import { typecolor } from '~/components/raid/raidToString';
import bossData from '~/data/bossdata.json';
import raidSchedule from '~/data/jp/schedule/raid.csv?raw';
import raidInfoJp from '~/data/jp/full.raidinfo.json';
import raidInfoKr from '~/data/kr/full.raidinfo.json';
import type { RaidInfo } from '~/types/data';

// Older raid records carry no armor type, so it is looked up from the boss in the JP raid schedule
const raidArmorBySeason = new Map<number, string>();
for (const line of raidSchedule.split('\n').slice(1)) {
  const [season, , , boss] = line.split(',');
  const data = bossData[boss as keyof typeof bossData];
  if (data && 'armorType' in data) raidArmorBySeason.set(Number(season), data.armorType);
}

// Armor types of every boss that has been played, so a boss not yet announced for a server still shows its armors
const armorsByBoss = new Map<string, string[]>();
for (const raid of [...raidInfoKr, ...raidInfoJp] as Array<{ Boss?: string; ArmorTypes?: string[] }>) {
  if (raid.Boss && raid.ArmorTypes?.length) armorsByBoss.set(raid.Boss, raid.ArmorTypes);
}

/** Armor types of a boss from past seasons; empty when the boss has not been played yet. */
export function bossArmors(boss: string | undefined): string[] {
  return (boss && armorsByBoss.get(boss)) || [];
}

/** Shield color per armor type */
export const armorColors: Record<string, string> = { ...typecolor, Normal: '#94a3b8', Structure: '#22c55e' };

/** Armor types of a raid; a Grand Assault lists every armor its bosses have. */
export function raidArmors(raid: Pick<RaidInfo, 'Id' | 'Type' | 'ArmorTypes'>): string[] {
  if (raid.Type) return [raid.Type];
  if (raid.ArmorTypes?.length) return raid.ArmorTypes;
  const armor = raid.Id.startsWith('R') ? raidArmorBySeason.get(Number(raid.Id.slice(1))) : undefined;
  return armor ? [armor] : [];
}
