import { useRef } from 'react';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';

// interface NumberStepperProps {
interface NumberStepperProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max' | 'type'> {
  value: number;
  onChange: (newValue: number) => void;
  min: number;
  max: number;
  narrowButtonType?: 'all' | 'max' | 'plus' | 'max_only' | 'plus_only';
  disabled?: boolean;
  // Slim fixed-width 0 / - / + / M buttons at every width; the input flexes to fill the remaining space
  fluidInput?: boolean;
  // A light, small counter (28px, rounded border, only - and +) for dense grids of item tiles
  compact?: boolean;
}

const useLongPress = (/*onShortPress: () => void, */ onLongPress: () => void, disabled: boolean = false, delay: number = 600) => {
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressTriggered = useRef(false);

  const start = (_e: React.SyntheticEvent) => {
    if (disabled) return;
    // e.preventDefault();

    isLongPressTriggered.current = false;
    timeoutRef.current = setTimeout(() => {
      onLongPress();
      isLongPressTriggered.current = true;
    }, delay);
  };

  const end = (_e: React.SyntheticEvent) => {
    if (disabled) return;

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
      if (!isLongPressTriggered.current) {
        // onShortPress();
      }
    }
  };

  const cancel = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  return {
    onMouseDown: start,
    onMouseUp: end,
    onMouseLeave: cancel,
    onTouchStart: start,
    onTouchEnd: end,
  };
};

/** Number field with 0 / - / + / max buttons. Without buttons use PlainNumberInput. */
export const NumberStepper = ({ value, onChange, min, max, disabled, narrowButtonType = 'max', fluidInput = false, compact = false, ...rest }: NumberStepperProps) => {
  const handleDecrement = () => {
    if (disabled) return;
    onChange(Math.max(min, value - 1));
  };

  const handleIncrement = () => {
    if (disabled) return;
    const nextValue = value + 1;
    onChange(nextValue > max ? max : nextValue);
  };

  const handleChange = (value: number | null) => {
    if (disabled) return;
    const num = value;
    // Treat as min value if the input is empty or not a number
    if (num == null || isNaN(num)) {
      onChange(min);
    } else {
      // Calibrate values within min and max ranges
      onChange(Math.max(min, Math.min(max, num)));
    }
  };

  const handleSetMin = () => {
    if (disabled) return;
    onChange(min);
  };

  const handleSetMax = () => {
    if (disabled || max === Infinity) return; // Disable if max is infinite
    onChange(max);
  };

  const minusButtonEvents = useLongPress(handleSetMin, disabled || value <= min);
  const plusButtonEvents = useLongPress(handleSetMax, disabled || value >= max);

  const wideClass = (narrow: string) => (fluidInput ? 'w-6 shrink-0' : narrow);
  const hiding_in_narrow_width_class = 'hidden sm:block';
  const compactStep =
    'w-5 shrink-0 text-sm leading-none text-neutral-500 transition-colors select-none hover:bg-neutral-100 hover:text-neutral-900 disabled:text-neutral-300 disabled:hover:bg-transparent dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 dark:disabled:text-neutral-600';

  if (compact) {
    return (
      <div className="flex h-7 w-full items-stretch overflow-hidden rounded-control border border-neutral-300 bg-white focus-within:border-neutral-500 dark:border-neutral-600 dark:bg-neutral-900 dark:focus-within:border-neutral-400">
        <button {...minusButtonEvents} data-history-repeat type="button" onClick={handleDecrement} disabled={disabled || value <= min} tabIndex={-1} aria-label="-1" className={compactStep}>
          −
        </button>
        <PlainNumberInput
          value={value}
          onChange={handleChange}
          min={min}
          max={max === Infinity ? undefined : max}
          disabled={disabled}
          className="w-0 min-w-0 flex-1 border-0 bg-transparent p-0 text-center text-sm font-bold tabular-nums text-neutral-800 focus:outline-none focus:ring-0 dark:text-neutral-100"
          {...rest}
        />
        <button {...plusButtonEvents} data-history-repeat type="button" onClick={handleIncrement} disabled={disabled || value >= max} tabIndex={-1} aria-label="+1" className={compactStep}>
          +
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center w-full h-8 border border-neutral-400 dark:border-neutral-600 bg-white dark:bg-neutral-700/50">
      {/* Min btn */}
      <button
        onClick={handleSetMin}
        disabled={disabled || value === min}
        tabIndex={-1}
        className={
          (narrowButtonType == 'plus' ? hiding_in_narrow_width_class : '') +
          (narrowButtonType == 'plus_only' ? 'hidden' : '') +
          ` ${wideClass('w-9')} h-full bg-neutral-200 dark:bg-neutral-700 text-xs font-bold disabled:opacity-5 hover:bg-neutral-300 dark:hover:bg-neutral-600 transition-colors select-none`
        }
      >
        0
      </button>

      <button
        {...minusButtonEvents}
        data-history-repeat
        onClick={handleDecrement}
        disabled={disabled || value <= min}
        tabIndex={-1}
        className={
          (narrowButtonType == 'max' ? hiding_in_narrow_width_class : '') +
          (narrowButtonType == 'max_only' ? 'hidden' : '') +
          ` ${wideClass('w-8')} h-full bg-neutral-300 dark:bg-neutral-600 text-base font-bold disabled:opacity-5 border-r border-neutral-400 dark:border-neutral-500 hover:bg-neutral-400 dark:hover:bg-neutral-500 select-none`
        }
      >
        -
      </button>

      <PlainNumberInput
        // type="number"
        value={value}
        onChange={handleChange}
        min={min}
        max={max === Infinity ? undefined : max}
        disabled={disabled}
        className={`${fluidInput ? 'flex-1 min-w-0 ' : ''}w-full h-full text-center text-base scale-[0.85] font-semibold focus:outline-none dark:text-neutral-200`}
        style={{ appearance: 'textfield' }}
        {...rest}
      />

      <button
        {...plusButtonEvents}
        data-history-repeat
        onClick={handleIncrement}
        disabled={disabled || value >= max}
        tabIndex={-1}
        className={
          (narrowButtonType == 'max' ? hiding_in_narrow_width_class : '') +
          (narrowButtonType == 'max_only' ? 'hidden' : '') +
          ` ${wideClass('w-8')} h-full bg-neutral-300 dark:bg-neutral-600 text-base font-bold disabled:opacity-5 border-l border-neutral-400 dark:border-neutral-500 hover:bg-neutral-400 dark:hover:bg-neutral-500 select-none`
        }
      >
        +
      </button>

      {/* Max btn */}
      <button
        onClick={handleSetMax}
        disabled={disabled || value === max || max === Infinity}
        tabIndex={-1}
        className={
          (narrowButtonType == 'plus' ? hiding_in_narrow_width_class : '') +
          (narrowButtonType == 'plus_only' ? 'hidden' : '') +
          ` ${wideClass('w-9')} h-full bg-neutral-200 dark:bg-neutral-700 text-xs font-bold disabled:opacity-5 hover:bg-neutral-300 dark:hover:bg-neutral-600 transition-colors select-none`
        }
      >
        M
      </button>
    </div>
  );
};
