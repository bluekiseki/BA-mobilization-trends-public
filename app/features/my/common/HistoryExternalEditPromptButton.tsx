import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineClipboardDocument } from 'react-icons/hi2';
import { getHistoryExternalEditPrompt, type HistoryExternalEditPromptKind } from '~/features/my/common/historyExternalEditPrompts';
import { Button } from '~/components/ui/Button';

type CopyState = 'idle' | 'copied' | 'failed';

export function HistoryExternalEditPromptButton({ kind }: { kind: HistoryExternalEditPromptKind }) {
  const { t } = useTranslation('mypage');
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    },
    [],
  );

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(getHistoryExternalEditPrompt(kind));
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }

    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => setCopyState('idle'), 2500);
  };

  const label = copyState === 'copied' ? t('externalEdit.copied') : copyState === 'failed' ? t('externalEdit.copyFailed') : t('externalEdit.copyPrompt');

  return (
    <Button onClick={() => void copyPrompt()} size="md" aria-label={label} title={t('externalEdit.description')}>
      <HiOutlineClipboardDocument className="h-4 w-4" />
      <span className="hidden sm:inline" aria-live="polite">
        {label}
      </span>
    </Button>
  );
}
