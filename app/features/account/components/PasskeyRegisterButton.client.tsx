import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isSessionStaleCode } from '~/features/account/logic/authErrors';
import { startRegistration, WebAuthnError, type PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser';
import { LuFingerprint, LuCheck, LuX } from 'react-icons/lu';

interface PasskeyRegisterButtonProps {
  onSuccess?: () => void;
  onError?: (error: string) => void;
  showNameInput?: boolean;
  embedded?: boolean;
}

export function PasskeyRegisterButton({ onSuccess, onError, showNameInput = true, embedded = false }: PasskeyRegisterButtonProps) {
  const { t } = useTranslation('auth');
  const nameId = useId();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [success, setSuccess] = useState(false);
  const [passkeyName, setPasskeyName] = useState('');

  const handleRegister = async () => {
    setIsLoading(true);
    setError(null);
    setSuccess(false);

    try {
      // 1. Get registration options from server
      const optRes = await fetch('/api/auth/passkey/generate-register-options', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!optRes.ok) {
        const data = (await optRes.json().catch(() => ({}))) as { code?: string };
        if (isSessionStaleCode(data.code)) {
          const staleMessage = t('settings.errors.deleteAccountSessionExpired');
          setError({ message: staleMessage });
          if (onError) onError(staleMessage);
          return;
        }
        throw new Error(t('passkey.errors.failedToGetRegistrationOptions'));
      }

      const options: PublicKeyCredentialCreationOptionsJSON = await optRes.json();

      // 2. Prompt user for passkey via browser WebAuthn API
      const credential = await startRegistration({ optionsJSON: options });

      // 3. Verify credential with server
      const verifyRes = await fetch('/api/auth/passkey/verify-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          response: credential,
          name: passkeyName.trim() || undefined,
        }),
      });

      if (!verifyRes.ok) {
        const data: { message?: string } = await verifyRes.json();
        throw new Error(data.message ?? t('passkey.errors.failedToRegister'));
      }

      setSuccess(true);
      setPasskeyName('');
      if (onSuccess) onSuccess();
    } catch (err) {
      const message = t('passkey.errors.failedToRegister');
      if (err instanceof WebAuthnError) {
        console.error('[Passkey] registration error', err.code, err);
        if (err.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
          setError({ message: t('passkey.errors.alreadyRegistered') });
          if (onError) onError(t('passkey.errors.alreadyRegistered'));
          return;
        }
        setError({ message, detail: `${err.message} (${err.code})` });
      } else {
        console.error('[Passkey] registration error', err);
        const detail = err instanceof Error ? err.message : undefined;
        setError({ message, detail });
      }
      if (onError) onError(message);
    } finally {
      setIsLoading(false);
    }
  };

  if (success) {
    if (embedded) {
      return (
        <div role="status" className="text-sm text-green-800 dark:text-green-300">
          <p className="font-medium">{t('passkey.register.successTitle')}</p>
          <p>{t('passkey.register.successNote')}</p>
        </div>
      );
    }
    return (
      <div className="space-y-3">
        <div className="p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-lg flex items-center gap-3">
          <LuCheck className="text-green-600 dark:text-green-400" size={20} />
          <div>
            <p className="font-medium text-green-800 dark:text-green-200">{t('passkey.register.successTitle')}</p>
            <p className="text-sm text-green-700 dark:text-green-300">{t('passkey.register.successNote')}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={embedded ? 'grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]' : 'space-y-3'}>
      {showNameInput && (
        <div>
          <label htmlFor={nameId} className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
            {t('passkey.register.nameLabel')}
          </label>
          <input
            id={nameId}
            type="text"
            value={passkeyName}
            onChange={(e) => setPasskeyName(e.target.value)}
            maxLength={50}
            disabled={isLoading}
            className={`w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-white ${embedded ? 'min-h-10 text-sm' : ''}`}
            placeholder={t('passkey.register.namePlaceholder')}
          />
        </div>
      )}

      <button
        type="button"
        onClick={() => void handleRegister()}
        disabled={isLoading}
        className={
          embedded
            ? 'min-h-10 justify-self-start rounded-md border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800'
            : 'flex w-full items-center justify-center gap-2 rounded-md border border-neutral-300 bg-white py-2 font-medium text-neutral-900 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-white dark:hover:bg-neutral-700'
        }
      >
        {!embedded && <LuFingerprint size={18} />}
        {isLoading ? t('passkey.register.registering') : t('passkey.register.button')}
      </button>

      {error && (
        <div role="alert" className={embedded ? 'sm:col-span-2' : 'flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 dark:border-red-700 dark:bg-red-900/20'}>
          {!embedded && <LuX className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" size={16} />}
          <div>
            <p className="text-sm text-red-700 dark:text-red-300">{error.message}</p>
            {error.detail && <p className="text-xs text-red-500 dark:text-red-400 mt-1 font-mono break-all">{error.detail}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
