import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineSquare2Stack, HiOutlineClipboard, HiOutlineClipboardDocumentCheck, HiOutlineArrowPath } from 'react-icons/hi2';
import type { RaidHistoryStudent, RaidHistoryTeam, RaidType } from '~/types/raidHistory';
import type { Student } from '~/types/plannerData';
import { raidPartyClipboardSchema } from '~/schemas/profileDataValidation';
import { RaidPartySlots } from './RaidPartySlots';
import { SlotPicker } from './RaidSlotPicker';
import { createEmptyTeam, getOtherStudentIds, getTeamShape, normalizeSlots, type SquadSlot, type SquadType } from './raidTeamUtils';

function filterStudentsBySquadType(students: Record<string, Student>, squadType: SquadType | null) {
  if (!squadType) return students;
  return Object.fromEntries(
    Object.entries(students).filter(([id, student]) => {
      const studentSquadType = student.SquadType || (Number(id) < 20000 ? 'Main' : 'Support');
      return studentSquadType === squadType;
    }),
  );
}

/** Tab strip that picks which armor type's parties the editor shows (grand assault). */
export function ArmorTypeTabs({ armorTypes, value, onChange }: { armorTypes: { value: string; label: string }[]; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-neutral-200 dark:border-neutral-800">
      {armorTypes.map((armorType) => (
        <button
          key={armorType.value}
          type="button"
          onClick={() => onChange(armorType.value)}
          className={`shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${value === armorType.value ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'}`}
        >
          {armorType.label}
        </button>
      ))}
    </div>
  );
}

export interface RaidTeamHeaderContext {
  team: RaidHistoryTeam;
  teamIndex: number;
  visibleIndex: number;
}

interface RaidTeamsEditorProps {
  teams: RaidHistoryTeam[];
  onTeamsChange: (updater: (teams: RaidHistoryTeam[]) => RaidHistoryTeam[]) => void;
  students: Record<string, Student>;
  raidType: RaidType | undefined;
  /** Armor type whose teams are shown (grand assault only). */
  activeArmorType?: string;
  getSuggestedStudentBuild?: (studentId: number) => RaidHistoryStudent | null;
  /** Replaces the default "Party N" label (e.g. joint firing drill stage and score inputs). */
  renderTeamHeader?: (context: RaidTeamHeaderContext) => ReactNode;
  /** Reports clipboard errors to the host; `null` clears. */
  onError?: (message: string | null) => void;
  /** Hides the copy, paste and reset tools and shrinks the add button, for hosts that show many editors at once. */
  compact?: boolean;
}

