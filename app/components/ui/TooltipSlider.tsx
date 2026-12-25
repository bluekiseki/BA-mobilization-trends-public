import type { SliderProps } from 'rc-slider';
import Slider from 'rc-slider';
import type { TooltipRef } from 'rc-tooltip';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
// import raf from 'rc-util/lib/raf';
import raf from 'rc-util/es/raf';
import * as React from 'react';

interface HandleTooltipProps {
  value: number;
  children: React.ReactElement;
  visible: boolean;
  tipFormatter?: (value: number) => React.ReactNode;
}

const HandleTooltip: React.FC<HandleTooltipProps> = (props) => {
  const { value, children, visible, tipFormatter = (val) => `${val} %`, ...restProps } = props;

  const tooltipRef = React.useRef<TooltipRef>(null);
  const rafRef = React.useRef<number | null>(null);

  function cancelKeepAlign() {
    const currentId = rafRef.current;

    // Execute only when raf.cancel and currentId exist
    if (raf?.cancel && currentId) {
      raf.cancel(currentId);
    }
  }

  function keepAlign() {
    rafRef.current = raf(() => {
      tooltipRef.current?.forceAlign();
    });
  }

  React.useEffect(() => {
    if (visible) {
      keepAlign();
    } else {
      cancelKeepAlign();
    }

    return cancelKeepAlign;
  }, [value, visible]);

  return (
    <Tooltip placement="top" overlay={tipFormatter(value)} styles={{ body: { minHeight: 'auto' } }} ref={tooltipRef} visible={visible} {...restProps}>
      {children}
    </Tooltip>
  );
};

export const handleRender: SliderProps['handleRender'] = (node, props) => (
  <HandleTooltip value={props.value} visible={props.dragging}>
    {node}
  </HandleTooltip>
);

interface TooltipSliderProps extends SliderProps {
  labelMap?: Record<number, React.ReactNode>;
  tipFormatter?: (value: number) => React.ReactNode;
  tipProps?: object;
  /** Show every handle's tooltip while any handle is dragged, so the other end of a range stays visible. */
  showAllTipsWhileDragging?: boolean;
}

const TooltipSlider: React.FC<TooltipSliderProps> = ({ labelMap, tipFormatter: tipFormatterProp, tipProps, showAllTipsWhileDragging = false, ...props }) => {
  const [dragging, setDragging] = React.useState(false);
  const tipFormatter = React.useCallback(
    (value: number) => {
      if (tipFormatterProp) {
        return tipFormatterProp(value);
      }
      if (labelMap) {
        return labelMap[value] ?? value;
      }
      return `${value} %`;
    },
    [labelMap, tipFormatterProp],
  );

  const tipHandleRender: SliderProps['handleRender'] = (node, handleProps) => (
    <HandleTooltip
      value={handleProps.value}
      visible={handleProps.dragging || (showAllTipsWhileDragging && dragging)}
      tipFormatter={tipFormatter}
      // Several tips at once grow away from each other (start leftwards, end rightwards) so they never overlap
      {...(showAllTipsWhileDragging ? { placement: handleProps.index === 0 ? 'topRight' : 'topLeft' } : {})}
      {...tipProps}
    >
      {node}
    </HandleTooltip>
  );

  // A drag always ends with the pointer released, even where rc-slider skips onChangeComplete
  React.useEffect(() => {
    if (!dragging) return;
    const stop = () => setDragging(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [dragging]);

  // Only sliders that show every tip track the drag; the others pass their handlers through untouched
  const dragHandlers: Pick<SliderProps, 'onChange' | 'onChangeComplete'> = showAllTipsWhileDragging
    ? {
        onChange: (value) => {
          if (!dragging) setDragging(true);
          props.onChange?.(value);
        },
        onChangeComplete: (value) => {
          setDragging(false);
          props.onChangeComplete?.(value);
        },
      }
    : {};

  return <Slider {...props} {...dragHandlers} handleRender={tipHandleRender} />;
};

export default TooltipSlider;
