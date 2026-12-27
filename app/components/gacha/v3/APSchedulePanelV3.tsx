// app/components/gacha/APSchedulePanelV3.tsx
import { useScheduleMonthDay } from '~/hooks/useDisplayTime';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FaChevronDown } from 'react-icons/fa';
import type { PlannerSchedule } from '~/utils/pyroxeneCalc';

const AP_OPTIONS = [0, 3, 6, 9, 12];
const monoStyle = { fontFamily: 'inherit' };

interface Props {
  /** Compact-mode display: hides the campaign-bulk editor and the full schedule list — advanced detail
      a newcomer doesn't need. The event/normal-period AP selectors stay. */
  simple?: boolean;
  schedules: PlannerSchedule[];
  apOverrides: Record<string, number>;
  onApChange: (id: string, val: string) => void;
  apRefreshes_event: number;
  apRefreshes_normal: number;
  apRefreshes_campaigns?: Record<string, number>;
  onCampaignBulkChange: (key: string, val: number) => void;
  onApRefreshChange: (key: 'apRefreshes_event' | 'apRefreshes_normal', val: number) => void;
  apIcon?: string | null;
}

function RowLabel({ children }: { children: React.ReactNode }) {
  return <span className="flex items-center text-sm text-neutral-600 dark:text-neutral-300 whitespace-nowrap">{children}</span>;
}

