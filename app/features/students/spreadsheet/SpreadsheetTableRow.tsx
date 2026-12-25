import { memo, useCallback, type ReactNode } from 'react';
import type { GrowthPlan } from '~/store/planner/useGlobalStore';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import { affectionExpToNextLevel } from '~/data/growthData';
import { NumInput, EquipmentInput, GearInput } from './SpreadsheetInputCells';
import type { Row } from './spreadsheetSort';
import { useTranslation } from 'react-i18next';
import { CombatStylePortrait } from '~/components/student/CombatStylePortrait';
import { ENGRAVE_EX_LIMIT_BREAK } from '~/data/engraveData';
import { engraveMaxOf, exMaxLevelOf, lacksExLimitBreak } from '~/utils/student/engrave';
import { isUnrecruited } from '~/utils/student/recruitState';
import { useCurrentLockStore } from '~/store/planner/useCurrentLockStore';
import { StarRating } from '~/components/student/StarRating';
import { HiChevronDown } from 'react-icons/hi2';
import { columnGroupCellClasses, shownColumnSpan } from './columnGroups';
import { MAX_POTENTIAL, POTENTIAL_STATS } from './statPath';
import { useTableColumnsStore } from './useTableColumnsStore';

const SKILLS = ['ex', 'normal', 'passive', 'sub'] as const;
const skillMax = (skill: (typeof SKILLS)[number], studentId: number | null) => (skill === 'ex' ? exMaxLevelOf(studentId) : 10);

const WARNING_CELL = 'bg-amber-100 dark:bg-amber-900/40';

interface SpreadsheetTableRowProps {
  row: Row;
  rowIndex: number;
  plan: GrowthPlan | null;
  starUwOptions: readonly { label: string; star: number; uw: number }[];
  updatePlan: (uuid: string, field: string, value: unknown, saveUndo?: boolean) => void;
  handleAdd: (studentId: number) => void;
  handleRemove: (uuid: string) => void;
  handleStarUw: (uuid: string, section: 'current' | 'target', idx: number) => void;
  handleEquip: (uuid: string, section: 'current' | 'target', idx: number, val: number, equip: [number, number, number]) => void;
  screenWidth: number;
  hClass: { td: string; inp: string; inpNarrow: string; sel: string; L: { add: number; sel: number; icon: number; name: number; school: number } };
}

type StarUwOption = SpreadsheetTableRowProps['starUwOptions'][number];

// The rank as the game draws it; a transparent native select on top keeps the keyboard, the picker and the cell focus
function StarUwSelect({
  value,
  options,
  isDisabled,
  onChange,
  className,
  disabled = false,
}: {
  value: number;
  options: readonly StarUwOption[];
  isDisabled: (option: StarUwOption) => boolean;
  onChange: (index: number) => void;
  className: string;
  disabled?: boolean;
}) {
  const chosen = options[value];
  return (
    <span className={`relative flex items-center justify-center gap-0.5 focus-within:outline-2 focus-within:outline-ba-btn-blue ${className}`}>
      {chosen && <StarRating n={chosen.uw > 0 ? 6 + chosen.uw : chosen.star} size={18} />}
      {!disabled && <HiChevronDown className="h-3 w-3 shrink-0 text-neutral-400" aria-hidden />}
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(+e.target.value)}
        aria-label={chosen?.label}
        title={chosen?.label}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
      >
        {options.map((opt, i) => (
          <option key={i} value={i} disabled={isDisabled(opt)}>
            {opt.label}
          </option>
        ))}
      </select>
    </span>
  );
}

