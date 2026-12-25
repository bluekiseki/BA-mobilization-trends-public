// app/components/planner/FloatingCurrencyStatus.tsx
import { useState, useRef, useEffect } from 'react';
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react';
import { ItemIcon } from '../../../components/item/Icon';
import type { EventData, IconData, TransactionEntry, StudentData } from '~/types/plannerData';
import { getFreeStudentID } from '../logic/getFreeStudentId';
import { CurrencyStatus } from './CurrencyStatus';
import { FinalResultsDisplay } from './FinalResultsDisplay';
import { IoMdClose } from 'react-icons/io';
import { useTranslation } from 'react-i18next';
import { FiSearch } from 'react-icons/fi';
import type { WithNonNullable } from '~/utils/WithNonNullable';
import { useDialogKeys } from '~/hooks/useDialogKeys';
import { IconButton } from '~/components/ui/IconButton';

interface FloatingCurrencyStatusProps {
  eventId: number;
  eventData: WithNonNullable<EventData, 'currency'>;
  iconData: IconData;
  ownedCurrency: Record<number, number>; // for CurrencyStatus
  setOwnedCurrency: React.Dispatch<React.SetStateAction<Record<number, number>>>; // for CurrencyStatus
  remainingCurrency: Record<string, number>; // For display at scale/extension
  acquiredItemsResult: {
    totalItems: Record<
      string,
      {
        amount: number;
        isBonusApplied: boolean;
      }
    >;
    transactions: TransactionEntry[];
    totalApUsed: number;
  } | null; // for FinalResultsDisplay
  allStudents?: StudentData;
}

// Horizontal drag distance (px) required to toggle the collapsed state
const SWIPE_THRESHOLD = 40;
// Width (px) of the strip that stays visible while collapsed
const PEEK_WIDTH = 28;

const getShowItems = (eventData: WithNonNullable<EventData, 'currency'>, remainingCurrency: Record<number, number>) => {
  const items = eventData.currency
    .filter((currency) => currency.EventContentItemType != 7) // Exclusion of Type 7 (e.g., Event Points)
    .map((currency) => ({
      type: 'Item',
      id: currency.ItemUniqueId,
      amount: remainingCurrency[currency.ItemUniqueId] || 0,
    }));

  const freeStudentID = getFreeStudentID(eventData);
  if (freeStudentID) {
    items.push({
      id: freeStudentID,
      type: 'Item',
      amount: remainingCurrency[freeStudentID] || 0,
    });
  }
  return items;
};

