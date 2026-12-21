// app/components/planner/inventory/InventoryFilterBar.tsx
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ClearableInput } from '~/components/common/ClearableInput';
import { FaInfoCircle } from 'react-icons/fa';
import { HiArrowNarrowUp, HiSearch } from 'react-icons/hi';
import { HiChevronDown, HiOutlineAdjustmentsHorizontal, HiXMark } from 'react-icons/hi2';
import { RiCharacterRecognitionLine } from 'react-icons/ri';
import { Link } from 'react-router';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { ChipIconFilter, ChipItemIcon } from '~/components/common/ChipItemIcon';
import type { CheckboxSelectOption } from '~/components/common/CheckboxSelect';
import { LabeledFilter } from '~/components/common/LabeledFilter';
import { ToggleButton } from '~/components/common/ToggleButton';
import type { GrowthPlan } from '~/store/planner/useGlobalStore';
import type { Student, StudentData } from '~/types/plannerData';
import { BD_NOTE_GRADE_LABEL, type BdNoteGrade } from '~/features/inventory/logic/bdNoteSchool';
import { planHasGrowthTarget } from '~/utils/calculatedGrowthNeeds';
import { RARITY_BG_CLASSES, SQUAD_TYPE_COLORS } from '~/utils/gameColors';
import { SegmentedToggle } from '~/components/common/SegmentedToggle';
import type { FacetSummary, FilterKey } from '~/features/inventory/logic/entryFilters';
import { TYPE_DISPLAY_ORDER, type DisplayMode, type SortKey } from '~/features/inventory/logic/inventoryDashboard';
import type { ItemType } from '~/utils/itemType';
import type { InventoryView } from '~/features/inventory/logic/viewPreferences';

const DISPLAY_MODE_OPTIONS: DisplayMode[] = ['owned', 'needed', 'diff', 'deficit'];

/** Icon grid, spreadsheet, or the two-axis matrix of a single item type. */

// Reuse existing translation keys instead of duplicating item-type names — these all exist in
// game.json (flat) or planner.json (nested).
export function useTypeLabel(): Record<ItemType, string> {
  const { t: t_game } = useTranslation('game');
  const { t: t_planner } = useTranslation('planner');
  return {
    Gem: t_game('pyroxene'),
    Credit: t_game('credit'),
    SecretStone: t_game('eleph'),
    Favor: t_game('gift'),
    Opart: t_game('opart'),
    ExpGrowth: t_planner('common.normalReport'),
    Equipment: t_game('equipment'),
    TechNote: t_planner('label.techNote'),
    TacticalBD: t_planner('label.tacticalBD'),
    Material: t_planner('label.material'),
    Coin: t_game('coin'),
    Furniture: t_planner('label.furniture'),
    AP: t_planner('common.ap'),
  };
}

function useSortOptions(): { value: SortKey; label: string }[] {
  const { t: t_planner } = useTranslation('planner');
  return [
    { value: 'type', label: t_planner('inventory.sortByType') },
    { value: 'rarity', label: t_planner('ui.sortByRarity') },
    { value: 'id', label: 'ID' },
    { value: 'owned', label: t_planner('label.owned') },
    { value: 'deficit', label: t_planner('equipment.summaryTabRemaining') },
  ];
}

function useTacticRoleOptions(): CheckboxSelectOption<Student['TacticRole']>[] {
  const { t: t_game } = useTranslation('game');
  return useMemo(
    () => [
      { value: 'DamageDealer', label: t_game('tactic_roles.damageDealer') },
      { value: 'Healer', label: t_game('tactic_roles.healer') },
      { value: 'Supporter', label: t_game('tactic_roles.supporter') },
      { value: 'Tanker', label: t_game('tactic_roles.tanker') },
      { value: 'Vehicle', label: t_game('tactic_roles.vehicle') },
    ],
    [t_game],
  );
}

function useSquadTypeOptions(): CheckboxSelectOption<Student['SquadType']>[] {
  const { t: t_game } = useTranslation('game');
  return useMemo(
    () => [
      { value: 'Main', label: t_game('squad_type.main'), color: SQUAD_TYPE_COLORS.Main },
      { value: 'Support', label: t_game('squad_type.support'), color: SQUAD_TYPE_COLORS.Support },
    ],
    [t_game],
  );
}

