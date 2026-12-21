import { useCallback, useEffect, useState } from 'react';
import { useTimeZoneOption } from '~/utils/displayTime';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '~/components/common/ConfirmDialog';
import { describeUserAgent } from '~/features/account/logic/userAgent';
import { getRelativeTime } from '~/utils/time';
import type { Locale } from '~/utils/i18n/config';

interface DeviceSession {
  userAgent: string | null;
  createdAt: number | string;
  updatedAt: number | string;
  current: boolean;
}

// D1 returns either ISO text or epoch numbers depending on the column; normalize to epoch ms.
function toEpochMs(value: number | string): number {
  return typeof value === 'number' ? value : new Date(value).getTime();
}

export function DeviceSessions() {
  const zone = useTimeZoneOption();
  const { t, i18n } = useTranslation('auth');
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/auth-ext?op=list-sessions', { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: { sessions: DeviceSession[] } = await res.json();
      setSessions(data.sessions);
      setError('');
    } catch {
      setError(t('settings.devices.failed'));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const revokeOthers = async () => {
    setConfirmOpen(false);
    setRevoking(true);
    try {
      const res = await fetch('/api/auth/revoke-other-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await load();
    } catch {
      setError(t('settings.devices.failedRevoke'));
    } finally {
      setRevoking(false);
    }
  };

  const locale = i18n.language as Locale;
  const hasOthers = sessions?.some((session) => !session.current) ?? false;

  if (sessions && sessions.length === 0 && !error) return null;

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{t('settings.devices.title')}</h2>
      <div className="min-h-16 border-t border-neutral-200 dark:border-neutral-800" aria-busy={!sessions && !error}>
        {error && (
          <p role="alert" className="py-3 text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        {!sessions && !error && (
          <div aria-hidden="true" className="space-y-2 py-3">
            <div className="h-4 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
            <div className="h-3 w-24 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
          </div>
        )}
        {sessions && (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {sessions.map((session, index) => (
              <li key={index} className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="font-medium wrap-anywhere text-neutral-900 dark:text-white">{describeUserAgent(session.userAgent) ?? t('settings.devices.unknown')}</p>
                    {session.current && (
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-950 dark:text-blue-200">{t('settings.devices.current')}</span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    {t('settings.devices.loginAt')} {new Date(toEpochMs(session.createdAt)).toLocaleDateString(locale, zone)}
                  </p>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {t('settings.devices.lastActive')} {getRelativeTime(toEpochMs(session.updatedAt), locale, undefined, zone)}
                </p>
              </li>
            ))}
          </ul>
        )}
        {hasOthers && (
          <div className="flex justify-end border-t border-neutral-200 py-2 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={revoking}
              className="min-h-10 rounded-md border border-neutral-200 px-3 text-sm font-medium text-neutral-800 transition hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              {t('settings.devices.signOutOthers')}
            </button>
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirmOpen}
        message={t('settings.devices.confirm')}
        confirmLabel={t('settings.devices.yes')}
        cancelLabel={t('settings.devices.no')}
        danger
        onConfirm={() => void revokeOthers()}
        onCancel={() => setConfirmOpen(false)}
      />
    </section>
  );
}
