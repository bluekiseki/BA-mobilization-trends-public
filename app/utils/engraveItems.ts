import { ENGRAVE_ITEM_BASE_ID } from '~/data/engraveData';
import type { IconData, IconInfo, IconInfos } from '~/types/plannerData';

// Deep consultation materials, for as long as the item catalog (icon_info.json) does not list them; the catalog wins once
// it does. One sheet holds the pictures: a row per grade, a column per color, in the cell size of the other icon sheets.
const SHEET = '/img/engrave_items.webp';
const GRADES = [
  { En: 'Worry Note', Kr: '고민 쪽지', Jp: '悩みメモ', Tw: '煩惱便條' },
  { En: 'Diary', Kr: '다이어리', Jp: '手帳', Tw: '手帳' },
  { En: 'Letter Paper', Kr: '편지지', Jp: '便箋', Tw: '信紙' },
  { En: 'Thank-you Letter', Kr: '감사 편지', Jp: '感謝の手紙', Tw: '感謝信' },
];
const COLORS = [
  { En: 'Red', Kr: '적색', Jp: '赤', Tw: '紅' },
  { En: 'Blue', Kr: '청색', Jp: '青', Tw: '藍' },
  { En: 'Yellow', Kr: '황색', Jp: '黄', Tw: '黃' },
  { En: 'Purple', Kr: '보라색', Jp: '紫', Tw: '紫' },
];

const ENGRAVE_ITEMS: ReadonlyMap<string, { info: IconInfo; icon: string }> = new Map(
  GRADES.flatMap((grade, row) =>
    COLORS.map((color, column) => [
      String(ENGRAVE_ITEM_BASE_ID + row * 100 + column + 1),
      {
        info: {
          ItemCategory: 3,
          Rarity: row,
          TagsStr: [],
          LocalizeEtc: {
            NameEn: `${grade.En} (${color.En})`,
            NameKr: `${color.Kr} ${grade.Kr}`,
            NameJp: `${grade.Jp}（${color.Jp}）`,
            NameTw: `${grade.Tw}（${color.Tw}）`,
            DescriptionEn: '',
            DescriptionKr: '',
            DescriptionJp: '',
            DescriptionTw: '',
          },
        },
        icon: `${SHEET}#${[row * COLORS.length + column, COLORS.length, GRADES.length, 122, 96].join(',')}`,
      },
    ]),
  ),
);

export const getEngraveItem = (type: string, itemId: string) => (type === 'Item' ? ENGRAVE_ITEMS.get(itemId) : undefined);

/** The item catalog with the materials it does not list yet. */
export const withEngraveInfos = <T extends Pick<IconInfos, 'Item'>>(infos: T): T => ({
  ...infos,
  Item: { ...Object.fromEntries([...ENGRAVE_ITEMS].map(([id, { info }]) => [id, info])), ...infos.Item },
});

export const withEngraveIcons = (icons: IconData): IconData => ({
  ...icons,
  Item: { ...Object.fromEntries([...ENGRAVE_ITEMS].map(([id, { icon }]) => [id, icon])), ...icons.Item },
});
