import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useScheduleDay } from '~/hooks/useDisplayTime';
import { useTranslation } from 'react-i18next';
import { HiOutlineXMark, HiOutlineTrash } from 'react-icons/hi2';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import { RAID_TROPHIES, type RaidTrophy } from '~/types/resourcePlan';
import type { RaidHistoryEntry, RaidHistoryServer, RaidHistoryTeam } from '~/types/raidHistory';
import type { Student } from '~/types/plannerData';
import type { Locale } from '~/utils/i18n/config';
import type { GameServer } from '~/types/data';
import { getBracketFromTotalScore, getDifficultyFromScoreAndBoss } from '~/components/raid/Difficulty';
import { calculateTimeFromScore } from '~/utils/calculateTimeFromScore';
import { formatJfdCoinReward } from '~/utils/raid/jfdScore';
import { formatTimeToTimestamp } from '~/utils/time';
import { useRaidHistoryStore } from '~/store/planner/useRaidHistoryStore';
import { ArmorTypeTabs, RaidTeamsEditor } from '~/components/raidPlan/RaidTeamsEditor';
import { buildInitialTeams, getClosestStudentBuild, getDefaultArmorTypes, getTeamShape, hasStudents, normalizeSlots } from '~/utils/raid/raidTeamUtils';
import type { RaidOption } from '~/components/raidPlan/RaidHistoryTable';
import { Button } from '~/components/ui/Button';
import { useDialogKeys } from '~/hooks/useDialogKeys';
import { SearchableSelect, type SearchableSelectOption } from '~/components/ui/SearchableSelect';
import { RaidOptionContent, splitRaidLabel, useRaidModeLabel } from '~/components/raid/RaidOptionContent';
import { armorColors } from '~/components/raid/raidArmor';
import { Select } from '~/components/ui/Select';
import { IconButton } from '~/components/ui/IconButton';

