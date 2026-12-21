import { FaShield } from 'react-icons/fa6';
import { armorColors } from './raidArmor';
import { TerrainIcon, type Terrain } from './teran';

/** Armor shields and terrain badges shown before a raid name. */
export function RaidIndicators({ armors, terrains }: { armors: readonly string[]; terrains: readonly Terrain[] }) {
  if (!armors.length && !terrains.length) return null;
  return (
    <span aria-hidden="true" data-raid-indicators className="mr-1 inline-flex items-center gap-1 align-[-0.125em]">
      {armors.map((armor) => (
        <FaShield key={armor} className="size-3 shrink-0" style={{ color: armorColors[armor] }} />
      ))}
      {terrains.map((terrain) => (
        <span key={terrain} className="size-3.5 shrink-0 rounded-xs bg-[#00acff] text-white">
          <TerrainIcon terrain={terrain} />
        </span>
      ))}
    </span>
  );
}
