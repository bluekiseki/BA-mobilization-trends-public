import { useTranslation } from 'react-i18next';
import { COLUMN_GROUP_SPANS, type ColumnGroup } from './columnGroups';
import { POTENTIAL_STATS } from './statPath';
import { useTableColumnsStore } from './useTableColumnsStore';

const SKILLS = ['ex', 'normal', 'passive', 'sub'] as const;
const SKILL_LABELS = ['EX', 'N', 'P', 'S'];

interface SpreadsheetHeaderProps {
  hGroup: string;
  hField: string;
  L: { add: number; sel: number; icon: number; name: number; school: number };
  handleSort: (field: string) => void;
  getSortIcon: (field: string) => string;
  screenWidth: number;
}

export function SpreadsheetHeader({ hGroup, hField, L, handleSort, getSortIcon, screenWidth }: SpreadsheetHeaderProps) {
  // Read here rather than passed down, so showing or hiding columns redraws the header and not the table around it
  const hidden = useTableColumnsStore((state) => state.hidden);
  const shown = (group: ColumnGroup) => !hidden.includes(group);
  const { t } = useTranslation('planner', { keyPrefix: 'spreadsheet' });
  const { t: t_game } = useTranslation('game');
  const { t: t_ui } = useTranslation('ui');
  const { t: t_planner } = useTranslation('planner');
  const showIdentityColumns = screenWidth > 600;

  return (
    <thead className="sticky top-0 z-40">
      {/* Group row */}
      <tr>
        <th colSpan={showIdentityColumns ? 5 : 3} className={`${hGroup} sticky left-0 z-40 bg-neutral-100 dark:bg-neutral-700`} />
        {shown('basicCurrent') && (
          <>
            <th
              colSpan={COLUMN_GROUP_SPANS.basicCurrent}
              className={`${hGroup} bg-blue-100 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_30%,var(--color-neutral-900))] text-blue-700 dark:text-blue-300`}
            >
              {t('headerGroup.basicStatsCurrent')}
            </th>
          </>
        )}
        {shown('basicTarget') && (
          <>
            <th
              colSpan={COLUMN_GROUP_SPANS.basicTarget}
              className={`${hGroup} bg-emerald-100 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_30%,var(--color-neutral-900))] text-emerald-700 dark:text-emerald-300`}
            >
              {t('headerGroup.basicStatsTarget')}
            </th>
          </>
        )}
        {shown('skillsCurrent') && (
          <>
            <th
              colSpan={COLUMN_GROUP_SPANS.skillsCurrent}
              className={`${hGroup} bg-blue-100 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_30%,var(--color-neutral-900))] text-blue-700 dark:text-blue-300`}
            >
              {t('headerGroup.skillsCurrent')}
            </th>
          </>
        )}
        {shown('skillsTarget') && (
          <>
            <th
              colSpan={COLUMN_GROUP_SPANS.skillsTarget}
              className={`${hGroup} bg-emerald-100 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_30%,var(--color-neutral-900))] text-emerald-700 dark:text-emerald-300`}
            >
              {t('headerGroup.skillsTarget')}
            </th>
          </>
        )}
        {shown('equipmentCurrent') && (
          <>
            <th
              colSpan={COLUMN_GROUP_SPANS.equipmentCurrent}
              className={`${hGroup} bg-blue-100 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_30%,var(--color-neutral-900))] text-blue-700 dark:text-blue-300`}
            >
              {t('headerGroup.equipmentCurrent')}
            </th>
          </>
        )}
        {shown('equipmentTarget') && (
          <>
            <th
              colSpan={COLUMN_GROUP_SPANS.equipmentTarget}
              className={`${hGroup} bg-emerald-100 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_30%,var(--color-neutral-900))] text-emerald-700 dark:text-emerald-300`}
            >
              {t('headerGroup.equipmentTarget')}
            </th>
          </>
        )}
        {shown('potentialCurrent') && (
          <th
            colSpan={COLUMN_GROUP_SPANS.potentialCurrent}
            className={`${hGroup} bg-blue-100 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_30%,var(--color-neutral-900))] text-blue-700 dark:text-blue-300`}
          >
            {`${t_game('potential')} (${t_ui('current')})`}
          </th>
        )}
        {shown('potentialTarget') && (
          <th
            colSpan={COLUMN_GROUP_SPANS.potentialTarget}
            className={`${hGroup} bg-emerald-100 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_30%,var(--color-neutral-900))] text-emerald-700 dark:text-emerald-300`}
          >
            {`${t_game('potential')} (${t_ui('target')})`}
          </th>
        )}
        {shown('engraveCurrent') && (
          <th
            colSpan={COLUMN_GROUP_SPANS.engraveCurrent}
            className={`${hGroup} bg-blue-100 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_30%,var(--color-neutral-900))] text-blue-700 dark:text-blue-300`}
          >
            {t_game('engrave')}
          </th>
        )}
        {shown('engraveTarget') && (
          <th
            colSpan={COLUMN_GROUP_SPANS.engraveTarget}
            className={`${hGroup} bg-emerald-100 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_30%,var(--color-neutral-900))] text-emerald-700 dark:text-emerald-300`}
          >
            {t_game('engrave')}
          </th>
        )}
        {shown('etc') && (
          <>
            <th
              colSpan={COLUMN_GROUP_SPANS.etc}
              className={`${hGroup} bg-purple-100 dark:bg-[color-mix(in_srgb,var(--color-purple-900)_30%,var(--color-neutral-900))] text-purple-700 dark:text-purple-300`}
            >
              {t_ui('etc')}
            </th>
          </>
        )}
      </tr>

      {/* Field row */}
      <tr>
        <th className={`${hField} sticky z-40 bg-neutral-100 dark:bg-neutral-700`} style={{ left: L.add, width: 40, minWidth: 40, maxWidth: 40 }}>
          {t_ui('add')}
        </th>
        <th
          className={`${hField} sticky z-40 bg-neutral-100 dark:bg-neutral-700 cursor-pointer hover:bg-neutral-200 dark:hover:bg-neutral-600`}
          style={{ left: L.sel, width: 40, minWidth: 40, maxWidth: 40 }}
          onClick={() => handleSort('isSelected')}
        >
          {t('headerField.focus')}
          {getSortIcon('isSelected')}
        </th>
        <th className={`${hField} sticky z-40 bg-neutral-100 dark:bg-neutral-700`} style={{ left: L.icon, width: 32, minWidth: 32, maxWidth: 32 }} />
        {showIdentityColumns && (
          <>
            <th
              className={`${hField} sticky z-40 bg-neutral-100 dark:bg-neutral-700 text-left pl-2 truncate cursor-pointer hover:bg-neutral-200 dark:hover:bg-neutral-600`}
              style={{ left: L.name, width: 120, minWidth: 120, maxWidth: 120 }}
              onClick={() => handleSort('name')}
            >
              {t_ui('nameLabel')}
              {getSortIcon('name')}
            </th>
            <th
              className={`${hField} sticky z-40 bg-neutral-100 dark:bg-neutral-700 text-left pl-1 truncate cursor-pointer hover:bg-neutral-200 dark:hover:bg-neutral-600`}
              style={{ left: L.school, width: 70, minWidth: 70, maxWidth: 70 }}
              onClick={() => handleSort('school')}
            >
              {t_game('school')}
              {getSortIcon('school')}
            </th>
          </>
        )}
        {shown('basicCurrent') && (
          <>
            <th className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))]`}>{t_planner('growthCard.recruited')}</th>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('level')}
            >
              {t_game('level')}
              {getSortIcon('level')}
            </th>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('star')}
            >
              {t_game('rank')}
              {getSortIcon('star')}
            </th>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('uwLevel')}
            >
              {t('headerField.ueLevel')}
              {getSortIcon('uwLevel')}
            </th>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('affection')}
            >
              {t('headerField.affection')}
              {getSortIcon('affection')}
            </th>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('affectionExp')}
            >
              {t('headerField.experience')}
              {getSortIcon('affectionExp')}
            </th>
          </>
        )}
        {shown('basicTarget') && (
          <>
            <th
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('targetLevel')}
            >
              {t_game('level')}
              {getSortIcon('targetLevel')}
            </th>
            <th
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('targetStar')}
            >
              {t_game('rank')}
              {getSortIcon('targetStar')}
            </th>
            <th
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('targetUwLevel')}
            >
              {t('headerField.ueLevel')}
              {getSortIcon('targetUwLevel')}
            </th>
            <th
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('targetAffection')}
            >
              {t('headerField.affection')}
              {getSortIcon('targetAffection')}
            </th>
          </>
        )}
        {shown('skillsCurrent') && (
          <>
            {SKILLS.map((s) => (
              <th
                key={`ch-${s}`}
                className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
                onClick={() => handleSort(s)}
              >
                {SKILL_LABELS[SKILLS.indexOf(s)]}
                {getSortIcon(s)}
              </th>
            ))}
          </>
        )}
        {shown('skillsTarget') && (
          <>
            {SKILLS.map((s) => (
              <th
                key={`th-${s}`}
                className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
                onClick={() => handleSort(s)}
              >
                {SKILL_LABELS[SKILLS.indexOf(s)]}
                {getSortIcon(s)}
              </th>
            ))}
          </>
        )}
        {shown('equipmentCurrent') && (
          <>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('currentEquipment0')}
            >
              {t('headerField.equipment1')}
              {getSortIcon('currentEquipment0')}
            </th>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('currentEquipment1')}
            >
              {t('headerField.equipment2')}
              {getSortIcon('currentEquipment1')}
            </th>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('currentEquipment2')}
            >
              {t('headerField.equipment3')}
              {getSortIcon('currentEquipment2')}
            </th>
            <th
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('currentGear')}
            >
              {t_game('gear')}
              {getSortIcon('currentGear')}
            </th>
          </>
        )}
        {shown('equipmentTarget') && (
          <>
            <th
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('targetEquipment0')}
            >
              {t('headerField.equipment1')}
              {getSortIcon('targetEquipment0')}
            </th>
            <th
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('targetEquipment1')}
            >
              {t('headerField.equipment2')}
              {getSortIcon('targetEquipment1')}
            </th>
            <th
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('targetEquipment2')}
            >
              {t('headerField.equipment3')}
              {getSortIcon('targetEquipment2')}
            </th>
            <th
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort('targetGear')}
            >
              {t_game('gear')}
              {getSortIcon('targetGear')}
            </th>
          </>
        )}
        {shown('potentialCurrent') &&
          POTENTIAL_STATS.map((stat) => (
            <th
              key={`current-${stat}`}
              className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort(`current.potential.${stat}`)}
            >
              {t_game(stat)}
              {getSortIcon(`current.potential.${stat}`)}
            </th>
          ))}
        {shown('potentialTarget') &&
          POTENTIAL_STATS.map((stat) => (
            <th
              key={`target-${stat}`}
              className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
              onClick={() => handleSort(`target.potential.${stat}`)}
            >
              {t_game(stat)}
              {getSortIcon(`target.potential.${stat}`)}
            </th>
          ))}
        {shown('engraveCurrent') && (
          <th
            className={`${hField} bg-blue-50 dark:bg-[color-mix(in_srgb,var(--color-blue-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-blue-100 dark:hover:bg-[color-mix(in_srgb,var(--color-blue-900)_20%,var(--color-neutral-900))]`}
            onClick={() => handleSort('current.engrave')}
          >
            {t_ui('current')}
            {getSortIcon('current.engrave')}
          </th>
        )}
        {shown('engraveTarget') && (
          <th
            className={`${hField} bg-emerald-50 dark:bg-[color-mix(in_srgb,var(--color-emerald-900)_10%,var(--color-neutral-900))] cursor-pointer hover:bg-emerald-100 dark:hover:bg-[color-mix(in_srgb,var(--color-emerald-900)_20%,var(--color-neutral-900))]`}
            onClick={() => handleSort('target.engrave')}
          >
            {t_ui('target')}
            {getSortIcon('target.engrave')}
          </th>
        )}
        {shown('etc') && (
          <>
            <th className={`${hField} bg-purple-50 dark:bg-[color-mix(in_srgb,var(--color-purple-900)_10%,var(--color-neutral-900))]`}>{t('headerField.acquiredDate')}</th>
            <th className={`${hField} bg-purple-50 dark:bg-[color-mix(in_srgb,var(--color-purple-900)_10%,var(--color-neutral-900))]`}>{t('headerField.useEligma')}</th>
            <th className={`${hField} bg-purple-50 dark:bg-[color-mix(in_srgb,var(--color-purple-900)_10%,var(--color-neutral-900))]`}>{t('headerField.eligmaPrice')}</th>
            <th className={`${hField} bg-purple-50 dark:bg-[color-mix(in_srgb,var(--color-purple-900)_10%,var(--color-neutral-900))]`}>{t('headerField.eligmaStock')}</th>
            <th className={`${hField} bg-purple-50 dark:bg-[color-mix(in_srgb,var(--color-purple-900)_10%,var(--color-neutral-900))]`}></th>
          </>
        )}
      </tr>
    </thead>
  );
}

export const SKILLS_EXPORT = SKILLS;
