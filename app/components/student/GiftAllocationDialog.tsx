import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import type { EventData, IconData, StudentData } from '~/types/plannerData';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { getGiftAffectionList, isPreferredGift } from '~/utils/student/giftAffectionList';
import { buildGiftToStudentsMap } from '~/utils/student/giftStudents';
import type { Locale } from '~/utils/i18n/config';
import { getItemName } from '~/utils/locale';
import { SheetIcon } from '~/components/common/SheetIcon';
import { ItemIcon } from '../item/Icon';
import { getPreferenceIcon, GiftStudentSheet } from './GiftStudentSheet';
import { TableDialog } from './TableDialog';

/**
 * Which outfit each gift suits, whatever the plans and targets: one row per gift and one column per outfit, each cell the outfit's reaction
 * face and EXP, so a column shows at a glance what that outfit likes. Gifts the outfits value differently come first, grouped by the outfit
 * that gets the most from them, with the best faces in full colour, then the preferred gifts they value the same; the gifts no outfit prefers are set apart below.
 */
export function GiftAllocationDialog({
  onClose,
  studentIds,
  allStudents,
  eventData,
  iconData,
}: {
  onClose: () => void;
  /** The outfits to compare, one column each */
  studentIds: readonly number[];
  allStudents: StudentData;
  eventData: EventData;
  iconData: IconData;
}) {
  const { t, i18n } = useTranslation('planner');
  const locale = i18n.language as Locale;
  // The gift whose student list is open
  const [selected, setSelected] = useState<number | null>(null);

  const ownedGifts = useGlobalStore((state) => state.ownedGifts);
  const names = studentIds.map((id) => allStudents[String(id)]?.Name ?? String(id));
  const lists = studentIds.map((id) => (allStudents[String(id)] ? getGiftAffectionList(allStudents[String(id)], eventData) : []));
  const giftIds = [...new Set(lists.flatMap((list) => list.map((gift) => gift.id)))];
  // Each gift as every outfit has it: entries[gift][student]
  const entries = giftIds.map((giftId) => lists.map((list) => list.find((gift) => gift.id === giftId)));
  // EXP and reaction face of one gift per student
  const value = entries.map((row) => row.map((gift) => gift?.affectionPoints ?? 0));
  const faces = entries.map((row) => row.map((gift) => (gift ? getPreferenceIcon(gift.preferenceLevel, gift.rarity) : null)));
  const selectedGift = selected === null ? undefined : entries[selected].find((gift) => gift !== undefined);

  const rated = giftIds.flatMap((id, g) => {
    const best = Math.max(0, ...value[g]);
    const rest = value[g].filter((v) => v < best);
    return best > 0 ? [{ id, g, best, first: value[g].indexOf(best), lead: rest.length > 0 ? best - Math.max(...rest) : 0 }] : [];
  });
  // Gifts for the table: the ones the outfits value differently, then the preferred ones they value the same, each the most EXP first
  const inTable = (gift: (typeof rated)[number]) => gift.lead > 0 || entries[gift.g].some((entry) => entry !== undefined && isPreferredGift(entry));
  const sorted = rated.filter(inTable).sort((a, b) => Number(b.lead > 0) - Number(a.lead > 0) || b.best - a.best || b.lead - a.lead || a.first - b.first);
  // Gifts giving every outfit the same EXP and face share one row
  const rows: { key: string; gifts: typeof sorted }[] = [];
  for (const gift of sorted) {
    const key = value[gift.g].join(',') + '|' + faces[gift.g].join(',');
    const row = rows.find((candidate) => candidate.key === key);
    if (row) row.gifts.push(gift);
    else rows.push({ key, gifts: [gift] });
  }
  // The rest, which no outfit prefers, set apart under the table
  const same = rated.filter((gift) => !inTable(gift)).sort((a, b) => b.best - a.best);
  // ...grouped by their EXP, as in the gift's student list
  const sameGroups: { best: number; gifts: typeof same }[] = [];
  for (const gift of same) {
    const group = sameGroups.find((candidate) => candidate.best === gift.best);
    if (group) group.gifts.push(gift);
    else sameGroups.push({ best: gift.best, gifts: [gift] });
  }

  // A click opens the students who like the gift, as in the gift list
  const giftIcon = (id: string, g: number) => (
    <button type="button" onClick={() => setSelected(g)} className="flex w-fit rounded" title={getItemName(`Item_${id}`, eventData.icons, locale)}>
      <ItemIcon type="Item" itemId={id} amount={ownedGifts[id] ?? 0} size={9} eventData={eventData} iconData={iconData} />
    </button>
  );
  // A reaction face over its EXP, greyed out unless it is the most any outfit gets
  const reaction = (face: string | null, exp: number, top: boolean) => (
    <span className={`flex flex-col items-center ${top ? '' : 'opacity-35 grayscale'}`}>
      {face ? <img src={face} alt="" width={22} height={22} className="h-5.5 w-5.5" /> : <span className="h-5.5 w-5.5" />}
      <span className={`text-[10px] leading-3 tabular-nums ${top ? 'font-semibold' : ''}`}>{exp}</span>
    </span>
  );

  return (
    <TableDialog title={t('affectionTab.outfits.allocation')} onClose={onClose}>
      {() => (
        <div className="flex flex-col">
          {/* One row per gift, one column per outfit: fits a phone and scrolls down */}
          <table className="w-full table-fixed border-collapse">
            <thead className="sticky top-0 z-10 bg-white dark:bg-neutral-900">
              <tr className="border-b border-neutral-300 dark:border-neutral-600">
                <th scope="col" className="w-24 sm:w-44" />
                {names.map((name, s) => (
                  <th key={s} scope="col" className="px-1 py-1.5 text-center text-[11px] leading-tight font-semibold break-keep" title={name}>
                    {/* The box keeps its size while the icon sheet loads */}
                    <span className="mx-auto mb-0.5 block h-8 w-8 overflow-hidden rounded">
                      <SheetIcon sheet="student" id={studentIds[s]} alt="" />
                    </span>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, gifts }) => {
                const { g, best } = gifts[0];
                return (
                  <tr key={key} className="border-b border-neutral-200 dark:border-neutral-700">
                    <td className="py-1 pl-4">
                      <span className="flex flex-wrap gap-1">
                        {gifts.map((gift) => (
                          <span key={gift.id}>{giftIcon(gift.id, gift.g)}</span>
                        ))}
                      </span>
                    </td>
                    {names.map((name, s) => (
                      <td key={s} className="py-1" title={`${name} +${value[g][s]}`}>
                        {reaction(faces[g][s], value[g][s], value[g][s] === best)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {sameGroups.length > 0 && (
            <section className="flex flex-col gap-3 px-4 py-3">
              <h3 className="text-xs font-semibold">{t('skillFilter.category.other')}</h3>
              {sameGroups.map(({ best, gifts }) => {
                const face = faces[gifts[0].g][0];
                return (
                  <div key={best} className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-1.5">
                      {face && <img src={face} alt="" width={16} height={16} className="h-4 w-4" />}
                      <span className="text-xs font-semibold tabular-nums">+{best} EXP</span>
                      <span className="ml-auto text-[10px] text-neutral-400 tabular-nums">{gifts.length}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {gifts.map(({ id, g }) => (
                        <span key={id}>{giftIcon(id, g)}</span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </section>
          )}
          {selectedGift && (
            <GiftStudentSheet
              gift={selectedGift}
              students={buildGiftToStudentsMap(allStudents, eventData)[selectedGift.id] ?? []}
              eventData={eventData}
              iconData={iconData}
              onClose={() => setSelected(null)}
            />
          )}
        </div>
      )}
    </TableDialog>
  );
}
