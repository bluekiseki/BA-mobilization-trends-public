import { useTranslation } from 'react-i18next';
import { LuFingerprint } from 'react-icons/lu';

/** Inert stand-in for the full-size PasskeyRegisterButton, rendered on the server and while the client-only module loads, so the layout does not shift. */
export function PasskeyRegisterShell({ showNameInput = true }: { showNameInput?: boolean }) {
  const { t } = useTranslation('auth');
  return (
    <div className="space-y-3">
      {showNameInput && (
        <div>
          <label className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t('passkey.register.nameLabel')}</label>
          <input
            type="text"
            disabled
            placeholder={t('passkey.register.namePlaceholder')}
            className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-neutral-900 disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-white"
          />
        </div>
      )}
      <button
        type="button"
        disabled
        className="flex w-full items-center justify-center gap-2 rounded-md border border-neutral-300 bg-white py-2 font-medium text-neutral-900 disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-white"
      >
        <LuFingerprint size={18} />
        {t('passkey.register.button')}
      </button>
    </div>
  );
}