/** One attribute filter shown as chips, with the option values erased to strings for rendering. */
interface ChipGroup {
  key: FilterKey;
  label: string;
  chips: { option: CheckboxSelectOption<string>; pressed: boolean; toggle: () => void; only: () => void }[];
  selectedLabels: string[];
  clear: () => void;
}

// No chip chosen means every option, so pressing a single chip shows only that option.
function chipGroup<T extends string>(key: FilterKey, label: string, options: CheckboxSelectOption<T>[], selected: ReadonlySet<T>, onChange: (values: Set<T>) => void): ChipGroup {
  const toggle = (value: T) => {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange(next);
  };
  return {
    key,
    label,
    chips: options.map((option) => ({ option, pressed: selected.has(option.value), toggle: () => toggle(option.value), only: () => onChange(new Set([option.value])) })),
    selectedLabels: options.filter((option) => selected.has(option.value)).map((option) => option.label),
    clear: () => onChange(new Set()),
  };
}

// Same chip look as the student list filters.
// Chips that draw an item icon keep its colored background, so they show the selection with a ring instead of a fill.
export const chipClass = (pressed: boolean, dimmed: boolean, hasIcon = false) =>
  `inline-flex min-h-7 touch-manipulation items-center gap-1 rounded border py-0.5 text-xs ${hasIcon ? 'pl-1 pr-2' : 'px-2'} ${pressed ? (hasIcon ? 'border-ba-btn-blue-dark ring-1 ring-ba-btn-blue dark:border-ba-btn-blue' : 'border-ba-btn-blue bg-ba-btn-blue text-neutral-900') : 'border-neutral-300 dark:border-neutral-600'} ${dimmed ? 'opacity-50' : ''}`;