export const FloatingCurrencyStatus = ({
  // eventId,
  eventData,
  iconData,
  ownedCurrency,
  setOwnedCurrency,
  remainingCurrency,
  acquiredItemsResult,
  allStudents,
}: FloatingCurrencyStatusProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const [isHidden, setIsHidden] = useState(false);
  const [dragX, setDragX] = useState(0);
  const dragRef = useRef<{ startX: number; moved: boolean } | null>(null);

  const { t } = useTranslation('planner');
  const { t: t_ui } = useTranslation('ui');

  const showItems = getShowItems(eventData, remainingCurrency);

  //Close Modal External Click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(event.target as Node)) {
        setIsExpanded(false);
      }
    };
    if (isExpanded) {
      document.addEventListener('mousedown', handleClickOutside);
    } else {
      document.removeEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExpanded]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = { startX: e.clientX, moved: false };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 5) {
      drag.moved = true;
      // Capture only once a drag starts; capturing on pointerdown retargets the click and breaks child buttons
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    // Only allow dragging toward the hide direction (right) or the show direction (left)
    setDragX(isHidden ? Math.min(0, dx) : Math.max(0, dx));
  };

  const handlePointerEnd = () => {
    const drag = dragRef.current;
    if (!drag) return;
    if (!isHidden && dragX > SWIPE_THRESHOLD) setIsHidden(true);
    else if (isHidden && dragX < -SWIPE_THRESHOLD) setIsHidden(false);
    setDragX(0);
    // Keep `moved` until the trailing click event has been handled
    setTimeout(() => {
      dragRef.current = null;
    }, 0);
  };

  const handleClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    const moved = dragRef.current?.moved ?? false;
    if (moved) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    // A tap on the collapsed strip only reveals the panel
    if (isHidden) {
      e.stopPropagation();
      setIsHidden(false);
    }
  };

  const hiddenOffset = `calc(100% + 1rem - ${PEEK_WIDTH}px + ${dragX}px)`;
  const transform = isHidden ? `translateX(${hiddenOffset})` : `translateX(${dragX}px)`;

  useDialogKeys(isExpanded, () => setIsExpanded(false));

  return (
    <>
      {!isExpanded && (
        <div
          data-component-name="FloatingCurrencyStatus"
          className="fixed bottom-4 right-4 z-50 select-none"
          style={{ transform, touchAction: 'pan-y', transition: dragX !== 0 ? 'none' : 'transform 200ms ease-out' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onClickCapture={handleClickCapture}
        >
          <div className="relative bg-white/90 dark:bg-neutral-800/90 backdrop-blur-md rounded-xl shadow-lg border dark:border-neutral-700">
            <button
              onClick={() => setIsExpanded(true)}
              className="absolute -top-3 -left-3 z-10 touch-pan-y p-2 bg-neutral-400 hover:bg-neutral-500 dark:bg-neutral-600 dark:hover:bg-neutral-700 text-white font-bold rounded-full shadow-md transition-all hover:scale-110 active:scale-95"
              aria-label="View more"
            >
              {/* <BsArrowsFullscreen size={14} /> */}
              <FiSearch size={14} />
            </button>

            <div className="p-3 pt-4">
              <div className="flex flex-wrap gap-x-3 gap-y-2 justify-center px-2" style={{ maxWidth: '300px' }}>
                {showItems.map(({ type, id, amount }) => (
                  <div key={`${type}-${id}`} className="flex items-center flex-col gap-0.5" style={{ minWidth: '40px' }}>
                    <ItemIcon type={type} itemId={String(id)} amount={Math.abs(amount)} hideAmount size={8} eventData={eventData} iconData={iconData} />
                    <span className={`text-xs font-bold ${amount < 0 ? 'text-red-500 dark:text-red-400' : 'text-neutral-700 dark:text-neutral-200'}`}>{Math.round(amount).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {isExpanded && (
        // <div className="fixed inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm z-100 flex items-end sm:items-start justify-center p-0 sm:p-4 transition-opacity duration-200">
        <div className="fixed inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm z-100 flex items-end sm:items-center justify-center p-0 sm:p-4 transition-opacity duration-200">
          <div
            ref={modalRef}
            className="bg-white dark:bg-neutral-800 rounded-t-xl sm:rounded-xl shadow-2xl w-full sm:max-w-4xl h-[95vh] sm:h-auto sm:max-h-[185vh] flex flex-col overflow-hidden border dark:border-neutral-700 animate-slide-up sm:animate-fade-in-up"
          >
            <div className="flex justify-between items-center p-3 sm:p-4 border-b dark:border-neutral-700 ">
              <h2 className="text-base sm:text-lg font-bold text-neutral-800 dark:text-neutral-100">{t('ui.currencyStatusTitle')}</h2>
              <IconButton onClick={() => setIsExpanded(false)} label={t_ui('close')} size="md">
                <IoMdClose size={20} />
              </IconButton>
            </div>

            <div className="grow min-h-0 overflow-y-auto overscroll-contain p-4 md:p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
                <div>
                  <CurrencyStatus eventData={eventData} iconData={iconData} ownedCurrency={ownedCurrency} setOwnedCurrency={setOwnedCurrency} remainingCurrency={remainingCurrency} />
                </div>
                <div>
                  {acquiredItemsResult ? (
                    <FinalResultsDisplay acquiredItemsResult={acquiredItemsResult} eventData={eventData} iconData={iconData} allStudents={allStudents} />
                  ) : (
                    <div className="flex items-center justify-center h-full text-neutral-500">There is no calculation result.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
