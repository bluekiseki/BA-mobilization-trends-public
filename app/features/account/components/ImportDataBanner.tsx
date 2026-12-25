import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LuCloudUpload, LuX, LuTriangleAlert } from 'react-icons/lu';
import { gqlFetch } from '~/utils/gqlFetch';
import { useSyncStore } from '~/store/syncStore';
import { downloadProfileFile } from '~/utils/profileFile';
import { Button } from '~/components/ui/Button';
import { IconButton } from '~/components/ui/IconButton';

interface Props {
  userId: string;
  profileId: string;
  onDone: () => void;
  onImported: (profileId: string) => void;
}

export function ImportDataBanner({ userId, profileId, onDone, onImported }: Props) {
  const { t } = useTranslation('auth');
  const { t: t_ui } = useTranslation('ui');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleDownloadBackup = async () => {
    try {
      const { getAnonymousPlannerSnapshot } = await import('~/store/anonymousPlannerSnapshot.client');
      const snapshot = getAnonymousPlannerSnapshot(userId, profileId);
      if (!snapshot) throw new Error(t('settings.errors.failedToExportProfile'));
      downloadProfileFile({ data: snapshot.values }, `yuzu-local-${new Date().toISOString().slice(0, 10)}.profile.json`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.errors.failedToExportProfile'));
    }
  };

  const handleImport = async () => {
    setLoading(true);
    setError('');
    try {
      const snapshotModule = await import('~/store/anonymousPlannerSnapshot.client');
      const snapshot = snapshotModule.getAnonymousPlannerSnapshot(userId, profileId);
      if (!snapshot) throw new Error(t('settings.errors.failedToImportProfile'));
      const response = await gqlFetch<{ syncProfileData: Array<{ key: string; status: 'APPLIED' | 'CONFLICT' }> }>(
        `mutation SyncProfileData($profileId:ID!,$changes:[SyncProfileDataChangeInput!]!){
          syncProfileData(profileId:$profileId,changes:$changes){ key status }
        }`,
        {
          profileId,
          changes: Object.entries(snapshot.values).map(([key, value]) => ({ key, value, schemaVersion: 1, baseRevision: 0 })),
        },
      );
      if (response.syncProfileData.some((result) => result.status === 'CONFLICT')) throw new Error(t('settings.errors.failedToImportProfile'));
      snapshotModule.clearAnonymousPlannerSnapshot(userId, profileId);
      await useSyncStore.getState().pullAll();
      onImported(profileId);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.errors.failedToImportProfile'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-1">
      {error && (
        <div className="space-y-1 text-xs text-red-600 dark:text-red-400 px-1">
          <div className="flex items-center gap-2">
            <LuTriangleAlert size={13} className="shrink-0" />
            <span>{error}</span>
          </div>
          <p className="text-neutral-600 dark:text-neutral-400">{t('settings.profiles.importFailedHint')}</p>
          <Button onClick={() => void handleDownloadBackup()} size="md">
            {t('settings.profiles.downloadBackup')}
          </Button>
        </div>
      )}
      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg px-4 py-3">
        <div className="flex items-start sm:items-center gap-3">
          <LuCloudUpload className="shrink-0 text-amber-600 dark:text-amber-400 mt-0.5 sm:mt-0" size={18} />
          <p className="flex-1 text-sm text-amber-800 dark:text-amber-300">{t('settings.profiles.importPrompt')}</p>
          <Button onClick={() => void handleImport()} disabled={loading} variant="primary" size="md" className="max-sm:hidden shrink-0">
            {loading ? t('common.saving') : t('settings.profiles.importData')}
          </Button>
          <IconButton onClick={onDone} label={t_ui('close')} size="xs">
            <LuX size={16} />
          </IconButton>
        </div>
        <div className="flex justify-end mt-2 sm:hidden">
          <Button onClick={() => void handleImport()} disabled={loading} variant="primary" size="md">
            {loading ? t('common.saving') : t('settings.profiles.importData')}
          </Button>
        </div>
      </div>
    </div>
  );
}
