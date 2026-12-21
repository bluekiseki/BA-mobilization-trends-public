import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { data, Link, useLoaderData, type LoaderFunctionArgs } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HiOutlinePlus, HiOutlineArrowUpTray, HiOutlineArrowDownTray } from 'react-icons/hi2';
import { getInstance } from '~/middleware/i18next';
import { createLinkHreflang, createMetaDescriptor } from '~/components/shell/head';
import { RaidHistoryFormModal } from '~/features/my/raids/RaidHistoryFormModal';
import { RaidHistoryTable } from '~/features/my/raids/RaidHistoryTable';
import { RaidStatsTab } from '~/features/my/raids/RaidStatsTab';
import { buildRaidOptions } from '~/features/my/raids/raidOptions';
import { CheckboxSelect, type CheckboxSelectOption } from '~/components/common/CheckboxSelect';
import { useAuthStore } from '~/store/authStore';
import { useRaidHistoryStore } from '~/store/planner/useRaidHistoryStore';
import type { RaidHistoryEntry, RaidHistoryServer, RaidType } from '~/types/raidHistory';
import type { Student, StudentData } from '~/types/plannerData';
import type { Locale } from '~/utils/i18n/config';
import { getLocaleShortName } from '~/utils/i18n/config';
import { loadScheduleDataV2 } from '~/utils/calender.data.v2';
import { cdn } from '~/utils/cdn';
import { PROFILE_SERVER_OPTIONS } from '~/store/authStore';
import { localeLink } from '~/utils/localeLink';
import { downloadFile } from '~/utils/downloadFile';
import { RAID_HISTORY_EXPORT_VERSION } from '~/features/my/common/historyJsonExchange';
import { ProfileDataSchemas } from '~/schemas/profileDataValidation';
import { PageHeader } from '~/components/common/PageHeader';
import { HistoryExternalEditPromptButton } from '~/features/my/common/HistoryExternalEditPromptButton';
import { studentSheetPreloadLinks } from '~/utils/iconSheet';
import type { AppHandle } from '~/types/link';

type RaidHistorySort = 'date_desc' | 'date_asc' | 'added_desc' | 'added_asc';

function getDefaultServer(locale: Locale): RaidHistoryServer {
  if (locale === 'ko') return 'kr';
  if (locale === 'ja') return 'jp';
  if (locale === 'zh-Hant') return 'tw';
  return 'na';
}

export function loader({ context }: LoaderFunctionArgs) {
  const i18n = getInstance(context);
  const locale = i18n.language as Locale;
  const krData = loadScheduleDataV2({ server: 'kr', tracksToLoad: ['raid', 'multifloor'] });
  const jpData = loadScheduleDataV2({ server: 'jp', tracksToLoad: ['raid', 'multifloor'] });
  const serverOptions = PROFILE_SERVER_OPTIONS;
  return data({
    siteTitle: i18n.t('common:title'),
    title: i18n.t('mypage:raids.title'),
    description: i18n.t('mypage:raids.description'),
    locale,
    defaultServer: getDefaultServer(locale),
    serverOptions,
    raidOptions: serverOptions.flatMap((serverOption) =>
      buildRaidOptions(serverOption.value, serverOption.value === 'jp' ? [...jpData.tracks.raid, ...jpData.tracks.multifloor] : [...krData.tracks.raid, ...krData.tracks.multifloor], locale, i18n),
    ),
  });
}

export function meta({ loaderData }: { loaderData: { title: string; siteTitle: string; description: string } }) {
  return createMetaDescriptor(`${loaderData.title} | ${loaderData.siteTitle}`, loaderData.description, '/img/raid.webp');
}

export function links() {
  return [...createLinkHreflang('/my/raids')];
}

