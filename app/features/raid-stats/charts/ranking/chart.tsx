import { SheetSvgIcon } from '~/components/common/SheetIcon';
import React from 'react';
import type { Student } from '~/types/data';
import { StarRating } from '../../../../components/student/StarRating';
import { useEffect, useState } from 'react';
import { useIsDarkState } from '~/store/isDarkState';
import { useTranslation } from 'react-i18next';
import { CombatStylePortrait } from '~/components/student/CombatStylePortrait';
import { getCombatStyleGroupRosterIds } from '~/utils/combatStyle';
import { Open3dButton } from '~/features/raid-stats/charts/heatmap/Open3dButton';
import { StudentReviewPanel } from '~/features/students/components/StudentReviewButton';
import { getBackgroundRatingColor, ratingColors } from '~/utils/raid/report';
import type { Locale } from '~/utils/i18n/config';

const barHeight = 30;
const barSpacing = 5;

interface RankingChartProps {
  svgWidth: number;
  containerRef: React.RefObject<HTMLDivElement | null>;
  processedData: {
    processedRatings: {
      rating: number;
      value: number;
      width: number;
      x: number;
      percent: string;
      label: string;
    }[];
    rank: number;
    id: number;
    name: string;
    bullettype: Student['BulletType'];
    total: number;
    count: number;
    ratings: {
      [key: string]: number;
    };
  }[];
  displayMode: 'average' | 'total';
  isRelativeMode: boolean;
  /** Clicking a student's face opens the description and evaluation popup used by the recruit planner */
  studentReview?: boolean;
}

const REVIEW_POPUP_WIDTH = 400;

