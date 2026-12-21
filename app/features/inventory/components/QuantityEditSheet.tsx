// app/components/planner/inventory/QuantityEditSheet.tsx
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FaChevronLeft, FaChevronRight, FaSortAmountDown, FaSortAmountUp, FaTimes } from 'react-icons/fa';
import { RiHeartLine } from 'react-icons/ri';
import { CustomNumberInput } from '~/components/common/CustomInput';
import { GiftAffectionGroups } from '~/components/student/GiftStudentSheet';
import { type GiftStudentEntry } from '~/utils/student/giftStudents';
import { StudentAvatar } from '~/features/inventory/components/StudentAvatar';

interface PerStudentNeed {
  studentId: number;
  planUuid: string;
  isSelected: boolean;
  name: string;
  amount: number;
  /** Parts of the amount that are spent on a goal's date; the rest has no date. */
  dated?: { date: string; label?: string; amount: number }[];
}

/** What of a student's need has no date: the amount minus the dated steps. */
const restOf = (need: PerStudentNeed) => need.amount - (need.dated?.reduce((sum, step) => sum + step.amount, 0) ?? 0);

interface QuantityEditSheetProps {
  itemKey: string; // identity of the currently-shown item — used to know when to re-focus the input
  label: string;
  description?: string;
  helperText?: string;
  icon: React.ReactNode;
  value: number;
  onChange: (value: number) => void;
  onClose: () => void;
  onPrev?: () => void;
  onNext: () => void;
  // Per-plan breakdown: growth materials, or gift counts (affection EXP deficit) for gifts.
  perStudentNeeds?: PerStudentNeed[];
  growthPlanLink: (uuid: string) => string;
  onOpenGrowthPlan: () => void;
  // Toggles whether a plan counts toward the totals (same state as the plan selection in the filter bar).
  onTogglePlan: (planUuid: string) => void;
  // All users (Opart/eleph only); hides section if undefined.
  allUsers?: { studentId: number; name: string }[];
  giftStudents?: GiftStudentEntry[];
  // Resource-projection panel for items the planner models (eligma, eleph, AP, coins...).
  // Rendered at the top of the scroll area; also widens the desktop sidebar when present.
  projectionSection?: React.ReactNode;
  // Wide content (income-source settings, schedule calendar) that needs more room than the
  // docked sidebar can offer. When present, a trigger button opens it as a full-width overlay
  // that replaces the sidebar layout entirely until collapsed. Controlled by the parent so a
  // page-level entry point (e.g. a header button) can also open it directly.
  expandedContent?: React.ReactNode;
  expandedLabel?: string;
  expanded?: boolean;
  onExpandChange?: (expanded: boolean) => void;
}

