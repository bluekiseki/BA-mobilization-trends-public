import { engraveMaxOf, exMaxLevelOf } from '~/utils/student/engrave';
import { ENGRAVE_MAX_LEVEL } from '~/data/engraveData';
import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import { useTranslation } from 'react-i18next';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import type { RaidHistoryStudent, SuggestedStudentBuild } from '~/types/raidHistory';
import type { Student } from '~/types/plannerData';
import StudentSearchDropdown from '~/components/student/StudentSearchDropdown';
import { StarRating } from '~/components/student/StarRating';
import { Button } from '~/components/ui/Button';
import { Kbd } from '~/components/ui/Kbd';
import { useDialogKeys } from '~/hooks/useDialogKeys';

const ALL_STAR_VALUES = [1, 2, 3, 4, 5, 7, 8, 9, 10] as const;
type StarValue = (typeof ALL_STAR_VALUES)[number];

function fromStarValue(n: StarValue): { star: number; hasWeapon: boolean; weaponStar: number } {
  return n <= 5 ? { star: n, hasWeapon: false, weaponStar: 0 } : { star: 5, hasWeapon: true, weaponStar: n - 6 };
}

function toStarValue(s: RaidHistoryStudent): StarValue {
  if (s.hasWeapon) return (6 + (s.weaponStar ?? 0)) as StarValue;
  return (s.star ?? 1) as StarValue;
}

function toMulliganMode(s: RaidHistoryStudent): MulliganMode {
  if (s.mulliganIndex !== undefined) return 'order';
  if (s.isMulligan) return 'ox';
  return 'none';
}

const STAR_BTN_ACTIVE = 'p-0.5 rounded transition-colors bg-neutral-200 dark:bg-neutral-700 ring-1 ring-amber-400 dark:ring-amber-500';
const STAR_BTN_IDLE = 'p-0.5 rounded transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800';
const FIELD_CLS = 'w-12 rounded border border-neutral-300 px-1.5 py-1 text-center text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100';
// Wide enough for the longest label in one line (ko) or two (en)
const TIER_CLS = `${FIELD_CLS} w-15!`;
// The values of a row wrap below its label together when they do not fit beside it
const VALUES_CLS = 'flex min-w-0 flex-1 basis-64 gap-1.5';
const LABEL_CLS = 'w-20 shrink-0 text-xs text-neutral-500 dark:text-neutral-400';

const DEFAULT_LEVEL = 90;
const DEFAULT_EQUIPMENT: [number, number, number] = [10, 10, 10];
const DEFAULT_GEAR = 2;
const DEFAULT_SKILLS = { ex: 5, normal: 10, passive: 10, sub: 10 };
const DEFAULT_AFFECTION = 50;
const DEFAULT_POTENTIAL = { hp: 25, atk: 25, heal: 25 };

const tierBaseLabel = (tier: number) => (tier === 0 ? null : `T${tier}`);

type MulliganMode = 'none' | 'ox' | 'order';

export const SlotPicker = forwardRef<
  { focus: () => void },
  {
    students: Record<string, Student>;
    initialValue?: RaidHistoryStudent | null;
    usedMulliganOrders?: Set<number>;
    teamMemberCount?: 6 | 10;
    usedAssistIds?: Set<number>;
    showOptional: boolean;
    getSuggestedStudentBuild?: (studentId: number) => SuggestedStudentBuild | null;
    isLastSlot?: boolean;
    onToggleOptional: () => void;
    onSelect: (s: RaidHistoryStudent) => void;
    onSelectAndNext?: (s: RaidHistoryStudent) => void;
    onClose?: () => void;
  }
