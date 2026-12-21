import { useRef, type InputHTMLAttributes, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { HiXMark } from 'react-icons/hi2';

interface ClearableInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onValueChange: (value: string) => void;
  /** Runs instead of onValueChange('') when the clear button is pressed. */
  onClear?: () => void;
  /** Classes for the wrapper that positions the clear button (defaults to `relative`). */
  wrapperClassName?: string;
  /** Overrides the clear button's right offset, e.g. `right-8` when another icon sits at the right edge. */
  clearPositionClassName?: string;
  /** Keeps the input without a clear button, for shared wrappers where clearing is opt-in. */
  hideClear?: boolean;
  ref?: Ref<HTMLInputElement>;
}

/**
 * A text input with an inline clear (x) button that appears once it has text. The input keeps focus after a clear.
 * Add enough right padding to `className` for the button (pr-8, or more with clearPositionClassName).
 */
export function ClearableInput({
  value,
  onValueChange,
  onClear,
  wrapperClassName = 'relative',
  clearPositionClassName = 'right-0',
  hideClear = false,
  className = '',
  ref,
  onCompositionStart,
  onCompositionEnd,
  children,
  ...rest
}: ClearableInputProps) {
  const { t } = useTranslation('planner');
  const input = useRef<HTMLInputElement | null>(null);
  // A Korean or Japanese IME commits its pending syllable when the input loses focus, after the clear button has run,
  // which wrote the text back and made the button need a second press. A clear during composition waits for the commit.
  const composing = useRef(false);
  const clearAfterComposition = useRef(false);
  const clear = () => (onClear ? onClear() : onValueChange(''));
  const setRef = (node: HTMLInputElement | null) => {
    input.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  };

  return (
    <div className={wrapperClassName}>
      <input
        ref={setRef}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onCompositionStart={(event) => {
          composing.current = true;
          onCompositionStart?.(event);
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          onCompositionEnd?.(event);
          if (!clearAfterComposition.current) return;
          clearAfterComposition.current = false;
          // The committed text arrives as a change event right around compositionend, so the clear runs after it
          setTimeout(clear, 0);
        }}
        className={`${className} [&::-webkit-search-cancel-button]:appearance-none`.trim()}
        {...rest}
      />
      {children}
      {!hideClear && value && !rest.disabled && !rest.readOnly && (
        <button
          type="button"
          tabIndex={-1}
          // Keeps focus (and any composition) in the input until the click decides what to do
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (composing.current) {
              clearAfterComposition.current = true;
              input.current?.blur();
            }
            clear();
            input.current?.focus();
          }}
          aria-label={t('gacha.v3.result.clear_search')}
          title={t('gacha.v3.result.clear_search')}
          className={`absolute inset-y-0 ${clearPositionClassName} flex w-8 items-center justify-center text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200`}
        >
          <HiXMark className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
