import type { ReactNode } from 'react';
import { FaInfoCircle } from 'react-icons/fa';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';

/** Info icon that holds fine-print notes in a tooltip. */
export function NotesTip({ notes, label }: { notes: string[]; label: string }): ReactNode {
  return (
    <Tooltip
      placement="bottom"
      trigger={['hover', 'click']}
      overlay={
        // A single note needs no bullet
        notes.length === 1 ? (
          <p className="max-w-xs text-[11px] leading-relaxed">{notes[0]}</p>
        ) : (
          <ul className="max-w-xs list-disc list-inside space-y-1 text-[11px] leading-relaxed">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )
      }
    >
      <button
        type="button"
        aria-label={label}
        className="inline-flex cursor-pointer items-center align-middle text-neutral-400 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300"
      >
        <FaInfoCircle size={14} />
      </button>
    </Tooltip>
  );
}
