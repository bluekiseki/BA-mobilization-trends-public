import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from 'react-router';

export function NavigationProgress() {
  const navigation = useNavigation();
  const { t } = useTranslation('ui', { useSuspense: false });
  const isNavigating = navigation.state !== 'idle';
  const [progress, setProgress] = useState<number | null>(null);
  // True during SSR and until hydration finishes, so the bar also covers the first page load.
  const [booting, setBooting] = useState(true);
  const barRef = useRef<HTMLDivElement>(null);
  const pending = isNavigating || booting;

  useEffect(() => {
    // Hand the CSS boot animation's current width over to the JS-driven progress so the bar does not jump.
    const transform = barRef.current ? getComputedStyle(barRef.current).transform : 'none';
    const scale = transform !== 'none' ? new DOMMatrixReadOnly(transform).a : 0.15;
    setProgress(Math.max(1, scale * 100));
    setBooting(false);
  }, []);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(
      () => {
        if (!isNavigating) {
          setProgress(null);
          return;
        }

        setProgress((current) => current ?? 15);
        interval = setInterval(() => {
          setProgress((current) => (current === null ? null : Math.min(90, current + Math.max(1, (90 - current) * 0.12))));
        }, 400);
      },
      isNavigating ? 50 : 200,
    );

    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, [isNavigating]);

  if (progress === null && !booting) return null;

  return (
    <div
      role={pending ? 'progressbar' : undefined}
      aria-label={pending ? t('loading') : undefined}
      aria-hidden={!pending || undefined}
      data-pending={pending}
      data-booting={booting || undefined}
      className="navigation-progress pointer-events-none fixed inset-x-0 top-0 z-300 h-1"
    >
      <div
        ref={barRef}
        className="navigation-progress-bar h-full origin-left bg-blue-600 dark:bg-blue-400"
        style={booting ? undefined : { transform: `scaleX(${pending ? (progress ?? 15) / 100 : 1})` }}
      />
    </div>
  );
}
