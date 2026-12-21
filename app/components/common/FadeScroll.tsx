import { type FC, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Scroll area whose bottom edge fades out until it is scrolled to the end. Height limits come from `className`. */
export const FadeScroll: FC<{ children: ReactNode; className?: string }> = ({ children, className = '' }) => {
  const ref = useRef<HTMLDivElement>(null);
  // Fade the bottom edge only while there is more content below the visible part.
  const [fade, setFade] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setFade(el.scrollHeight > el.clientHeight + 4 && el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  }, []);

  // Re-measure after every render (content changes) and when the box or content resizes.
  useLayoutEffect(measure);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div ref={ref} onScroll={measure} className={`overflow-y-auto ${fade ? 'mask-[linear-gradient(to_bottom,black_75%,transparent)]' : ''} ${className}`}>
      {children}
    </div>
  );
};
