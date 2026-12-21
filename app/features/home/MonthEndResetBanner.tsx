import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiExclamationTriangle } from 'react-icons/hi2';
import { RemainingTime } from '~/components/common/RemainingTime';

function getNextMonthlyResetDate(): Date {
  const gmt9Offset = 9 * 60 * 60 * 1000;
  const nowGmt9 = new Date(Date.now() + gmt9Offset);
  const y = nowGmt9.getUTCFullYear();
  const m = nowGmt9.getUTCMonth();
  const isBeforeResetToday = nowGmt9.getUTCDate() === 1 && nowGmt9.getUTCHours() < 4;
  const resetGmt9 = isBeforeResetToday ? new Date(Date.UTC(y, m, 1, 4, 0, 0, 0)) : new Date(Date.UTC(y, m + 1, 1, 4, 0, 0, 0));
  return new Date(resetGmt9.getTime() - gmt9Offset);
}

export function MonthEndResetBanner() {
  const { t } = useTranslation('common');
  const [resetDate, setResetDate] = useState<Date | null>(null);

  useEffect(() => {
    const date = getNextMonthlyResetDate();
    const msLeft = date.getTime() - Date.now();
    if (msLeft > 0 && msLeft <= 24 * 60 * 60 * 1000) {
      setResetDate(date);
    }
  }, []);

  return (
    <div className={`overflow-hidden transition-all duration-500 ease-in-out pt-px ${resetDate ? 'max-h-16 opacity-100 mb-2.5' : 'max-h-0 opacity-0'}`}>
      <div className="flex items-center gap-2 px-4 py-2.5 rounded-sm border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 text-sm text-amber-800 dark:text-amber-300">
        <HiExclamationTriangle className="shrink-0 text-amber-500 dark:text-amber-400" />
        <span>{t('home.monthEndReset')}</span>
        {resetDate && <RemainingTime targetDate={resetDate} className="font-semibold" />}
      </div>
    </div>
  );
}
