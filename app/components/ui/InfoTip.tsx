import { FaInfoCircle } from 'react-icons/fa';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';

const DEFAULT_COLOR = 'text-neutral-400 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300';

interface InfoTipProps {
  /** The explanation; several notes are shown as a bulleted list. */
  text: string | string[];
  /** Accessible name of the icon, when the text itself is too long for one. */
  label?: string;
  className?: string;
  /** Set when the icon sits inside a button, where a nested button would be invalid HTML. */
  insideButton?: boolean;
}

/** Small info icon that explains what it sits beside. A click opens the tooltip only, never the parent's action. */
export function InfoTip({ text, label, className = DEFAULT_COLOR, insideButton = false }: InfoTipProps) {
  const notes = Array.isArray(text) ? text : [text];
  const shared = {
    'aria-label': label ?? notes.join(' '),
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    className: `inline-flex cursor-pointer items-center align-middle ${className}`,
  };
  const icon = <FaInfoCircle size={12} aria-hidden />;
  return (
    <Tooltip
      placement="top"
      trigger={['hover', 'click']}
      overlay={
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
      {insideButton ? (
        <span role="img" {...shared}>
          {icon}
        </span>
      ) : (
        <button type="button" {...shared}>
          {icon}
        </button>
      )}
    </Tooltip>
  );
}
