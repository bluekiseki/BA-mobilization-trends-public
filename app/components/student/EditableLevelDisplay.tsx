import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FiEdit3 } from 'react-icons/fi';
import { CustomNumberInput } from '~/components/common/CustomInput';
import { LockedLevelValue } from './CurrentLockToggle';

// Set while a forward Tab leaves an input being edited, so the next value's display can open itself
let tabAdvancing = false;

/**
 * A level value of the growth tabs that turns into a number input on click and commits on blur or Enter (M fills in the maximum, Tab moves on to the next value).
 * `wide` is for long values (bond EXP): a wider input and roomier padding.
 */
export function EditableLevelDisplay({
  value,
  max,
  min,
  onChange,
  prefix = '',
  textClassName = '',
  icon,
  wide = false,
  disabled = false,
  readOnly = false,
}: {
  value: number;
  max: number;
  min: number;
  onChange: (val: number) => void;
  prefix?: string;
  textClassName?: string;
  icon?: ReactNode;
  wide?: boolean;
  disabled?: boolean;
  /** The value is shown but cannot be edited (the current state is locked) */
  readOnly?: boolean;
}) {
  const { t } = useTranslation('planner');
  const [isEditing, setIsEditing] = useState(false);
  const [localVal, setLocalVal] = useState(value);

  useEffect(() => {
    if (!isEditing) setLocalVal(value);
  }, [value, isEditing]);

  const handleCommit = () => {
    setIsEditing(false);
    onChange(localVal);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') handleCommit();
    else if (e.key === 'Tab' && !e.shiftKey) {
      // Focus moves synchronously after keydown; the flag is cleared right after in case nothing took it
      tabAdvancing = true;
      setTimeout(() => {
        tabAdvancing = false;
      }, 0);
    }
    // M fills in the maximum
    else if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setLocalVal(max);
    }
  };

  if (disabled) {
    return (
      <div className={`flex items-center gap-1 px-1 py-0.5 opacity-30 select-none ${textClassName}`}>
        {icon && <span className="mr-0.5">{icon}</span>}
        <span className="font-bold">-</span>
      </div>
    );
  }

  if (readOnly) {
    return <LockedLevelValue value={value} prefix={prefix} icon={icon} className={textClassName} />;
  }

  if (isEditing) {
    return (
      <CustomNumberInput
        autoFocus
        value={localVal}
        min={min}
        max={max}
        onChange={(val) => setLocalVal(Number(val))}
        onBlur={handleCommit}
        onKeyDown={handleKeyDown}
        className={`${wide ? 'w-16' : 'w-10 font-mono'} h-6 text-sm text-center border-2 border-blue-500 rounded p-0 bg-white dark:bg-neutral-800 font-bold`}
      />
    );
  }

  return (
    <div
      onClick={() => setIsEditing(true)}
      // Focusable so Tab from an input being edited lands here and opens the next input
      tabIndex={0}
      onFocus={() => {
        // Only a forward Tab out of another value opens editing (not Shift+Tab or programmatic focus)
        if (!tabAdvancing) return;
        tabAdvancing = false;
        setIsEditing(true);
      }}
      className={`group flex items-center ${wide ? 'gap-1.5 px-2' : 'gap-1 px-1'} py-0.5 rounded cursor-pointer select-none outline-none transition-all hover:bg-black/5 dark:hover:bg-white/10 ${textClassName}`}
      title={t('affectionTab.actions.clickToEdit')}
    >
      {icon && <span className="mr-0.5">{icon}</span>}
      <span className={`border-b border-dashed border-neutral-400/50 group-hover:border-transparent transition-colors ${wide ? '' : 'font-bold'}`}>
        {prefix}
        {value}
      </span>
      <FiEdit3 className="text-[10px] opacity-0 -translate-x-1 group-hover:opacity-50 group-hover:translate-x-0 transition-all duration-200" />
    </div>
  );
}