function SpreadsheetTableRowComponent({
  row,
  rowIndex,
  plan,
  starUwOptions,
  updatePlan,
  handleAdd,
  handleRemove,
  handleStarUw,
  handleEquip,
  screenWidth,
  hClass: { td, inp, inpNarrow, sel, L },
}: SpreadsheetTableRowProps) {
  // console.log('SpreadsheetTableRowComponent',SpreadsheetTableRowComponent)
  const isAdded = plan !== null;
  const rowBg = isAdded ? 'bg-white dark:bg-neutral-900' : 'bg-neutral-50 dark:bg-neutral-950';
  const cellId = useCallback((col: string) => `row-${rowIndex}-${col}`, [rowIndex]);
  const { t } = useTranslation('planner', { keyPrefix: 'spreadsheet' });
  const { t: tPlanner } = useTranslation('planner');
  // Unrecruited plans keep `current` at the recruit baseline, except the acquired star
  const locked = plan !== null && isUnrecruited(plan);
  // The device-wide lock keeps the current values visible but read-only
  const readOnly = useCurrentLockStore((state) => state.locked);
  const dash = (className: string, cellName: string, key?: string) => (
    <td key={key} className={className} data-cell-id={cellId(cellName)}>
      <span className="text-neutral-300 dark:text-neutral-600">-</span>
    </td>
  );
  const showIdentityColumns = screenWidth > 600;
  // Each cell carries its column group, so hiding a group is a class on the table instead of a redraw of every row
  const groupTd = columnGroupCellClasses(td);

  function starUwToIndex(star: number, uw: number): number {
    return uw > 0 ? 4 + uw : Math.max(0, star - 1);
  }

  return (
    <tr className={rowBg}>
      <td className={`${td} sticky z-10 bg-inherit`} style={{ left: L.add, width: 40, minWidth: 40, maxWidth: 40 }}>
        <input
          type="checkbox"
          checked={isAdded}
          onChange={() => {
            if (plan) {
              handleRemove(plan.uuid);
            } else {
              handleAdd(row.studentId);
            }
          }}
          className="w-3.5 h-3.5 rounded text-blue-600 cursor-pointer"
        />
      </td>

      <td className={`${td} sticky z-10 bg-inherit`} style={{ left: L.sel, width: 40, minWidth: 40, maxWidth: 40 }}>
        {plan && (
          <input type="checkbox" checked={plan.isSelected} onChange={() => updatePlan(plan.uuid, 'isSelected', !plan.isSelected)} className="w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer" />
        )}
      </td>

      <td className={`${td} sticky z-10 bg-inherit`} style={{ left: L.icon, width: 32, minWidth: 32, maxWidth: 32 }}>
        {/* The sprite icon has no intrinsic height, so a percentage height inside a table cell collapses to 0 */}
        <div className="aspect-square w-8">
          <CombatStylePortrait studentId={row.studentId} alt={row.name} className="rounded" />
        </div>
      </td>

      {showIdentityColumns && (
        <>
          <td
            className={`${td} sticky z-10 bg-inherit pl-2 text-left font-medium truncate ${isAdded ? 'text-neutral-800 dark:text-neutral-100' : 'text-neutral-400 dark:text-neutral-500'}`}
            style={{ left: L.name, width: 120, minWidth: 120, maxWidth: 120 }}
            title={row.name}
          >
            {row.name}
          </td>

          <td
            className={`${td} sticky z-10 bg-inherit pl-1 text-left truncate text-neutral-500 dark:text-neutral-400 whitespace-nowrap`}
            style={{ left: L.school, width: 70, minWidth: 70, maxWidth: 70 }}
            title={row.school}
          >
            {row.school}
          </td>
        </>
      )}

      {plan ? (
        <>
          {/* basicCurrent */}
          <td className={groupTd.basicCurrent}>
            <input
              type="checkbox"
              checked={!locked}
              aria-label={tPlanner('growthCard.recruited')}
              onChange={() => updatePlan(plan.uuid, 'recruited', locked ? undefined : false)}
              className="w-3.5 h-3.5 rounded text-blue-600 cursor-pointer"
            />
          </td>
          {locked ? (
            dash(groupTd.basicCurrent, 'level')
          ) : (
            <NumInput
              plan={plan}
              section="current"
              disabled={readOnly}
              field="level"
              value={plan.current.level}
              min={1}
              max={90}
              updatePlan={updatePlan}
              td={groupTd.basicCurrent}
              inp={inp}
              cellId={cellId('level')}
            />
          )}
          <td className={groupTd.basicCurrent}>
            <StarUwSelect
              value={starUwToIndex(plan.current.star, plan.current.uw)}
              options={starUwOptions}
              isDisabled={(opt) => (opt.uw === 0 && opt.star < row.minStar) || (locked && opt.uw > 0)}
              onChange={(index) => handleStarUw(plan.uuid, 'current', index)}
              className={sel}
              disabled={readOnly}
            />
          </td>
          {locked ? (
            dash(groupTd.basicCurrent, 'uwLevel')
          ) : (
            <NumInput
              plan={plan}
              section="current"
              field="uwLevel"
              value={plan.current.uwLevel}
              min={1}
              max={60}
              disabled={readOnly || plan.current.uw === 0}
              updatePlan={updatePlan}
              td={groupTd.basicCurrent}
              inp={inp}
              cellId={cellId('uwLevel')}
            />
          )}
          {locked ? (
            dash(groupTd.basicCurrent, 'affection')
          ) : (
            <NumInput
              plan={plan}
              section="current"
              disabled={readOnly}
              field="affection"
              value={plan.current.affection}
              min={1}
              max={100}
              updatePlan={updatePlan}
              td={groupTd.basicCurrent}
              inp={inp}
              cellId={cellId('affection')}
            />
          )}
          {locked ? (
            dash(groupTd.basicCurrent, 'affectionExp')
          ) : (
            <NumInput
              plan={plan}
              section="current"
              disabled={readOnly}
              field="affectionExp"
              value={plan.current.affectionExp}
              min={0}
              max={affectionExpToNextLevel[plan.current.affection] || 1}
              updatePlan={updatePlan}
              td={groupTd.basicCurrent}
              inp={inp}
              cellId={cellId('affectionExp')}
            />
          )}
          {/* basicTarget */}
          <NumInput plan={plan} section="target" field="level" value={plan.target.level} min={1} max={90} updatePlan={updatePlan} td={groupTd.basicTarget} inp={inp} cellId={cellId('targetLevel')} />
          <td className={groupTd.basicTarget}>
            <StarUwSelect
              value={starUwToIndex(plan.target.star, plan.target.uw)}
              options={starUwOptions}
              isDisabled={(opt) => opt.uw === 0 && opt.star < row.minStar}
              onChange={(index) => handleStarUw(plan.uuid, 'target', index)}
              className={sel}
            />
          </td>
          <NumInput
            plan={plan}
            section="target"
            field="uwLevel"
            value={plan.target.uwLevel}
            min={1}
            max={60}
            disabled={plan.target.uw === 0}
            updatePlan={updatePlan}
            td={groupTd.basicTarget}
            inp={inp}
            cellId={cellId('targetUwLevel')}
          />
          <NumInput
            plan={plan}
            section="target"
            field="affection"
            value={plan.target.affection}
            min={1}
            max={100}
            updatePlan={updatePlan}
            td={groupTd.basicTarget}
            inp={inp}
            cellId={cellId('targetAffection')}
          />
          {/* skillsCurrent */}
          {SKILLS.map((s) =>
            locked ? (
              dash(groupTd.skillsCurrent, `current-${s}`, `c-${s}`)
            ) : (
              <NumInput
                key={`c-${s}`}
                plan={plan}
                section="current"
                field={s}
                value={plan.current[s]}
                min={1}
                max={skillMax(s, plan.studentId)}
                disabled={readOnly}
                updatePlan={updatePlan}
                td={`${groupTd.skillsCurrent} ${s === 'ex' && lacksExLimitBreak(plan.current) ? WARNING_CELL : ''}`}
                title={s === 'ex' && lacksExLimitBreak(plan.current) ? tPlanner('skillsTab.exLimitBreakCurrent', { level: ENGRAVE_EX_LIMIT_BREAK }) : undefined}
                inp={inp}
                cellId={cellId(`current-${s}`)}
              />
            ),
          )}
          {/* skillsTarget */}
          {SKILLS.map((s) => (
            <NumInput
              key={`t-${s}`}
              plan={plan}
              section="target"
              field={s}
              value={plan.target[s]}
              min={1}
              max={skillMax(s, plan.studentId)}
              updatePlan={updatePlan}
              td={`${groupTd.skillsTarget} ${s === 'ex' && lacksExLimitBreak(plan.target) ? WARNING_CELL : ''}`}
              title={s === 'ex' && lacksExLimitBreak(plan.target) ? tPlanner('skillsTab.exLimitBreakTarget', { level: ENGRAVE_EX_LIMIT_BREAK }) : undefined}
              inp={inp}
              cellId={cellId(`target-${s}`)}
            />
          ))}
          {/* equipmentCurrent */}
          {([0, 1, 2] as const).map((i) =>
            locked ? (
              dash(groupTd.equipmentCurrent, `currentEquipment${i}`, `ceq-${i}`)
            ) : (
              <EquipmentInput
                key={`ceq-${i}`}
                plan={plan}
                section="current"
                disabled={readOnly}
                index={i}
                value={plan.current.equipment[i]}
                handleEquip={handleEquip}
                equip={plan.current.equipment}
                td={groupTd.equipmentCurrent}
                inp={inp}
                cellId={cellId(`currentEquipment${i}`)}
              />
            ),
          )}
          {row.hasGear && !locked ? (
            <GearInput plan={plan} section="current" disabled={readOnly} value={plan.current.gear} updatePlan={updatePlan} td={groupTd.equipmentCurrent} inp={inp} cellId={cellId('currentGear')} />
          ) : (
            <td className={groupTd.equipmentCurrent} data-cell-id={cellId('currentGear')}>
              <span className="text-neutral-300 dark:text-neutral-600">-</span>
            </td>
          )}
          {/* equipmentTarget */}
          {([0, 1, 2] as const).map((i) => (
            <EquipmentInput
              key={`teq-${i}`}
              plan={plan}
              section="target"
              index={i}
              value={plan.target.equipment[i]}
              handleEquip={handleEquip}
              equip={plan.target.equipment}
              td={groupTd.equipmentTarget}
              inp={inp}
              cellId={cellId(`targetEquipment${i}`)}
            />
          ))}
          {row.hasGear ? (
            <GearInput plan={plan} section="target" value={plan.target.gear} updatePlan={updatePlan} td={groupTd.equipmentTarget} inp={inp} cellId={cellId('targetGear')} />
          ) : (
            <td className={groupTd.equipmentTarget} data-cell-id={cellId('targetGear')}>
              <span className="text-neutral-300 dark:text-neutral-600">-</span>
            </td>
          )}
          {/* potential */}
          {(['current', 'target'] as const).map((section) => {
            const className = section === 'current' ? groupTd.potentialCurrent : groupTd.potentialTarget;
            return POTENTIAL_STATS.map((stat) => {
              const field = `potential.${stat}`;
              const key = `${section}-potential-${stat}`;
              return locked && section === 'current' ? (
                dash(className, key, key)
              ) : (
                <NumInput
                  key={key}
                  plan={plan}
                  section={section}
                  field={field}
                  value={plan[section].potential[stat]}
                  min={0}
                  max={MAX_POTENTIAL}
                  disabled={section === 'current' && readOnly}
                  updatePlan={updatePlan}
                  td={className}
                  inp={inpNarrow}
                  cellId={cellId(key)}
                />
              );
            });
          })}
          {/* engrave */}
          {(['current', 'target'] as const).map((section) => {
            const className = section === 'current' ? groupTd.engraveCurrent : groupTd.engraveTarget;
            const key = `${section}-engrave`;
            return locked && section === 'current' ? (
              dash(className, key, key)
            ) : (
              <NumInput
                key={key}
                plan={plan}
                section={section}
                field="engrave"
                value={plan[section].engrave ?? 0}
                min={0}
                max={engraveMaxOf(plan.studentId)}
                disabled={section === 'current' && readOnly}
                updatePlan={updatePlan}
                td={className}
                inp={inpNarrow}
                cellId={cellId(key)}
              />
            );
          })}
          {/* etc */}

          <td className={groupTd.etc}>
            <input
              type="text"
              value={plan.acquiredDate || ''}
              placeholder="YYYY-MM-DD"
              className={inp}
              onChange={() => {}}
              onBlur={(e) => updatePlan(plan.uuid, 'acquiredDate', e.target.value || null)}
            />
          </td>

          <td className={groupTd.etc}>
            <input
              type="checkbox"
              checked={plan.useEligmaForStar}
              onChange={() => updatePlan(plan.uuid, 'useEligmaForStar', !plan.useEligmaForStar)}
              className="w-3.5 h-3.5 rounded text-blue-600 cursor-pointer"
            />
          </td>

          <td className={groupTd.etc}>
            {plan.useEligmaForStar && (
              <PlainNumberInput
                value={plan.eligmaInfo?.price ?? null}
                min={0}
                max={5}
                className={inp}
                onChange={(val) => {
                  if (val !== null) updatePlan(plan.uuid, 'eligmaInfo', { ...plan.eligmaInfo, price: val });
                }}
              />
            )}
          </td>

          <td className={groupTd.etc}>
            {plan.useEligmaForStar && (
              <PlainNumberInput
                value={plan.eligmaInfo?.stock ?? null}
                min={0}
                max={20}
                className={inp}
                onChange={(val) => {
                  if (val !== null) updatePlan(plan.uuid, 'eligmaInfo', { ...plan.eligmaInfo, stock: val });
                }}
              />
            )}
          </td>

          <td className={groupTd.etc}></td>
        </>
      ) : (
        <NoPlanCell>{t('messages.addPlanHint')}</NoPlanCell>
      )}
    </tr>
  );
}

// Spans the shown columns. It reads the hidden groups itself, so changing the columns redraws only these cells.
function NoPlanCell({ children }: { children: ReactNode }) {
  const hidden = useTableColumnsStore((state) => state.hidden);
  return (
    <td colSpan={shownColumnSpan(hidden)} className="border-b border-neutral-100 dark:border-neutral-800 text-center text-neutral-300 dark:text-neutral-700 italic py-1">
      {children}
    </td>
  );
}

function arePropsEqual(prev: SpreadsheetTableRowProps, next: SpreadsheetTableRowProps) {
  const planEqual =
    prev.row.studentId === next.row.studentId &&
    // prev.plan === next.plan &&
    JSON.stringify(prev.plan) == JSON.stringify(next.plan) &&
    prev.screenWidth === next.screenWidth;
  if (planEqual) return true;
  return false;
}

export const SpreadsheetTableRow = memo(SpreadsheetTableRowComponent, arePropsEqual);
