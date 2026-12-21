import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { LuLogOut, LuSettings } from 'react-icons/lu';
import { useAuthStore } from '~/store/authStore';
import { ConfirmDialog } from '~/components/common/ConfirmDialog';
import { getProfileServerLabel } from '~/utils/profileServer';
import { localeLink } from '~/utils/localeLink';
import { ProfileAvatar } from './ProfileAvatar';
import { SyncStatusLine } from './SyncStatusIndicator';
import { logoutAccount } from './accountActions';

const actionLink = 'flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors disabled:opacity-50';

interface AccountPanelProps {
  /** Called after navigating away or logging out, so a wrapping menu can close. */
  onNavigate?: () => void;
  /** Reports whether the portaled confirm dialog is open, so a wrapping dropdown can ignore outside clicks meanwhile. */
  onDialogOpenChange?: (open: boolean) => void;
}

/**
 * Shared body for the account menu — used both in the desktop dropdown
 * (AccountMenu) and at the bottom of the mobile hamburger menu.
 */
export function AccountPanel({ onNavigate, onDialogOpenChange }: AccountPanelProps) {
  const { t, i18n } = useTranslation('auth');
  const { t: t_ui } = useTranslation('ui');
  const user = useAuthStore((s) => s.user);
  const activeProfileId = useAuthStore((s) => s.activeProfileId);
  const activeProfile = user?.profiles?.find((p) => p.id === activeProfileId);

  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    onDialogOpenChange?.(logoutConfirmOpen);
  }, [logoutConfirmOpen, onDialogOpenChange]);

  if (!user || !activeProfile) return null;

  const identity = `${user.username} · ${getProfileServerLabel(activeProfile.server)}`;
  const settingsLink = localeLink(i18n.language, '/settings');
  const settingsLabel = t_ui('settings');

  return (
    <div>
      <div className="flex items-start gap-3 px-4 py-2.5">
        <Link
          to={settingsLink}
          onClick={onNavigate}
          aria-hidden="true"
          tabIndex={-1}
          className="mt-2 shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ba-btn-blue-dark"
        >
          <ProfileAvatar studentId={activeProfile.avatarStudentId} name={activeProfile.name} className="h-15 w-15" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-neutral-900 dark:text-white truncate" title={activeProfile.name}>
            {activeProfile.name}
          </p>
          {activeProfile.nickname && (
            <p className="text-xs text-neutral-700 dark:text-neutral-300 truncate" title={activeProfile.nickname}>
              {activeProfile.nickname}
            </p>
          )}
          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate" title={identity}>
            {identity}
          </p>
          <div className="mt-1">
            <SyncStatusLine />
          </div>
          <div className="mt-1 flex items-center gap-2.5">
            <Link to={settingsLink} onClick={onNavigate} title={settingsLabel} aria-label={settingsLabel} className={actionLink}>
              <LuSettings size={12} />
            </Link>
            <span className="text-xs leading-none text-neutral-300 dark:text-neutral-600 md:hidden" aria-hidden="true">
              ·
            </span>
            <button type="button" onClick={() => setLogoutConfirmOpen(true)} className={actionLink}>
              <LuLogOut size={12} />
              <span>{t('settings.dangerZone.logout')}</span>
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        message={t('settings.dangerZone.logoutConfirm')}
        busy={loggingOut}
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLoggingOut(true);
          // On success logoutAccount navigates away; it only settles without redirecting when sign-out failed.
          void logoutAccount().finally(() => {
            setLoggingOut(false);
            setLogoutConfirmOpen(false);
          });
        }}
      />
    </div>
  );
}