export const RankingChart = ({ svgWidth, containerRef, processedData, displayMode, isRelativeMode, studentReview = false }: RankingChartProps) => {
  const [review, setReview] = useState<{ id: number; name: string; left: number; top?: number; bottom?: number } | null>(null);
  const [tooltip, setTooltip] = useState<{
    visible: boolean;
    content: React.ReactNode;
    x: number;
    y: number;
  }>({ visible: false, content: '', x: 0, y: 0 });
  const { isDark } = useIsDarkState();
  const { t } = useTranslation('charts', { keyPrefix: 'ranking' });
  const { i18n } = useTranslation();

  const reviewOpen = studentReview && review !== null;
  // Close on outside click, Escape and scroll (the popup is placed in viewport coordinates)
  useEffect(() => {
    if (!reviewOpen) return;
    const close = () => setReview(null);
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-ranking-review]')) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    // Scrolling inside the popup itself (long reviews) must not close it
    const onScroll = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-ranking-review]')) return;
      close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [reviewOpen]);

  const barTooltipHandler = (item: (typeof processedData)[number], rating: number) => (e: React.MouseEvent) => {
    const tooltipContent = (
      <div
        style={{
          background: 'white',
          padding: '6px 9px',
          borderRadius: '6px',
          boxShadow: '0 2px 10px rgba(0,0,0,0.2)',
          width: 'max-content',
        }}
      >
        <div className="flex flex-row items-center pb-2">
          <div
            className="flex items-center justify-center shrink-0" // 'shrink-0' to prevent shrinking
            style={{
              width: '44px',
              height: '44px',
              backgroundColor: {
                Explosion: '#b62915',
                Pierce: '#bc8800',
                Mystic: '#206d9b',
                Sonic: '#9a46a8',
                Chemical: '#137973',
              }[item.bullettype],
            }}
          >
            <div className="h-10 w-10">
              <CombatStylePortrait studentId={item.id} alt={`${item.name}'s icon`} />
            </div>
          </div>
          <div className="font-semibold px-4 text-neutral-800 mb-1">{item.name}</div>
        </div>

        {item.processedRatings.map((r, idx) => (
          <div key={idx} className={'grid text-sm pr-2 pl-2 pb-0.5 gap-x-2 ' + (rating == r.rating ? 'bg-black text-white font-bold' : '')} style={{ gridTemplateColumns: 'auto auto 1fr 1fr' }}>
            <React.Fragment key={idx}>
              {/* <span className={(rating==r.rating ? "bg-black text-white font-bold" : '')}> */}
              <div style={{ color: getBackgroundRatingColor(r.rating, isDark) }}> ⬤ </div>
              {/* ⬤ ● */}
              <div className="text-right text-neutral-800">
                <StarRating n={r.rating} />
              </div>
              <div className={'text-right text-neutral-600 ' + (rating == r.rating ? 'text-white' : '')}>
                {displayMode == 'average' ? r.value.toFixed(2) : r.value.toLocaleString()}
                {t('unit_cnt')}
              </div>
              <div className={'text-right text-neutral-600 ' + (rating == r.rating ? 'text-white' : '')}>({r.percent})</div>
              {/* </span> */}
            </React.Fragment>
          </div>
        ))}
      </div>
    );

    const mouseX = e.clientX;
    const mouseY = e.clientY;
    setTooltip({
      visible: true,
      content: tooltipContent,
      x: mouseX,
      y: mouseY,
    });
  };

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 transition-colors duration-300">{isRelativeMode ? t('desp_percent') : t('desp_absolute')}</p>
        <Open3dButton ready={processedData.length > 0} />
      </div>
      <div data-component-name="RankingChart" className="mb-4" ref={containerRef}>
        <svg
          width={svgWidth}
          height={(barHeight + barSpacing) * processedData.length + 50}
          // The viewBox width remains a fixed logical size (e.g., 800) for consistent scaling
          viewBox={`0 0 ${svgWidth} ${(barHeight + barSpacing) * processedData.length + 50}`}
          className="overflow-visible"
        >
          {processedData
            .map((v, i) => ({ ...v, allRank: i }))
            .sort((a, b) => a.id - b.id)
            .map((item, _index) => (
              // {processedData.map((v,i)=>({...v, allRank: i})).map((item, index) => (
              <g
                // key={index}
                key={item.id}
                // transform={`translate(0, ${item.allRank * (barHeight + barSpacing)})`} // it is not working at safari
                style={{
                  transform: `translateY(${item.allRank * (barHeight + barSpacing)}px)`,
                }}
                className="transition-transform duration-500 ease-in-out"
              >
                <rect
                  x="0"
                  fill={
                    {
                      Explosion: '#b62915',
                      Pierce: '#bc8800',
                      Mystic: '#206d9b',
                      Sonic: '#9a46a8',
                      Chemical: '#137973',
                    }[item.bullettype]
                  }
                  width="30"
                  height="30"
                />
                <g
                  className={studentReview ? 'cursor-pointer' : undefined}
                  onClick={
                    studentReview
                      ? (event) => {
                          // Anchored to the pointer: the icon's own box also covers the clipped part of the sprite sheet
                          const below = event.clientY < window.innerHeight / 2;
                          setReview({
                            id: item.id,
                            name: item.name,
                            left: Math.max(8, Math.min(event.clientX, window.innerWidth - REVIEW_POPUP_WIDTH - 8)),
                            top: below ? event.clientY + 12 : undefined,
                            bottom: below ? undefined : window.innerHeight - event.clientY + 12,
                          });
                        }
                      : undefined
                  }
                >
                  {getCombatStyleGroupRosterIds(item.id).length === 2 ? (
                    <>
                      <defs>
                        <clipPath id={`ranking-${item.id}-first`}>
                          <polygon points="0,0 22,0 22,8 8,22 0,22" />
                        </clipPath>
                        <clipPath id={`ranking-${item.id}-second`}>
                          <polygon points="22,8 30,8 30,30 8,30 8,22" />
                        </clipPath>
                      </defs>
                      <SheetSvgIcon sheet="student" id={getCombatStyleGroupRosterIds(item.id)[0]} x={0} y={0} width={22} height={22} clipPath={`url(#ranking-${item.id}-first)`} />
                      <SheetSvgIcon sheet="student" id={getCombatStyleGroupRosterIds(item.id)[1]} x={8} y={8} width={22} height={22} clipPath={`url(#ranking-${item.id}-second)`} />
                      <line x1="30" y1="0" x2="0" y2="30" stroke="white" strokeWidth="1.25" />
                    </>
                  ) : (
                    <SheetSvgIcon sheet="student" id={item.id} x={0} y={0} width={30} height={30} />
                  )}
                </g>

                {/* Bars and Labels */}
                {item.processedRatings.map((rating, i) => (
                  <React.Fragment key={i}>
                    <g onMouseLeave={() => setTooltip({ ...tooltip, visible: false })}>
                      {/* Bar */}
                      <rect
                        x={29 + 10 + rating.x}
                        y="0"
                        width={rating.width}
                        height={barHeight}
                        fill={getBackgroundRatingColor(rating.rating, isDark)}
                        className="transition-all duration-500 ease-in-out"
                        rx="4"
                        ry="4"
                        onMouseEnter={barTooltipHandler(item, rating.rating)}
                        onMouseMove={barTooltipHandler(item, rating.rating)}
                        onClick={barTooltipHandler(item, rating.rating)}
                      />
                      {/* Label - Only show if the bar is wide enough to fit the text */}
                      {rating.width > 40 && (
                        <text
                          x={29 + 10 + rating.x + rating.width / 2}
                          y={barHeight / 2}
                          dy="0.35em"
                          textAnchor="middle"
                          className={'font-semibold text-xs transition-opacity duration-300 ' + (rating.rating > 0 && isDark != 'dark' ? 'fill-white' : 'fill-white')}
                          onMouseEnter={barTooltipHandler(item, rating.rating)}
                          onMouseMove={barTooltipHandler(item, rating.rating)}
                          onClick={barTooltipHandler(item, rating.rating)}
                        >
                          {rating.label}
                        </text>
                      )}
                    </g>
                  </React.Fragment>
                ))}

                {/* Data Labels (Total or Percentage) */}
                <text x={svgWidth - 0} y={barHeight / 2} dy="0.35em" textAnchor="end" fill="currentColor" className="font-bold text-sm fill-neutral-800 dark:fill-neutral-300">
                  {displayMode === 'average' ? item.total.toFixed(2) : item.total.toLocaleString()}
                  {t('unit_cnt')}
                </text>
              </g>
            ))}
        </svg>
      </div>

      {tooltip.visible && (
        <div
          style={{
            position: 'fixed',
            left: tooltip.x,
            top: tooltip.y,
            transform: tooltip.x > window.innerWidth / 2 ? 'translate(-110%, -30%)' : 'translate(+10%, -30%)',
            pointerEvents: 'none',
            zIndex: 1000,
          }}
        >
          {tooltip.content}
          {/* {tooltip.x} {tooltip.y} */}
        </div>
      )}

      {/* Legend */}
      <div className="flex justify-center mt-6 space-x-2 sm:space-x-4 flex-wrap">
        {Object.entries(ratingColors).map(([rating, color]) => (
          <div key={rating} className="flex items-center my-1">
            <div className="w-3 h-3 sm:w-4 sm:h-4 rounded-full mr-1 sm:mr-2" style={{ backgroundColor: color }}></div>
            <span className="text-xs sm:text-sm font-medium text-neutral-700">
              <StarRating n={parseInt(rating)} />
            </span>
          </div>
        ))}
      </div>
      {studentReview && review && (
        <div
          data-ranking-review
          className="fixed z-50 max-h-[45vh] overflow-auto rounded border border-neutral-300 bg-white p-2 text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          style={{ left: review.left, top: review.top, bottom: review.bottom }}
        >
          <StudentReviewPanel students={[{ id: review.id, name: review.name }]} locale={i18n.language as Locale} />
        </div>
      )}
    </>
  );
};