function SwatchDot({ option }: { option: CheckboxSelectOption<string> }) {
  if (option.colorClassName) return <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${option.colorClassName}`} />;
  if (option.color) return <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />;
  return null;
}

interface InventoryFilterBarProps {
  searchQuery: string;
  onChangeSearchQuery: (v: string) => void;
  selectedTypes: Set<ItemType>;
  onChangeTypes: (types: Set<ItemType>) => void;
  // Shortcut to the item scanner (/scanner/item) for auto-filling owned amounts from screenshots.
  scannerLink: string;
  /** Party plans that are not over: how many count and how many there are. Links to the content view where they are edited. */
  raidPlanCount: { included: number; total: number };
  raidPlanLink: string;
  sortBy: SortKey;
  onChangeSortBy: (v: SortKey) => void;
  showTarget: boolean;
  onToggleShowTarget: (v: boolean) => void;
  onlyNonZero: boolean;
  onToggleOnlyNonZero: (v: boolean) => void;
  carryUp: boolean;
  onToggleCarryUp: (v: boolean) => void;
  displayMode: DisplayMode;
  onChangeDisplayMode: (v: DisplayMode) => void;
  includeIncome: boolean;
  onToggleIncludeIncome: (v: boolean) => void;
  /** Opens the trial auto estimate of unplanned events. */
  onOpenAutoIncome: () => void;
  growthPlans: GrowthPlan[];
  students: StudentData;
  onTogglePlan: (uuid: string) => void;
  onSelectAllPlans: (selected: boolean) => void;
  /** A single matrix-capable item type is picked, so the matrix layout can be offered. */
  matrixAvailable: boolean;
  view: InventoryView;
  onChangeView: (view: InventoryView) => void;
  groupByStudent: boolean;
  onChangeGroupByStudent: (byStudent: boolean) => void;
  /** Table view: list only the items the plans need, or every item. */
  neededOnly: boolean;
  /** The view lists items its own way (student sections, matrix, grid without goals), so the choice does nothing there. */
  neededOnlyDisabled: boolean;
  onChangeNeededOnly: (neededOnly: boolean) => void;
  // School/role/squad apply to any entry carrying that attribute (eleph always; school also
  // applies to BD/tech notes) — entries without the attribute simply bypass the filter.
  schoolOptions: CheckboxSelectOption<string>[];
  selectedSchools: Set<string>;
  onChangeSchools: (v: Set<string>) => void;
  selectedRoles: Set<Student['TacticRole']>;
  onChangeRoles: (v: Set<Student['TacticRole']>) => void;
  selectedSquads: Set<Student['SquadType']>;
  onChangeSquads: (v: Set<Student['SquadType']>) => void;
  // Raw ShopCategoryType / TagsStr values that actually appear in the catalog — see
  // inventoryDashboard.ts for why these aren't translated/labeled beyond the raw enum name.
  shopCategoryOptions: CheckboxSelectOption<string>[];
  selectedShopCategories: Set<string>;
  onChangeShopCategories: (v: Set<string>) => void;
  tagOptions: CheckboxSelectOption<string>[];
  selectedTags: Set<string>;
  onChangeTags: (v: Set<string>) => void;
  rarityOptions: CheckboxSelectOption<string>[];
  selectedRarities: Set<string>;
  onChangeRarities: (v: Set<string>) => void;
  /** Per filter option: how many items it matches under the other filters. */
  facets: FacetSummary;
  renderItemIcon: (key: string, size: number, amount: number) => ReactNode;
}

export function InventoryFilterBar({
  searchQuery,
  onChangeSearchQuery,
  selectedTypes,
  onChangeTypes,
  scannerLink,
  raidPlanCount,
  raidPlanLink,
  sortBy,
  onChangeSortBy,
  showTarget,
  onToggleShowTarget,
  onlyNonZero,
  onToggleOnlyNonZero,
  carryUp,
  onToggleCarryUp,
  displayMode,
  onChangeDisplayMode,
  includeIncome,
  onToggleIncludeIncome,
  onOpenAutoIncome,
  growthPlans,
  students,
  onTogglePlan,
  onSelectAllPlans,
  matrixAvailable,
  view,
  onChangeView,
  groupByStudent,
  onChangeGroupByStudent,
  neededOnly,
  neededOnlyDisabled,
  onChangeNeededOnly,
  schoolOptions,
  selectedSchools,
  onChangeSchools,
  selectedRoles,
  onChangeRoles,
  selectedSquads,
  onChangeSquads,
  shopCategoryOptions,
  selectedShopCategories,
  onChangeShopCategories,
  tagOptions,
  selectedTags,
  onChangeTags,
  rarityOptions,
  selectedRarities,
  onChangeRarities,
  facets,
  renderItemIcon,
}: InventoryFilterBarProps) {
  const { t: t_planner } = useTranslation('planner');
  const { t: t_mypage } = useTranslation('mypage');
  const { t: t_ui } = useTranslation('ui');
  const { t: t_game } = useTranslation('game');
  const { t: t_students } = useTranslation('students');
  const { t: t_resources } = useTranslation('resources');
  const [showPlanPicker, setShowPlanPicker] = useState(false);
  // The attribute group whose chips are listed below the group buttons.
  const [openGroup, setOpenGroup] = useState<FilterKey | null>(null);
  // The filter chips fold away like the student list; the active filters stay listed while folded.
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The sheet always compares with the goals, so its target controls stay on without the toggle.
  // The sheet compares with the goals and the outlook picks out what they lack, so both use them without the toggle.
  const targetActive = showTarget || view === 'table' || view === 'outlook';
  // Plans with no growth target at all (current === target everywhere) are noise in the picker —
  // they never contribute any material need, so hide them entirely instead of listing empty plans.
  const plansWithTarget = useMemo(() => growthPlans.filter((p) => planHasGrowthTarget(p, students)), [growthPlans, students]);
  const selectedCount = plansWithTarget.filter((p) => p.isSelected).length;

  const typeLabel = useTypeLabel();
  const typeOptions = useMemo<CheckboxSelectOption<ItemType>[]>(() => TYPE_DISPLAY_ORDER.map((t) => ({ value: t, label: typeLabel[t] })), [typeLabel]);
  const sortOptions = useSortOptions();
  const tacticRoleOptions = useTacticRoleOptions();
  const squadTypeOptions = useSquadTypeOptions();
  // rarityOptions come in with numeric-string values (0=N..3=SSR) — relabel with the game's tier names.
  const rarityLabelOptions = useMemo(
    () =>
      rarityOptions.map((o) => {
        const grade = Number(o.value) as BdNoteGrade;
        return { ...o, label: BD_NOTE_GRADE_LABEL[grade] ?? o.label, colorClassName: RARITY_BG_CLASSES[grade] };
      }),
    [rarityOptions],
  );

  // The item type is the filter used most, so its chips stay visible; the rest open one group at a time.
  const typeGroup = chipGroup('types', t_planner('cardmatch.label.type'), typeOptions, selectedTypes, onChangeTypes);
  const attributeGroups = [
    chipGroup('schools', t_game('school'), schoolOptions, selectedSchools, onChangeSchools),
    chipGroup('rarities', t_planner('ui.sortByRarity'), rarityLabelOptions, selectedRarities, onChangeRarities),
    chipGroup('roles', t_game('tactic_role'), tacticRoleOptions, selectedRoles, onChangeRoles),
    chipGroup('squads', `${t_game('squad_type.main')} / ${t_game('squad_type.support')}`, squadTypeOptions, selectedSquads, onChangeSquads),
    chipGroup('shopCategories', 'ShopCategory', shopCategoryOptions, selectedShopCategories, onChangeShopCategories),
    chipGroup('tags', 'Tag', tagOptions, selectedTags, onChangeTags),
  ].filter((group) => group.chips.length > 0 || group.selectedLabels.length > 0);
  const activeGroups = [typeGroup, ...attributeGroups].filter((group) => group.selectedLabels.length > 0);
  const openedGroup = attributeGroups.find((group) => group.key === openGroup);
  const renderChips = (group: ChipGroup) =>
    group.chips.map(({ option, pressed, toggle, only }) => {
      const count = facets.counts[group.key][option.value] ?? 0;
      // Options with a color swatch (rarity, squad) keep it; the others show their representative item.
      const iconKey = option.color || option.colorClassName ? undefined : facets.icons[group.key][option.value];
      const icon = iconKey ? renderItemIcon(iconKey, 5, 0) : null;
      return (
        <button key={option.value} type="button" aria-pressed={pressed} onClick={toggle} onDoubleClick={only} className={chipClass(pressed, count === 0 && !pressed, icon !== null)}>
          {icon !== null && <ChipItemIcon picked={pressed}>{icon}</ChipItemIcon>}
          <SwatchDot option={option} />
          {option.label}
          <span className="tabular-nums opacity-60">{count}</span>
        </button>
      );
    });

  return (
    <div className="space-y-3 pb-3 mb-3 border-b border-neutral-100 dark:border-neutral-800">
      <ChipIconFilter />
      <div className="relative w-full sm:w-64">
        <HiSearch className="absolute left-2 top-1/2 -translate-y-1/2 text-neutral-400" size={14} />
        <ClearableInput
          type="text"
          value={searchQuery}
          onValueChange={onChangeSearchQuery}
          placeholder={t_planner('gacha.result_view.search_placeholder')}
          className="w-full pl-7 pr-8 py-1.5 text-sm rounded-md border border-neutral-300 dark:border-neutral-600 bg-transparent dark:bg-neutral-700 text-neutral-900 dark:text-white placeholder:text-neutral-400"
        />
      </div>
      {/* Core controls — always visible; attribute filters live in the modal below */}
      <div className="flex flex-wrap items-end gap-2">
        {/* The outlook keeps its own order; the select stays in place (disabled) so the row doesn't shift between views. */}
        <LabeledFilter label={t_mypage('raids.filters.sort')}>
          <select
            value={sortBy}
            onChange={(e) => onChangeSortBy(e.target.value as SortKey)}
            disabled={view === 'outlook'}
            className="w-full rounded-md border border-neutral-300 dark:border-neutral-600 bg-transparent dark:bg-neutral-700 text-sm ios-compact-14 p-1 text-neutral-900 dark:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sortOptions
              .filter((o) => o.value !== 'deficit' || showTarget)
              .map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
          </select>
        </LabeledFilter>
        <SegmentedToggle
          options={[
            { value: 'grid' as const, label: t_planner('materialTable.view.grid') },
            { value: 'table' as const, label: t_ui('table') },
            ...(matrixAvailable ? [{ value: 'matrix' as const, label: t_planner('materialTable.view.matrix') }] : []),
            { value: 'outlook' as const, label: t_planner('outlook.title') },
          ]}
          value={view}
          onChange={onChangeView}
        />
        {/* Student sections need the goals, which the sheet always compares with. */}
        {view !== 'matrix' && view !== 'outlook' && targetActive && (
          <SegmentedToggle
            options={[
              { value: 'type', label: t_planner('inventory.groupByType') },
              { value: 'student', label: t_resources('studentGoals.byStudent') },
            ]}
            value={groupByStudent ? 'student' : 'type'}
            onChange={(value) => onChangeGroupByStudent(value === 'student')}
          />
        )}
        {/* Icon-only buttons with the caption above, like the sort select, so the row stays short on phones */}
        <LabeledFilter label={t_ui('filter')}>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="inventory-filters"
            aria-label={t_ui('filter')}
            title={t_ui('filter')}
            onClick={() => setFiltersOpen(!filtersOpen)}
            className={`flex h-7 w-fit items-center gap-1 rounded border px-2 text-xs transition-colors ${filtersOpen ? 'border-neutral-900 dark:border-neutral-100' : 'border-neutral-300 text-neutral-600 hover:border-blue-400 hover:text-blue-600 dark:border-neutral-600 dark:text-neutral-300 dark:hover:text-blue-300'}`}
          >
            <HiOutlineAdjustmentsHorizontal className="h-3.5 w-3.5" aria-hidden />
            {activeGroups.length > 0 && <span className="tabular-nums text-neutral-500 dark:text-neutral-400">{activeGroups.length}</span>}
          </button>
        </LabeledFilter>
        <LabeledFilter label={t_planner('itemScanner.title')}>
          <Link
            to={scannerLink}
            reloadDocument
            aria-label={t_planner('itemScanner.title')}
            title={t_planner('itemScanner.title')}
            className="flex h-7 w-fit items-center rounded border border-neutral-300 px-2 text-neutral-600 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-neutral-600 dark:text-neutral-300 dark:hover:text-blue-300"
          >
            <RiCharacterRecognitionLine className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </LabeledFilter>
      </div>

      {(filtersOpen || activeGroups.length > 0) && (
        <div className="space-y-2">
          {filtersOpen && (
            <div id="inventory-filters" className="space-y-2">
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-xs text-neutral-500 dark:text-neutral-400">{typeGroup.label}</span>
                <button type="button" aria-pressed={selectedTypes.size === 0} onClick={typeGroup.clear} className={chipClass(selectedTypes.size === 0, false)}>
                  {t_ui('all')}
                </button>
                {renderChips(typeGroup)}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {attributeGroups.map((group) => {
                  const isOpen = openGroup === group.key;
                  const active = group.selectedLabels.length > 0;
                  return (
                    <button
                      key={group.key}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls="inventory-filter-options"
                      onClick={() => setOpenGroup(isOpen ? null : group.key)}
                      className={`flex min-h-7 min-w-0 items-center gap-1 border-b py-0.5 text-xs ${isOpen ? 'border-ba-btn-blue-dark dark:border-ba-btn-blue' : 'border-neutral-200 dark:border-neutral-800'}`}
                    >
                      <span className={active ? 'font-medium' : 'text-neutral-600 dark:text-neutral-400'}>
                        {group.label}
                        {active && <>: {group.selectedLabels.length === 1 ? group.selectedLabels[0] : group.selectedLabels.length}</>}
                      </span>
                      <HiChevronDown className={`h-3 w-3 shrink-0 text-neutral-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {/* While the filters are open this row keeps one line of space, so choosing or clearing filters does not shift the page. */}
          {(filtersOpen || activeGroups.length > 0) && (
            <div className="flex min-h-7 flex-wrap items-center gap-2" aria-label={t_students('activeFilters')}>
              {activeGroups.map((group) => {
                const label = `${group.label}: ${group.selectedLabels.join(' / ')}`;
                return (
                  <button
                    key={group.key}
                    type="button"
                    onClick={group.clear}
                    aria-label={t_students('removeFilter', { filter: label })}
                    className="inline-flex min-h-7 items-center gap-1 rounded bg-neutral-100 px-2 text-xs dark:bg-neutral-800"
                  >
                    {label}
                    <HiXMark className="h-4 w-4" aria-hidden />
                  </button>
                );
              })}
              {activeGroups.length > 1 && (
                <button
                  type="button"
                  onClick={() => activeGroups.forEach((group) => group.clear())}
                  className="inline-flex min-h-7 items-center gap-1 rounded border border-neutral-300 px-2 text-xs text-neutral-600 hover:border-ba-btn-blue dark:border-neutral-600 dark:text-neutral-300"
                >
                  {t_ui('reset')}
                  <HiXMark className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          )}
          {filtersOpen && openedGroup && (
            <div id="inventory-filter-options" className="flex flex-wrap items-center gap-1 py-1">
              {renderChips(openedGroup)}
            </div>
          )}
        </div>
      )}

      {/* Target/goal section — visually separated so it doesn't compete with the attribute filters */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {/* Always first so it keeps its place across views; disabled where the view lists items its own way. */}
        <SegmentedToggle
          options={[
            { value: 'needed', label: t_planner('ui.inventoryFilterNeeded') },
            { value: 'all', label: t_planner('ui.inventoryFilterAll') },
          ]}
          value={neededOnly ? 'needed' : 'all'}
          onChange={(value) => onChangeNeededOnly(value === 'needed')}
          disabled={neededOnlyDisabled}
        />
        {view !== 'table' && view !== 'outlook' && (
          <ToggleButton active={showTarget} onClick={() => onToggleShowTarget(!showTarget)}>
            {t_planner('inventory.targetComparison')}
          </ToggleButton>
        )}
        {view !== 'outlook' && (
          <ToggleButton active={onlyNonZero} onClick={() => onToggleOnlyNonZero(!onlyNonZero)}>
            {t_planner('inventory.onlyOwned')}
          </ToggleButton>
        )}
        <ToggleButton active={carryUp} onClick={() => onToggleCarryUp(!carryUp)}>
          <span className="flex items-center gap-1">
            <HiArrowNarrowUp size={12} />
            {t_planner('ui.carryUp')}
            <Tooltip placement="top" trigger={['hover', 'click']} overlay={<span className="block max-w-xs text-[11px] leading-relaxed">{t_planner('ui.carryUpTooltip')}</span>}>
              <span onClick={(e) => e.stopPropagation()} className="cursor-pointer opacity-60 hover:opacity-100 inline-flex items-center">
                <FaInfoCircle size={11} />
              </span>
            </Tooltip>
          </span>
        </ToggleButton>
        {showTarget && (view === 'grid' || view === 'matrix') && (
          <>
            <select
              value={displayMode}
              onChange={(e) => onChangeDisplayMode(e.target.value as DisplayMode)}
              className="rounded-md border border-neutral-300 dark:border-neutral-600 bg-transparent dark:bg-neutral-700 text-xs ios-compact-12 p-1 text-neutral-900 dark:text-white"
            >
              {DISPLAY_MODE_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {t_planner(`inventory.displayMode.${m}`)}
                </option>
              ))}
            </select>
            <ToggleButton active={includeIncome} onClick={() => onToggleIncludeIncome(!includeIncome)}>
              <span className="flex items-center gap-1">
                {t_planner('inventory.includeExpectedIncome')}
                <Tooltip
                  placement="top"
                  trigger={['hover', 'click']}
                  overlay={<span className="block max-w-xs text-[11px] leading-relaxed">{t_planner('inventory.includeExpectedIncomeTooltip')}</span>}
                >
                  <span onClick={(e) => e.stopPropagation()} className="cursor-pointer opacity-60 hover:opacity-100 inline-flex items-center">
                    <FaInfoCircle size={11} />
                  </span>
                </Tooltip>
              </span>
            </ToggleButton>
            {includeIncome && (
              <button onClick={onOpenAutoIncome} className="text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap">
                {t_planner('inventory.autoIncome.open')}
              </button>
            )}
          </>
        )}
        {targetActive && (
          <>
            <button onClick={() => setShowPlanPicker((v) => !v)} className="text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap">
              {t_planner('inventory.selectPlans', { selected: selectedCount, total: plansWithTarget.length })}
            </button>
            {raidPlanCount.total > 0 && (
              <Link to={raidPlanLink} className="text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap">
                {t_mypage('raids.plan.title')} ({raidPlanCount.included}/{raidPlanCount.total})
              </Link>
            )}
          </>
        )}
      </div>
      {targetActive && showPlanPicker && (
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => onSelectAllPlans(true)} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
            {t_ui('selectAll')}
          </button>
          <button onClick={() => onSelectAllPlans(false)} className="text-xs text-neutral-400 hover:underline">
            {t_ui('deselectAll')}
          </button>
          <div className="flex flex-wrap justify-center gap-1.5">
            {plansWithTarget.length === 0 && <span className="text-xs text-neutral-400 dark:text-neutral-500">{t_planner('ui.noStudentGrowthPlan')}</span>}
            {plansWithTarget.map((p) => {
              const name = p.studentId ? (students[p.studentId]?.Name ?? `#${p.studentId}`) : t_ui('none');
              return (
                <label key={p.uuid} className="flex items-center gap-1 text-xs px-1.5 py-0.5 rounded border border-neutral-200 dark:border-neutral-700 cursor-pointer">
                  <input type="checkbox" checked={p.isSelected ?? false} onChange={() => onTogglePlan(p.uuid)} className="w-3 h-3" />
                  {name}
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