>(function SlotPicker(
  { students, initialValue, usedMulliganOrders, teamMemberCount = 6, usedAssistIds, showOptional, getSuggestedStudentBuild, isLastSlot = false, onToggleOptional, onSelect, onSelectAndNext, onClose },
  ref,
) {
  const { t } = useTranslation('mypage');
  const { t: t_ui } = useTranslation('ui');
  const { t: td } = useTranslation('dashboard');
  const { t: tp } = useTranslation(['planner', 'game']);
  const { t: t_g } = useTranslation('game');
  const containerRef = useRef<HTMLDivElement>(null);
  const selectAndNextRef = useRef<(() => void) | null>(null);

  useImperativeHandle(ref, () => ({
    focus: () => containerRef.current?.querySelector<HTMLInputElement>('input')?.focus(),
  }));

  // Inside the record form, Escape closes this picker before the form.
  useDialogKeys(!!onClose, () => onClose?.());

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const el = document.activeElement as HTMLElement | null;
      if (!el) return;
      const tag = el.tagName.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || el.isContentEditable) return;
      selectAndNextRef.current?.();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const [pendingId, setPendingId] = useState<number | null>(initialValue?.id ?? null);
  const [starValue, setStarValue] = useState<StarValue | null>(initialValue ? toStarValue(initialValue) : null);
  const [isAssist, setIsAssist] = useState(initialValue?.isAssist ?? false);
  const [level, setLevel] = useState(initialValue?.level ?? DEFAULT_LEVEL);
  const [equipment, setEquipment] = useState<[number, number, number]>(initialValue?.equipment ?? DEFAULT_EQUIPMENT);
  const [gear, setGear] = useState(initialValue?.gear ?? DEFAULT_GEAR);
  const [skills, setSkills] = useState(initialValue?.skills ?? DEFAULT_SKILLS);
  // Each is stored only while its checkbox is checked; the expand toggle only changes what is shown
  const [includeEquipment, setIncludeEquipment] = useState(initialValue?.equipment !== undefined);
  const [includeGear, setIncludeGear] = useState(initialValue?.gear !== undefined);
  const [includeSkills, setIncludeSkills] = useState(initialValue?.skills !== undefined);
  const [affection, setAffection] = useState(initialValue?.affection ?? DEFAULT_AFFECTION);
  const [potential, setPotential] = useState(initialValue?.potential ?? DEFAULT_POTENTIAL);
  const [engrave, setEngrave] = useState(initialValue?.engrave ?? ENGRAVE_MAX_LEVEL);
  const [includeEngrave, setIncludeEngrave] = useState(initialValue?.engrave !== undefined);
  const [includeAffection, setIncludeAffection] = useState(initialValue?.affection !== undefined);
  const [includePotential, setIncludePotential] = useState(initialValue?.potential !== undefined);
  const [notes, setNotes] = useState(initialValue?.notes ?? '');
  const [mulliganMode, setMulliganMode] = useState<MulliganMode>(initialValue ? toMulliganMode(initialValue) : 'none');
  const [mulliganOrder, setMulliganOrder] = useState(initialValue?.mulliganIndex !== undefined ? initialValue.mulliganIndex + 1 : 1);

  const pendingStudent = pendingId !== null ? students[String(pendingId)] : null;
  const assistConflict = isAssist && pendingId !== null && (usedAssistIds?.has(pendingId) ?? false);

  // Only some students have bond gear: it is neither shown nor stored for the others
  const hasGear = (id: number | null) => id !== null && 'TierUpMaterial' in (students[String(id)]?.Gear ?? {});

  const save = (
    overrides: {
      id?: number;
      star?: StarValue;
      assist?: boolean;
      lv?: number;
      mode?: MulliganMode;
      order?: number;
      eq?: [number, number, number];
      ge?: number;
      sk?: typeof skills;
      nt?: string;
      ie?: boolean;
      ig?: boolean;
      is?: boolean;
      af?: number;
      po?: typeof potential;
      en?: number;
      ia?: boolean;
      ip?: boolean;
      ien?: boolean;
    } = {},
  ) => {
    const id = overrides.id ?? pendingId;
    const sv = overrides.star ?? starValue;
    if (id === null || sv === null) return;
    const { star, hasWeapon, weaponStar } = fromStarValue(sv);
    const mode = overrides.mode ?? mulliganMode;
    const ord = overrides.order ?? mulliganOrder;
    const assist = overrides.assist ?? isAssist;
    const lv = overrides.lv ?? level;
    const eq = overrides.eq ?? equipment;
    const ge = overrides.ge ?? gear;
    const sk = overrides.sk ?? skills;
    const nt = overrides.nt ?? notes;
    const ie = overrides.ie ?? includeEquipment;
    const ig = overrides.ig ?? includeGear;
    const is = overrides.is ?? includeSkills;
    const af = overrides.af ?? affection;
    const po = overrides.po ?? potential;
    const en = overrides.en ?? engrave;
    const ien = overrides.ien ?? includeEngrave;
    const ia = overrides.ia ?? includeAffection;
    const ip = overrides.ip ?? includePotential;
    onSelect({
      id,
      star,
      hasWeapon,
      weaponStar,
      isAssist: assist || undefined,
      isMulligan: mode === 'ox' ? true : undefined,
      mulliganIndex: mode === 'order' ? ord - 1 : undefined,
      level: lv,
      equipment: ie ? eq : undefined,
      gear: ig && hasGear(id) ? ge : undefined,
      skills: is ? sk : undefined,
      affection: ia ? af : undefined,
      potential: ip ? po : undefined,
      // The previously picked student may have had a raised cap
      engrave: ien ? Math.min(en, engraveMaxOf(id)) : undefined,
      notes: nt.trim() ? nt.trim() : undefined,
    });
  };

  const buildStudent = (): RaidHistoryStudent | null => {
    if (pendingId === null || starValue === null) return null;
    const { star, hasWeapon, weaponStar } = fromStarValue(starValue);
    return {
      id: pendingId,
      star,
      hasWeapon,
      weaponStar,
      isAssist: isAssist || undefined,
      isMulligan: mulliganMode === 'ox' ? true : undefined,
      mulliganIndex: mulliganMode === 'order' ? mulliganOrder - 1 : undefined,
      level,
      equipment: includeEquipment ? equipment : undefined,
      gear: includeGear && hasGear(pendingId) ? gear : undefined,
      skills: includeSkills ? skills : undefined,
      affection: includeAffection ? affection : undefined,
      potential: includePotential ? potential : undefined,
      engrave: includeEngrave ? Math.min(engrave, engraveMaxOf(pendingId)) : undefined,
      notes: notes.trim() ? notes.trim() : undefined,
    };
  };

  const resetFields = () => {
    setPendingId(null);
    setStarValue(null);
    setIsAssist(false);
    setLevel(DEFAULT_LEVEL);
    setMulliganMode('none');
    setMulliganOrder(1);
    setEquipment(DEFAULT_EQUIPMENT);
    setGear(DEFAULT_GEAR);
    setIncludeGear(false);
    setSkills(DEFAULT_SKILLS);
    setAffection(DEFAULT_AFFECTION);
    setPotential(DEFAULT_POTENTIAL);
    setIncludeAffection(false);
    setIncludePotential(false);
    setEngrave(ENGRAVE_MAX_LEVEL);
    setIncludeEngrave(false);
    setNotes('');
  };

  selectAndNextRef.current = () => {
    if (pendingId === null || !onSelectAndNext) return;
    const s = buildStudent();
    if (!s) return;
    onSelectAndNext(s);
    resetFields();
  };

  const handleStudentPick = (id: number) => {
    const student = students[String(id)];
    if (!student) return;
    const suggested = getSuggestedStudentBuild?.(id);
    if (suggested?.include) {
      // Every value is replaced, so nothing of the previously picked student is left behind
      const { include } = suggested;
      const star = suggested.star === undefined ? (student.StarGrade as StarValue) : toStarValue(suggested);
      const lv = suggested.level ?? DEFAULT_LEVEL;
      const eq = suggested.equipment ?? DEFAULT_EQUIPMENT;
      const ge = suggested.gear ?? DEFAULT_GEAR;
      const suggestedSkills = suggested.skills ?? DEFAULT_SKILLS;
      const sk = { ...suggestedSkills, ex: Math.min(suggestedSkills.ex, exMaxLevelOf(id)) };
      const af = suggested.affection ?? DEFAULT_AFFECTION;
      const en = suggested.engrave ?? ENGRAVE_MAX_LEVEL;
      const po = suggested.potential ?? DEFAULT_POTENTIAL;
      setPendingId(id);
      setStarValue(star);
      setLevel(lv);
      setEquipment(eq);
      setGear(ge);
      setSkills(sk);
      setAffection(af);
      setPotential(po);
      setIncludeEquipment(include.equipment);
      setIncludeGear(include.gear);
      setIncludeSkills(include.skills);
      setIncludeAffection(include.affection);
      setIncludePotential(include.potential);
      setEngrave(en);
      setIncludeEngrave(include.engrave);
      save({ id, star, lv, eq, ge, sk, af, po, ie: include.equipment, ig: include.gear, is: include.skills, ia: include.affection, ip: include.potential, en, ien: include.engrave });
      return;
    }
    const nextStarValue = suggested ? toStarValue(suggested) : starValue === null || starValue < student.StarGrade ? (student.StarGrade as StarValue) : starValue;
    // The previous student may have had a raised EX skill cap
    const sk = { ...skills, ex: Math.min(skills.ex, exMaxLevelOf(id)) };
    setPendingId(id);
    setStarValue(nextStarValue);
    setLevel(suggested?.level ?? level);
    setSkills(sk);
    save({ id, star: nextStarValue, lv: suggested?.level ?? level, sk });
  };

  const validStarValues = pendingStudent ? ALL_STAR_VALUES.filter((n) => n >= pendingStudent.StarGrade) : [...ALL_STAR_VALUES];

  return (
    <div ref={containerRef} className="space-y-2 rounded border border-neutral-200 p-3 text-sm dark:border-neutral-800">
      <StudentSearchDropdown students={students} selectedStudentId={pendingId} setSelectedStudentId={handleStudentPick} hideLavel />

      <>
        {/* star grade */}
        <div className="flex flex-wrap items-center gap-1 border-t border-neutral-100 pt-2 dark:border-neutral-800/60">
          <span className={LABEL_CLS}>{t_g('starRank')}</span>
          {validStarValues.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => {
                setStarValue(n);
                save({ star: n });
              }}
              className={starValue === n ? STAR_BTN_ACTIVE : STAR_BTN_IDLE}
            >
              <StarRating n={n} />
            </button>
          ))}
          {/* On a phone this wraps to its own row and lines up with the labels above */}
          <label className="flex items-center gap-2 text-xs text-neutral-500 sm:ml-3 dark:text-neutral-400">
            <span className="w-20 shrink-0 sm:w-auto">{td('assist')}</span>
            <input
              type="checkbox"
              checked={isAssist}
              onChange={(e) => {
                setIsAssist(e.target.checked);
                save({ assist: e.target.checked });
              }}
              className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
            />
          </label>
          {assistConflict && <span className="text-xs text-red-500 dark:text-red-400">{t('raids.slotPicker.assistConflict')}</span>}
        </div>

        {/* mulligan */}
        <div className="flex flex-wrap items-center gap-2">
          <span className={LABEL_CLS}>{t('raids.slotPicker.mulligan')}</span>
          <input
            type="checkbox"
            checked={mulliganMode !== 'none'}
            onChange={(e) => {
              const mode: MulliganMode = e.target.checked ? 'ox' : 'none';
              setMulliganMode(mode);
              if (!e.target.checked) setMulliganOrder(1);
              save({ mode, order: e.target.checked ? mulliganOrder : 1 });
            }}
            className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
          />
          <span className="text-neutral-300 dark:text-neutral-700">|</span>
          {(teamMemberCount === 10 ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [1, 2, 3, 4, 5]).map((n) => {
            const isActive = mulliganMode === 'order' && mulliganOrder === n;
            const isDisabled = !isActive && (usedMulliganOrders?.has(n - 1) ?? false);
            return (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setMulliganMode('order');
                  setMulliganOrder(n);
                  save({ mode: 'order', order: n });
                }}
                disabled={isDisabled}
                className={`h-6 w-6 rounded text-xs font-bold transition-colors ${isActive ? 'bg-neutral-700 text-white dark:bg-neutral-400 dark:text-neutral-900' : isDisabled ? 'cursor-not-allowed text-neutral-200 dark:text-neutral-700' : 'text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
              >
                {n}
              </button>
            );
          })}
        </div>

        {/* level */}
        <div className="flex items-center gap-2">
          <span className={LABEL_CLS}>{tp('game:level')}</span>
          <PlainNumberInput
            value={level}
            onChange={(lv) => {
              if (lv === null) return;
              setLevel(lv);
              save({ lv });
            }}
            min={1}
            max={90}
            className={FIELD_CLS}
          />
        </div>

        {/* optional toggle */}
        <button type="button" onClick={onToggleOptional} className="text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300">
          {showOptional ? t('raids.slotPicker.collapseOptional') : t('raids.slotPicker.expandOptional')}
        </button>

        {showOptional && (
          <>
            {/* equipment */}
            <div className="flex items-center gap-2">
              <span className={LABEL_CLS}>{tp('game:equipment')}</span>
              <input
                type="checkbox"
                checked={includeEquipment}
                onChange={(e) => {
                  setIncludeEquipment(e.target.checked);
                  save({ ie: e.target.checked });
                }}
                className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
              />
              {([0, 1, 2] as const).map((slot) => (
                <select
                  key={slot}
                  value={equipment[slot]}
                  onChange={(e) => {
                    const eq: [number, number, number] = [...equipment];
                    eq[slot] = Number(e.target.value);
                    setEquipment(eq);
                    save({ eq });
                  }}
                  className={TIER_CLS}
                >
                  {Array.from({ length: 11 }, (_, tier) => (
                    <option key={tier} value={tier}>
                      {tierBaseLabel(tier) ?? t_ui('none')}
                    </option>
                  ))}
                </select>
              ))}
            </div>

            {/* bond gear */}
            {hasGear(pendingId) && (
              <div className="flex items-center gap-2">
                <span className={LABEL_CLS}>{tp('game:gear')}</span>
                <input
                  type="checkbox"
                  checked={includeGear}
                  onChange={(e) => {
                    setIncludeGear(e.target.checked);
                    save({ ig: e.target.checked });
                  }}
                  className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
                />
                <select
                  value={gear}
                  onChange={(e) => {
                    const ge = Number(e.target.value);
                    setGear(ge);
                    save({ ge });
                  }}
                  className={TIER_CLS}
                >
                  {[0, 1, 2].map((tier) => (
                    <option key={tier} value={tier}>
                      {tierBaseLabel(tier) ?? t_ui('none')}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* skills */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={LABEL_CLS}>{tp('game:skills')}</span>
              <input
                type="checkbox"
                checked={includeSkills}
                onChange={(e) => {
                  setIncludeSkills(e.target.checked);
                  save({ is: e.target.checked });
                }}
                className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
              />
              <div className={VALUES_CLS}>
                {(['ex', 'normal', 'passive', 'sub'] as const).map((key) => {
                  const isEx = key === 'ex';
                  const min = isEx ? 1 : 0;
                  const max = isEx ? exMaxLevelOf(pendingId) : 10;
                  return (
                    <div key={key} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
                      <span className="text-[10px] text-neutral-400 dark:text-neutral-500">{t_g(`skill.${key}`)}</span>
                      <select
                        value={skills[key]}
                        onChange={(e) => {
                          const sk = { ...skills, [key]: Number(e.target.value) };
                          setSkills(sk);
                          save({ sk });
                        }}
                        className={`${FIELD_CLS} w-full! px-0.5!`}
                      >
                        {Array.from({ length: max - min + 1 }, (_, i) => {
                          const val = min + i;
                          return (
                            <option key={val} value={val}>
                              {val === max ? `${val} Max` : String(val)}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* potential */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={LABEL_CLS}>{tp('planner:potentialTab.title')}</span>
              <input
                type="checkbox"
                checked={includePotential}
                onChange={(e) => {
                  setIncludePotential(e.target.checked);
                  save({ ip: e.target.checked });
                }}
                className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
              />
              <div className={VALUES_CLS}>
                {(['hp', 'atk', 'heal'] as const).map((key) => (
                  <div key={key} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
                    <span className="text-[10px] uppercase text-neutral-400 dark:text-neutral-500">{key}</span>
                    <select
                      value={potential[key]}
                      onChange={(e) => {
                        const po = { ...potential, [key]: Number(e.target.value) };
                        setPotential(po);
                        save({ po });
                      }}
                      className={`${FIELD_CLS} w-full! px-0.5!`}
                    >
                      {Array.from({ length: 26 }, (_, val) => (
                        <option key={val} value={val}>
                          {val === 25 ? `${val} Max` : String(val)}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {/* deep consultation */}
            <div className="flex items-center gap-2">
              <span className={LABEL_CLS}>{tp('game:engrave')}</span>
              <input
                type="checkbox"
                checked={includeEngrave}
                onChange={(e) => {
                  setIncludeEngrave(e.target.checked);
                  save({ ien: e.target.checked });
                }}
                className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
              />
              <PlainNumberInput
                value={Math.min(engrave, engraveMaxOf(pendingId))}
                onChange={(en) => {
                  if (en === null) return;
                  setEngrave(en);
                  save({ en });
                }}
                min={0}
                max={engraveMaxOf(pendingId)}
                className={FIELD_CLS}
              />
            </div>

            {/* affection: the bond rank counts the student's other outfits too */}
            <div className="flex items-center gap-2">
              <span className={LABEL_CLS}>{tp('game:affection')}</span>
              <input
                type="checkbox"
                checked={includeAffection}
                onChange={(e) => {
                  setIncludeAffection(e.target.checked);
                  save({ ia: e.target.checked });
                }}
                className="h-4 w-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-800"
              />
              <PlainNumberInput
                value={affection}
                onChange={(af) => {
                  if (af === null) return;
                  setAffection(af);
                  save({ af });
                }}
                min={1}
                max={100}
                className={FIELD_CLS}
              />
            </div>

            {/* notes */}
            <div className="flex items-center gap-2">
              <span className={LABEL_CLS}>{t('raids.notes')}</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => {
                  const next = e.target.value.slice(0, 200);
                  setNotes(next);
                  save({ nt: next });
                }}
                placeholder={t('raids.slotPicker.notesPlaceholder')}
                className="flex-1 rounded border border-neutral-300 px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
              />
            </div>
          </>
        )}

        <div className="flex items-center justify-end gap-2">
          {onSelectAndNext && (
            <Button
              disabled={pendingId === null}
              onClick={() => {
                const s = buildStudent();
                if (!s || !onSelectAndNext) return;
                onSelectAndNext(s);
                resetFields();
              }}
            >
              {isLastSlot ? t('raids.slotPicker.nextParty') : t('raids.slotPicker.confirmAndNext')}
              <Kbd>Enter</Kbd>
            </Button>
          )}
          <Button onClick={onClose} variant="primary">
            {t_ui('confirm')}
          </Button>
        </div>
      </>
    </div>
  );
});
