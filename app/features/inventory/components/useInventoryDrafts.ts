import { useCallback, useEffect, useRef, useState } from 'react';

const COMMIT_DELAY_MS = 350;

/**
 * Quantity edits not saved yet. `drafts` shows what was typed at once; each key is saved by `commit` after a pause in
 * typing, or right away by `flush`. Keys have their own timers, as several items can be mid-edit. A draft is dropped once
 * saved, so a later change from elsewhere (cross-device sync) is not hidden behind it.
 */
export function useInventoryDrafts(commit: (key: string, value: number) => void) {
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const pending = useRef(new Map<string, { value: number; timer: ReturnType<typeof setTimeout> }>());
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  }, [commit]);

  const save = useCallback((key: string) => {
    const edit = pending.current.get(key);
    if (!edit) return;
    clearTimeout(edit.timer);
    pending.current.delete(key);
    commitRef.current(key, edit.value);
    setDrafts(({ [key]: _saved, ...rest }) => rest);
  }, []);

  const edit = useCallback(
    (key: string, value: number) => {
      setDrafts((prev) => ({ ...prev, [key]: value }));
      clearTimeout(pending.current.get(key)?.timer);
      pending.current.set(key, { value, timer: setTimeout(() => save(key), COMMIT_DELAY_MS) });
    },
    [save],
  );

  const flush = useCallback(() => {
    for (const key of [...pending.current.keys()]) save(key);
  }, [save]);

  // Leaving the page saves what is still pending.
  useEffect(() => flush, [flush]);

  return { drafts, edit, flush };
}
