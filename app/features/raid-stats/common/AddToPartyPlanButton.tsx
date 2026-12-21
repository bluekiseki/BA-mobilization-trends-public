import { useEffect, useState, type MouseEvent } from 'react';
import { useScheduleDay } from '~/utils/displayTime';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FiCheck, FiMoreHorizontal } from 'react-icons/fi';
import { ClientOnly } from '~/components/common/ClientOnly';
import { ConfirmDialog } from '~/components/common/ConfirmDialog';
import { RaidIndicators } from '~/components/raid/RaidIndicators';
import { raidArmors } from '~/components/raid/raidArmor';
import { buildRaidOptions, splitRaidOptionsByArmor, type RaidPlanChoice } from '~/features/my/raids/raidOptions';
import { MAX_RAID_PLAN_PARTIES, MAX_RAID_PLANS, createRaidPlanId, useRaidPlanStore } from '~/store/planner/useRaidPlanStore';
import { hasStudents } from '~/features/my/raids/raidTeamUtils';
import { IconSelect, type IconSelectGroup, type IconSelectOption } from '~/features/event-planner/components/IconSelect';
import { PartyMetaFields } from './PartyMetaFields';
import { RaidTeamsEditor } from '~/features/my/raids/RaidTeamsEditor';
import { PartyGrowthLine } from '~/features/raid-stats/live/PartyGrowthDialog';
import { cdn } from '~/utils/cdn';
import type { Student, StudentData } from '~/types/plannerData';
import type { RaidHistoryTeam, RaidType } from '~/types/raidHistory';
import type { ScheduleItemV2 } from '~/utils/calender.data.v2';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { RAID_PLAN_SERVER_LABEL, gmt9Today } from '~/utils/raidPlanGoals';

type SourceType = 'raid' | 'eraid';

const MENU_WIDTH = 192;

const SERVERS = ['jp', 'kr'] as const;
type PlanServer = (typeof SERVERS)[number];
// How far ahead the next raid is looked up
const LOOKUP_DAYS = 150;

/** Optional details of the source record, copied onto the new candidate party. */
export interface PartyPlanMeta {
  score?: number;
  rank?: number;
  guideUrl?: string;
  notes?: string;
  label?: string;
}

// Total assault season n of the KR server is season n + 3 of JP (the same boss, three seasons later); grand assaults share numbers
const KR_RAID_SEASON_OFFSET = 3;

function counterpartRaidId(raidId: string, from: PlanServer, to: PlanServer): string {
  const match = /^R(\d+)$/.exec(raidId);
  if (!match || from === to) return raidId;
  return `R${Number(match[1]) + (from === 'kr' ? KR_RAID_SEASON_OFFSET : -KR_RAID_SEASON_OFFSET)}`;
}

/** The boss without its terrain suffix: the schedule says `HOD_Indoor` where the record says `HOD`. */
const baseBoss = (boss: string | undefined): string | undefined => boss?.split('_')[0];

/** Total and grand assault parties have the same shape, so a party of either goes into the plans of both. */
const isAssault = (type: RaidType): boolean => type === 'raid' || type === 'eraid';

/** Either value is computed only when the party is added, for sources that are costly to summarize up front. */
interface PlanMenuProps {
  teams: RaidHistoryTeam[] | (() => RaidHistoryTeam[]);
  sourceType: SourceType;
  /** The raid (and armor type) the record belongs to: the default choice when it is still on the picked server's schedule. */
  source?: { raidId: string; server: PlanServer; armorType?: string; boss?: string };
  meta?: PartyPlanMeta | (() => PartyPlanMeta);
}

/** The raid choices in schedule order, each with its kind, dates and armor shield. */
export function choiceGroups(choices: RaidPlanChoice[], tGame: (key: RaidType) => string, predLabel: string, day: (time: string) => string): IconSelectGroup[] {
  const options: IconSelectOption[] = choices.map((choice) => ({
    value: choice.key,
    label: `${tGame(choice.option.type)} ${choice.label} (${day(choice.option.startTime)}~${day(choice.option.endTime)})${choice.option.prediction ? ` · ${predLabel}` : ''}`,
    icon: <RaidIndicators armors={choice.armorType ? [choice.armorType] : choice.option.armors?.length ? choice.option.armors : raidArmors({ Id: choice.option.id })} terrains={[]} />,
  }));
  return [{ options }];
}

