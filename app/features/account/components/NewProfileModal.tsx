import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { gqlFetch } from '~/utils/gqlFetch';
import { GLKR_PROFILE_SERVER_OPTIONS, useAuthStore } from '~/store/authStore';
import { useSyncStore } from '~/store/syncStore';
import type { UserProfile } from '~/store/authStore';
import { getDefaultProfileServer, MAX_PROFILE_NAME_LENGTH, MAX_PROFILES_PER_USER, toGraphQLProfileServer } from '~/utils/profileServer';
import { Button } from '~/components/ui/Button';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import { Dialog } from '~/components/ui/Dialog';

type Server = UserProfile['server'];
type ServerGroup = 'JP' | 'GLKR';

interface Props {
  onClose: () => void;
}

export function NewProfileModal({ onClose }: Props) {
  const { t, i18n } = useTranslation('auth');
  const { t: t_ui } = useTranslation('ui');
  const defaultServer = getDefaultProfileServer(i18n.language);
  const [name, setName] = useState('');
  const [group, setGroup] = useState<ServerGroup>(defaultServer === 'jp' ? 'JP' : 'GLKR');
  const [glkrServer, setGlkrServer] = useState<(typeof GLKR_PROFILE_SERVER_OPTIONS)[number]['value']>(defaultServer === 'jp' ? 'kr' : defaultServer);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const { user } = useAuthStore();

  const selectedServer: Server = group === 'JP' ? 'jp' : glkrServer;

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if ((user?.profiles?.length ?? 0) >= MAX_PROFILES_PER_USER) {
      setError(t('settings.profiles.errors.maxProfiles'));
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await gqlFetch<{ createProfile: { id: string; name: string; server: string; isDefault: boolean; sortOrder: number; createdAt: string; updatedAt: string } }>(
        `mutation($input: CreateProfileInput!) {
          createProfile(input: $input) {
            id name server isDefault sortOrder createdAt updatedAt
          }
        }`,
        { input: { name: name.trim(), server: toGraphQLProfileServer(selectedServer) } },
      );

      const newProfile: UserProfile = {
        ...data.createProfile,
        server: data.createProfile.server.toLowerCase() as Server,
        avatarStudentId: null,
      };

      const currentUser = useAuthStore.getState().user;
      if (currentUser)
        useAuthStore.getState().setUser({
          ...currentUser,
          profiles: [...(currentUser.profiles ?? []), newProfile],
        });

      useAuthStore.getState().setActiveProfile(newProfile.id);
      if (currentUser) void useSyncStore.getState().initializeProfile(currentUser.id, newProfile.id);

      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog title={t('settings.profiles.newProfile')} onClose={onClose} className="sm:max-w-sm">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-4">
        <div>
          <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('settings.profiles.profileName')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('settings.profiles.exampleName')}
            maxLength={MAX_PROFILE_NAME_LENGTH}
            required
            className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">{t_ui('server')}</label>
          <SegmentedToggle
            options={[
              { value: 'JP', label: t('settings.profiles.serverGroups.jp') },
              { value: 'GLKR', label: t('settings.profiles.serverGroups.glkr') },
            ]}
            value={group}
            onChange={setGroup}
            fill
            className="mb-3"
          />

          {group === 'GLKR' && <SegmentedToggle options={GLKR_PROFILE_SERVER_OPTIONS} value={glkrServer} onChange={setGlkrServer} fill />}
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <Button type="submit" disabled={loading || !name.trim()} variant="primary" size="md" className="w-full">
          {loading ? t('settings.profiles.creatingProfile') : t('settings.profiles.create')}
        </Button>
      </form>
    </Dialog>
  );
}
