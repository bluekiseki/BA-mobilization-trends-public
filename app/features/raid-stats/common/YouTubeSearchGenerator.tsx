// app/components/dashboard/YouTubeSearchGenerator.tsx

import { useMemo, useState, useEffect } from 'react';
import { FiYoutube, FiClipboard, FiCheck, FiEdit2, FiX } from 'react-icons/fi';
import type { GameServer, RaidInfo, Student } from '~/types/data';
import { getLocaleShortName, gameDataForLanguage, selectedGameLocale, GAME_LOCALES, SUPORTED_SHORT_LOCALES, type Locale, type GameLocale, type LocaleShortName } from '~/utils/i18n/config';
import { bossNames } from '~/utils/i18n/bossLabels';
import { useTranslation } from 'react-i18next';
import { isTotalAssault } from '../../../utils/raid/report';
import { type_translation } from '../../../components/raid/raidToString';
import { getGmt9Time, getOtherServerRaidStart } from '~/data/globalRaidDates';
import { cdn } from '~/utils/cdn';
import { toLocations } from '~/utils/raidLocation';
import { terrain_translation } from '~/components/raid/teran';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import { ToggleButton } from '~/components/ui/ToggleButton';
import { Dialog } from '~/components/ui/Dialog';
import { Button } from '~/components/ui/Button';
import { IconButton } from '~/components/ui/IconButton';
import StudentSearchDropdown from '~/components/student/StudentSearchDropdown';
import { SheetIcon } from '~/components/common/SheetIcon';

// --- Props ---
export type DefenseType = 'LightArmor' | 'HeavyArmor' | 'Unarmed' | 'ElasticArmor' | 'CompositeArmor';

interface YouTubeSearchGeneratorProps {
  raidInfo: RaidInfo;
  /** Server the raid belongs to. */
  server: GameServer;
  showType: boolean | (DefenseType | undefined)[];
  /** Party member IDs to include in search query. Each inner array is one party. */
  partyStudentIds?: number[][];
  /** Height of the button; match the pills beside it. */
  size?: 'sm' | 'md';
}

// --- Translation Data (Internal) ---

export const raid_translation: Record<string, Record<LocaleShortName, string>> = {
  raid: { en: 'Total Assault', ko: '총력전', ja: '総力戦', zh_Hant: '總力戰' },
  eraid: { en: 'Grand Assault', ko: '대결전', ja: '大決戦', zh_Hant: '大決戰' },
};

const defense_type_translation = type_translation;

// How video titles say a student is not used
const withoutStudent: Record<LocaleShortName, (name: string) => string> = {
  en: (name) => `no ${name}`,
  ko: (name) => `${name} 없이`,
  ja: (name) => `${name}なし`,
  zh_Hant: (name) => `無${name}`,
};

export const attack_type_translation: Record<string, Record<LocaleShortName, string>> = {
  LightArmor: { en: 'Explosive', ko: '폭발', ja: '爆発', zh_Hant: '爆炸' },
  HeavyArmor: { en: 'Piercing', ko: '관통', ja: '貫通', zh_Hant: '貫通' },
  Unarmed: { en: 'Mystic', ko: '신비', ja: '神秘', zh_Hant: '神祕' },
  ElasticArmor: { en: 'Sonic', ko: '진동', ja: '振動', zh_Hant: '振動' },
  CompositeArmor: { en: 'Chemical', ko: '분해', ja: '分解', zh_Hant: '分解' },
};

function convertLocale(searchString: string, trans: Record<string, Record<LocaleShortName, string>>, locale: Locale, searchLocale: GameLocale) {
  const locale_s = getLocaleShortName(locale);
  const searchLocale_s = gameDataForLanguage(searchLocale).textKey;

  for (const [, value] of Object.entries(trans)) {
    if (value[locale_s] === searchString) return value[searchLocale_s];
  }
  if (searchString in trans) return trans[searchString][searchLocale_s];

  // if no matched locale
  for (const allLocale of SUPORTED_SHORT_LOCALES) {
    for (const [, value] of Object.entries(trans)) {
      if (value[allLocale] === searchString) return value[searchLocale_s];
    }
  }
  return searchString;
}

