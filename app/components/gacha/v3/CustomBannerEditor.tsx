import { SearchableDropdown } from '~/components/common/SearchableDropdown';
import { SheetIcon } from '~/components/common/SheetIcon';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlinePencil, HiOutlineTrash } from 'react-icons/hi2';
import { customBannerSchema, maxCustomBannersPerRegion, virtualIdStart, type CustomBanner } from '~/schemas/customBanners';
import { useSearchMatcher } from '~/hooks/useSearchMatcher';
import type { Locale } from '~/utils/i18n/config';
import type { BannerPeriod, SchaleStudent, Student } from '~/utils/gachaData';
import { ConfirmDialog } from '~/components/common/ConfirmDialog';
import { addDays, overlaps, virtualRecruitType } from './customBanners';

interface Props {
  today: string;
  definitions: CustomBanner[];
  periods: BannerPeriod[];
  banners: BannerPeriod[];
  roster: Map<number, Student>;
  studentMap?: Record<string, SchaleStudent>;
  onChange: (def: CustomBanner, remove?: boolean) => void;
}

export function CustomBannerEditor({ today, definitions, periods, banners, roster, studentMap, onChange }: Props) {
  const { t, i18n } = useTranslation('planner', { keyPrefix: 'gacha.v3.custom' });
  const { t: game } = useTranslation('game');
  const { t: ui } = useTranslation('ui');
  const [draft, setDraft] = useState<CustomBanner | null>(null);
  const [deleting, setDeleting] = useState<CustomBanner | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchId = useId();
  const match = useSearchMatcher(i18n.language as Locale);

  const last = banners.reduce((latest, b) => (b.endTime > latest ? b.endTime : latest), today);
  const start = last.slice(11, 16) >= '11:00' ? addDays(last.slice(0, 10), 1) : last.slice(0, 10);
  const maxDate = addDays(today, 3650);
  const usedIds = new Set(definitions.flatMap((b) => b.pickups.map((p) => p.id)));
  function virtual(index: number, fes: boolean) {
    let id = virtualIdStart;
    while (usedIds.has(id) || draft?.pickups.some((p) => p.id === id)) id++;
    const prefix = t('virtual') + ' ';
    while (draft?.pickups.some((p) => p.kind === 'virtual' && p.name === prefix + String(index))) index++;
    return { kind: 'virtual' as const, id, name: prefix + String(index), recruitType: fes ? ('fes' as const) : ('limited' as const) };
  }
  function edit(def: CustomBanner) {
    setSearchOpen(false);
    setQuery('');
    setDraft({ ...def, pickups: def.pickups.map((p) => (p.kind === 'virtual' ? { ...p, recruitType: virtualRecruitType(def.isFes, p.recruitType) } : p)) });
  }
  const searchTerm = query.trim().toLowerCase();
  const matches = searchTerm
    ? Array.from(roster.values())
        .filter(
          (student) =>
            student.isFes === draft?.isFes &&
            !draft.pickups.some((pickup) => pickup.id === student.id) &&
            (match(student.name, searchTerm) || studentMap?.[student.id]?.SearchTags?.some((tag) => match(tag, searchTerm))),
        )
        .slice(0, 20)
    : [];
  const canSelectBannerType = (isFes: boolean) => draft?.isFes === isFes || !draft?.pickups.some((p) => p.kind === 'existing' && roster.get(p.id)?.isFes !== isFes);
  const typeLabels = { normal: game('recruitNormal'), limited: game('limited'), fes: t('fesLimited') };
  const form = draft ? (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = customBannerSchema.safeParse(draft);
        if (parsed.success) {
          onChange(parsed.data);
          setDraft(null);
        }
      }}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="v3-field col-span-2">
          {t('name')}
          <input required maxLength={80} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label className="v3-field">
          {t('kind')}
          <select
            value={draft.isFes ? 'fes' : 'normal'}
            onChange={(e) => {
              const isFes = e.target.value === 'fes';
              setDraft({
                ...draft,
                isFes,
                name: draft.name === t('defaultName') || draft.name === t('ordinaryName') ? t(isFes ? 'defaultName' : 'ordinaryName') : draft.name,
                pickups: draft.pickups.map((p) => (p.kind === 'virtual' ? { ...p, recruitType: virtualRecruitType(isFes, p.recruitType) } : p)),
              });
            }}
          >
            <option value="normal" disabled={!canSelectBannerType(false)}>
              {t('regular')} (3%)
            </option>
            <option value="fes" disabled={!canSelectBannerType(true)}>
              {game('fest')} (6%)
            </option>
          </select>
        </label>
        <label className="v3-field">
          {t('days')}
          <input type="number" required min={1} max={365} value={draft.durationDays || ''} onChange={(e) => setDraft({ ...draft, durationDays: Number(e.target.value) })} />
        </label>
        <label className="v3-field col-span-2">
          {t('start')}
          <input
            type="date"
            required
            min={definitions.find((b) => b.id === draft.id && b.startDate < today)?.startDate ?? today}
            max={maxDate}
            value={draft.startDate}
            onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
          />
        </label>
        <div className="col-span-2 flex items-end gap-1">
          <label className="v3-field min-w-0 flex-1">
            {t('free')}
            <input
              type="number"
              min={0}
              step={10}
              max={10000}
              required
              value={Number.isNaN(draft.freePulls) ? '' : draft.freePulls}
              onChange={(e) => setDraft({ ...draft, freePulls: e.target.valueAsNumber })}
            />
          </label>
          {[0, 100, 200].map((n) => (
            <button type="button" key={n} className="v3-button" onClick={() => setDraft({ ...draft, freePulls: n })}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        {draft.pickups.map((p, index) => {
          const student = roster.get(p.id);
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-2">
              {p.kind === 'virtual' ? (
                <>
                  <label className="v3-field min-w-0 flex-1">
                    <input
                      aria-label={t('virtual') + ' ' + String(index + 1)}
                      required
                      maxLength={60}
                      value={p.name}
                      onChange={(e) => setDraft({ ...draft, pickups: draft.pickups.map((item) => (item === p ? { ...p, name: e.target.value } : item)) })}
                    />
                  </label>
                  {draft.isFes ? (
                    <span>{typeLabels.fes}</span>
                  ) : (
                    <label className="v3-field">
                      <select
                        aria-label={t('kind') + ' ' + String(index + 1)}
                        value={p.recruitType}
                        onChange={(e) => {
                          const recruitType = e.target.value === 'normal' ? 'normal' : 'limited';
                          setDraft({ ...draft, pickups: draft.pickups.map((item) => (item === p ? { ...p, recruitType } : item)) });
                        }}
                      >
                        {(['normal', 'limited'] as const).map((key) => (
                          <option key={key} value={key}>
                            {typeLabels[key]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              ) : (
                <>
                  <span className="flex-1">{student?.name ?? p.id}</span>
                  <span>{typeLabels[student?.isFes ? 'fes' : student?.isLimited ? 'limited' : 'normal']}</span>
                </>
              )}
              <button type="button" className="v3-button" onClick={() => setDraft({ ...draft, pickups: draft.pickups.filter((item) => item !== p) })}>
                {ui('delete')}
              </button>
            </div>
          );
        })}
        <div
          className="v3-field"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
          }}
        >
          <label htmlFor={searchId}>{t('search')}</label>
          <SearchableDropdown
            inputId={searchId}
            listboxId={searchId + '-results'}
            value={query}
            onChange={(value) => setQuery(value.slice(0, 60))}
            isOpen={searchOpen && Boolean(query.trim())}
            onOpenChange={setSearchOpen}
            items={
              query.trim()
                ? [
                    ...matches.map((student) => ({
                      id: String(student.id),
                      content: (
                        <>
                          <SheetIcon sheet="student" id={student.id} alt="" className="h-8 w-8 shrink-0 rounded-full" />
                          <span>{student.name}</span>
                        </>
                      ),
                    })),
                    { id: 'virtual', content: t('addVirtual', { name: query.trim() }) },
                  ]
                : []
            }
            onSelectIndex={(index) => {
              const match = matches[index];
              const pickup = match ? { kind: 'existing' as const, id: match.id } : { ...virtual(draft.pickups.length + 1, draft.isFes), name: query.trim() };
              setDraft({ ...draft, pickups: [...draft.pickups, pickup] });
              setQuery('');
              setSearchOpen(false);
            }}
          />
        </div>
      </div>
      <div className="flex justify-start gap-2 sm:justify-end">
        <button type="button" className="v3-button" onClick={() => setDraft(null)}>
          {ui('cancel')}
        </button>
        <button type="submit" disabled={!customBannerSchema.safeParse(draft).success} className="v3-primary">
          {ui('save')}
        </button>
      </div>
    </form>
  ) : null;

  return (
    <div className="mt-4 space-y-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
      {definitions.map((def, index) => (
        <div key={def.id} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto break-all">
              {def.startDate} · {def.name}
            </span>
            <button type="button" className="v3-button inline-flex items-center gap-1.5" aria-expanded={draft?.id === def.id} onClick={() => edit(def)}>
              <HiOutlinePencil aria-hidden="true" className="size-4" />
              {t('edit')}
            </button>
            <button type="button" className="v3-button inline-flex items-center gap-1.5" onClick={() => setDeleting(def)}>
              <HiOutlineTrash aria-hidden="true" className="size-4" />
              {ui('delete')}
            </button>
            {overlaps(periods[index], banners) && <p className="w-full text-xs text-amber-700 dark:text-amber-300">{t('overlap')}</p>}
          </div>
          {draft?.id === def.id && form}
        </div>
      ))}
      <ConfirmDialog
        open={!!deleting}
        message={t('confirm', { name: deleting?.name })}
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            onChange(deleting, true);
            if (draft?.id === deleting.id) setDraft(null);
          }
          setDeleting(null);
        }}
      />
      {!draft ? (
        <button
          type="button"
          className="v3-button"
          disabled={definitions.length >= maxCustomBannersPerRegion}
          onClick={() => edit({ id: crypto.randomUUID(), name: t('defaultName'), startDate: start, durationDays: 7, isFes: true, freePulls: 0, pickups: [virtual(1, true)] })}
        >
          + {t('add')}
        </button>
      ) : (
        !definitions.some((def) => def.id === draft.id) && form
      )}
    </div>
  );
}
