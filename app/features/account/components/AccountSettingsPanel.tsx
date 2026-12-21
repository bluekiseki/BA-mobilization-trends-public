import { useStudentListLink } from '~/features/students/logic/useStudentListLink';
import { useTimeZoneOption } from '~/utils/displayTime';
import { ProfileHistory } from '~/features/account/components/ProfileHistory';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { isSessionStaleCode } from '~/features/account/logic/authErrors';
import { localeLink } from '~/utils/localeLink';
import { getRelativeTime } from '~/utils/time';
import type { Locale } from '~/utils/i18n/config';
import { ChangePasswordForm } from '~/features/account/components/ChangePasswordForm';
import { NewProfileModal } from '~/features/account/components/NewProfileModal';
import { ImportDataBanner } from '~/features/account/components/ImportDataBanner';
import { ProfileAvatar } from '~/components/shell/ProfileAvatar';
import { DeviceSessions } from '~/features/account/components/DeviceSessions';
import { exportProfileData } from '~/components/shell/accountActions';
import { ClientOnly } from '~/components/common/ClientOnly';
import { ConfirmDialog } from '~/components/common/ConfirmDialog';
import StudentSearchDropdown from '~/components/student/StudentSearchDropdown';
import type { Student } from '~/types/data';
import { cdn } from '~/utils/cdn';
import { getLocaleShortName } from '~/utils/i18n/config';
import { LuTrash2, LuRefreshCw, LuDownload, LuUpload, LuX, LuPencil, LuArrowLeftRight } from 'react-icons/lu';
import { magicLinkLogin } from '~/data/livedataServer.json';
import { PROFILE_SERVER_OPTIONS, useAuthStore, type ProfileServer, type UserProfile } from '~/store/authStore';
import { SYNC_STALE_BUTTON_MS, useSyncStore } from '~/store/syncStore';
import { useIsStale } from '~/hooks/useRelativeTime';
import { getProfileServerLabel, isProfileServer, MAX_PROFILE_NAME_LENGTH, MAX_PROFILES_PER_USER, toGraphQLProfileServer } from '~/utils/profileServer';
import { getProfileStats, type ProfileStats } from '~/utils/profileDataStats';

// WebAuthn only works client-side, so this is excluded from the SSR bundle entirely.

const PasskeyRegisterButton = lazy(() => import('~/features/account/components/PasskeyRegisterButton.client').then((m) => ({ default: m.PasskeyRegisterButton })));

const pageSectionTitle = 'text-lg font-semibold text-neutral-900 dark:text-neutral-100';
// Inside the settings popup the headings look like the other tabs' headings
const embeddedSectionTitle = 'text-xs font-semibold text-neutral-500 dark:text-neutral-400';
const profileCard = 'rounded-md border bg-white dark:bg-neutral-900';
const settingRows = 'divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800';
const field = 'min-h-10 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100';
const action =
  'inline-flex min-h-10 shrink-0 items-center justify-center rounded-md border border-neutral-200 px-3 text-sm font-medium text-neutral-800 transition hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800';
const primaryAction =
  'inline-flex min-h-10 shrink-0 items-center justify-center rounded-md bg-ba-btn-blue px-3 text-sm font-medium text-neutral-900 transition hover:bg-ba-btn-blue-dark disabled:opacity-50';
const iconAction =
  'inline-flex size-10 shrink-0 items-center justify-center rounded-md text-neutral-600 transition hover:bg-neutral-100 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800';
const passkeyFormPlaceholder = <div aria-hidden="true" className="h-24 animate-pulse sm:h-16 rounded-md bg-neutral-100 dark:bg-neutral-800" />;
const statCell = 'row-span-3 grid min-w-0 grid-rows-subgrid items-start rounded-sm px-0.5 text-neutral-900 dark:text-neutral-100';
const statLabel = 'mt-0.5 text-xs font-normal leading-4 text-neutral-600 dark:text-neutral-400';
const statPlaceholder = <span aria-hidden="true" className="inline-block h-3 w-6 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />;

async function callGql<T = Record<string, unknown>>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  type GraphQLResponse = { data?: T; errors?: Array<{ message: string; extensions?: { originalError?: { message?: string } } }> };
  const json: GraphQLResponse = await res.json();
  if (json.errors?.length) {
    const e = json.errors[0];
    throw new Error(e.extensions?.originalError?.message ?? e.message);
  }
  const data: T | undefined = json.data;
  return data as T;
}

interface GameInfoDraft {
  uuid: string;
  friendCode: string;
  nickname: string;
}

interface ProfileAllDataResponse {
  profileAllData: Array<{ key: string; value: unknown; revision: number; updatedAt: number }>;
}

const PROFILE_ALL_DATA_QUERY = 'query ProfileAllData($id: ID!) { profileAllData(id: $id) { key value revision updatedAt } }';

async function loadProfileStats(id: string): Promise<ProfileStats> {
  const data = await callGql<ProfileAllDataResponse>(PROFILE_ALL_DATA_QUERY, { id });
  return getProfileStats(data.profileAllData);
}

const UPDATE_PROFILE_MUTATION =
  'mutation UpdateProfile($id: ID!, $input: UpdateProfileInput!) { updateProfile(id: $id, input: $input) { id name server isDefault sortOrder avatarStudentId createdAt updatedAt } }';

interface UpdateProfileResponse {
  updateProfile: Omit<UserProfile, 'server'> & { server: string };
}

export interface AccountSettingsData {
  user: { id: string; email?: string; username?: string | null };
  linkedProviders: string[];
  passkeys: { id: string; name: string | null; createdAt: string }[];
  profiles: UserProfile[];
}