// --- Component ---
export function YouTubeSearchGenerator({ raidInfo, server, showType, partyStudentIds, size = 'sm' }: YouTubeSearchGeneratorProps) {
  const { t, i18n } = useTranslation('dashboard', {
    keyPrefix: 'searchYouTube',
  });
  const { t: t_ui } = useTranslation('ui');
  const { t: t_g } = useTranslation('game');
  const locale = i18n.language as Locale;

  const isGrandAssault = !isTotalAssault(raidInfo);

  // Popup display state
  const [isOpen, setIsOpen] = useState(false);

  // --- Search Generator State ---
  const [searchLang, setSearchLang] = useState<GameLocale>('ja');
  const [searchDifficulty, setSearchDifficulty] = useState<string | null>(null);

  // Manages a single selected defense type when defense types are provided as an array
  const [selectedDefenseType, setSelectedDefenseType] = useState<DefenseType | null>(Array.isArray(showType) && showType.length > 0 && showType[0] !== undefined ? showType[0] : null);

  const [includeTerrain, setIncludeTerrain] = useState(false);
  const [includeDefense, setIncludeDefense] = useState(false);
  const [includeAttack, setIncludeAttack] = useState(true);
  const [copied, setCopied] = useState(false);
  const [includeDateRange, setIncludeDateRange] = useState(true);
  const [includeStudents, setIncludeStudents] = useState(true);
  const [periodServer, setPeriodServer] = useState<GameServer>(server);
  // `without` searches for clears that leave the student out, `exact` quotes the term so that results must contain it
  const [addedStudents, setAddedStudents] = useState<{ id: number; without: boolean; exact: boolean }[]>([]);
  const [catalogs, setCatalogs] = useState<Partial<Record<GameLocale, Record<number, Student>>>>({});
  // A hand edit holds only while the generated query it was made from stays the same
  const [edit, setEdit] = useState<{ base: string; text: string } | null>(null);

  // The picker lists students in the game language, the query names them in the search language
  const pickerLang = selectedGameLocale(locale);

  useEffect(() => {
    if (!isOpen) return;
    for (const lang of new Set([pickerLang, searchLang])) {
      fetch(cdn(`/schaledb.com/${gameDataForLanguage(lang).students}.students.min.json`))
        .then((res): Promise<Record<number, Student>> | null => (res.ok ? res.json() : null))
        .then((data) => {
          if (data) setCatalogs((prev) => ({ ...prev, [lang]: data }));
        })
        .catch(console.error);
    }
  }, [isOpen, pickerLang, searchLang]);

  // Reset selectedDefenseType when showType props change
  useEffect(() => {
    if (Array.isArray(showType) && showType.length > 0) {
      setSelectedDefenseType(showType[0] || null);
    } else {
      setSelectedDefenseType(null);
    }
  }, [showType]);

  const searchableDifficulties = useMemo(() => {
    return Object.keys(raidInfo.Cnt).filter((v) => v !== 'All');
  }, [raidInfo]);

  const otherStart = useMemo(() => (isOpen ? getOtherServerRaidStart(server, raidInfo.Id) : undefined), [isOpen, server, raidInfo.Id]);
  const usesOtherPeriod = periodServer !== server && otherStart !== undefined;

  const dateRangeStrings = useMemo(() => {
    if (!raidInfo.Date) return null;
    try {
      const ownStart = !raidInfo.Date.includes(' ') ? new Date(raidInfo.Date + 'T09:00:00') : new Date(getGmt9Time(raidInfo.Date));
      const raidStart = usesOtherPeriod ? new Date(otherStart) : ownStart;
      const startDate = new Date(raidStart);
      const endDate = new Date(raidStart);

      // Start the search window one week before the raid begins.
      startDate.setDate(raidStart.getDate() - 7);
      endDate.setDate(raidStart.getDate() + 14);

      const afterStr = startDate.toISOString().split('T')[0];
      const beforeStr = endDate.toISOString().split('T')[0];

      return {
        after: `after:${afterStr}`,
        before: `before:${beforeStr}`,
      };
    } catch (e) {
      console.error('Error parsing raid date:', raidInfo.Date, e);
      return null;
    }
  }, [raidInfo.Date, usesOtherPeriod, otherStart]);

  const difficultyColumns = searchableDifficulties.length === 8 ? 'grid-cols-3' : 'grid-cols-2 min-[380px]:grid-cols-4';

  // --- Search Query Generation Logic ---
  const searchParts = useMemo(() => {
    const lang = searchLang;
    const parts: string[] = [];

    // 1. Raid Type & Boss Name
    parts.push(convertLocale(isGrandAssault ? 'eraid' : 'raid', raid_translation, locale, searchLang));
    parts.push(convertLocale(raidInfo.Boss, bossNames, locale, searchLang));

    // 2. Terrain
    if (includeTerrain) {
      toLocations(raidInfo.Location).forEach((terrain) => parts.push(convertLocale(terrain, terrain_translation, locale, searchLang)));
    }

    // Determined target defense type (selected value if array, default boss type if boolean)
    const currentDefenseType = Array.isArray(showType) ? selectedDefenseType : raidInfo.Type;

    // 3. Defense Type
    if (showType && includeDefense && currentDefenseType) {
      parts.push(convertLocale(currentDefenseType, defense_type_translation, locale, searchLang));
    }

    // 4. Attack Type (Effective type)
    if (showType && includeAttack && currentDefenseType) {
      const translated = attack_type_translation[currentDefenseType]?.[gameDataForLanguage(lang).textKey];
      if (translated) parts.push(translated);
    }

    // 5. Difficulty
    if (searchDifficulty) {
      parts.push(searchDifficulty);
    }

    // 6. Student names: the party's, then the ones added by search
    const partyIds = includeStudents ? (partyStudentIds?.flat() ?? []) : [];
    // A searched student replaces the same one in the party
    const students = [...partyIds.filter((id) => !addedStudents.some((v) => v.id === id)).map((id) => ({ id, without: false, exact: false })), ...addedStudents];
    for (const { id, without, exact } of students) {
      const name = catalogs[searchLang]?.[id]?.Name;
      if (!name) continue;
      const term = without ? withoutStudent[gameDataForLanguage(searchLang).textKey](name) : name;
      parts.push(exact ? `"${term}"` : term);
    }

    // 7. Date Range
    if (includeDateRange && dateRangeStrings) {
      parts.push(dateRangeStrings.after);
      parts.push(dateRangeStrings.before);
    }

    return parts.filter(Boolean);
  }, [
    raidInfo,
    searchLang,
    searchDifficulty,
    includeTerrain,
    includeDefense,
    includeAttack,
    isGrandAssault,
    includeDateRange,
    showType,
    dateRangeStrings,
    locale,
    selectedDefenseType,
    includeStudents,
    partyStudentIds,
    addedStudents,
    catalogs,
  ]);

  const generatedQuery = searchParts.join(' ');
  const searchQuery = edit?.base === generatedQuery ? edit.text : generatedQuery;

  // --- Handlers ---
  const handleCopyToClipboard = () => {
    void navigator.clipboard.writeText(searchQuery).then(() => {
      setCopied(true);
    });
  };

  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => setCopied(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [copied]);

  const handleYouTubeSearch = () => {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    setSearchDifficulty(null);
  }, [includeDefense, includeAttack]);

  return (
    <div className="relative flex">
      <IconButton onClick={() => setIsOpen((prev) => !prev)} label={t('searchYouTube')} variant="pill" size={size}>
        <FiYoutube className="h-[1.5em]" />
      </IconButton>

      {isOpen && (
        <Dialog title={t('title')} onClose={() => setIsOpen(false)} className="max-h-[85dvh] text-left sm:max-w-md">
          <div className="min-h-0 overflow-y-auto p-4">
            {/* Search query, editable by hand */}
            <label className="mb-4 flex cursor-text items-start gap-2 rounded-lg border border-neutral-300 bg-neutral-100 p-3 focus-within:border-blue-500 dark:border-neutral-600 dark:bg-neutral-800">
              <textarea
                value={searchQuery}
                onChange={(event) => setEdit({ base: generatedQuery, text: event.target.value.replace(/\n/g, ' ') })}
                aria-label={t('title')}
                rows={2}
                className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent text-center text-base text-neutral-700 outline-none sm:text-sm dark:text-neutral-300"
              />
              <FiEdit2 aria-hidden className="mt-0.5 shrink-0 text-neutral-500 dark:text-neutral-400" />
            </label>

            {/* Options Panel */}
            <div className="space-y-4">
              {/* Add students by name */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">{t('student_name')}</span>
                <StudentSearchDropdown
                  students={catalogs[pickerLang] ?? {}}
                  selectedStudentId={null}
                  setSelectedStudentId={(id) => setAddedStudents((list) => (list.some((v) => v.id === id) ? list : [...list, { id, without: false, exact: false }]))}
                  hideLavel
                  clearOnSelect
                />
                {addedStudents.map(({ id, without, exact }) => (
                  <div key={id} className="flex items-center gap-1.5">
                    <span className="size-8 shrink-0 overflow-hidden rounded-full">
                      <SheetIcon sheet="student" id={id} alt="" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-neutral-800 dark:text-neutral-200" title={catalogs[pickerLang]?.[id]?.Name}>
                      {catalogs[pickerLang]?.[id]?.Name}
                    </span>
                    <ToggleButton active={exact} onClick={() => setAddedStudents((list) => list.map((v) => (v.id === id ? { ...v, exact: !exact } : v)))}>
                      {t_ui('required')}
                    </ToggleButton>
                    <ToggleButton active={without} onClick={() => setAddedStudents((list) => list.map((v) => (v.id === id ? { ...v, without: !without } : v)))}>
                      {t_ui('none')}
                    </ToggleButton>
                    <IconButton label={t_ui('delete')} onClick={() => setAddedStudents((list) => list.filter((v) => v.id !== id))}>
                      <FiX />
                    </IconButton>
                  </div>
                ))}
              </div>

              {/* Language Selection */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">{t_ui('searchLanguage')}</span>
                <SegmentedToggle fill options={GAME_LOCALES.map((lang) => ({ value: lang, label: lang.toUpperCase() }))} value={searchLang} onChange={setSearchLang} />
              </div>

              {/* Difficulty Selection */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">{t_g('difficulty')}</span>
                <div role="group" aria-label={t_g('difficulty')} className={`grid gap-1.5 ${difficultyColumns}`}>
                  <ToggleButton active={searchDifficulty === null} onClick={() => setSearchDifficulty(null)}>
                    {t_ui('none')}
                  </ToggleButton>
                  {searchableDifficulties.map((diff) => (
                    <ToggleButton key={diff} active={searchDifficulty === diff} onClick={() => setSearchDifficulty(searchDifficulty === diff ? null : diff)}>
                      {diff}
                    </ToggleButton>
                  ))}
                </div>
              </div>

              {/* Single selection button for defense type arrays */}
              {Array.isArray(showType) && showType.length > 1 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">{t('defenseType')}</span>
                  <SegmentedToggle
                    fill
                    options={showType.filter((type) => type !== undefined).map((type) => ({ value: type, label: defense_type_translation[type]?.[getLocaleShortName(locale)] || type }))}
                    value={selectedDefenseType}
                    onChange={setSelectedDefenseType}
                  />
                </div>
              )}

              {/* Toggles */}
              <div className="flex items-center gap-3 pt-3 border-t border-neutral-200 dark:border-neutral-700">
                <div className="flex flex-wrap gap-4 text-sm font-medium text-neutral-800 dark:text-neutral-300">
                  <label className="flex items-center gap-1.5 cursor-pointer hover:text-blue-500 transition-colors">
                    <input type="checkbox" checked={includeTerrain} onChange={() => setIncludeTerrain((v) => !v)} className="rounded accent-blue-500 w-4 h-4" />
                    <span>{t('terrain')}</span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer hover:text-blue-500 transition-colors">
                    <input type="checkbox" checked={includeDateRange} onChange={() => setIncludeDateRange((v) => !v)} className="rounded accent-blue-500 w-4 h-4" />
                    <span>{t_ui('period')}</span>
                  </label>

                  {/* Defense/Attack type toggle (renders only when showType is active) */}
                  {!!showType && (
                    <>
                      <label className="flex items-center gap-1.5 cursor-pointer hover:text-blue-500 transition-colors">
                        <input type="checkbox" checked={includeDefense} onChange={() => setIncludeDefense((v) => !v)} className="rounded accent-blue-500 w-4 h-4" />
                        <span>{t('defenseType')}</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer hover:text-blue-500 transition-colors">
                        <input type="checkbox" checked={includeAttack} onChange={() => setIncludeAttack((v) => !v)} className="rounded accent-blue-500 w-4 h-4" />
                        <span>{t('attackType')}</span>
                      </label>
                    </>
                  )}

                  {/* Student names toggle (only when partyStudentIds provided) */}
                  {partyStudentIds && partyStudentIds.length > 0 && (
                    <label className="flex items-center gap-1.5 cursor-pointer hover:text-blue-500 transition-colors">
                      <input type="checkbox" checked={includeStudents} onChange={() => setIncludeStudents((v) => !v)} className="rounded accent-blue-500 w-4 h-4" />
                      <span>{t('student_name')}</span>
                    </label>
                  )}
                </div>
              </div>

              {/* The same raid runs at a different time on each server */}
              {includeDateRange && otherStart !== undefined && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">{t_ui('period')}</span>
                  <SegmentedToggle
                    fill
                    options={[
                      { value: 'jp', label: 'JP' },
                      { value: 'kr', label: 'GL' },
                    ]}
                    value={periodServer}
                    onChange={setPeriodServer}
                  />
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="mt-4 grid grid-cols-[2fr_3fr] gap-2">
              <Button onClick={handleCopyToClipboard} size="md">
                {copied ? <FiCheck size={18} /> : <FiClipboard size={18} />}
                {copied ? t_ui('copied') : t_ui('copy')}
              </Button>
              <Button onClick={handleYouTubeSearch} variant="youtube" size="md">
                <FiYoutube size={18} />
                {t('searchYouTube')}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
