import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccountSettingsPanel } from '~/features/account/components/AccountSettingsPanel';
import { useAuthStore } from '~/store/authStore';

interface AccountExtras {
  linkedProviders: string[];
  passkeys: { id: string; name: string | null; createdAt: string }[];
}

/** Loads what the /settings loader fetches on the server (linked sign-in methods and passkeys) from the same endpoints. */
export function AccountSettingsTab() {
  const { t } = useTranslation('auth');
  const user = useAuthStore((s) => s.user);
  const [extras, setExtras] = useState<AccountExtras | null>(null);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [accountsResp, passkeysResp] = await Promise.all([fetch('/api/auth/list-accounts'), fetch('/api/auth/passkey/list-user-passkeys')]);
        const accounts: { providerId: string }[] = accountsResp.ok ? await accountsResp.json() : [];
        const passkeys: { id: string; name?: string | null; createdAt: string }[] = passkeysResp.ok ? await passkeysResp.json() : [];
        if (cancelled) return;
        setExtras({
          linkedProviders: accounts.map((account) => account.providerId),
          passkeys: passkeys.map(({ id, name, createdAt }) => ({ id, name: name ?? null, createdAt })),
        });
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, user?.id]);

  if (!user) return null;
  if (!extras) {
    return (
      <p className="p-3 text-sm text-neutral-500 dark:text-neutral-400" role={failed ? 'alert' : 'status'}>
        {failed ? t('settings.errors.failedToLoadAccounts') : '…'}
      </p>
    );
  }
  return <AccountSettingsPanel embedded user={user} linkedProviders={extras.linkedProviders} passkeys={extras.passkeys} profiles={user.profiles ?? []} onRefresh={refresh} />;
}