function PlanMenuButton({ teams, sourceType, source, meta }: PlanMenuProps) {
  const day = useScheduleDay();
  const { t, i18n } = useTranslation('mypage');
  const { t: t_c } = useTranslation('common');
  const { t: t_g } = useTranslation('game');
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState<PlanServer | null>(null);
  // The raid choice that opens after a server is picked
  const [picker, setPicker] = useState<{ server: PlanServer; choices: RaidPlanChoice[]; key: string; teams: RaidHistoryTeam[]; meta: PartyPlanMeta | undefined } | null>(null);
  const [students, setStudents] = useState<Record<string, Student>>({});
  const [loading, setLoading] = useState(false);
  const plans = useRaidPlanStore((state) => state.plans);

  useEffect(() => {
    if (!anchor) return;
    const close = () => setAnchor(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [anchor]);

  const pickerOpen = picker !== null;
  useEffect(() => {
    if (!pickerOpen) return;
    let cancelled = false;
    void fetch(cdn(`/schaledb.com/${getLocaleShortName(i18n.language as Locale)}.students.min.json`))
      .then<StudentData>((res) => res.json())
      .then((data) => {
        if (!cancelled) setStudents(data);
      });
    return () => {
      cancelled = true;
    };
  }, [pickerOpen, i18n.language]);

  // Keeps the confirmation visible for a moment, then closes the menu
  useEffect(() => {
    if (!added) return;
    const timer = window.setTimeout(() => {
      setAdded(null);
      setPicker(null);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [added]);

  const open = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (anchor) return setAnchor(null);
    setFailed(false);
    const rect = event.currentTarget.getBoundingClientRect();
    // Opens below the button, aligned to its right edge, and stays inside the viewport
    setAnchor({ x: Math.max(4, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 4)), y: rect.bottom + 2 });
  };

  // Looks up the server's raids of this kind that have not ended and opens the choice, defaulting to the record's own raid
  const pick = async (server: PlanServer) => {
    const today = gmt9Today();
    setLoading(true);
    setFailed(false);
    try {
      const start = Date.now();
      const res = await fetch(`/api/calendar/v2?type=widget&server=${server}&start=${start}&end=${start + LOOKUP_DAYS * 86_400_000}`);
      if (!res.ok) throw new Error('schedule');
      const json: { data: { tracks: { raid?: ScheduleItemV2[] } } } = await res.json();
      const options = buildRaidOptions(server, json.data.tracks.raid ?? [], i18n.language as Locale, i18n)
        .filter((option) => isAssault(option.type) && option.endDate >= today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      const choices = splitRaidOptionsByArmor(options);
      if (choices.length === 0) throw new Error('no raid');
      // The record's own raid is the default wherever it is still scheduled. Total assault seasons are numbered differently
      // per server, so the id is translated first; the boss only helps when a season has no known counterpart. A boss can
      // return in later seasons, which is why the boss alone never decides.
      const wantedId = source ? counterpartRaidId(source.raidId, source.server, server) : undefined;
      const byId = choices.filter((choice) => choice.option.id === wantedId);
      const byBoss = source?.boss ? choices.filter((choice) => baseBoss(choice.option.bossKey) === baseBoss(source.boss)) : [];
      const sameRaid = byId.length > 0 ? byId : byBoss;
      const own = sameRaid.find((choice) => choice.armorType === source?.armorType) ?? sameRaid[0];
      setAnchor(null);
      const sourceTeams = typeof teams === 'function' ? teams() : teams;
      setPicker({ server, choices, key: (own ?? choices[0]).key, teams: sourceTeams, meta: typeof meta === 'function' ? meta() : meta });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  // The parties as the chosen raid takes them, with the record's numbers as editable defaults:
  // a grand assault plan holds one armor type and a score per armor, a total assault plan one score for the party
  const adaptTeams = (source: RaidHistoryTeam[], choice: RaidPlanChoice, recordScore: number | undefined): RaidHistoryTeam[] =>
    source.map((team, index) => {
      const { armorType: _armorType, ...plain } = team;
      if (choice.armorType)
        return { ...plain, armorType: choice.armorType, ...(team.score === undefined && index === 0 && sourceType === 'raid' && recordScore !== undefined ? { score: recordScore } : {}) };
      return plain;
    });

  // A grand assault score sits on the armor's team, a total assault score on the party
  const setScore = (choice: RaidPlanChoice, value: number | undefined) => {
    if (!picker) return;
    if (choice.option.type !== 'eraid') return setPicker({ ...picker, meta: { ...picker.meta, score: value } });
    const adapted = adaptTeams(picker.teams, choice, picker.meta?.score);
    const target = adapted.findIndex((team) => team.armorType === choice.armorType);
    setPicker({ ...picker, teams: adapted.map((team, i) => (i === target ? { ...team, score: value } : team)), meta: { ...picker.meta, score: undefined } });
  };

  // Adds the party to the chosen raid's plan, creating the plan when there is none
  const add = () => {
    if (!picker) return;
    const choice = picker.choices.find((item) => item.key === picker.key);
    if (!choice) return;
    const planTeams = adaptTeams(picker.teams, choice, picker.meta?.score).filter(hasStudents);
    const rawMeta = picker.meta;
    let planMeta = rawMeta;
    // The score of a total assault record moves into the armor's team; a grand assault record's best score becomes the party score
    if (choice.armorType && sourceType === 'raid' && planMeta) planMeta = { ...planMeta, score: undefined };
    if (!choice.armorType && sourceType === 'eraid' && planMeta?.score === undefined) {
      const best = Math.max(0, ...picker.teams.map((team) => team.score ?? 0));
      if (best > 0) planMeta = { ...planMeta, score: best };
    }
    const party = { id: createRaidPlanId(), included: true, teams: planTeams, ...planMeta };
    const existing = useRaidPlanStore.getState().plans.find((plan) => plan.server === picker.server && plan.raidId === choice.option.id && plan.armorType === choice.armorType);
    if (existing) useRaidPlanStore.getState().addParty(existing.id, party);
    else
      useRaidPlanStore.getState().addPlan({ id: createRaidPlanId(), server: picker.server, raidId: choice.option.id, ...(choice.armorType ? { armorType: choice.armorType } : {}), parties: [party] });
    setAdded(picker.server);
  };

  const selectedChoice = picker?.choices.find((item) => item.key === picker.key);
  // The plan this party would join is already full, or a new plan would exceed the plan limit
  const selectedPlan =
    picker && selectedChoice ? plans.find((plan) => plan.server === picker.server && plan.raidId === selectedChoice.option.id && plan.armorType === selectedChoice.armorType) : undefined;
  const planFull = selectedPlan ? selectedPlan.parties.length >= MAX_RAID_PLAN_PARTIES : plans.length >= MAX_RAID_PLANS;

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label={t('raids.plan.addFromRecord')}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        title={t('raids.plan.addFromRecord')}
        className="flex h-6 w-6 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:text-neutral-500 dark:hover:bg-neutral-700 dark:hover:text-neutral-200"
      >
        <FiMoreHorizontal size={16} />
      </button>
      {anchor &&
        createPortal(
          // Portal events still bubble through the React tree, so stop them from reaching clickable cards
          <div
            role="menu"
            style={{ left: anchor.x, top: anchor.y, width: MENU_WIDTH }}
            onPointerDown={(event) => event.nativeEvent.stopImmediatePropagation()}
            onClick={(event) => event.stopPropagation()}
            className="fixed z-50 rounded border border-neutral-300 bg-white py-1 text-xs dark:border-neutral-600 dark:bg-neutral-900"
          >
            {SERVERS.map((server) => (
              <button
                key={server}
                type="button"
                role="menuitem"
                onClick={() => void pick(server)}
                disabled={loading}
                className="block w-full px-3 py-1.5 text-left text-neutral-800 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                {t('raids.plan.addToServer', { server: RAID_PLAN_SERVER_LABEL[server] })}
              </button>
            ))}
            {failed && <p className="px-3 py-1 text-neutral-500 dark:text-neutral-400">{t('raids.plan.noRaidToAdd')}</p>}
          </div>,
          document.body,
        )}
      {picker && (
        // Portal events still bubble through the React tree, so keep dialog clicks away from clickable cards
        <div className="contents" onClick={(event) => event.stopPropagation()}>
          <ConfirmDialog
            open
            message={added ? t('raids.plan.addedToServer', { server: RAID_PLAN_SERVER_LABEL[picker.server] }) : t('raids.plan.addToServer', { server: RAID_PLAN_SERVER_LABEL[picker.server] })}
            confirmLabel={t('raids.plan.addParty')}
            busy={added !== null}
            confirmDisabled={!selectedChoice || planFull || !adaptTeams(picker.teams, selectedChoice, picker.meta?.score).some(hasStudents)}
            wide
            onConfirm={add}
            onCancel={() => setPicker(null)}
          >
            {added ? (
              <FiCheck aria-hidden size={16} className="mt-3 text-green-700 dark:text-green-400" />
            ) : (
              <IconSelect className="mt-3" value={picker.key} onChange={(key) => setPicker({ ...picker, key })} groups={choiceGroups(picker.choices, t_g, t_c('pred'), day)} />
            )}
            {!added && selectedChoice && (
              <div className="mt-3 border-t border-neutral-100 pt-2 dark:border-neutral-800">
                <p className="mb-1 text-xs font-semibold text-neutral-600 dark:text-neutral-300">{t('raids.plan.selectTeams')}</p>
                <div className="mb-2">
                  <PartyMetaFields
                    name={picker.meta?.label}
                    onNameChange={(label) => setPicker({ ...picker, meta: { ...picker.meta, label } })}
                    score={
                      selectedChoice.option.type === 'eraid'
                        ? adaptTeams(picker.teams, selectedChoice, picker.meta?.score).find((team) => team.armorType === selectedChoice.armorType)?.score
                        : picker.meta?.score
                    }
                    rank={picker.meta?.rank}
                    guideUrl={picker.meta?.guideUrl}
                    notes={picker.meta?.notes}
                    onScoreChange={(value) => setScore(selectedChoice, value)}
                    onRankChange={(rank) => setPicker({ ...picker, meta: { ...picker.meta, rank } })}
                    onGuideUrlChange={(guideUrl) => setPicker({ ...picker, meta: { ...picker.meta, guideUrl } })}
                    onNotesChange={(notes) => setPicker({ ...picker, meta: { ...picker.meta, notes } })}
                  />
                </div>
                <div>
                  <RaidTeamsEditor
                    teams={adaptTeams(picker.teams, selectedChoice, picker.meta?.score)}
                    onTeamsChange={(updater) => setPicker((prev) => prev && { ...prev, teams: updater(adaptTeams(prev.teams, selectedChoice, prev.meta?.score)) })}
                    students={students}
                    raidType={selectedChoice.option.type}
                    activeArmorType={selectedChoice.armorType}
                    compact
                  />
                  <PartyGrowthLine
                    plan={{ id: 'preview', server: picker.server, raidId: selectedChoice.option.id, ...(selectedChoice.armorType ? { armorType: selectedChoice.armorType } : {}), parties: [] }}
                    party={{ id: 'preview', included: true, teams: adaptTeams(picker.teams, selectedChoice, picker.meta?.score) }}
                    students={students}
                    title={picker.meta?.label || t('raids.plan.addParty')}
                  />
                </div>
              </div>
            )}
          </ConfirmDialog>
        </div>
      )}
    </>
  );
}

/** A small "more" button whose context-style menu copies a recorded party into a candidate party of a planned raid. */
export function AddToPartyPlanButton(props: PlanMenuProps) {
  return (
    <ClientOnly fallback={<span className="inline-block h-6 w-6" />}>
      <PlanMenuButton {...props} />
    </ClientOnly>
  );
}