export default function MyRaidHistoryPage() {
  const { raidOptions, serverOptions, locale, defaultServer } = useLoaderData<typeof loader>();
  const { t } = useTranslation('mypage');
  const { t: t_ui } = useTranslation('ui');
  const { t: ta } = useTranslation('auth');
  const { t: t_g } = useTranslation('game');
  const user = useAuthStore((s) => s.user);
  const activeProfileId = useAuthStore((s) => s.activeProfileId);
  const entries = useRaidHistoryStore((s) => s.entries);
  const addEntry = useRaidHistoryStore((s) => s.addEntry);
  const updateEntry = useRaidHistoryStore((s) => s.updateEntry);
  const deleteEntry = useRaidHistoryStore((s) => s.deleteEntry);
  const replaceEntries = useRaidHistoryStore((s) => s.replaceEntries);
  const [students, setStudents] = useState<Record<string, Student>>({});
  const [serverFilter, setServerFilter] = useState<RaidHistoryServer | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<Set<RaidType | 'all'>>(new Set(['all']));
  const [sortOrder, setSortOrder] = useState<RaidHistorySort>('date_desc');
  const [activeTab, setActiveTab] = useState<'records' | 'stats'>('records');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<RaidHistoryEntry | undefined>(undefined);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importError, setImportError] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const activeProfileServer = user?.profiles?.find((profile) => profile.id === activeProfileId)?.server;

  useEffect(() => {
    if (activeProfileServer) setServerFilter(activeProfileServer);
  }, [activeProfileServer]);

  useEffect(() => {
    const loadStudents = async () => {
      const studentsRes = await fetch(cdn(`/schaledb.com/${getLocaleShortName(locale)}.students.min.json`));
      const studentData: StudentData = await studentsRes.json();
      setStudents(studentData);
    };
    void loadStudents();
  }, [locale]);

  const filteredEntries = useMemo(() => {
    const safeEntries = Array.isArray(entries) ? entries : [];
    const filtered = safeEntries
      .filter((entry) => (serverFilter === 'all' || entry.server === serverFilter) && (typeFilter.has('all') || typeFilter.has(entry.raidType)))
      .map((entry, index) => ({ entry, index }));

    filtered.sort((a, b) => {
      if (sortOrder === 'date_desc') return (b.entry.date ?? '').localeCompare(a.entry.date ?? '') || b.index - a.index;
      if (sortOrder === 'date_asc') return (a.entry.date ?? '').localeCompare(b.entry.date ?? '') || a.index - b.index;
      if (sortOrder === 'added_desc') return b.index - a.index;
      return a.index - b.index;
    });

    return filtered.map(({ entry }) => entry);
  }, [entries, serverFilter, typeFilter, sortOrder]);

  const saveEntry = (entry: RaidHistoryEntry) => {
    if (editingEntry) updateEntry(entry);
    else addEntry(entry);
    setIsModalOpen(false);
    setEditingEntry(undefined);
  };

  const exportJson = () => {
    const exportData = { entries, timestamp: new Date().toISOString(), version: RAID_HISTORY_EXPORT_VERSION };
    downloadFile(JSON.stringify(exportData, null, 2), `BA_RaidHistory_${new Date().toISOString().slice(0, 10)}.json`);
  };

  const notifyImportResult = (message: string, isError = false) => {
    setImportMessage(message);
    setImportError(isError);
  };

  const readRaidImportPayload = (raw: string) => {
    const parsed = JSON.parse(raw) as unknown;
    const normalized = Array.isArray(parsed) ? { entries: parsed } : parsed;
    const validated = ProfileDataSchemas.raidHistory.safeParse(normalized);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      const path = issue?.path.length ? ` (${issue.path.join('.')})` : '';
      throw new Error(t('raids.error.invalidFormat') + path);
    }
    return validated.data;
  };

  const importJsonFile = async (file: File) => {
    try {
      const raw = await file.text();
      const payload = readRaidImportPayload(raw);
      replaceEntries(payload.entries);
      notifyImportResult(t('raids.importSuccess', { count: payload.entries.length }));
    } catch (error) {
      notifyImportResult(error instanceof Error ? error.message : t('raids.error.importFailed'), true);
    }
  };

  const handleImportButtonClick = () => {
    importInputRef.current?.click();
  };

  const handleImportInputChange = async (event: ChangeEvent<HTMLInputElement>) => {
    // Keep the element: React clears event.currentTarget once the handler awaits.
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    await importJsonFile(file);
    // Reset so picking the same file again fires onChange.
    input.value = '';
  };

  return (
    <div className="space-y-5 px-3 py-4 sm:px-4 xl:px-0">
      <PageHeader title={t('raids.title')} description={t('raids.description')} />

      <div className="flex flex-wrap gap-2">
        <input ref={importInputRef} type="file" accept="application/json,.json" onChange={(event) => void handleImportInputChange(event)} className="hidden" />
        <button
          type="button"
          onClick={handleImportButtonClick}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragActive(true);
          }}
          onDragLeave={() => setIsDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragActive(false);
            const file = event.dataTransfer.files?.[0];
            if (file) void importJsonFile(file);
          }}
          className={`inline-flex items-center gap-2 rounded border px-3 py-2 text-sm font-semibold transition-colors ${
            isDragActive
              ? 'border-blue-400 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-900/20 dark:text-blue-300'
              : 'border-neutral-300 text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800'
          }`}
          aria-label={t('raids.action.import')}
          title={t('raids.action.import')}
        >
          <HiOutlineArrowUpTray className="h-4 w-4" />
          <span className="hidden sm:inline">{t('raids.action.import')}</span>
        </button>
        <button
          type="button"
          onClick={exportJson}
          className="inline-flex items-center gap-2 rounded border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
          aria-label={t('raids.action.export')}
          title={t('raids.action.export')}
        >
          <HiOutlineArrowDownTray className="h-4 w-4" />
          <span className="hidden sm:inline">{t('raids.action.export')}</span>
        </button>
        <HistoryExternalEditPromptButton kind="raids" />
        <button
          type="button"
          onClick={() => {
            setEditingEntry(undefined);
            setIsModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded bg-ba-btn-blue px-4 py-2 text-sm font-semibold text-neutral-900 hover:bg-ba-btn-blue-dark"
        >
          <HiOutlinePlus className="h-4 w-4" />
          {t('raids.action.addRecord')}
        </button>
      </div>

      {importMessage && (
        <div
          className={`rounded border px-3 py-2 text-sm ${
            importError
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300'
              : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/20 dark:text-blue-300'
          }`}
        >
          {importMessage}
        </div>
      )}

      {/* sync banner temporarily hidden */}
      {JSON.stringify(user) == '11' && (
        <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-300">
          {t('raids.warning.deviceOnly')}{' '}
          <Link to={localeLink(locale, '/login')} className="underline underline-offset-2">
            {ta('common.logIn')}
          </Link>
          {t('raids.warning.syncSuffix')}
        </div>
      )}

      <>
        <div className="flex border-b border-neutral-200 dark:border-neutral-800">
          {(
            [
              ['records', t('raids.tabs.records')],
              ['stats', t('raids.tabs.stats')],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setActiveTab(value)}
              className={`px-4 py-3 text-sm font-semibold transition-colors ${
                activeTab === value
                  ? 'border-b-2 border-neutral-950 text-neutral-950 dark:border-neutral-50 dark:text-neutral-50'
                  : 'border-b-2 border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-sm text-neutral-600 dark:text-neutral-300">{t('raids.filters.showing', { visible: filteredEntries.length, total: entries.length })}</div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">{t_ui('server')}</span>
              <select
                value={serverFilter}
                onChange={(event) => setServerFilter(event.currentTarget.value as RaidHistoryServer | 'all')}
                className="rounded border border-neutral-300 bg-white px-3 py-2 text-sm ios-compact-14 dark:border-neutral-700 dark:bg-neutral-900"
              >
                <option value="all">All</option>
                {serverOptions.map((server) => (
                  <option key={server.value} value={server.value}>
                    {server.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">{t('raids.stats.content')}</span>
              <CheckboxSelect<RaidType | 'all'>
                ariaLabel={t('raids.stats.content')}
                options={
                  [
                    { value: 'raid', label: t_g('raid') },
                    { value: 'eraid', label: t_g('eraid') },
                    { value: 'jfd', label: t_g('jfd') },
                    { value: 'multifloor', label: t_g('multifloor') },
                  ] satisfies CheckboxSelectOption<RaidType>[]
                }
                selectedValues={typeFilter}
                onChange={(next) => setTypeFilter(next.size === 0 ? new Set(['all']) : next)}
                allOption={{ value: 'all', label: t_ui('all') }}
                className="w-32"
                buttonClassName="flex w-full items-center justify-between gap-2 rounded border border-neutral-300 bg-white px-3 py-2 text-left text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              />
            </label>
            {activeTab === 'records' && (
              <label className="flex items-center gap-2 text-sm">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">{t('raids.filters.sort')}</span>
                <select
                  value={sortOrder}
                  onChange={(event) => setSortOrder(event.currentTarget.value as RaidHistorySort)}
                  className="rounded border border-neutral-300 bg-white px-3 py-2 text-sm ios-compact-14 dark:border-neutral-700 dark:bg-neutral-900"
                >
                  <option value="date_desc">{t('raids.filters.sortByDateDesc')}</option>
                  <option value="date_asc">{t('raids.filters.sortByDateAsc')}</option>
                  <option value="added_desc">{t('raids.filters.sortByAddedDesc')}</option>
                  <option value="added_asc">{t('raids.filters.sortByAddedAsc')}</option>
                </select>
              </label>
            )}
          </div>
        </div>

        {activeTab === 'records' ? (
          <div className="space-y-5">
            <RaidHistoryTable
              entries={filteredEntries}
              raidOptions={raidOptions}
              students={students}
              locale={locale}
              onEdit={(entry) => {
                setEditingEntry(entry);
                setIsModalOpen(true);
              }}
              onDelete={deleteEntry}
            />
          </div>
        ) : (
          <RaidStatsTab entries={filteredEntries} raidOptions={raidOptions} students={students} locale={locale} />
        )}
      </>

      {isModalOpen && (
        <RaidHistoryFormModal
          raidOptions={raidOptions}
          serverOptions={serverOptions}
          defaultServer={activeProfileServer ?? defaultServer}
          students={students}
          locale={locale}
          initialEntry={editingEntry}
          onClose={() => {
            setIsModalOpen(false);
            setEditingEntry(undefined);
          }}
          onSave={saveEntry}
          onDelete={
            editingEntry
              ? () => {
                  deleteEntry(editingEntry.id);
                  setIsModalOpen(false);
                  setEditingEntry(undefined);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

export const handle: AppHandle = {
  preload: () => studentSheetPreloadLinks(),
};
