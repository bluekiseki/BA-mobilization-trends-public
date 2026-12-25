import { useEffect, useState } from 'react';

const STEP_MS = 5 * 60_000;
// Rounded down, so returning to the tab within the same step keeps the value and the estimates built on it are not redone.
const currentStep = () => Math.floor(Date.now() / STEP_MS) * STEP_MS;

/** The current time in five-minute steps, also refreshed when the window gets focus. */
export function useRefreshingNow(): number {
  const [now, setNow] = useState(currentStep);
  useEffect(() => {
    const refresh = () => setNow(currentStep());
    const timer = window.setInterval(refresh, STEP_MS);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return now;
}
