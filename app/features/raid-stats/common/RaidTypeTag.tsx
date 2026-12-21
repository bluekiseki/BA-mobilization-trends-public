import { useTranslation } from 'react-i18next';
import type { RaidType } from '~/types/raidHistory';

// Small content-type label (total assault, grand assault, ...) so a bare id like E39 is never the only hint
export function RaidTypeTag({ type }: { type: RaidType }) {
  const { t } = useTranslation('game');
  return <span className="mr-1 font-normal text-neutral-500 dark:text-neutral-400">{t(type)}</span>;
}
