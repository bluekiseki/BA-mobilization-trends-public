import { useTranslation } from 'react-i18next';
import type { ChangeEvent, ReactNode } from 'react';

const FIELD_CLS = 'h-7 rounded-control border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100';

export function isHttpUrl(value: string | undefined): boolean {
  return value !== undefined && /^https?:\/\/\S+$/i.test(value);
}

interface PartyMetaFieldsProps {
  name?: string;
  namePlaceholder?: string;
  onNameChange?: (value: string | undefined) => void;
  /** The score shown: the party score, or for a grand assault the score of the armor being edited. */
  score: number | undefined;
  rank: number | undefined;
  guideUrl: string | undefined;
  notes: string | undefined;
  onScoreChange: (value: number | undefined) => void;
  onRankChange: (value: number | undefined) => void;
  onGuideUrlChange: (value: string | undefined) => void;
  onNotesChange: (value: string | undefined) => void;
}

const toNumber = (event: ChangeEvent<HTMLInputElement>): number | undefined => {
  const digits = event.currentTarget.value.replace(/\D/g, '').slice(0, 10);
  return digits ? Number(digits) : undefined;
};

// Ranks start at 1 and the synced schema caps them at 10,000,000
const MAX_RANK = 10_000_000;
const toRank = (event: ChangeEvent<HTMLInputElement>): number | undefined => {
  const value = toNumber(event);
  return value ? Math.min(value, MAX_RANK) : undefined;
};

/** Score, rank, reference link and notes of a candidate party; shared by the plan editor and the add dialog. */
export function PartyMetaFields({ name, namePlaceholder, onNameChange, score, rank, guideUrl, notes, onScoreChange, onRankChange, onGuideUrlChange, onNotesChange }: PartyMetaFieldsProps) {
  const { t } = useTranslation('mypage');
  const { t: td } = useTranslation('dashboard');
  return (
    <div className="space-y-2">
      {onNameChange && (
        <Field label={t('raids.plan.partyNamePlaceholder')}>
          <input value={name ?? ''} onChange={(event) => onNameChange(event.currentTarget.value.slice(0, 40) || undefined)} placeholder={namePlaceholder} className={`${FIELD_CLS} w-full sm:w-64`} />
        </Field>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Field label={td('byScore')} className="w-36">
          <input
            inputMode="numeric"
            value={score !== undefined ? score.toLocaleString('en-US') : ''}
            onChange={(event) => onScoreChange(toNumber(event))}
            className={`${FIELD_CLS} w-full tabular-nums`}
          />
        </Field>
        <Field label={td('byRank')} className="w-24">
          <input inputMode="numeric" value={rank !== undefined ? rank.toLocaleString('en-US') : ''} onChange={(event) => onRankChange(toRank(event))} className={`${FIELD_CLS} w-full tabular-nums`} />
        </Field>
        <Field label={t('raids.modal.guideLink')} className="min-w-48 flex-1">
          <input
            type="url"
            value={guideUrl ?? ''}
            onChange={(event) => onGuideUrlChange(event.currentTarget.value.slice(0, 500) || undefined)}
            className={`${FIELD_CLS} w-full ${guideUrl && !isHttpUrl(guideUrl) ? 'border-red-500 dark:border-red-500' : ''}`}
          />
        </Field>
      </div>
      <Field label={t('raids.notes')}>
        <input value={notes ?? ''} onChange={(event) => onNotesChange(event.currentTarget.value.slice(0, 200) || undefined)} className={`${FIELD_CLS} w-full`} />
      </Field>
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block space-y-1 ${className ?? ''}`}>
      <div className="text-[11px] font-semibold tracking-wider text-neutral-400 dark:text-neutral-500">{label}</div>
      {children}
    </label>
  );
}
