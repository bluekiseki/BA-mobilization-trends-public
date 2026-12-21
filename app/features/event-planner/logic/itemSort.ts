// app/utils/itemSort.ts
import type { EventData } from '~/types/plannerData';

/**
 * Returns the priority value for sorting items (the lower the priority, the higher the priority)
 */
export const getItemSortPriority = (key: string, eventData: EventData): number => {
  const [type, id] = key.split('_');

  const numericId = Number(id);

  const eventItemIds = new Set(eventData?.currency?.map((c) => c.ItemUniqueId));
  if (eventItemIds.has(numericId)) {
    return 1;
  }

  if (type == 'Currency' && id == '3') return 10; // Pyroxene
  if (type == 'Item' && id == '23') return 11; //  Eligma
  if (type == 'Item' && numericId >= 10000 && numericId < 30000) return 12; //  Eleph

  if (type == 'Currency') return 20;

  // rarity
  type IconMap = Record<string, Record<string, { Rarity?: number }>>;
  const iconMap = eventData.icons as unknown as IconMap | undefined;
  const rarity = iconMap?.[type]?.[id]?.Rarity;
  // Within the same rarity, equipment (e.g. general blueprints) goes after items such as Ooparts
  const equipmentOffset = type == 'Equipment' ? 0.5 : 0;
  switch (rarity) {
    case 3:
      return 30 + equipmentOffset;
    case 2:
      return 31 + equipmentOffset;
    case 1:
      return 32 + equipmentOffset;
    case 0:
      return 33 + equipmentOffset;
  }

  // etc
  return 100;
};
