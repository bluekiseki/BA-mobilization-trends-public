import { equipmentId, UW_FIRING_PIN_BASE_ID, UW_MATERIAL_SERIES } from '~/data/growthData';
import { BD_NOTE_GRADE_LABEL, BD_NOTE_SCHOOLS, getBdNoteItemKey, type BdNoteGrade } from '~/features/inventory/logic/bdNoteSchool';
import type { ResourceEntry } from '~/features/inventory/logic/inventoryDashboard';
import { EQUIP_CATEGORIES } from '~/features/inventory/logic/inventoryPageLogic';
import { getOpartItemKey, listOpartSeriesBases, OPART_TIERS, type OpartTier } from '~/features/inventory/logic/opartSeries';
import { equipmentTypeToBlueprint } from '~/utils/blueprintUtils';
import { commonTierName } from '~/utils/commonTierName';
import { BLUEPRINT_BOX_ID_BY_TIER, type ItemType } from '~/utils/itemType';
import { TIER_OPTIONS } from '~/utils/student/const';
import { engraveItemId } from '~/utils/student/engrave';

const GRADES: BdNoteGrade[] = [0, 1, 2, 3];
const GRADE_COLS = GRADES.map((grade) => ({ key: String(grade), label: BD_NOTE_GRADE_LABEL[grade] }));
// Attack types with deep consultation materials, in the order of the materials' colors
const ENGRAVE_BULLET_TYPES = ['Explosion', 'Mystic', 'Pierce', 'Sonic'] as const;
const UNIVERSAL_COL = 'universal';
const BOX_ROW = 'box';
const UW_SERIES_BASES = [...Object.values(UW_MATERIAL_SERIES).map(({ baseId }) => baseId), UW_FIRING_PIN_BASE_ID];

export interface MatrixConfig {
  rows: { key: string; label: string }[];
  cols: { key: string; label: string }[];
  getItemKey: (rowKey: string, colKey: string) => string | null;
}

/** One matrix of the page under its own heading. */
export interface MatrixSection extends MatrixConfig {
  key: string;
  label: string;
  /** Few rows and columns: listed after the large matrices, next to each other where the page is wide enough. */
  compact?: true;
}

export interface MatrixLabels {
  type: Record<ItemType, string>;
  uwMaterial: string;
  engrave: string;
  etc: string;
  enhancementStone: string;
  report: string;
  universalBlueprint: string;
  equipment: Record<(typeof EQUIP_CATEGORIES)[number], string>;
  school: (school: (typeof BD_NOTE_SCHOOLS)[number]['school']) => string;
  bulletType: (bulletType: (typeof ENGRAVE_BULLET_TYPES)[number]) => string;
}

/** The item keys of a matrix in row-major order. */
export function matrixItemKeys({ rows, cols, getItemKey }: MatrixConfig): string[] {
  return rows.flatMap((row) => cols.flatMap((col) => getItemKey(row.key, col.key) ?? []));
}

/** The matrices of the item types in page order: the compact ones come last, together. */
export function buildMatrixSections(itemTypes: ItemType[], entriesByKey: ReadonlyMap<string, ResourceEntry>, labels: MatrixLabels): MatrixSection[] {
  const sections = itemTypes.flatMap((type) => sectionsOfType(type, entriesByKey, labels));
  // Two single series of different types share one matrix
  const etcRows = [
    ...(itemTypes.includes('Equipment') ? [{ key: 'Equipment_1', label: labels.enhancementStone }] : []),
    ...(itemTypes.includes('ExpGrowth') ? [{ key: 'Item_10', label: labels.report }] : []),
  ];
  if (etcRows.length > 0) {
    sections.push({
      key: 'etc',
      label: labels.etc,
      compact: true,
      rows: etcRows,
      cols: GRADE_COLS,
      // A row is keyed by its lowest grade; the ids of the higher ones follow it.
      getItemKey: (rowKey, colKey) => rowKey.replace(/\d+$/, (id) => String(Number(id) + Number(colKey))),
    });
  }
  return [...sections.filter((section) => !section.compact), ...sections.filter((section) => section.compact)];
}

/** The matrices of an item type, or none for a type without two axes. */
function sectionsOfType(itemType: ItemType, entriesByKey: ReadonlyMap<string, ResourceEntry>, labels: MatrixLabels): MatrixSection[] {
  // A series is named by what its tiers' names share.
  const seriesName = (keys: string[]) => commonTierName(keys.flatMap((key) => entriesByKey.get(key)?.name ?? []));
  const label = labels.type[itemType];

  if (itemType === 'Equipment') {
    return [
      {
        key: itemType,
        label,
        rows: [...EQUIP_CATEGORIES.map((category) => ({ key: category, label: labels.equipment[category] })), { key: BOX_ROW, label: labels.type.Box }],
        cols: [...TIER_OPTIONS.map((tier) => ({ key: String(tier), label: `T${tier}` })), { key: UNIVERSAL_COL, label: labels.universalBlueprint }],
        getItemKey: (rowKey, colKey) => {
          if (rowKey === BOX_ROW) {
            const boxId = BLUEPRINT_BOX_ID_BY_TIER[Number(colKey)];
            return boxId ? `Item_${boxId}` : null;
          }
          const id = colKey === UNIVERSAL_COL ? equipmentTypeToBlueprint[rowKey] : equipmentId[rowKey as keyof typeof equipmentId]?.[Number(colKey) - 1];
          return id ? `Equipment_${id}` : null;
        },
      },
      {
        key: 'uwMaterial',
        label: labels.uwMaterial,
        compact: true,
        rows: UW_SERIES_BASES.map((base) => ({ key: String(base), label: seriesName(GRADES.map((grade) => `Equipment_${base + grade}`)) })),
        cols: GRADE_COLS,
        getItemKey: (rowKey, colKey) => `Equipment_${Number(rowKey) + Number(colKey)}`,
      },
    ];
  }
  if (itemType === 'TacticalBD' || itemType === 'TechNote') {
    const base = itemType === 'TacticalBD' ? 3000 : 4000;
    return [
      {
        key: itemType,
        label,
        rows: BD_NOTE_SCHOOLS.map(({ school, index }) => ({ key: String(index), label: labels.school(school) })),
        cols: GRADE_COLS,
        getItemKey: (rowKey, colKey) => getBdNoteItemKey(base, Number(rowKey), Number(colKey) as BdNoteGrade),
      },
    ];
  }
  if (itemType === 'Opart') {
    const ids = [...entriesByKey.values()].filter((entry) => entry.itemType === 'Opart').map((entry) => Number(entry.id));
    return [
      {
        key: itemType,
        label,
        rows: listOpartSeriesBases(ids).map((base) => ({ key: String(base), label: seriesName(OPART_TIERS.map((tier) => getOpartItemKey(base, tier))) || String(base) })),
        cols: OPART_TIERS.map((tier) => ({ key: String(tier), label: `T${tier + 1}` })),
        getItemKey: (rowKey, colKey) => getOpartItemKey(Number(rowKey), Number(colKey) as OpartTier),
      },
    ];
  }
  if (itemType === 'Material') {
    return [
      {
        key: 'engrave',
        label: labels.engrave,
        compact: true,
        // Each color of the deep consultation materials belongs to one attack type
        rows: ENGRAVE_BULLET_TYPES.map((bulletType) => ({ key: bulletType, label: labels.bulletType(bulletType) })),
        cols: GRADE_COLS,
        getItemKey: (rowKey, colKey) => {
          const id = engraveItemId(rowKey, Number(colKey));
          return id === null ? null : `Item_${id}`;
        },
      },
    ];
  }
  return [];
}
