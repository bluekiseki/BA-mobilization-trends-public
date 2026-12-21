import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InfiniteScrollList } from '~/components/common/InfiniteScrollList';
import { SheetIcon } from '~/components/common/SheetIcon';
import type { ReportStudentData } from '~/types/raidReport';
import type { AggregatedComp, MulliganVariant } from './compositionAggregate';

const MUL_OX_MAX_PER_TEAM = 3;

/** Placement order and mulligan (first hand) variants of one composition. */
export const VariantStats: React.FC<{
  comp: AggregatedComp;
  studentData: ReportStudentData;
}> = ({ comp }) => {
  const { t } = useTranslation('dashboard');
  const [mulView, setMulView] = useState<'order' | 'ox'>('order');

  const oxVariants = useMemo(() => {
    if (!comp.hasMulliganOrder) return comp.mulVariants;
    const map = new Map<string, MulliganVariant>();
    for (const v of comp.mulVariants) {
      const oxIdsByTeam = v.mulliganIdsByTeam.map((ids) => [...ids].slice(0, MUL_OX_MAX_PER_TEAM).sort((a, b) => a - b));
      const oxKey = oxIdsByTeam.map((ids) => ids.join(',')).join('|');
      const existing = map.get(oxKey);
      if (existing) {
        existing.count += v.count;
      } else {
        map.set(oxKey, { key: oxKey, mulliganIdsByTeam: oxIdsByTeam, count: v.count });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [comp.mulVariants, comp.hasMulliganOrder]);

  const displayedMulVariants = !comp.hasMulliganOrder || mulView === 'ox' ? oxVariants : comp.mulVariants;

  return (
    <div data-component-name="VariantStats" className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
      <div>
        <h4 className="font-bold mb-2 text-neutral-600 dark:text-neutral-400">{t('composition.placement_variants')}</h4>
        <InfiniteScrollList
          items={comp.posVariants}
          className="space-y-1 max-h-60 overflow-y-auto custom-scrollbar p-1"
          renderItem={(v, idx) => (
            <li key={idx} className="flex items-center justify-between p-2 bg-neutral-50 dark:bg-neutral-900 rounded border border-neutral-100 dark:border-neutral-700">
              <div className="flex flex-col gap-1">
                {v.teams.map((team, tIdx) => (
                  <div key={tIdx} className="flex -space-x-1 scale-90 origin-left">
                    {[...team.m, ...team.s].map((c, ci) => (
                      <div key={ci} className="w-11 h-11 rounded-sm border-white dark:border-neutral-600 overflow-hidden">
                        {c && <SheetIcon sheet="student" id={c.id} alt="" />}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <span className="text-xs font-mono ml-2 whitespace-nowrap">
                {v.count} <span className="text-neutral-400">({Math.round((v.count / comp.totalCount) * 100)}%)</span>
              </span>
            </li>
          )}
        />
      </div>
      <div>
        <div className="flex items-center gap-2 mb-2">
          <h4 className="font-bold text-neutral-600 dark:text-neutral-400">{t('composition.mulligan_variants')}</h4>
          {comp.hasMulliganOrder && (
            <div className="flex border border-neutral-200 dark:border-neutral-600 overflow-hidden text-xs">
              <button
                onClick={() => setMulView('order')}
                className={`px-2 py-0.5 transition-colors ${mulView === 'order' ? 'bg-ba-btn-blue text-black' : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer'}`}
              >
                {t('composition.mulligan_view_order')}
              </button>
              <button
                onClick={() => setMulView('ox')}
                className={`px-2 py-0.5 border-l border-neutral-200 dark:border-neutral-600 transition-colors ${mulView === 'ox' ? 'bg-ba-btn-blue text-black' : 'bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700 cursor-pointer'}`}
              >
                O/X
              </button>
            </div>
          )}
        </div>
        <InfiniteScrollList
          items={displayedMulVariants}
          className="space-y-1 max-h-60 overflow-y-auto custom-scrollbar p-1"
          renderItem={(v, idx) => (
            <li key={idx} className="flex items-center justify-between p-2 bg-neutral-50 dark:bg-neutral-900 rounded border border-neutral-100 dark:border-neutral-700">
              <div className="flex flex-col gap-1">
                {v.mulliganIdsByTeam.map((teamIds, tIdx) => (
                  <div key={tIdx} className="flex items-center gap-1 flex-wrap">
                    {teamIds.length === 0 ? (
                      <span className="text-neutral-400 text-xs">-</span>
                    ) : (
                      teamIds.map((id, pickIdx) => (
                        <div key={id} className="relative">
                          <div
                            className={`w-10 h-10 rounded-full overflow-hidden border-2 box-border ${
                              comp.hasMulliganOrder && mulView === 'order'
                                ? pickIdx >= 3
                                  ? 'border-blue-400 dark:border-[#71fdff]'
                                  : 'border-yellow-500 dark:border-yellow-200'
                                : 'border-yellow-500 dark:border-yellow-200'
                            }`}
                          >
                            <SheetIcon sheet="student" id={id} alt="" />
                          </div>
                          {comp.hasMulliganOrder && mulView === 'order' && (
                            <div
                              className="absolute top-0 right-0 z-10 text-[8px] font-bold leading-none px-0.5"
                              style={{
                                backgroundColor: pickIdx >= 3 ? '#5cc8fa' : '#fff26a',
                                color: pickIdx >= 3 ? '#153f5b' : '#80522d',
                              }}
                            >
                              {pickIdx + 1}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                ))}
              </div>
              <span className="text-xs font-mono ml-2 whitespace-nowrap">
                {v.count} <span className="text-neutral-400">({Math.round((v.count / comp.totalCount) * 100)}%)</span>
              </span>
            </li>
          )}
        />
      </div>
    </div>
  );
};