const TROPHY_LABEL: Record<RaidTrophy, string> = { platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
const TROPHY_ACTIVE: Record<RaidTrophy, string> = {
  platinum: 'text-neutral-900 dark:text-neutral-100',
  gold: 'border-amber-500 bg-amber-50 text-amber-700 dark:border-amber-500 dark:bg-amber-950/30 dark:text-amber-300',
  silver: 'border-neutral-400 bg-neutral-100 text-neutral-700 dark:border-neutral-500 dark:bg-neutral-800 dark:text-neutral-200',
  bronze: 'border-amber-700 bg-amber-100 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-400',
};
const TROPHY_IDLE: Record<RaidTrophy, string> = {
  platinum: 'border-neutral-300 text-neutral-500 hover:border-neutral-400 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800',
  gold: 'border-neutral-300 text-neutral-500 hover:border-amber-400 hover:text-amber-700 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-amber-500 dark:hover:text-amber-300',
  silver: 'border-neutral-300 text-neutral-500 hover:border-neutral-400 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800',
  bronze: 'border-neutral-300 text-neutral-500 hover:border-amber-700 hover:text-amber-800 dark:border-neutral-700 dark:text-neutral-400 dark:hover:border-amber-700 dark:hover:text-amber-400',
};

function getTrophyButtonStyle(trophyType: RaidTrophy, isActive: boolean): CSSProperties | undefined {
  if (trophyType !== 'platinum') return undefined;
  return isActive
    ? {
        borderColor: 'var(--color-ba-platinum)',
        backgroundColor: 'color-mix(in srgb, var(--color-ba-platinum) 14%, transparent)',
      }
    : undefined;
}

interface RaidHistoryFormModalProps {
  raidOptions: RaidOption[];
  serverOptions: { value: RaidHistoryServer; label: string }[];
  defaultServer: RaidHistoryServer;
  students: Record<string, Student>;
  locale: Locale;
  initialEntry?: RaidHistoryEntry;
  onClose: () => void;
  onSave: (entry: RaidHistoryEntry) => void;
  onDelete?: () => void;
}

function createEntryId() {
  return `rh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function isRecordableRaidOption(raid: RaidOption, todayIso: string): boolean {
  return raid.server !== 'kr' || raid.startDate <= todayIso;
}

function parseOptionalInteger(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return Number(trimmed.replaceAll(',', ''));
}

function getScoreDifficulty(scoreValue: number | undefined, raidInfo: RaidOption | undefined, server: RaidHistoryServer): string {
  if (scoreValue === undefined || !raidInfo) return '-';
  const gameServer: GameServer = server === 'jp' ? 'jp' : 'kr';
  return getDifficultyFromScoreAndBoss(scoreValue, gameServer, raidInfo.id);
}

function getScoreTime(scoreValue: number | undefined, raidInfo: RaidOption | undefined, server: RaidHistoryServer): string | null {
  if (scoreValue === undefined || !raidInfo) return null;
  try {
    const gameServer: GameServer = server === 'jp' ? 'jp' : 'kr';
    const seconds = calculateTimeFromScore(scoreValue, raidInfo.boss, gameServer, raidInfo.id);
    return seconds === undefined ? null : formatTimeToTimestamp(seconds);
  } catch {
    return null;
  }
}

function getArmorScore(teams: RaidHistoryTeam[], armorType: string): number | undefined {
  return teams.find((team) => team.armorType === armorType && typeof team.score === 'number')?.score;
}

function getArmorMeta(teams: RaidHistoryTeam[], armorType: string): RaidHistoryTeam | undefined {
  return teams.find((team) => team.armorType === armorType);
}

function sumDefinedScores(scores: Array<number | undefined>): number | undefined {
  const definedScores = scores.filter((score): score is number => typeof score === 'number' && Number.isFinite(score));
  if (definedScores.length === 0) return undefined;
  return definedScores.reduce((sum, value) => sum + value, 0);
}

function GuideFields({
  guideUrl,
  noGuide,
  notes,
  linkLabel,
  notesLabel,
  onGuideUrlChange,
  onNoGuideChange,
  onNotesChange,
}: {
  guideUrl: string;
  noGuide: boolean;
  notes?: string;
  linkLabel: string;
  notesLabel?: string;
  onGuideUrlChange: (value: string) => void;
  onNoGuideChange: (value: boolean) => void;
  onNotesChange?: (value: string) => void;
}) {
  const { t } = useTranslation('mypage');
  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem]">
      <label className="space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{linkLabel}</div>
        <input
          type="url"
          pattern="https?://.*"
          value={guideUrl}
          onChange={(event) => onGuideUrlChange(event.currentTarget.value.slice(0, 500))}
          placeholder="https:// Or http://"
          className="w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
        />
      </label>
      <label className="flex items-end gap-2 pb-2 text-sm text-neutral-700 dark:text-neutral-300">
        <input
          type="checkbox"
          checked={noGuide}
          onChange={(event) => onNoGuideChange(event.currentTarget.checked)}
          className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
        />
        {t('raids.noGuide')}
      </label>
      {onNotesChange && (
        <label className="space-y-1 md:col-span-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{notesLabel ?? t('raids.notes')}</div>
          <textarea
            value={notes ?? ''}
            onChange={(event) => onNotesChange(event.currentTarget.value.slice(0, 200))}
            rows={2}
            className="w-full rounded border min-h-30 border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          />
        </label>
      )}
    </div>
  );
}

export function RaidHistoryFormModal({ raidOptions, serverOptions, defaultServer, students, initialEntry, onClose, onSave, onDelete }: RaidHistoryFormModalProps) {
  const day = useScheduleDay();
  const { t } = useTranslation('mypage');
  const { t: td } = useTranslation('dashboard');
  const { t: tc } = useTranslation('common');
  // const { t: ta } = useTranslation('auth');
  const { t: t_g } = useTranslation('game');
  const { t: t_ui } = useTranslation('ui');
  const modeLabel = useRaidModeLabel();
  const historyEntries = useRaidHistoryStore((state) => state.entries);
  const todayIso = new Date().toISOString().slice(0, 10);
  const recordableRaidOptions = useMemo(
    () => raidOptions.filter((raid) => isRecordableRaidOption(raid, todayIso) || (raid.id === initialEntry?.raidId && raid.server === initialEntry?.server)),
    [raidOptions, todayIso, initialEntry],
  );
  const raidsWithPlans = useMemo(() => {
    const set = new Set<string>();
    for (const entry of historyEntries) {
      if (!initialEntry || entry.id !== initialEntry.id) {
        set.add(`${entry.server}:${entry.raidId}`);
      }
    }
    return set;
  }, [historyEntries, initialEntry]);

  // A new record starts on a raid that has no record yet, if there is one
  const pickFreeRaid = (options: RaidOption[]) => options.find((raid) => !raidsWithPlans.has(`${raid.server}:${raid.id}`));
  const firstServer = defaultServer;
  const firstRaid = pickFreeRaid(recordableRaidOptions.filter((raid) => raid.server === firstServer)) ?? pickFreeRaid(recordableRaidOptions);
  const [server, setServer] = useState<RaidHistoryServer>(initialEntry?.server ?? firstRaid?.server ?? firstServer);
  const [raidId, setRaidId] = useState(initialEntry?.raidId ?? firstRaid?.id ?? '');
  const [trophy, setTrophy] = useState<RaidTrophy>(initialEntry?.trophy ?? 'platinum');
  const [score, setScore] = useState(initialEntry?.score?.toString() ?? '');
  const [rank, setRank] = useState<number | null>(initialEntry?.rank ?? null);
  const [floor, setFloor] = useState<number | null>(initialEntry?.floor ?? null);
  const [clearTime, setClearTime] = useState(initialEntry?.clearTime ?? '');
  const [guideUrl, setGuideUrl] = useState(initialEntry?.guideUrl ?? '');
  const [noGuide, setNoGuide] = useState(initialEntry?.noGuide ?? false);
  const [notes, setNotes] = useState(initialEntry?.notes ?? '');
  const [teams, setTeams] = useState<RaidHistoryTeam[]>(buildInitialTeams(initialEntry, initialEntry?.raidType ?? firstRaid?.type, firstRaid));
  const [activeArmorType, setActiveArmorType] = useState(initialEntry?.teams?.find((team) => team.armorType)?.armorType ?? firstRaid?.armorTypes?.[0]?.value ?? 'LightArmor');
  const [error, setError] = useState<string | null>(null);

  const serverRaidOptions = useMemo(() => recordableRaidOptions.filter((raid) => raid.server === server), [recordableRaidOptions, server]);
  const selectedRaid = useMemo(() => serverRaidOptions.find((raid) => raid.id === raidId), [raidId, serverRaidOptions]);
  const teamShape = getTeamShape(selectedRaid?.type);
  const isRestriction = selectedRaid?.type === 'multifloor';
  const isJfd = selectedRaid?.type === 'jfd';
  const isElimination = selectedRaid?.type === 'eraid';
  const isRaid = selectedRaid?.type === 'raid';
  const isRaidLike = isRaid || isElimination;
  const parsedScore = parseOptionalInteger(score);
  const armorTypes = getDefaultArmorTypes(selectedRaid);
  const totalScore = isJfd ? sumDefinedScores(teams.map((team) => team.score)) : isElimination ? sumDefinedScores(armorTypes.map((armorType) => getArmorScore(teams, armorType.value))) : parsedScore;
  const displayedDifficulty = isElimination ? (totalScore ? getBracketFromTotalScore(totalScore) : '-') : getScoreDifficulty(totalScore, selectedRaid, server);
  const displayedScoreTime = isRaid ? getScoreTime(parsedScore, selectedRaid, server) : null;
  const activeArmorMeta = getArmorMeta(teams, activeArmorType);
  const activeArmorScoreTime = isElimination ? getScoreTime(activeArmorMeta?.score, selectedRaid, server) : null;
  const referenceDate = selectedRaid?.startDate ?? initialEntry?.date ?? '';
  const getSuggestedStudentBuild = (studentId: number) => (referenceDate ? getClosestStudentBuild(historyEntries, server, referenceDate, studentId) : null);

  useEffect(() => {
    if (initialEntry) return;
    setTeams(buildInitialTeams(undefined, selectedRaid?.type, selectedRaid));
    setActiveArmorType(getDefaultArmorTypes(selectedRaid)[0]?.value ?? 'LightArmor');
    setScore('');
  }, [initialEntry, selectedRaid]);

  // Raids that already have a record are listed but cannot be picked again
  const raidSelectOptions = useMemo<SearchableSelectOption[]>(
    () =>
      serverRaidOptions.map((raid) => {
        const mode = modeLabel(raid.type);
        const { number, title } = splitRaidLabel(raid.label);
        const meta = `${number} · ${day(raid.startTime)}~${day(raid.endTime)}`;
        const colors = (raid.armors ?? raid.armorTypes?.map(({ value }) => value) ?? []).flatMap((armor) => (armorColors[armor] ? [armorColors[armor]] : []));
        return {
          id: raid.id,
          label: [mode, title, meta].join(' · '),
          content: <RaidOptionContent mode={mode} title={title} colors={colors} meta={meta} />,
          disabled: raidsWithPlans.has(`${server}:${raid.id}`),
        };
      }),
    [serverRaidOptions, raidsWithPlans, server, modeLabel, day],
  );

  const changeServer = (nextServer: RaidHistoryServer) => {
    const nextRaidOptions = recordableRaidOptions.filter((raid) => raid.server === nextServer);
    setServer(nextServer);
    setRaidId(pickFreeRaid(nextRaidOptions)?.id ?? '');
  };

  const updateTeamDifficulty = (teamIndex: number, nextDifficulty: '1' | '2' | '3' | '4') => {
    setTeams((currentTeams) => currentTeams.map((team, currentTeamIndex) => (currentTeamIndex === teamIndex ? { ...team, difficulty: nextDifficulty } : team)));
  };

  const updateTeamField = <K extends keyof RaidHistoryTeam>(teamIndex: number, key: K, value: RaidHistoryTeam[K]) => {
    setTeams((currentTeams) => currentTeams.map((team, currentTeamIndex) => (currentTeamIndex === teamIndex ? { ...team, [key]: value } : team)));
  };

  const updateArmorField = <K extends keyof RaidHistoryTeam>(armorType: string, key: K, value: RaidHistoryTeam[K]) => {
    setTeams((currentTeams) => {
      let updatedFirst = false;
      return currentTeams.map((team) => {
        if (team.armorType !== armorType || updatedFirst) return team;
        updatedFirst = true;
        return { ...team, [key]: value };
      });
    });
  };

  const submit = () => {
    const parsedScoreForSubmit = parseOptionalInteger(score);
    const parsedRank = rank ?? undefined;
    const parsedFloor = floor ?? undefined;

    if (!raidId || !selectedRaid || raidsWithPlans.has(`${server}:${raidId}`)) {
      setError(t('raids.error.noRaidSelected'));
      return;
    }
    if (isRaid && parsedScoreForSubmit !== undefined && (!Number.isInteger(parsedScoreForSubmit) || parsedScoreForSubmit < 0)) {
      setError(t('raids.error.scoreInvalid'));
      return;
    }
    if (isJfd && teams.some((team) => team.score !== undefined && (!Number.isInteger(team.score) || team.score < 0))) {
      setError(t('raids.error.scoreOptionalInvalid'));
      return;
    }
    if (
      isElimination &&
      armorTypes.some((armorType) => {
        const armorScore = getArmorScore(teams, armorType.value);
        return armorScore !== undefined && (!Number.isInteger(armorScore) || armorScore < 0);
      })
    ) {
      setError(t('raids.error.scoreOptionalInvalid'));
      return;
    }
    if (isRaidLike && parsedRank !== undefined && (!Number.isInteger(parsedRank) || parsedRank <= 0)) {
      setError(t('raids.error.rankInvalid'));
      return;
    }
    if (isRestriction && (parsedFloor === undefined || !Number.isInteger(parsedFloor) || parsedFloor < 1 || parsedFloor > 124)) {
      setError(t('raids.error.floorInvalid'));
      return;
    }
    if (guideUrl.trim() && !/^https?:\/\/\S+$/i.test(guideUrl.trim())) {
      setError(t('raids.error.guideLinkInvalid'));
      return;
    }
    if (teams.some((team) => team.guideUrl?.trim() && !/^https?:\/\/\S+$/i.test(team.guideUrl.trim()))) {
      setError(t('raids.error.armorGuideLinkInvalid'));
      return;
    }

    const seenArmorTypes = new Set<string>();
    const normalizedTeams = teams
      .filter((team) => isJfd || hasStudents(team))
      .map((team) => {
        const isFirstArmorTeam = isElimination && team.armorType ? !seenArmorTypes.has(team.armorType) : false;
        if (team.armorType) seenArmorTypes.add(team.armorType);
        const armorMeta = isFirstArmorTeam && team.armorType ? getArmorMeta(teams, team.armorType) : undefined;
        const armorScore = armorMeta?.score;
        return {
          difficulty: isJfd ? (team.difficulty ?? '4') : isFirstArmorTeam ? getScoreDifficulty(armorScore, selectedRaid, server) : undefined,
          armorType: isElimination ? team.armorType : undefined,
          score: isJfd ? team.score : isFirstArmorTeam ? armorScore : undefined,
          m: normalizeSlots(team.m, teamShape.strikerCount),
          s: normalizeSlots(team.s, teamShape.specialCount),
          guideUrl: isFirstArmorTeam ? armorMeta?.guideUrl?.trim() || undefined : undefined,
          noGuide: isFirstArmorTeam ? armorMeta?.noGuide : undefined,
          notes: isFirstArmorTeam ? armorMeta?.notes?.trim() || undefined : undefined,
        };
      });

    const entry: RaidHistoryEntry = {
      id: initialEntry?.id ?? createEntryId(),
      raidId,
      raidType: selectedRaid.type,
      server,
      date: selectedRaid.startDate,
      difficulty: isRaidLike ? displayedDifficulty : undefined,
      trophy: isRaidLike ? trophy : undefined,
      score: isRestriction ? undefined : isRaid ? parsedScoreForSubmit : totalScore,
      rank: isRaidLike ? parsedRank : undefined,
      floor: isRestriction ? parsedFloor : undefined,
      clearTime: isRestriction ? clearTime.trim() || undefined : undefined,
      teams: normalizedTeams.length > 0 ? normalizedTeams : undefined,
      guideUrl: isElimination ? undefined : guideUrl.trim() || undefined,
      noGuide: isElimination ? undefined : noGuide,
      notes: isElimination ? undefined : notes.trim() || undefined,
    };
    onSave(entry);
  };

  useDialogKeys(true, onClose);

  return (
    <div className="fixed inset-0 z-200 flex items-start justify-center overflow-y-auto bg-black/40 px-0 py-0 sm:px-4 sm:py-8">
      <div className="min-h-dvh w-full rounded-none bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100 sm:min-h-0 sm:max-w-5xl sm:rounded">
        <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <h2 className="text-lg font-bold">{initialEntry ? t('raids.modal.edit') : t('raids.modal.add')}</h2>
          <IconButton onClick={onClose} label={tc('bugReport.close')} variant="outline" size="md">
            <HiOutlineXMark className="h-5 w-5" />
          </IconButton>
        </div>

        <div className="p-4">
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="grid gap-3 md:grid-cols-[9rem_minmax(0,1fr)]">
                <label className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t_ui('server')}</div>
                  <Select value={server} onChange={(event) => changeServer(event.currentTarget.value as RaidHistoryServer)} size="md" className="w-full">
                    {serverOptions.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </label>
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t_g('raid')}</div>
                  <SearchableSelect
                    inputId="raid-history-raid"
                    listboxId="raid-history-raid-list"
                    options={raidSelectOptions}
                    value={raidId}
                    onSelect={setRaidId}
                    placeholder={t_g('raid')}
                    noResultsText={t_ui('noResults')}
                    inputClassName="h-8 w-full rounded-control border border-neutral-300 bg-white pl-2 pr-8 text-sm outline-none focus:border-blue-500 dark:border-neutral-600 dark:bg-neutral-900"
                  />
                </div>
              </div>
              {/* Trophy + score/difficulty/rank */}
              {isRaidLike && (
                <div>
                  <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t_g('trophy')}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {RAID_TROPHIES.map((trophyType) => (
                      <button
                        key={trophyType}
                        type="button"
                        onClick={() => setTrophy(trophyType)}
                        aria-pressed={trophy === trophyType}
                        style={getTrophyButtonStyle(trophyType, trophy === trophyType)}
                        className={`rounded-full border px-3 py-1 text-sm font-semibold transition-colors ${trophy === trophyType ? TROPHY_ACTIVE[trophyType] : TROPHY_IDLE[trophyType]}`}
                      >
                        {TROPHY_LABEL[trophyType]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isRestriction ? (
                <div className="grid grid-cols-2 gap-4">
                  <label className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t('raids.floor')}</div>
                    <PlainNumberInput
                      value={floor}
                      onChange={setFloor}
                      min={1}
                      max={124}
                      placeholder="1~124"
                      className="w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t_ui('clearTime')}</div>
                    <input
                      value={clearTime}
                      onChange={(event) => setClearTime(event.currentTarget.value)}
                      placeholder={t_ui('select')}
                      className="w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                    />
                  </label>
                </div>
              ) : (
                <div className="flex items-start gap-6">
                  <div className="flex-1">
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{isRaid ? td('byScore') : t_ui('totalScore')}</div>
                    {isRaid ? (
                      <>
                        <input
                          inputMode="numeric"
                          value={score}
                          onChange={(event) => setScore(event.currentTarget.value)}
                          placeholder="0"
                          className="w-full border-b-2 border-neutral-200 bg-transparent py-1 text-2xl font-bold tabular-nums text-neutral-900 outline-none placeholder:text-neutral-300 focus:border-blue-500 dark:border-neutral-700 dark:text-neutral-100 dark:focus:border-blue-400"
                        />
                        {displayedScoreTime && <div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{t('raids.modal.clearTimeLabel', { time: displayedScoreTime })}</div>}
                      </>
                    ) : (
                      <div className="py-1 text-2xl font-bold tabular-nums text-neutral-900 dark:text-neutral-100">{totalScore ? totalScore.toLocaleString() : '-'}</div>
                    )}
                  </div>
                  {isRaidLike && (
                    <div className="shrink-0 text-right">
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                        {isElimination ? t('raids.modal.difficultyCombo') : t_g('difficulty')}
                      </div>
                      <div className="py-1 text-lg font-bold text-neutral-900 dark:text-neutral-100">{displayedDifficulty}</div>
                    </div>
                  )}
                  {isJfd && (
                    <div className="shrink-0 text-right">
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t_g('coin')}</div>
                      <div className="py-1 text-lg font-bold text-neutral-900 dark:text-neutral-100">{formatJfdCoinReward(totalScore, t_g('coin')) ?? '-'}</div>
                    </div>
                  )}
                  {isRaidLike && (
                    <label className="shrink-0 space-y-1">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{td('byRank')}</div>
                      <PlainNumberInput
                        value={rank}
                        onChange={setRank}
                        min={1}
                        placeholder={t('raids.modal.rankPlaceholder')}
                        className="w-28 rounded border border-neutral-300 bg-white px-2 py-1.5 text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-4">
              {isElimination && <ArmorTypeTabs armorTypes={armorTypes} value={activeArmorType} onChange={setActiveArmorType} />}

              {isElimination && (
                <div className="flex items-start gap-6">
                  <div className="flex-1">
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t('raids.modal.armorScore')}</div>
                    <PlainNumberInput
                      value={activeArmorMeta?.score ?? null}
                      onChange={(v) => updateArmorField(activeArmorType, 'score', v ?? undefined)}
                      min={0}
                      placeholder="0"
                      className="w-full border-b-2 border-neutral-200 bg-transparent py-1 !text-left text-2xl font-bold tabular-nums text-neutral-900 outline-none placeholder:text-neutral-300 focus:border-blue-500 dark:border-neutral-700 dark:text-neutral-100 dark:focus:border-blue-400"
                    />
                    {activeArmorScoreTime && <div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{t('raids.modal.clearTimeLabel', { time: activeArmorScoreTime })}</div>}
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t('raids.modal.armorDifficulty')}</div>
                    <div className="py-1 text-lg font-bold text-neutral-900 dark:text-neutral-100">{getScoreDifficulty(activeArmorMeta?.score, selectedRaid, server)}</div>
                  </div>
                </div>
              )}

              <RaidTeamsEditor
                teams={teams}
                onTeamsChange={setTeams}
                students={students}
                raidType={selectedRaid?.type}
                activeArmorType={activeArmorType}
                getSuggestedStudentBuild={getSuggestedStudentBuild}
                onError={setError}
                renderTeamHeader={
                  isJfd
                    ? ({ team, teamIndex }) => (
                        <div className="grid w-full gap-2 md:grid-cols-[9rem_10rem]">
                          <label className="flex items-center gap-2 text-sm">
                            <span className="shrink-0 font-medium">{t('raids.modal.party', { n: teamIndex + 1 })}</span>
                            <Select
                              value={team.difficulty ?? '4'}
                              onChange={(event) => updateTeamDifficulty(teamIndex, event.currentTarget.value as '1' | '2' | '3' | '4')}
                              size="md"
                              className="w-full"
                            >
                              {(['1', '2', '3', '4'] as const).map((item) => (
                                <option key={item} value={item}>
                                  {t('raids.modal.jfdStage', { n: item })}
                                </option>
                              ))}
                            </Select>
                          </label>
                          <label className="flex items-center gap-2 text-sm">
                            <span className="shrink-0 font-medium">{td('byScore')}</span>
                            <PlainNumberInput
                              value={team.score ?? null}
                              onChange={(v) => updateTeamField(teamIndex, 'score', v ?? undefined)}
                              min={0}
                              placeholder="0"
                              className="w-full rounded border border-neutral-300 bg-white px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900"
                            />
                          </label>
                        </div>
                      )
                    : undefined
                }
              />

              {isElimination && (
                <GuideFields
                  guideUrl={activeArmorMeta?.guideUrl ?? ''}
                  noGuide={activeArmorMeta?.noGuide ?? false}
                  notes={activeArmorMeta?.notes}
                  linkLabel={t('raids.modal.armorGuideLink')}
                  notesLabel={t('raids.modal.armorNotes')}
                  onGuideUrlChange={(value) => updateArmorField(activeArmorType, 'guideUrl', value)}
                  onNoGuideChange={(value) => updateArmorField(activeArmorType, 'noGuide', value)}
                  onNotesChange={(value) => updateArmorField(activeArmorType, 'notes', value)}
                />
              )}
            </div>

            {!isElimination && (
              <>
                <label className="block space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">{t('raids.notes')}</div>
                  <textarea
                    value={notes}
                    onChange={(event) => setNotes(event.currentTarget.value.slice(0, 200))}
                    rows={2}
                    className="w-full min-h-40 rounded border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                  />
                </label>
                <GuideFields guideUrl={guideUrl} noGuide={noGuide} linkLabel={t('raids.modal.guideLink')} onGuideUrlChange={setGuideUrl} onNoGuideChange={setNoGuide} />
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-neutral-200 px-4 py-3 dark:border-neutral-800">
          {initialEntry && onDelete && (
            <Button onClick={onDelete} variant="danger" size="md">
              <HiOutlineTrash className="h-4 w-4" />
              {t('raids.action.deleteRecord')}
            </Button>
          )}
          <div className="text-sm text-red-600 dark:text-red-400">{error}</div>
          <div className="ml-auto flex gap-2">
            <Button onClick={onClose} size="md">
              {t_ui('cancel')}
            </Button>
            <Button onClick={submit} variant="primary" size="md">
              {t_ui('save')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