function ApSelect({ value, onChange, placeholder }: { value: number | undefined; onChange: (v: number) => void; placeholder?: string }) {
  const { t } = useTranslation('planner', { keyPrefix: 'gacha.income.timeline' });
  return (
    <select
      className="text-xs border border-neutral-200 dark:border-neutral-700 rounded-md py-1 px-2 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 outline-none focus:ring-2 focus:ring-ba-btn-blue cursor-pointer"
      style={monoStyle}
      value={value ?? ''}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {placeholder && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {AP_OPTIONS.map((v) => (
        <option key={v} value={v}>
          {v}
          {t('unit_times')}
        </option>
      ))}
    </select>
  );
}

function normalizeCampaignStorageKey(value: string | undefined): 'Normal' | 'Hard' | 'Commission' | 'TacticalRelay' | null {
  if (!value) return null;
  const normalized = value.toLowerCase();
  if (normalized === 'normal') return 'Normal';
  if (normalized === 'hard') return 'Hard';
  if (normalized === 'commission') return 'Commission';
  if (normalized === 'tacticalrelay') return 'TacticalRelay';
  return null;
}

function getLocalizedCampaignLabel(value: string, t: (key: string) => string): string {
  if (value == 'schedule') return t('game:schedule');
  return t(`campaign.${value.toLowerCase()}`);
}

const typeStyle = (type: string, t: (k: string) => string) => {
  switch (type) {
    case 'Event':
      return { label: t('types.evt'), cls: 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800' };
    case 'Raid':
      return { label: t('types.raid'), cls: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800' };
    case 'Elimination':
      return { label: t('types.elim'), cls: 'bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700' };
    case 'Multifloor':
      return { label: t('types.towr'), cls: 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800' };
    case 'Campaign':
      return { label: t('types.camp'), cls: 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-300 border-blue-100 dark:border-blue-900' };
    case 'JointFiringDrill':
      return { label: t('types.jfd') || 'JFD', cls: 'bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-300 border-amber-100 dark:border-amber-900' };
    default:
      return { label: t('types.etc'), cls: 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700' };
  }
};

export default function APSchedulePanelV3({
  simple = false,
  schedules,
  apOverrides,
  onApChange,
  apRefreshes_event,
  apRefreshes_normal,
  apRefreshes_campaigns = {},
  onCampaignBulkChange,
  onApRefreshChange,
  apIcon: _apIcon,
}: Props) {
  const monthDay = useScheduleMonthDay();
  const { t } = useTranslation('planner', { keyPrefix: 'gacha.income.timeline' });
  const { t: tCal } = useTranslation(['calendar', 'game']);
  const { t: tp } = useTranslation('planner');
  const [showCampaignBulk, setShowCampaignBulk] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);

  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());

  const CAMPAIGN_TYPES = ['Normal', 'Hard', 'Commission', 'TacticalRelay'];

  const sorted = useMemo(() => schedules.filter((s) => s.end.slice(0, 10) >= today).sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()), [schedules, today]);

  const effectiveAp = (item: PlannerSchedule): number => {
    if (item.type === 'Event') return item.isApEvent ? apRefreshes_event : apRefreshes_normal;
    if (item.type === 'Campaign') {
      const campaignType = normalizeCampaignStorageKey(item.campaignType);
      const key = campaignType && item.multiplier ? `${campaignType}_${item.multiplier}` : null;
      return key ? (apRefreshes_campaigns[key] ?? apRefreshes_normal) : apRefreshes_normal;
    }
    return apRefreshes_normal;
  };

  return (
    <div>
      <div className="divide-y divide-neutral-200 dark:divide-neutral-700">
        {/* Event period */}
        <div className="grid grid-cols-2 gap-4 py-2.5">
          <label className="v3-field">
            <span>{tp('gacha.income.settings.event_period')}</span>
            <ApSelect value={apRefreshes_event} onChange={(v) => onApRefreshChange('apRefreshes_event', v)} />
          </label>
          <label className="v3-field">
            <span>{t('normalPeriod')}</span>
            <ApSelect value={apRefreshes_normal} onChange={(v) => onApRefreshChange('apRefreshes_normal', v)} />
          </label>
        </div>

        {/* Campaign bulk settings — Standard mode only */}
        {!simple && (
          <div className="py-2.5">
            <button type="button" className="w-full flex min-h-11 items-center justify-between" aria-expanded={showCampaignBulk} onClick={() => setShowCampaignBulk((v) => !v)}>
              <RowLabel>{t('campaignBulkLabel')}</RowLabel>
              <FaChevronDown className={`v3-disclosure-chevron ${showCampaignBulk ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>

            {showCampaignBulk && (
              <div className="mt-3 space-y-2">
                {/* ×2 / ×3 header */}
                <div className="grid grid-cols-[5rem_1fr_1fr] gap-2 text-xs text-neutral-400 dark:text-neutral-500 text-center" style={monoStyle}>
                  <div />
                  <div>×2</div>
                  <div>×3</div>
                </div>
                {CAMPAIGN_TYPES.map((key) => (
                  <div key={key} className="grid grid-cols-[5rem_1fr_1fr] gap-2 items-center">
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 truncate" title={getLocalizedCampaignLabel(key, tCal as (key: string) => string)} style={monoStyle}>
                      {getLocalizedCampaignLabel(key, tCal as (key: string) => string)}
                    </span>
                    {[2, 3].map((mult) => {
                      const dKey = `${key}_${mult}`;
                      const val = apRefreshes_campaigns[dKey];
                      return (
                        <select
                          aria-label={`${getLocalizedCampaignLabel(key, tCal as (key: string) => string)} ×${mult} ${tp('gacha.income.stats.items.ap_refresh')}`}
                          key={mult}
                          className="w-full text-xs border border-neutral-200 dark:border-neutral-700 rounded-md py-1 px-1.5 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 outline-none focus:ring-2 focus:ring-ba-btn-blue cursor-pointer"
                          style={monoStyle}
                          value={val ?? ''}
                          onChange={(e) => {
                            if (e.target.value === '') onCampaignBulkChange(dKey, -1);
                            else onCampaignBulkChange(dKey, Number(e.target.value));
                          }}
                        >
                          <option value="">{t('auto_ap_format', { count: apRefreshes_normal })}</option>
                          {AP_OPTIONS.map((v) => (
                            <option key={v} value={v}>
                              {v}
                              {t('unit_times')}
                            </option>
                          ))}
                        </select>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Schedule list — Standard mode only */}
        {!simple && (
          <div className="py-2.5">
            <button type="button" className="w-full flex min-h-11 items-center justify-between" aria-expanded={showSchedule} onClick={() => setShowSchedule((v) => !v)}>
              <RowLabel>
                {t('scheduleLabel')}
                <span className="text-xs text-neutral-400 dark:text-neutral-500 ml-1" style={monoStyle}>
                  {t('scheduleCount', { count: sorted.length })}
                </span>
              </RowLabel>
              <FaChevronDown className={`v3-disclosure-chevron ${showSchedule ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>

            {showSchedule && (
              <div className="mt-2 border-t border-neutral-200 dark:border-neutral-700">
                {/* Column headers */}
                <div
                  className="v3-ap-schedule-header flex items-center py-1.5 border-b border-neutral-200 text-xs font-bold text-neutral-500 uppercase tracking-wider dark:border-neutral-700 dark:text-neutral-400"
                  style={monoStyle}
                >
                  <div className="w-14">{t('headers.start')}</div>
                  <div className="w-14 text-center">{t('headers.type')}</div>
                  <div className="flex-1 px-2">{t('headers.name')}</div>
                  <div className="w-32 text-right">{tp('common.ap')}</div>
                </div>

                <div className="divide-y divide-neutral-200 dark:divide-neutral-700 max-h-72 overflow-y-auto custom-scrollbar">
                  {sorted.length === 0 ? (
                    <div className="p-5 text-center text-xs text-neutral-400 dark:text-neutral-500">{t('empty')}</div>
                  ) : (
                    sorted.map((item) => {
                      const { label, cls } = typeStyle(item.type, t as (k: string) => string);
                      const isConfigurable = item.type === 'Event' || item.type === 'Campaign';
                      const customOverride = apOverrides[item.id] ?? -1;
                      const hasOverride = customOverride !== -1;
                      const autoAp = effectiveAp(item);
                      const itemName = item.type === 'Campaign' && item.campaignType ? getLocalizedCampaignLabel(item.campaignType, tCal as (key: string) => string) : item.name;

                      return (
                        <div key={item.id} className="v3-ap-schedule-row flex items-center py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700/30 transition-colors">
                          <div className="w-14 text-xs text-neutral-400 dark:text-neutral-500 shrink-0" style={monoStyle}>
                            {monthDay(item.start)}
                          </div>
                          <div className="w-14 shrink-0 flex justify-center">
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded border ${cls}`}>{label}</span>
                          </div>
                          <div className="flex-1 px-2 min-w-0">
                            <div className="text-xs text-neutral-700 dark:text-neutral-300 truncate" title={itemName}>
                              {itemName}
                            </div>
                          </div>
                          <div className="w-32 shrink-0 flex items-center justify-end gap-1.5">
                            {isConfigurable && (
                              <>
                                <select
                                  className={`text-xs border rounded py-0.5 px-1 outline-none cursor-pointer transition-colors ${
                                    hasOverride
                                      ? 'bg-ba-btn-blue text-neutral-900 border-ba-btn-blue'
                                      : 'bg-white dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 border-neutral-200 dark:border-neutral-700'
                                  }`}
                                  aria-label={`${itemName} ${tp('gacha.income.stats.items.ap_refresh')}`}
                                  value={customOverride}
                                  onChange={(e) => onApChange(item.id, e.target.value)}
                                >
                                  <option value={-1}>{autoAp > 0 ? t('auto_ap_format', { count: autoAp }) : '-'}</option>
                                  {AP_OPTIONS.map((v) => (
                                    <option key={v} value={v}>
                                      {v}
                                    </option>
                                  ))}
                                </select>
                                {hasOverride && (
                                  <button type="button" className="text-xs underline" onClick={() => onApChange(item.id, '-1')}>
                                    {tp('gacha.v3.timeline.auto')}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
