// app/components/planner/inventory/QuantityEditSheet.tsx
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FaChevronLeft, FaChevronRight, FaSortAmountDown, FaSortAmountUp, FaTimes } from 'react-icons/fa';
import { RiHeartLine } from 'react-icons/ri';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import { GiftAffectionGroups } from '~/components/student/GiftStudentSheet';
import { type GiftStudentEntry } from '~/utils/student/giftStudents';
import { StudentAvatar } from '~/features/inventory/components/StudentAvatar';
import { useDialogKeys } from '~/hooks/useDialogKeys';
import { IconButton } from '~/components/ui/IconButton';
import { roundTo } from '~/utils/formatAmount';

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
  icon: React.ReactNode;
  value: number;
  /** What the selected plans need in total. */
  needed: number;
  /** Everything expected to come in over the planning period; null while it is not known. */
  expectedIncome: number | null;
  /** Names the income together with its period. */
  incomeLabel: string;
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
  /** Desktop docked width in px (the default for the sheet's content); the left edge can be dragged to change it. */
  widthPx: number;
  onWidthChange: (widthPx: number) => void;
  /** A dialog is open on top: its clicks and Esc belong to it, so they do not close the sheet. */
  covered?: boolean;
}

/** Smallest docked sidebar width in px, and the strip of the window kept free so its drag edge stays reachable. */
const MIN_SHEET_WIDTH = 288;
const SHEET_EDGE_GAP = 80;

// Mobile: bottom sheet; Desktop: docked sidebar. Buttons navigate between items.
export function QuantityEditSheet({
  itemKey,
  label,
  description,
  icon,
  value,
  needed,
  expectedIncome,
  incomeLabel,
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
  widthPx,
  onWidthChange,
  covered = false,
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
  const [resizing, setResizing] = useState(false);

  // Drag the left edge of the docked sidebar to resize it. The width is measured from the right edge of the window and
  // written straight to the --sheet-w variable (one write per frame, no React render); it is committed on release.
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setResizing(true);
    let width = widthPx;
    let frame = 0;
    const onMove = (ev: PointerEvent) => {
      width = Math.round(Math.min(Math.max(window.innerWidth - ev.clientX, MIN_SHEET_WIDTH), window.innerWidth - SHEET_EDGE_GAP));
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        document.documentElement.style.setProperty('--sheet-w', `${width}px`);
      });
    };
    const onUp = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setResizing(false);
      onWidthChange(width);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    document.getElementById(inputId)?.focus();
  }, [itemKey, inputId]);

  // Desktop docked sidebar has no backdrop (the grid behind it stays clickable so users can pick
  // another item without closing first) — detect outside clicks directly instead. Clicking a
  // different resource item still just switches editingKey (that click's own handler runs right
  // after this one), it doesn't get stuck closed.
  useEffect(() => {
    if (expanded || covered) return;
    const onPointerDown = (e: MouseEvent) => {
      // Tooltips opened from the sheet render outside of it.
      if (e.target instanceof Element && e.target.closest('.rc-tooltip')) return;
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [expanded, covered, onClose]);

  // Esc closes the sheet from anywhere — focus may sit on the grid while browsing items.
  useDialogKeys(!covered, () => {
    if (expanded) onExpandChange?.(false);
    else onClose();
  });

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
            <IconButton onClick={onClose} label={t_ui('close')}>
              <FaTimes size={14} />
            </IconButton>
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
          className={`relative w-full sm:w-(--sheet-w) ${resizing ? '' : 'transition-[width] duration-200'} sm:h-full min-h-[80vh] sm:min-h-0 max-h-[85vh] sm:max-h-none bg-white dark:bg-neutral-900 border-t sm:border-l border-neutral-200 dark:border-neutral-700 rounded-t-xl sm:rounded-none pointer-events-auto flex flex-col`}
        >
          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={startResize}
            className={`absolute inset-y-0 left-0 z-10 hidden w-1.5 -translate-x-1/2 cursor-col-resize touch-none sm:block hover:bg-blue-400/40 ${resizing ? 'bg-blue-400/40' : ''}`}
          />
          <div className="p-4 pb-0 shrink-0">
            <div className="flex items-center gap-3 mb-2">
              <div className="shrink-0">{icon}</div>
              <div className="flex-1 min-w-0 text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate" title={label}>
                {label}
              </div>
              <div className="flex shrink-0 items-center">
                <IconButton onClick={onPrev} disabled={!onPrev} label={t_ui('previous')} size="md">
                  <FaChevronLeft size={12} />
                </IconButton>
                <IconButton onClick={onNext} label={t_ui('next')} size="md">
                  <FaChevronRight size={12} />
                </IconButton>
                <IconButton onClick={onClose} label={t_ui('close')} size="md">
                  <FaTimes size={14} />
                </IconButton>
              </div>
            </div>

            {description && <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3 leading-relaxed">{description}</p>}

            <div className="flex items-center gap-2">
              <IconButton onClick={() => onChange(Math.max(0, value - 1))} label="-1" variant="outline" size="md">
                −
              </IconButton>
              <PlainNumberInput
                id={inputId}
                value={value}
                min={0}
                onChange={(v) => onChange(v ?? 0)}
                aria-label={t('inventory.displayMode.owned')}
                className="min-w-0 flex-1 h-8 text-center text-base rounded-control border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
              <IconButton onClick={() => onChange(value + 1)} label="+1" variant="outline" size="md">
                +
              </IconButton>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-x-3 border-b border-neutral-200 pb-3 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              <div>
                {t('equipment.summaryTabTotal')}
                <div className="text-sm font-bold tabular-nums text-neutral-900 dark:text-neutral-100">{Math.ceil(needed).toLocaleString()}</div>
              </div>
              <div>
                {incomeLabel}
                <div className="text-sm font-bold tabular-nums text-neutral-900 dark:text-neutral-100">
                  {expectedIncome === null ? '–' : `+${roundTo(expectedIncome, expectedIncome < 10 ? 1 : 0).toLocaleString()}`}
                </div>
              </div>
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
                        <IconButton onClick={() => setSortReversed((v) => !v)} label={sortReversed ? t('ui.sortOrderDesc') : t('ui.sortOrderAsc')} size="xs">
                          {sortReversed ? <FaSortAmountUp className="h-3 w-3" /> : <FaSortAmountDown className="h-3 w-3" />}
                        </IconButton>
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
                                {s.dated.map((step, index) => (
                                  <div key={index}>
                                    {step.date}
                                    {step.label ? ` ${step.label}` : ''}
                                  </div>
                                ))}
                                {restOf(s) > 0 && <div>&nbsp;</div>}
                              </td>
                            )}
                            <td colSpan={s.dated && s.dated.length > 0 ? 1 : 2} className="py-1.5 text-right font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                              {s.dated?.map((step, index) => (
                                <div key={index}>{step.amount.toLocaleString()}</div>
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