/** The account settings content, shared by the /settings page and the settings popup. */
export function AccountSettingsPanel({ user, linkedProviders, passkeys, profiles: initialProfiles, onRefresh, embedded = false }: AccountSettingsData & { onRefresh: () => void; embedded?: boolean }) {
  const zone = useTimeZoneOption();
  const { t, i18n } = useTranslation('auth');
  const sectionTitle = embedded ? embeddedSectionTitle : pageSectionTitle;
  const studentListLink = useStudentListLink(i18n.language as Locale);
  const { t: t_ui } = useTranslation('ui');

  // Planner profile state — Selector returns only primitives/stable references (no object literals)
  const authUser = useAuthStore((s) => s.user);
  const activeProfileId = useAuthStore((s) => s.activeProfileId);
  // Fall back to the SSR-provided list until the client authStore hydrates, so the panel
  // isn't empty on first paint (see root.tsx's session-init effect for the hydration path).
  const profiles = authUser?.profiles ?? initialProfiles;
  const displayedActiveProfileId = activeProfileId ?? (profiles.find((profile) => profile.isDefault) ?? profiles[0])?.id;
  const syncStatus = useSyncStore((s) => s.status);
  const lastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const lastModifiedAt = useSyncStore((s) => s.lastModifiedAt);
  const syncInitialized = useSyncStore((s) => s.isInitialized);
  const syncConflictCount = useSyncStore((s) => Object.keys(s.conflicts).length);
  const isSyncStale = useIsStale(lastSyncedAt, SYNC_STALE_BUTTON_MS);
  const [showNewProfile, setShowNewProfile] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [deletingProfileId, setDeletingProfileId] = useState<string | null>(null);
  const [pendingDeleteProfileId, setPendingDeleteProfileId] = useState<string | null>(null);
  const [exportingProfileId, setExportingProfileId] = useState<string | null>(null);
  const [importingProfileId, setImportingProfileId] = useState<string | null>(null);
  const [importError, setImportError] = useState('');
  const [profileActionError, setProfileActionError] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [profileStats, setProfileStats] = useState<Record<string, ProfileStats>>({});
  useEffect(() => {
    if (!syncInitialized || lastSyncedAt !== null) {
      setShowImport(false);
    } else if (activeProfileId && authUser?.id) {
      void import('~/store/anonymousPlannerSnapshot.client').then(({ getAnonymousPlannerSnapshot }) => {
        setShowImport(getAnonymousPlannerSnapshot(authUser.id, activeProfileId) !== null);
      });
    }
  }, [lastSyncedAt, activeProfileId, authUser?.id, syncInitialized]);

  // Key by ids so the SSR -> authStore profile list swap doesn't trigger a refetch
  const profileIdsKey = profiles.map((p) => p.id).join(',');
  useEffect(() => {
    let cancelled = false;
    const ids = profileIdsKey ? profileIdsKey.split(',') : [];

    // Each profile resolves independently; a failure keeps the previous value (or the placeholder)
    ids.forEach((id) => {
      loadProfileStats(id)
        .then((stats) => {
          if (!cancelled) setProfileStats((previous) => ({ ...previous, [id]: stats }));
        })
        .catch(() => undefined);
    });

    return () => {
      cancelled = true;
    };
  }, [profileIdsKey]);

  const refreshProfileStats = async (profileId: string) => {
    const stats = await loadProfileStats(profileId);
    setProfileStats((previous) => ({ ...previous, [profileId]: stats }));
  };

  const handleDeleteProfile = async (profileId: string) => {
    if (profiles.length <= 1 || profileId === activeProfileId) return;
    setDeletingProfileId(profileId);
    setProfileActionError('');
    try {
      await callGql('mutation DeleteProfile($id: ID!) { deleteProfile(id: $id) }', { id: profileId });
      const currentUser = useAuthStore.getState().user;
      if (currentUser && currentUser.profiles) {
        useAuthStore.getState().setUser({ ...currentUser, profiles: currentUser.profiles.filter((p) => p.id !== profileId) });
      }
    } catch (err) {
      setProfileActionError(err instanceof Error ? err.message : t('settings.errors.failedToDeleteProfile'));
    } finally {
      setDeletingProfileId(null);
    }
  };

  const handleExportProfile = async (profileId: string, profileName: string, profileServer: string) => {
    setExportingProfileId(profileId);
    setProfileActionError('');
    try {
      await exportProfileData(profileId, profileName, profileServer);
    } catch (err) {
      setProfileActionError(err instanceof Error ? err.message : t('settings.errors.failedToExportProfile'));
    } finally {
      setExportingProfileId(null);
    }
  };

  const handleImportProfile = async (profileId: string, file: File) => {
    setImportingProfileId(profileId);
    setImportError('');
    try {
      const text = await file.text();
      type ImportData = { data?: Record<string, unknown> };
      const parsed: ImportData = JSON.parse(text) as ImportData;
      if (!parsed.data || typeof parsed.data !== 'object') throw new Error('Invalid file format');

      const current = await callGql<ProfileAllDataResponse>(PROFILE_ALL_DATA_QUERY, { id: profileId });
      const revisions = new Map(current.profileAllData.map((row) => [row.key, row.revision]));
      const imported = await callGql<{ syncProfileData: Array<{ key: string; status: 'APPLIED' | 'CONFLICT' }> }>(
        `mutation SyncProfileData($profileId:ID!,$changes:[SyncProfileDataChangeInput!]!){
          syncProfileData(profileId:$profileId,changes:$changes){ key status }
        }`,
        {
          profileId,
          changes: Object.entries(parsed.data).map(([key, value]) => ({ key, value, schemaVersion: 1, baseRevision: revisions.get(key) ?? 0 })),
        },
      );
      if (imported.syncProfileData.some((result) => result.status === 'CONFLICT')) throw new Error(t('settings.errors.failedToImportProfile'));
      if (profileId === activeProfileId) await useSyncStore.getState().pullAll();
      await refreshProfileStats(profileId);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : t('settings.errors.failedToImportProfile'));
    } finally {
      setImportingProfileId(null);
    }
  };

  const handleSwitchProfile = async (profileId: string) => {
    if (profileId === activeProfileId) return;
    setSwitchingId(profileId);
    useAuthStore.getState().setActiveProfile(profileId);
    await useSyncStore.getState().switchProfile(profileId);
    setSwitchingId(null);
  };

  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [gameInfoDraft, setGameInfoDraft] = useState<GameInfoDraft>({ uuid: '', friendCode: '', nickname: '' });
  const [profileServerDraft, setProfileServerDraft] = useState<ProfileServer>('jp');
  const [profileEditLoading, setProfileEditLoading] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState<string | null>(null);
  const [profileEditError, setProfileEditError] = useState('');
  const [savedGameInfo, setSavedGameInfo] = useState<Record<string, GameInfoDraft>>({});
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [avatarStudentDraft, setAvatarStudentDraft] = useState<number | null>(null);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [pickerStudents, setPickerStudents] = useState<Record<number, Student> | null>(null);
  const [pickerLoading, setPickerLoading] = useState(false);

  const openAvatarPicker = async () => {
    setAvatarPickerOpen(true);
    if (pickerStudents || pickerLoading) return;
    setPickerLoading(true);
    try {
      const metaRes = await fetch(cdn(`/schaledb.com/${getLocaleShortName(i18n.language as Locale)}.students.min.json`));
      const meta: Record<string, Student> = await metaRes.json();
      const merged: Record<number, Student> = {};
      for (const [id, student] of Object.entries(meta)) {
        merged[Number(id)] = student;
      }
      setPickerStudents(merged);
    } catch {
      setProfileEditError(t('settings.errors.failedToSaveProfile'));
    } finally {
      setPickerLoading(false);
    }
  };

  const handleOpenProfileEdit = async (profileId: string) => {
    if (editingProfileId === profileId) {
      setEditingProfileId(null);
      return;
    }
    setProfileEditLoading(profileId);
    setProfileEditError('');
    try {
      const profile = profiles.find((item) => item.id === profileId);
      if (!profile) return;
      type AllDataResponse = { profileAllData: { key: string; value: unknown }[] };
      const data = await callGql<AllDataResponse>('query($id:ID!){ profileAllData(id:$id){ key value } }', { id: profileId });
      const row = data.profileAllData.find((r) => r.key === 'gameInfo');
      const info = (row?.value ?? {}) as Partial<GameInfoDraft>;
      const draft: GameInfoDraft = {
        uuid: info.uuid ?? '',
        friendCode: info.friendCode ?? '',
        nickname: info.nickname ?? '',
      };
      setProfileNameDraft(profile.name);
      setProfileServerDraft(profile.server);
      setAvatarStudentDraft(profile.avatarStudentId);
      setAvatarPickerOpen(false);
      setGameInfoDraft(draft);
      setEditingProfileId(profileId);
    } catch (err) {
      setProfileEditError(err instanceof Error ? err.message : t('settings.errors.failedToSaveProfile'));
    } finally {
      setProfileEditLoading(null);
    }
  };

  const applyUpdatedProfile = (data: UpdateProfileResponse) => {
    const server = data.updateProfile.server.toLowerCase();
    if (!isProfileServer(server)) throw new Error(t('settings.errors.failedToSaveProfile'));
    const currentUser = useAuthStore.getState().user;
    if (!currentUser?.profiles) return;
    useAuthStore.getState().setUser({
      ...currentUser,
      profiles: currentUser.profiles.map((item) => (item.id === data.updateProfile.id ? { ...item, ...data.updateProfile, server } : item)),
    });
  };

  const updateProfileName = async (profile: UserProfile) => {
    const name = profileNameDraft.trim();
    if (!name || name === profile.name) return;
    const data = await callGql<UpdateProfileResponse>(UPDATE_PROFILE_MUTATION, { id: profile.id, input: { name } });
    applyUpdatedProfile(data);
  };

  const updateProfileServer = async (profile: UserProfile) => {
    if (profile.server === profileServerDraft) return;
    const data = await callGql<UpdateProfileResponse>(UPDATE_PROFILE_MUTATION, { id: profile.id, input: { server: toGraphQLProfileServer(profileServerDraft) } });
    applyUpdatedProfile(data);
  };

  const updateProfileAvatar = async (profile: UserProfile) => {
    if (profile.avatarStudentId === avatarStudentDraft) return;
    const data = await callGql<UpdateProfileResponse>(UPDATE_PROFILE_MUTATION, { id: profile.id, input: { avatarStudentId: avatarStudentDraft } });
    applyUpdatedProfile(data);
  };

  const saveGameInfo = async (profileId: string) => {
    const value: Partial<GameInfoDraft> = {};
    if (gameInfoDraft.uuid) value.uuid = gameInfoDraft.uuid;
    if (gameInfoDraft.friendCode) value.friendCode = gameInfoDraft.friendCode;
    if (gameInfoDraft.nickname) value.nickname = gameInfoDraft.nickname;
    const current = await callGql<ProfileAllDataResponse>(PROFILE_ALL_DATA_QUERY, { id: profileId });
    const baseRevision = current.profileAllData.find((row) => row.key === 'gameInfo')?.revision ?? 0;
    const saved = await callGql<{ syncProfileData: Array<{ status: 'APPLIED' | 'CONFLICT' }> }>(
      `mutation SyncProfileData($profileId:ID!,$changes:[SyncProfileDataChangeInput!]!){
        syncProfileData(profileId:$profileId,changes:$changes){ status }
      }`,
      { profileId, changes: [{ key: 'gameInfo', value, schemaVersion: 1, baseRevision }] },
    );
    if (saved.syncProfileData[0]?.status !== 'APPLIED') throw new Error(t('settings.errors.failedToSaveProfile'));
  };

  // Keeps the in-memory profile in sync so the home greeting updates without a reload.
  const applyNicknameToSession = (profileId: string, nickname: string) => {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser?.profiles) return;
    const trimmed = nickname.trim() || null;
    useAuthStore.getState().setUser({
      ...currentUser,
      profiles: currentUser.profiles.map((item) => (item.id === profileId ? { ...item, nickname: trimmed } : item)),
    });
  };

  const handleSaveProfile = async (profileId: string) => {
    setProfileSaving(profileId);
    setProfileEditError('');
    try {
      const profile = profiles.find((item) => item.id === profileId);
      if (!profile) throw new Error(t('settings.errors.failedToSaveProfile'));

      await updateProfileName(profile);
      await updateProfileServer(profile);
      await updateProfileAvatar(profile);
      await saveGameInfo(profileId);
      applyNicknameToSession(profileId, gameInfoDraft.nickname);
      setSavedGameInfo((prev) => ({ ...prev, [profileId]: { ...gameInfoDraft } }));
      setEditingProfileId(null);
    } catch (err) {
      setProfileEditError(err instanceof Error ? err.message : t('settings.errors.failedToSaveProfile'));
    } finally {
      setProfileSaving(null);
    }
  };

  const [unlinkLoading, setUnlinkLoading] = useState<string | null>(null);
  const [accountError, setAccountError] = useState('');
  const [passkeyDeleteLoading, setPasskeyDeleteLoading] = useState<string | null>(null);
  const [passkeyError, setPasskeyError] = useState('');
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailSent, setEmailSent] = useState(false);
  const [showDeleteSection, setShowDeleteSection] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleDeletePasskey = async (id: string) => {
    setPasskeyDeleteLoading(id);
    setPasskeyError('');
    try {
      const res = await fetch('/api/auth/passkey/delete-passkey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { code?: string };
        if (isSessionStaleCode(data.code)) throw new Error(t('settings.errors.deleteAccountSessionExpired'));
        throw new Error(t('settings.errors.failedToDeletePasskey'));
      }
      onRefresh();
    } catch (err) {
      setPasskeyError(err instanceof Error ? err.message : t('settings.errors.failedToDeletePasskey'));
    } finally {
      setPasskeyDeleteLoading(null);
    }
  };

  const handleLinkGithub = async () => {
    try {
      const res = await fetch('/api/auth/link-social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'github',
          callbackURL: localeLink(i18n.language, '/settings'),
        }),
      });

      if (!res.ok) throw new Error(t('settings.errors.failedToStartGithubLinking'));
      type LinkResponse = { url?: string };
      const data: LinkResponse = await res.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : t('settings.errors.failedToLinkGithub'));
    }
  };

  const handleUnlinkAccount = async (providerId: string, accountId: string) => {
    setUnlinkLoading(providerId);
    try {
      const res = await fetch('/api/auth/unlink-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId, accountId }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string; code?: string };
        if (isSessionStaleCode(data.code)) throw new Error(t('settings.errors.deleteAccountSessionExpired'));
        throw new Error(data.message ?? t('settings.errors.failedToUnlinkAccount'));
      }
      onRefresh();
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : t('settings.errors.failedToUnlinkAccount'));
    } finally {
      setUnlinkLoading(null);
    }
  };

  const handleLogout = async () => {
    const res = await fetch('/api/auth/sign-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!res.ok) {
      console.error('Logout failed:', res.status, await res.text());
      return;
    }
    useAuthStore.getState().logout();
    useSyncStore.getState().clearAccountData();
    window.location.href = localeLink(i18n.language, '/');
  };

  const handleDeleteAccount = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDeleteError('');
    setDeleteLoading(true);
    try {
      type DeleteResponse = {
        message?: string;
        code?: string;
      };

      const res = await fetch('/api/auth/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const data: DeleteResponse = await res.json();
        if (isSessionStaleCode(data?.code)) throw new Error(t('settings.errors.deleteAccountSessionExpired'));
        throw new Error(data?.message || t('settings.errors.failedToDeleteAccount'));
      }
      window.location.href = localeLink(i18n.language, '/');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : t('settings.errors.failedToDeleteAccount'));
    } finally {
      setDeleteLoading(false);
    }
  };

  const isLinked = (providerId: string) => linkedProviders.includes(providerId);

  const hasSyntheticEmail = user.email?.endsWith('@users.internal') ?? true;

  const handleAddEmail = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setEmailError('');
    setEmailLoading(true);
    try {
      type EmailResponse = {
        message?: string;
        error?: string;
      };

      const res = await fetch('/api/auth/change-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newEmail: emailInput, callbackURL: localeLink(i18n.language, '/settings') }),
      });
      if (!res.ok) {
        const data: EmailResponse = await res.json();
        throw new Error(data?.message || data?.error || t('settings.errors.failedToAddEmail'));
      }
      setShowEmailForm(false);
      setEmailInput('');
      setEmailError('');
      setEmailSent(true);
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : t('settings.errors.failedToAddEmail'));
    } finally {
      setEmailLoading(false);
    }
  };

  return (
    <div className={embedded ? 'space-y-6 p-4' : 'space-y-7 px-4 py-6 sm:px-5 sm:py-8'}>
      {!embedded && <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl dark:text-white">{t('settings.header.title')}</h1>}

      {/* Planner Profiles */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={sectionTitle}>{t('settings.profiles.title')}</h2>
          {profiles.length < MAX_PROFILES_PER_USER && (
            <button type="button" onClick={() => setShowNewProfile(true)} className={action}>
              {t('settings.profiles.newProfile')}
            </button>
          )}
        </div>

        {showImport && activeProfileId && authUser && (
          <ImportDataBanner
            userId={authUser.id}
            profileId={activeProfileId}
            onDone={() => setShowImport(false)}
            onImported={(profileId) => {
              void refreshProfileStats(profileId).catch((error: unknown) => setProfileActionError(error instanceof Error ? error.message : t('settings.errors.failedToImportProfile')));
            }}
          />
        )}
        {profileActionError && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {profileActionError}
          </p>
        )}
        {importError && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {importError}
          </p>
        )}
        {!editingProfileId && profileEditError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {profileEditError}
          </p>
        )}

        <div className="space-y-3">
          {profiles.map((profile) => (
            <div key={profile.id} className={`${profileCard} ${profile.id === displayedActiveProfileId ? 'border-blue-300 dark:border-blue-800' : 'border-neutral-200 dark:border-neutral-700'}`}>
              <div className="flex flex-col items-start justify-between gap-3 px-3 py-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <ProfileAvatar studentId={profile.avatarStudentId} name={profile.name} className="size-14" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="text-lg font-semibold wrap-anywhere text-neutral-900 dark:text-white">{profile.name}</h3>
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        {getProfileServerLabel(profile.server)}
                      </span>
                      {profile.id === displayedActiveProfileId && (
                        <span className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-300">
                          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                          {t('settings.profiles.active')}
                        </span>
                      )}
                    </div>
                    {profile.nickname && <p className="text-xs wrap-anywhere text-neutral-600 dark:text-neutral-400">{profile.nickname}</p>}
                    {savedGameInfo[profile.id]?.uuid && <p className="text-xs wrap-anywhere text-neutral-600 dark:text-neutral-400">UID {savedGameInfo[profile.id].uuid}</p>}
                    {profile.id === displayedActiveProfileId && (
                      <p
                        className={`mt-1 flex min-h-4 flex-wrap items-center gap-1 text-xs ${
                          syncStatus === 'error' || syncStatus === 'conflict'
                            ? 'text-red-700 dark:text-red-400'
                            : syncStatus === 'syncing'
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {!activeProfileId || (syncStatus === 'idle' && syncInitialized)
                          ? null
                          : syncStatus === 'synced'
                            ? lastModifiedAt
                              ? `${t('settings.profiles.synced')} · ${getRelativeTime(lastModifiedAt, i18n.language as Locale, undefined, zone)}`
                              : t('settings.profiles.synced')
                            : syncStatus === 'syncing'
                              ? t('settings.profiles.syncing')
                              : syncStatus === 'conflict'
                                ? t('settings.profiles.syncConflictCount', { count: syncConflictCount })
                                : syncStatus === 'error'
                                  ? t('settings.profiles.syncError')
                                  : t('settings.profiles.notSynced')}
                        {syncStatus === 'error' && (
                          <button type="button" onClick={() => void useSyncStore.getState().forceSync()} className="font-medium underline decoration-dotted hover:no-underline">
                            {t('settings.profiles.forceSync')}
                          </button>
                        )}
                        {syncStatus === 'synced' && isSyncStale && (
                          <button type="button" onClick={() => void useSyncStore.getState().pullAll()} className="font-medium underline decoration-dotted hover:no-underline">
                            {t('settings.profiles.forceSync')}
                          </button>
                        )}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void handleOpenProfileEdit(profile.id)}
                    disabled={profileEditLoading !== null || profileSaving !== null}
                    aria-expanded={editingProfileId === profile.id}
                    className={`${action} gap-1.5`}
                  >
                    {profileEditLoading === profile.id ? <LuRefreshCw size={14} className="animate-spin" /> : editingProfileId === profile.id ? <LuX size={14} /> : <LuPencil size={14} />}
                    {t('settings.profiles.editProfile')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportProfile(profile.id, profile.name, profile.server)}
                    disabled={exportingProfileId === profile.id}
                    aria-label={t('settings.profiles.exportData')}
                    title={t('settings.profiles.exportData')}
                    className={iconAction}
                  >
                    {exportingProfileId === profile.id ? <LuRefreshCw size={16} className="animate-spin" /> : <LuDownload size={16} />}
                  </button>
                  <label
                    title={t('settings.profiles.importData')}
                    className={`${iconAction} relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 ${importingProfileId === profile.id ? 'opacity-50' : ''}`}
                  >
                    {importingProfileId === profile.id ? <LuRefreshCw size={16} className="animate-spin" /> : <LuUpload size={16} />}
                    <input
                      type="file"
                      accept=".json"
                      aria-label={t('settings.profiles.importData')}
                      disabled={importingProfileId === profile.id}
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleImportProfile(profile.id, file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {profile.id !== displayedActiveProfileId && profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPendingDeleteProfileId(profile.id)}
                      disabled={deletingProfileId !== null || activeProfileId === null}
                      aria-label={t('settings.profiles.deleteProfile')}
                      title={t('settings.profiles.deleteProfile')}
                      className={`${iconAction} hover:text-red-700 dark:hover:text-red-400`}
                    >
                      {deletingProfileId === profile.id ? <LuRefreshCw size={16} className="animate-spin" /> : <LuTrash2 size={16} />}
                    </button>
                  )}
                  {profile.id === displayedActiveProfileId ? (
                    <ProfileHistory className={action} />
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSwitchProfile(profile.id)}
                      disabled={switchingId !== null || activeProfileId === null}
                      aria-busy={switchingId === profile.id}
                      className={`${primaryAction} gap-1.5`}
                    >
                      {switchingId === profile.id ? <LuRefreshCw size={14} className="animate-spin" /> : <LuArrowLeftRight size={14} />}
                      {t('settings.profiles.switch')}
                    </button>
                  )}
                </div>
              </div>
              {editingProfileId !== profile.id && (
                <div className="grid grid-cols-2 gap-x-1 border-t border-neutral-200 px-2 py-1 text-center min-[30rem]:grid-cols-3 sm:grid-cols-4 md:grid-cols-8 dark:border-neutral-800">
                  {(() => {
                    const stats = profileStats[profile.id];
                    const locale = i18n.language as Locale;
                    const renderCount = (count?: number) => <span className="mt-1 text-base font-semibold leading-5 tabular-nums">{count?.toLocaleString(locale) ?? statPlaceholder}</span>;
                    const renderSyncedAt = (key: string) => {
                      const ts = stats?.syncedAt[key];
                      const dateClass = 'mb-1 mt-0.5 min-h-4 text-[11px] font-normal leading-4 text-neutral-500 dark:text-neutral-400';
                      if (!ts) return <span aria-hidden="true" className={dateClass} />;
                      const date = new Date(ts);
                      return (
                        <time dateTime={date.toISOString()} className={dateClass} title={date.toLocaleString(locale, zone)}>
                          {getRelativeTime(ts, locale, { month: 'short', day: 'numeric' }, zone)}
                        </time>
                      );
                    };

                    return (
                      <>
                        <div className={statCell}>
                          {renderCount(stats?.inventoryTypes)}
                          {stats ? (
                            <span
                              title={t('settings.profiles.stats.inventory', { total: stats.inventoryTotal.toLocaleString(locale) })}
                              className={`${statLabel} cursor-help underline decoration-dotted underline-offset-2`}
                            >
                              {t('settings.profiles.stats.inventoryLabel')}
                            </span>
                          ) : (
                            <span className={statLabel}>{t('settings.profiles.stats.inventoryLabel')}</span>
                          )}
                          {renderSyncedAt('inventory')}
                        </div>
                        {(
                          [
                            ['students', '/students'],
                            ['equipmentPlans', '/planner/equipment'],
                            ['resourceGoals', '/planner/resources'],
                            ['gachaStrategies', '/planner/gacha'],
                            ['eventPlans', '/planner/event'],
                            ['raidRecords', '/my/raids'],
                            ['gachaRecords', '/my/gacha'],
                          ] as const
                        ).map(([key, to]) => {
                          const content = (
                            <>
                              {renderCount(stats?.[key])}
                              <span className={statLabel}>{t(`settings.profiles.stats.${key}`)}</span>
                              {renderSyncedAt(key)}
                            </>
                          );
                          return profile.id === displayedActiveProfileId ? (
                            <Link
                              key={key}
                              to={key === 'students' ? studentListLink : localeLink(i18n.language, to)}
                              className={`${statCell} hover:bg-neutral-100 hover:underline dark:hover:bg-neutral-800`}
                            >
                              {content}
                            </Link>
                          ) : (
                            <div key={key} className={statCell}>
                              {content}
                            </div>
                          );
                        })}
                      </>
                    );
                  })()}
                </div>
              )}
              {editingProfileId === profile.id && (
                <form
                  aria-label={t('settings.profiles.editProfile')}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!profileSaving && !profileEditLoading) void handleSaveProfile(profile.id);
                  }}
                  className="space-y-4 border-t border-neutral-200 px-3 py-3 dark:border-neutral-800"
                >
                  <div className="grid gap-3 sm:grid-cols-[2fr_1fr] md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
                    <div>
                      <label htmlFor="profile-edit-name" className="mb-1 block text-sm font-medium">
                        {t('settings.profiles.profileName')}
                      </label>
                      <input id="profile-edit-name" value={profileNameDraft} onChange={(event) => setProfileNameDraft(event.target.value)} maxLength={MAX_PROFILE_NAME_LENGTH} className={field} />
                    </div>
                    <div>
                      <label htmlFor="profile-edit-server" className="mb-1 block text-sm font-medium">
                        {t_ui('server')}
                      </label>
                      <select id="profile-edit-server" value={profileServerDraft} onChange={(event) => setProfileServerDraft(event.target.value as ProfileServer)} className={field}>
                        {PROFILE_SERVER_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2 md:col-span-1">
                      <p className="mb-1 text-sm font-medium">
                        {t('settings.profiles.representativeStudent')} <span className="text-xs font-normal text-neutral-600 dark:text-neutral-400">{t('settings.gameInfo.optional')}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <ProfileAvatar studentId={avatarStudentDraft} name={profile.name} className="size-10" />
                        <button type="button" onClick={() => (avatarPickerOpen ? setAvatarPickerOpen(false) : void openAvatarPicker())} aria-expanded={avatarPickerOpen} className={action}>
                          {avatarPickerOpen ? t_ui('cancel') : t_ui('select')}
                        </button>
                        {avatarStudentDraft !== null && (
                          <button type="button" onClick={() => setAvatarStudentDraft(null)} className={action}>
                            {t_ui('reset')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {avatarPickerOpen && (
                    <div className="min-h-12">
                      {pickerLoading && (
                        <p role="status" className="text-sm text-neutral-600 dark:text-neutral-400">
                          {t_ui('loading')}
                        </p>
                      )}
                      {pickerStudents && (
                        <StudentSearchDropdown
                          students={pickerStudents}
                          selectedStudentId={avatarStudentDraft}
                          setSelectedStudentId={(id) => {
                            setAvatarStudentDraft(id);
                            setAvatarPickerOpen(false);
                          }}
                          hideLavel
                        />
                      )}
                    </div>
                  )}
                  <fieldset className="min-w-0 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                    <legend className="pr-2 text-sm font-medium">
                      {t('settings.gameInfo.title')} <span className="text-xs font-normal text-neutral-600 dark:text-neutral-400">{t('settings.gameInfo.optional')}</span>
                    </legend>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label htmlFor="profile-edit-uid" className="mb-1 block text-sm">
                          {t('settings.gameInfo.uuid')}
                        </label>
                        <input
                          id="profile-edit-uid"
                          inputMode="numeric"
                          value={gameInfoDraft.uuid}
                          onChange={(event) => setGameInfoDraft((draft) => ({ ...draft, uuid: event.target.value.replace(/\D/g, '') }))}
                          maxLength={20}
                          className={field}
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-edit-friend-code" className="mb-1 block text-sm">
                          {t('settings.gameInfo.friendCode')}
                        </label>
                        <input
                          id="profile-edit-friend-code"
                          value={gameInfoDraft.friendCode}
                          onChange={(event) => setGameInfoDraft((draft) => ({ ...draft, friendCode: event.target.value.replace(/[^a-zA-Z0-9]/g, '') }))}
                          maxLength={20}
                          className={field}
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-edit-nickname" className="mb-1 block text-sm">
                          {t('settings.gameInfo.nickname')}
                        </label>
                        <input
                          id="profile-edit-nickname"
                          value={gameInfoDraft.nickname}
                          onChange={(event) => setGameInfoDraft((draft) => ({ ...draft, nickname: event.target.value }))}
                          maxLength={20}
                          className={field}
                        />
                      </div>
                    </div>
                  </fieldset>
                  {profileEditError && (
                    <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                      {profileEditError}
                    </p>
                  )}
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setEditingProfileId(null)} disabled={profileSaving !== null} className={action}>
                      {t_ui('cancel')}
                    </button>
                    <button type="submit" disabled={profileSaving !== null || profileEditLoading !== null} className={primaryAction}>
                      {profileSaving === profile.id ? t('common.saving') : t('common.save')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>

        {showNewProfile && <NewProfileModal onClose={() => setShowNewProfile(false)} />}
      </section>

      <div className="grid items-start gap-6 md:grid-cols-2 md:gap-x-8">
        <div className="grid min-w-0 gap-6 md:contents">
          <section className="min-w-0 space-y-2 md:col-start-1 md:row-start-1">
            <h2 className={sectionTitle}>{t('settings.account.title')}</h2>
            <dl className="border-t border-neutral-200 pt-1 text-sm dark:border-neutral-800">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <dt className="text-neutral-600 dark:text-neutral-400">{t('settings.account.loginId')}</dt>
                <dd className="min-w-0 wrap-anywhere">{user.username || t_ui('none')}</dd>
              </div>
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <dt className="text-neutral-600 dark:text-neutral-400">{t_ui('email')}</dt>
                <dd className="min-w-0 wrap-anywhere">{hasSyntheticEmail ? t_ui('none') : user.email}</dd>
              </div>
            </dl>
            <div className="flex justify-end">
              <button type="button" onClick={() => void handleLogout()} className={action}>
                {t('settings.dangerZone.logout')}
              </button>
            </div>
          </section>

          {/* Sign-in Methods */}
          <section className="min-w-0 space-y-2 md:col-start-1 md:row-start-2">
            <h2 className={sectionTitle}>{t('settings.signinMethods.title')}</h2>

            {accountError && (
              <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                {accountError}
              </p>
            )}

            <div className={settingRows}>
              {/* Password */}
              <div className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-white">{t('settings.signinMethods.password.label')}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('settings.signinMethods.password.description')}</p>
                  </div>
                  {!showPasswordForm && (
                    <button onClick={() => setShowPasswordForm(true)} className={action}>
                      {isLinked('credential') ? t('settings.signinMethods.password.change') : t('settings.signinMethods.password.setPassword')}
                    </button>
                  )}
                </div>
                {showPasswordForm && (
                  <ClientOnly>
                    <ChangePasswordForm
                      mode={isLinked('credential') ? 'change' : 'set'}
                      storedUsername={user.username ?? undefined}
                      onSuccess={() => {
                        setShowPasswordForm(false);
                        onRefresh();
                      }}
                      onCancel={() => setShowPasswordForm(false)}
                    />
                  </ClientOnly>
                )}
              </div>

              {/* Magic Link */}
              {magicLinkLogin && (
                <div className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="shrink-0">
                      <p className="text-sm font-medium text-neutral-900 dark:text-white">{t('settings.signinMethods.magicLink.label')}</p>
                      <p className="text-xs wrap-anywhere text-neutral-500 dark:text-neutral-400">{hasSyntheticEmail ? t('settings.signinMethods.magicLink.noEmail') : user.email}</p>
                    </div>
                    <div className="shrink-0">
                      {emailSent ? (
                        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">{t('settings.signinMethods.magicLink.checkInbox')}</span>
                      ) : (
                        !showEmailForm && (
                          <button onClick={() => setShowEmailForm(true)} className={action}>
                            {hasSyntheticEmail ? t('settings.signinMethods.magicLink.addEmail') : t('settings.signinMethods.magicLink.changeEmail')}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  {emailSent && <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">{t('settings.signinMethods.magicLink.verificationSent')}</p>}
                  {showEmailForm && (
                    <form onSubmit={(e) => void handleAddEmail(e)} className="mt-3 space-y-2">
                      <input
                        type="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        required
                        placeholder={t('common.emailPlaceholder')}
                        className={field}
                        autoComplete="email"
                      />
                      {emailError && (
                        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                          {emailError}
                        </p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowEmailForm(false);
                            setEmailInput('');
                            setEmailError('');
                          }}
                          className={`${action} flex-1`}
                        >
                          {t_ui('cancel')}
                        </button>
                        <button type="submit" disabled={emailLoading} className={`${primaryAction} flex-1`}>
                          {emailLoading ? t('common.saving') : t('settings.signinMethods.magicLink.saveEmail')}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* GitHub */}
              <div className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 dark:text-white">{t('settings.signinMethods.github.label')}</p>
                  </div>
                  <div className="shrink-0">
                    {isLinked('github') ? (
                      linkedProviders.filter((p) => p !== 'github').length > 0 ? (
                        <button onClick={() => void handleUnlinkAccount('github', '')} disabled={unlinkLoading === 'github'} className={`${action} text-red-700 dark:text-red-400`}>
                          {t('settings.signinMethods.github.unlink')}
                        </button>
                      ) : null
                    ) : (
                      <button onClick={() => void handleLinkGithub()} className={action}>
                        {t('settings.signinMethods.github.connect')}
                      </button>
                    )}
                  </div>
                </div>
                {isLinked('github') && linkedProviders.filter((p) => p !== 'github').length === 0 && (
                  <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">{t('settings.signinMethods.github.unlinkBlocked')}</p>
                )}
              </div>
            </div>
          </section>
        </div>
        <div className="grid min-w-0 gap-6 md:contents">
          <section className="min-w-0 space-y-2 md:col-start-2 md:row-start-1">
            <h2 className={sectionTitle}>{t('settings.passkeySection.title')}</h2>
            <div className={settingRows}>
              {passkeyError && (
                <p role="alert" className="py-2 text-sm text-red-700 dark:text-red-400">
                  {passkeyError}
                </p>
              )}
              {passkeys.length > 0 && (
                <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {passkeys.map((passkey) => (
                    <li key={passkey.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0 wrap-anywhere">
                        <p className="text-sm font-medium text-neutral-900 dark:text-white">{passkey.name || t('settings.passkeySection.title')}</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          {t('settings.passkeySection.added')} {new Date(passkey.createdAt).toLocaleDateString(undefined, zone)}
                        </p>
                      </div>
                      <button
                        onClick={() => void handleDeletePasskey(passkey.id)}
                        disabled={passkeyDeleteLoading === passkey.id}
                        className={`${iconAction} text-red-700 dark:text-red-400`}
                        aria-label={t_ui('delete')}
                        title={t_ui('delete')}
                      >
                        <LuTrash2 size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="py-3">
                {/* ClientOnly keeps the lazy boundary from being evaluated during SSR,
                    where the .client module's export resolves to undefined. */}
                <ClientOnly fallback={passkeyFormPlaceholder}>
                  <Suspense fallback={passkeyFormPlaceholder}>
                    <PasskeyRegisterButton
                      onSuccess={() => {
                        onRefresh();
                      }}
                      embedded
                    />
                  </Suspense>
                </ClientOnly>
              </div>
            </div>
          </section>

          <div className="min-w-0 md:col-start-2 md:row-start-2">
            <DeviceSessions />
          </div>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className={sectionTitle}>{t('settings.dangerZone.title')}</h2>
        <div className="border-l-2 border-red-300 bg-red-50/50 dark:border-red-900 dark:bg-red-950/20">
          <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
            <div className="min-w-0">
              <h3 className="text-sm font-medium text-red-800 dark:text-red-300">{t('settings.dangerZone.deleteAccount')}</h3>
              <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-300">{t('settings.dangerZone.permanent')}</p>
            </div>
            {!showDeleteSection && (
              <button
                type="button"
                onClick={() => setShowDeleteSection(true)}
                className="min-h-10 rounded-md border border-red-300 px-3 text-sm font-medium text-red-800 transition hover:bg-red-100 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950"
              >
                {t('settings.dangerZone.deleteAccount')}
              </button>
            )}
          </div>
          {showDeleteSection && (
            <form onSubmit={(e) => void handleDeleteAccount(e)} className="space-y-3 border-t border-red-200 px-3 py-3 dark:border-red-900">
              <div>
                <label htmlFor="settings-delete-confirm" className="mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                  {t('settings.dangerZone.confirmText')} <span className="font-mono font-bold text-neutral-900 dark:text-white">DELETE</span> {t('settings.dangerZone.typeDelete')}
                </label>
                <input
                  id="settings-delete-confirm"
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  required
                  placeholder={t('settings.dangerZone.deleteConfirmPlaceholder')}
                  className={field}
                />
              </div>
              {deleteError && (
                <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                  {deleteError}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteSection(false);
                    setDeleteConfirmText('');
                  }}
                  className={action}
                >
                  {t_ui('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={deleteLoading || deleteConfirmText !== 'DELETE'}
                  className="min-h-10 rounded-md bg-red-700 px-3 text-sm font-medium text-white transition hover:bg-red-800 disabled:opacity-50"
                >
                  {deleteLoading ? t('settings.dangerZone.deleting') : t('settings.dangerZone.permanentlyDelete')}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={pendingDeleteProfileId !== null}
        message={t('settings.profiles.deleteProfileConfirm')}
        danger
        onCancel={() => setPendingDeleteProfileId(null)}
        onConfirm={() => {
          const id = pendingDeleteProfileId;
          setPendingDeleteProfileId(null);
          if (id) void handleDeleteProfile(id);
        }}
      />
    </div>
  );
}