// Mobile: bottom sheet; Desktop: docked sidebar. Buttons navigate between items.
export function QuantityEditSheet({
  itemKey,
  label,
  description,
  helperText,
  icon,
  value,
  onChange,
  onClose,
  onPrev,
  onNext,
  perStudentNeeds = [],
  growthPlanLink,
  onOpenGrowthPlan,
  onTogglePlan,
  allUsers,
  giftStudents,
  projectionSection,
  expandedContent,
  expandedLabel,
  expanded = false,
  onExpandChange,
}: QuantityEditSheetProps) {
  const { t } = useTranslation('planner');
  const { t: t_ui } = useTranslation('ui');
  const { t: t_students } = useTranslation('students');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
  const [sortReversed, setSortReversed] = useState(false);
  const inputId = useId();
  // By date: students with a dated step come first by their earliest date, then the rest by the largest need. By amount: the largest need first.
  const sortedNeeds = useMemo(() => {
    const firstDate = (need: PerStudentNeed) => need.dated?.map((step) => step.date).sort()[0];
    const sorted = [...perStudentNeeds].sort((a, b) => {
      if (sortBy === 'date') {
        const dateA = firstDate(a);
        const dateB = firstDate(b);
        if (dateA && dateB && dateA !== dateB) return dateA.localeCompare(dateB);
        if (dateA && !dateB) return -1;
        if (!dateA && dateB) return 1;
      }
      return b.amount - a.amount || a.name.localeCompare(b.name);
    });
    return sortReversed ? sorted.reverse() : sorted;
  }, [perStudentNeeds, sortBy, sortReversed]);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.getElementById(inputId)?.focus();
  }, [itemKey, inputId]);

  // Desktop docked sidebar has no backdrop (the grid behind it stays clickable so users can pick
  // another item without closing first) — detect outside clicks directly instead. Clicking a
  // different resource item still just switches editingKey (that click's own handler runs right
  // after this one), it doesn't get stuck closed.
  useEffect(() => {
    if (expanded) return;
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [expanded, onClose]);

  // Esc closes the sheet from anywhere — focus may sit on the grid while browsing items.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (expanded) onExpandChange?.(false);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, expanded, onExpandChange]);

  if (expanded && expandedContent) {
    return (
      <div className="fixed inset-0 z-[250] bg-black/30 flex items-center justify-center p-0 sm:p-4" onClick={() => onExpandChange?.(false)}>
        <div
          className="relative w-full sm:max-w-5xl h-[95vh] sm:h-[85vh] bg-white/90 dark:bg-neutral-900/90 backdrop-blur-sm border-t sm:border border-neutral-200 dark:border-neutral-700 rounded-t-xl sm:rounded-lg flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 p-4 pb-3 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
            <button
              onClick={() => onExpandChange?.(false)}
              className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 shrink-0"
            >
              <FaChevronLeft size={10} /> {t('itemScanner.backButton')}
            </button>
            <div className="shrink-0">{icon}</div>
            <div className="min-w-0 flex-1 text-sm font-medium text-neutral-800 dark:text-neutral-100 truncate" title={label}>
              {label}
            </div>
            <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 shrink-0" aria-label={t_ui('close')}>
              <FaTimes size={14} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">{expandedContent}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 max-sm:z-250 sm:pointer-events-none">
      <div className="absolute inset-0 bg-black/30 sm:hidden" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 sm:inset-x-auto sm:right-0 sm:top-14 sm:bottom-0 flex items-end sm:items-stretch justify-center sm:justify-end">
        <div
          ref={panelRef}
          className={`relative w-full ${
            projectionSection ? 'sm:w-104' : 'sm:w-80'
          } transition-[width] duration-200 sm:h-full min-h-[80vh] sm:min-h-0 max-h-[85vh] sm:max-h-none bg-white/90 dark:bg-neutral-900/90 backdrop-blur-sm border-t sm:border-l border-neutral-200 dark:border-neutral-700 rounded-t-xl sm:rounded-none pointer-events-auto flex flex-col`}
        >
          <div className="p-4 pb-0 shrink-0">
            <div className="flex items-center gap-3 mb-3">
              <div className="shrink-0">{icon}</div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-neutral-800 dark:text-neutral-100 truncate" title={label}>
                  {label}
                </div>
                {helperText && <div className="text-xs text-neutral-400 dark:text-neutral-500">{helperText}</div>}
              </div>
              <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 shrink-0" aria-label={t_ui('close')}>
                <FaTimes size={14} />
              </button>
            </div>

            {description && <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3 leading-relaxed">{description}</p>}

            <div className="flex items-center gap-2">
              <button
                onClick={() => onChange(Math.max(0, value - 1))}
                className="w-9 h-9 shrink-0 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800"
              >
                −
              </button>
              <CustomNumberInput
                id={inputId}
                value={value}
                min={0}
                onChange={(v) => onChange(v ?? 0)}
                className="flex-1 h-9 text-center text-base rounded border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
              <button
                onClick={() => onChange(value + 1)}
                className="w-9 h-9 shrink-0 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800"
              >
                +
              </button>
            </div>

            <div className="flex items-center justify-between mt-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
              <button
                onClick={onPrev}
                disabled={!onPrev}
                className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 disabled:opacity-30 px-2 py-1.5 rounded border border-neutral-200 dark:border-neutral-700"
              >
                <FaChevronLeft size={10} /> {t_ui('previous')}
              </button>
              <button onClick={onNext} className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 px-2 py-1.5 rounded border border-neutral-200 dark:border-neutral-700">
                {t_ui('next')} <FaChevronRight size={10} />
              </button>
            </div>
          </div>

          {/* Growth-plan / gift breakdown — scrolls independently so the controls above stay put */}
          <div className="flex-1 overflow-y-auto p-4 pt-3 min-h-0">
            {projectionSection && <div className="-mx-4 -mt-3 mb-4 border-b border-neutral-200 dark:border-neutral-800">{projectionSection}</div>}
            {expandedContent && (
              <button
                onClick={() => onExpandChange?.(true)}
                className="w-full mb-4 flex items-center justify-between px-3 py-2 text-xs font-semibold rounded border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-300 transition-colors"
              >
                {expandedLabel}
                <FaChevronRight size={10} />
              </button>
            )}
            <div className="space-y-5">
              {(!giftStudents || perStudentNeeds.length > 0) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">{t('inventory.studentNeeds', { count: perStudentNeeds.length })}</div>
                    {perStudentNeeds.length > 1 && (
                      <div className="flex shrink-0 items-center gap-2 text-[10px] font-bold">
                        {(
                          [
                            ['date', t_students('scenarioSortDate')],
                            ['amount', t('equipment.sortByAmount')],
                          ] as const
                        ).map(([value, text]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={sortBy === value}
                            onClick={() => setSortBy(value)}
                            className={sortBy === value ? 'text-neutral-700 dark:text-neutral-200' : 'text-neutral-400 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300'}
                          >
                            {text}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setSortReversed((v) => !v)}
                          title={sortReversed ? t('ui.sortOrderDesc') : t('ui.sortOrderAsc')}
                          aria-label={sortReversed ? t('ui.sortOrderDesc') : t('ui.sortOrderAsc')}
                          className="text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200"
                        >
                          {sortReversed ? <FaSortAmountUp className="h-3 w-3" /> : <FaSortAmountDown className="h-3 w-3" />}
                        </button>
                      </div>
                    )}
                  </div>
                  {perStudentNeeds.length === 0 ? (
                    <p className="text-xs text-neutral-400 dark:text-neutral-500">{t('inventory.noActivePlanNeeds')}</p>
                  ) : (
                    <table className="w-full text-xs">
                      <tbody>
                        {sortedNeeds.map((s) => (
                          <tr key={s.planUuid} className={`border-b border-neutral-50 dark:border-neutral-800/60 last:border-0 ${s.isSelected ? '' : 'opacity-50'}`}>
                            <td className="py-1.5 pr-2 w-4">
                              <input type="checkbox" checked={s.isSelected} onChange={() => onTogglePlan(s.planUuid)} className="w-3 h-3 align-middle" aria-label={s.name} />
                            </td>
                            <td className="py-1.5">
                              <Link to={growthPlanLink(s.planUuid)} onClick={onOpenGrowthPlan} className="inline-flex min-w-0 items-center gap-2 rounded hover:underline focus-visible:outline-2">
                                <span aria-hidden="true">
                                  <StudentAvatar name={s.name} studentId={s.studentId} />
                                </span>
                                <span className="truncate text-neutral-700 dark:text-neutral-200" title={s.name}>
                                  {s.name}
                                </span>
                              </Link>
                            </td>
                            {/* The dated steps keep their date and event in one column and the amounts in the next, line for line */}
                            {s.dated && s.dated.length > 0 && (
                              <td className="py-1.5 pr-3 text-right text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
                                {s.dated.map((step) => (
                                  <div key={step.date}>
                                    {step.date}
                                    {step.label ? ` ${step.label}` : ''}
                                  </div>
                                ))}
                                {restOf(s) > 0 && <div>&nbsp;</div>}
                              </td>
                            )}
                            <td colSpan={s.dated && s.dated.length > 0 ? 1 : 2} className="py-1.5 text-right font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                              {s.dated?.map((step) => (
                                <div key={step.date}>{step.amount.toLocaleString()}</div>
                              ))}
                              {(restOf(s) > 0 || !s.dated?.length) && <div>{Math.max(restOf(s), 0).toLocaleString()}</div>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {giftStudents ? (
                <div className="space-y-3 pt-3 border-t border-neutral-100 dark:border-neutral-800 first:pt-0 first:border-t-0">
                  <div className="flex items-center gap-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                    <RiHeartLine size={11} /> {t('affectionTab.giftIndex.studentsWhoLike')} ({giftStudents.length})
                  </div>
                  <GiftAffectionGroups students={giftStudents} emptyMessage={t('affectionTab.giftIndex.noStudents')} />
                </div>
              ) : (
                allUsers && (
                  <div className="space-y-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                    <div className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">{t('inventory.allUsersHeading', { count: allUsers.length })}</div>
                    {allUsers.length === 0 ? (
                      <p className="text-xs text-neutral-400 dark:text-neutral-500">{t('inventory.noUsersForGrowth')}</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {allUsers.map((s) => (
                          <StudentAvatar key={s.studentId} name={s.name} studentId={s.studentId} />
                        ))}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