export function RaidTeamsEditor({ teams, onTeamsChange, students, raidType, activeArmorType, getSuggestedStudentBuild, renderTeamHeader, onError, compact }: RaidTeamsEditorProps) {
  const { t } = useTranslation('mypage');
  const { t: t_ui } = useTranslation('ui');
  const { t: tp } = useTranslation('planner');
  const [activeSlot, setActiveSlot] = useState<SquadSlot | null>(null);
  const [showSlotOptional, setShowSlotOptional] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [copiedTeamIndex, setCopiedTeamIndex] = useState<number | null>(null);
  const [pasteWarningTeamIndex, setPasteWarningTeamIndex] = useState<number | null>(null);
  const slotPickerRef = useRef<{ focus: () => void }>(null);

  const teamShape = getTeamShape(raidType);
  const isRestriction = raidType === 'multifloor';
  const isElimination = raidType === 'eraid';
  const isRaid = raidType === 'raid';
  const teamMemberCount = isRestriction ? 10 : 6;

  const focusSlotPicker = () => setTimeout(() => slotPickerRef.current?.focus(), 0);

  // A picker left open on another armor type's party would point at a hidden slot
  useEffect(() => {
    setActiveSlot(null);
  }, [activeArmorType]);

  const visibleTeams = useMemo(() => teams.map((team, index) => ({ team, index })).filter(({ team }) => !isElimination || team.armorType === activeArmorType), [teams, isElimination, activeArmorType]);

  const slotStudents = useMemo(() => {
    const roleFilteredStudents = filterStudentsBySquadType(students, activeSlot?.role ?? null);
    if (!activeSlot) return roleFilteredStudents;
    const activeTeam = teams[activeSlot.teamIndex];
    if (!activeTeam) return roleFilteredStudents;
    const usedStudentIds = getOtherStudentIds(activeTeam, activeSlot);
    return Object.fromEntries(Object.entries(roleFilteredStudents).filter(([id]) => !usedStudentIds.has(Number(id))));
  }, [activeSlot, students, teams]);

  const clearSlot = (teamIndex: number, role: SquadType, index: number) => {
    onTeamsChange((currentTeams) =>
      currentTeams.map((team, currentTeamIndex) => {
        if (currentTeamIndex !== teamIndex) return team;
        const key = role === 'Main' ? 'm' : 's';
        return { ...team, [key]: team[key].map((slot, slotIndex) => (slotIndex === index ? null : slot)) };
      }),
    );
  };

  const deleteTeam = (teamIndex: number) => {
    onTeamsChange((currentTeams) => currentTeams.filter((_, currentTeamIndex) => currentTeamIndex !== teamIndex));
    setActiveSlot(null);
  };

  const addTeam = () => {
    onTeamsChange((currentTeams) => [...currentTeams, createEmptyTeam(teamShape.strikerCount, teamShape.specialCount, { armorType: isElimination ? activeArmorType : undefined })]);
  };

  const copyTeamSlots = (teamIndex: number) => {
    const team = teams[teamIndex];
    if (!team) return;
    const payload = { type: 'ba-raid-party' as const, m: team.m, s: team.s };
    void navigator.clipboard.writeText(JSON.stringify(payload)).then(() => {
      setCopiedTeamIndex(teamIndex);
      setTimeout(() => setCopiedTeamIndex((current) => (current === teamIndex ? null : current)), 2000);
    });
  };

  const pasteTeamSlots = async (teamIndex: number) => {
    const targetTeam = teams[teamIndex];
    if (!targetTeam) return;
    let raw: string;
    try {
      raw = await navigator.clipboard.readText();
    } catch {
      onError?.(tp('dataExchange.msgClipboardFailed'));
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      onError?.(t('raids.error.invalidFormat'));
      return;
    }
    const validated = raidPartyClipboardSchema.safeParse(parsed);
    if (!validated.success) {
      onError?.(t('raids.error.invalidFormat'));
      return;
    }
    onError?.(null);

    const pastedM = normalizeSlots(validated.data.m, targetTeam.m.length);
    const pastedS = normalizeSlots(validated.data.s, targetTeam.s.length);

    // Conflicts (duplicate student/assist with another party) don't block the paste, they only warn,
    // since the user may want to resolve it manually afterward rather than lose the whole paste.
    // The warning is a live computation (pasteConflictMessage below), so it clears itself once the conflict is fixed.
    setPasteWarningTeamIndex(teamIndex);
    onTeamsChange((currentTeams) => currentTeams.map((team, i) => (i === teamIndex ? { ...team, m: pastedM, s: pastedS } : team)));
    setActiveSlot(null);
  };

  const resetTeamSlots = (teamIndex: number) => {
    onTeamsChange((currentTeams) => currentTeams.map((team, i) => (i === teamIndex ? { ...team, m: team.m.map(() => null), s: team.s.map(() => null) } : team)));
    setActiveSlot(null);
  };

  const pasteConflictMessage = useMemo(() => {
    if (pasteWarningTeamIndex === null) return null;
    const team = teams[pasteWarningTeamIndex];
    if (!team) return null;
    const currentArmorType = team.armorType;
    const teamStudents = [...team.m, ...team.s].filter((s): s is RaidHistoryStudent => s !== null);
    const conflictingStudent = teamStudents.find((pasted) =>
      teams.some((other, i) => {
        if (i === pasteWarningTeamIndex) return false;
        if (isElimination && other.armorType !== currentArmorType) return false;
        return [...other.m, ...other.s].some((s) => s && s.id === pasted.id && s.isAssist === pasted.isAssist);
      }),
    );
    if (!conflictingStudent) return null;
    return conflictingStudent.isAssist ? (isElimination ? 'raids.error.assistDuplicateArmor' : 'raids.error.assistDuplicate') : 'raids.error.studentDuplicate';
  }, [teams, pasteWarningTeamIndex, isElimination]);

  const computeUsedAssistIds = (slot: SquadSlot): Set<number> => {
    const currentArmorType = teams[slot.teamIndex]?.armorType;
    const ids = new Set<number>();
    teams.forEach((team, i) => {
      if (isElimination && team.armorType !== currentArmorType) return;
      [...team.m, ...team.s].forEach((s, j) => {
        if (!s?.isAssist) return;
        const slotRole: SquadType = j < team.m.length ? 'Main' : 'Support';
        const slotIdx = j < team.m.length ? j : j - team.m.length;
        if (i === slot.teamIndex && slotRole === slot.role && slotIdx === slot.index) return;
        ids.add(s.id);
      });
    });
    return ids;
  };

  const applyPickStudent = (next: RaidHistoryStudent, slot: SquadSlot): boolean => {
    const activeTeam = teams[slot.teamIndex];
    if (getOtherStudentIds(activeTeam, slot).has(next.id)) {
      setSlotError(t('raids.error.studentDuplicate'));
      return false;
    }

    if (next.isAssist) {
      if (computeUsedAssistIds(slot).has(next.id)) {
        setSlotError(isElimination ? t('raids.error.assistDuplicateArmor') : t('raids.error.assistDuplicate'));
        return false;
      }
    } else {
      // Non-assist: no duplicates within scope (elimination scopes to the same armorType; others scope to all teams).
      const currentArmorType = teams[slot.teamIndex]?.armorType;
      const isDuplicate = teams.some((team, i) => {
        if (isElimination && team.armorType !== currentArmorType) return false;
        return [...team.m, ...team.s].some((s, j) => {
          const slotRole: SquadType = j < team.m.length ? 'Main' : 'Support';
          const slotIdx = j < team.m.length ? j : j - team.m.length;
          if (i === slot.teamIndex && slotRole === slot.role && slotIdx === slot.index) return false;
          return s?.id === next.id && !s?.isAssist;
        });
      });
      if (isDuplicate) {
        setSlotError(t('raids.error.studentDuplicateWithoutAssist'));
        return false;
      }
    }
    onTeamsChange((currentTeams) =>
      currentTeams.map((team, teamIndex) => {
        if (teamIndex !== slot.teamIndex) return team;
        const key = slot.role === 'Main' ? 'm' : 's';
        return { ...team, [key]: team[key].map((s, slotIndex) => (slotIndex === slot.index ? next : s)) };
      }),
    );
    setSlotError(null);
    return true;
  };

  const pickStudent = (next: RaidHistoryStudent) => {
    if (!activeSlot) return;
    applyPickStudent(next, activeSlot);
  };

  const pickStudentAndNext = (next: RaidHistoryStudent) => {
    if (!activeSlot) return;
    if (!applyPickStudent(next, activeSlot)) return;
    const { teamIndex, role, index } = activeSlot;
    const team = teams[teamIndex];
    if (role === 'Main' && index < team.m.length - 1) {
      setActiveSlot({ teamIndex, role: 'Main', index: index + 1 });
      focusSlotPicker();
    } else if (role === 'Main' && team.s.length > 0) {
      setActiveSlot({ teamIndex, role: 'Support', index: 0 });
      focusSlotPicker();
    } else if (role === 'Support' && index < team.s.length - 1) {
      setActiveSlot({ teamIndex, role: 'Support', index: index + 1 });
      focusSlotPicker();
    } else if (isRaid || isElimination) {
      const newTeamIndex = teams.length;
      addTeam();
      setActiveSlot({ teamIndex: newTeamIndex, role: 'Main', index: 0 });
      focusSlotPicker();
    } else {
      setActiveSlot(null);
    }
  };

  return (
    <>
      {visibleTeams.map(({ team, index: teamIndex }, visibleIndex) => (
        <div key={teamIndex} className={teamIndex > 0 ? 'border-t border-neutral-200 pt-4 dark:border-neutral-800' : undefined}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            {renderTeamHeader
              ? renderTeamHeader({ team, teamIndex, visibleIndex })
              : (teams.length > 1 || isElimination) && <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{t('raids.modal.party', { n: visibleIndex + 1 })}</div>}
            <div className="ml-auto flex items-center gap-2">
              {!compact && (
                <>
                  <button
                    type="button"
                    onClick={() => copyTeamSlots(teamIndex)}
                    className="inline-flex items-center gap-1 rounded border border-neutral-300 px-2 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    {copiedTeamIndex === teamIndex ? <HiOutlineClipboardDocumentCheck className="h-4 w-4" /> : <HiOutlineSquare2Stack className="h-4 w-4" />}
                    {copiedTeamIndex === teamIndex ? tp('dataExchange.aiPromptCopied') : t_ui('copy')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void pasteTeamSlots(teamIndex)}
                    className="inline-flex items-center gap-1 rounded border border-neutral-300 px-2 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <HiOutlineClipboard className="h-4 w-4" />
                    {t_ui('paste')}
                  </button>
                  <button
                    type="button"
                    onClick={() => resetTeamSlots(teamIndex)}
                    aria-label={t_ui('reset')}
                    title={t_ui('reset')}
                    className="rounded border border-neutral-300 p-1.5 text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <HiOutlineArrowPath className="h-4 w-4" />
                  </button>
                </>
              )}
              {((isRaid && teams.length > 1) || (isElimination && visibleTeams.length > 1 && visibleIndex > 0)) && (
                <button
                  type="button"
                  onClick={() => deleteTeam(teamIndex)}
                  className="rounded border border-red-200 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/20"
                >
                  {t('raids.modal.deleteParty')}
                </button>
              )}
            </div>
          </div>
          {pasteWarningTeamIndex === teamIndex && pasteConflictMessage && (
            <div role="alert" className="mb-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300">
              {t(pasteConflictMessage)}
            </div>
          )}
          <RaidPartySlots
            m={team.m}
            s={team.s}
            students={students}
            teamMemberCount={teamMemberCount}
            activeSlot={activeSlot?.teamIndex === teamIndex ? activeSlot : null}
            activePicker={
              activeSlot?.teamIndex === teamIndex ? (
                <>
                  <SlotPicker
                    key={`${teamIndex}-${activeSlot.role}-${activeSlot.index}`}
                    ref={slotPickerRef}
                    students={slotStudents}
                    initialValue={activeSlot.role === 'Main' ? team.m[activeSlot.index] : team.s[activeSlot.index]}
                    teamMemberCount={teamMemberCount}
                    showOptional={showSlotOptional}
                    getSuggestedStudentBuild={getSuggestedStudentBuild}
                    onToggleOptional={() => setShowSlotOptional((v) => !v)}
                    isLastSlot={activeSlot.role === 'Support' && activeSlot.index === team.s.length - 1}
                    usedMulliganOrders={
                      new Set(
                        [...team.m, ...team.s].flatMap((s, i) => {
                          if (!s || s.mulliganIndex === undefined) return [];
                          const role: SquadType = i < team.m.length ? 'Main' : 'Support';
                          const idx = i < team.m.length ? i : i - team.m.length;
                          return !(activeSlot.role === role && activeSlot.index === idx) ? [s.mulliganIndex] : [];
                        }),
                      )
                    }
                    usedAssistIds={computeUsedAssistIds(activeSlot)}
                    onSelect={pickStudent}
                    onSelectAndNext={pickStudentAndNext}
                    onClose={() => setActiveSlot(null)}
                  />
                  {slotError && (
                    <div role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300">
                      {slotError}
                    </div>
                  )}
                </>
              ) : undefined
            }
            onPickSlot={(role, index) => {
              setSlotError(null);
              setActiveSlot({ teamIndex, role, index });
            }}
            onClearSlot={(role, index) => clearSlot(teamIndex, role, index)}
          />
        </div>
      ))}

      {(isRaid || isElimination) && (
        <button
          type="button"
          onClick={addTeam}
          className={
            compact ? 'text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400' : 'rounded bg-ba-btn-blue px-3 py-1.5 text-sm font-semibold text-neutral-900 hover:bg-ba-btn-blue-dark'
          }
        >
          {t('raids.modal.addParty')}
        </button>
      )}
    </>
  );
}
