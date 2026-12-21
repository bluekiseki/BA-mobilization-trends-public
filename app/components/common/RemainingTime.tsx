import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface RemainingTimeProps {
  targetDate: Date;
  isUpcoming?: boolean;
  compact?: boolean; // true = days only / hours only (home widget), false = "Nd Nh" (event page)
  extendable?: boolean; // false = never add minutes/seconds even with free room (e.g. dense list rows)
  className?: string;
}

// Pre-translated templates with {d} / {h} / {m} placeholders
interface RemainingTemplates {
  dh: string;
  d: string;
  h: string;
  m: string;
}

// Longer templates used when the surrounding layout has free room; {s} = seconds
interface DetailedTemplates {
  dhm: string;
  dh: string;
  hms: string;
  hm: string;
  h: string;
  ms: string;
  m: string;
}

type DetailKey = keyof DetailedTemplates;
type Level = 'd' | 'h' | 'm';

// Candidates per largest unit, longest first; the last one is the regular non-compact format
const LADDER: Record<Level, DetailKey[]> = {
  d: ['dhm', 'dh'],
  h: ['hms', 'hm', 'h'],
  m: ['ms', 'm'],
};

// SSR/pre-hydration fallback: "M/D (GMT+9)"
function fallbackDateStr(date: Date): string {
  const jst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return `${jst.getUTCMonth() + 1}/${jst.getUTCDate()} (GMT+9)`;
}

// Must stay self-contained (no outer references): it is serialized into the inline
// pre-hydration script in root.tsx via Function.prototype.toString().
function formatRemaining(targetMs: number, nowMs: number, tpl: RemainingTemplates, compact: boolean): string {
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return '';
  const day = Math.floor(diffMs / 86400000);
  const hour = Math.floor((diffMs % 86400000) / 3600000);
  const min = Math.floor((diffMs % 3600000) / 60000);
  const fill = (s: string) => s.replace('{d}', String(day)).replace('{h}', String(hour)).replace('{m}', String(min));

  /* Less than 1 hour → Show minutes */
  if (diffMs < 3600000) return fill(tpl.m);
  if (compact) return fill(day >= 1 ? tpl.d : tpl.h);
  // Always "Nd Nh" once a day is left (also "5d 0h"), so cards ending on the hour read like the others
  return fill(day > 0 ? tpl.dh : tpl.h);
}

// Inline script that fills every RemainingTime span with the client clock before hydration,
// so the date fallback is not shown while the JS bundle loads. Server time can't be used
// because SSR HTML is edge-cached for hours.
export const REMAINING_TIME_PREHYDRATE_SCRIPT = `try{var f=${formatRemaining.toString()},n=Date.now();document.querySelectorAll('[data-rt]').forEach(function(e){e.textContent=f(+e.getAttribute('data-rt'),n,JSON.parse(e.getAttribute('data-rt-tpl')),e.hasAttribute('data-rt-compact'))})}catch(e){}`;

interface Parts {
  day: number;
  hour: number;
  min: number;
  sec: number;
  level: Level;
}

function splitRemaining(diffMs: number): Parts {
  const day = Math.floor(diffMs / 86400000);
  const hour = Math.floor((diffMs % 86400000) / 3600000);
  const min = Math.floor((diffMs % 3600000) / 60000);
  const sec = Math.floor((diffMs % 60000) / 1000);
  return { day, hour, min, sec, level: day > 0 ? 'd' : diffMs >= 3600000 ? 'h' : 'm' };
}

function fillDetailed(tpl: string, day: string, hour: string, min: string, sec: string): string {
  return tpl.replace('{d}', day).replace('{h}', hour).replace('{m}', min).replace('{s}', sec);
}

/* ---------- Shared 1 s clock: one interval for every mounted countdown ---------- */

const tickListeners = new Set<() => void>();
let tickTimer: ReturnType<typeof setInterval> | null = null;

function subscribeTick(listener: () => void): () => void {
  tickListeners.add(listener);
  tickTimer ??= setInterval(() => tickListeners.forEach((l) => l()), 1000);
  return () => {
    tickListeners.delete(listener);
    if (tickListeners.size === 0 && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  };
}

/* ---------- Batched fit measurement ----------
 * A longer text may only use room that was empty: with the regular text in place we snapshot the
 * parent and its other children, then try longer texts. A candidate fits when the span keeps its
 * line count, stays inside the parent, and neither the parent nor any sibling changes size (catches
 * truncated labels shrinking, flex-wrap pushing items down, auto grid tracks growing).
 * All pending countdowns are measured together in one animation frame, so the number of forced
 * layouts is bounded by the ladder length, not by the number of countdowns. Texts are restored
 * before the frame paints. */

interface FitJob {
  el: HTMLElement;
  candidates: string[]; // longest first; last = regular text
  onPick: (index: number) => void;
}

interface Snapshot {
  lines: number;
  height: number;
  parentWidth: number;
  parentHeight: number;
  parentScroll: number;
  siblings: [number, number][];
}

interface FitRun {
  job: FitJob;
  node: Text;
  parent: HTMLElement;
  original: string;
  base: Snapshot | null;
  picked: number | null;
}

const fitQueue = new Set<FitJob>();
let fitFrame = 0;

function requestFit(job: FitJob) {
  fitQueue.add(job);
  if (!fitFrame) fitFrame = requestAnimationFrame(flushFit);
}

function cancelFit(job: FitJob) {
  fitQueue.delete(job);
}

function siblingSizes(el: HTMLElement, parent: HTMLElement): [number, number][] {
  const sizes: [number, number][] = [];
  for (const child of Array.from(parent.children)) {
    if (child !== el && child instanceof HTMLElement) sizes.push([child.offsetWidth, child.offsetHeight]);
  }
  return sizes;
}

function snapshot(el: HTMLElement, parent: HTMLElement): Snapshot {
  return {
    lines: el.getClientRects().length,
    height: el.offsetHeight,
    parentWidth: parent.clientWidth,
    parentHeight: parent.clientHeight,
    parentScroll: parent.scrollWidth,
    siblings: siblingSizes(el, parent),
  };
}

function fits(el: HTMLElement, parent: HTMLElement, base: Snapshot): boolean {
  if (el.getClientRects().length !== base.lines || el.offsetHeight > base.height) return false;
  if (parent.clientWidth !== base.parentWidth || parent.clientHeight !== base.parentHeight) return false;
  if (parent.scrollWidth > Math.max(parent.clientWidth, base.parentScroll)) return false;
  // Overflow toward the start side (e.g. justify-end) does not show up in scrollWidth
  const er = el.getBoundingClientRect();
  const pr = parent.getBoundingClientRect();
  if (er.left < pr.left - 0.5 || er.right > pr.right + 0.5) return false;
  const now = siblingSizes(el, parent);
  return now.length === base.siblings.length && now.every(([w, h], i) => w === base.siblings[i][0] && h === base.siblings[i][1]);
}

function flushFit() {
  fitFrame = 0;
  const jobs = [...fitQueue];
  fitQueue.clear();

  const runs: FitRun[] = [];
  for (const job of jobs) {
    const node = job.el.firstChild;
    const parent = job.el.parentElement;
    if (!job.el.isConnected || !(node instanceof Text) || !parent) {
      job.onPick(job.candidates.length - 1);
      continue;
    }
    runs.push({ job, node, parent, original: node.nodeValue ?? '', base: null, picked: null });
  }
  const regular = (r: FitRun) => r.job.candidates[r.job.candidates.length - 1];

  // Regular text everywhere first, then read every baseline in one pass
  for (const r of runs) r.node.nodeValue = regular(r);
  for (const r of runs) {
    // Hidden (display: none) instances keep the regular text
    if (r.job.el.getClientRects().length === 0) r.picked = r.job.candidates.length - 1;
    else r.base = snapshot(r.job.el, r.parent);
  }

  for (let i = 0; ; i++) {
    const active = runs.filter((r) => r.picked === null && i < r.job.candidates.length - 1);
    if (active.length === 0) break;
    for (const r of active) r.node.nodeValue = r.job.candidates[i];
    for (const r of active) {
      if (r.base && fits(r.job.el, r.parent, r.base)) r.picked = i;
    }
    // Rejected ones go back to the regular text before the next round
    for (const r of active) {
      if (r.picked === null) r.node.nodeValue = regular(r);
    }
  }

  for (const r of runs) {
    r.node.nodeValue = r.original;
    r.job.onPick(r.picked ?? r.job.candidates.length - 1);
  }
}

export function RemainingTime({ targetDate, isUpcoming = false, compact = false, extendable = true, className }: RemainingTimeProps) {
  const { t } = useTranslation('common');
  const ref = useRef<HTMLSpanElement>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  // Chosen ladder index, valid only while the measured key still matches
  const [fit, setFit] = useState<{ key: string; index: number } | null>(null);
  const showsSecondsRef = useRef(false);

  const tpl: RemainingTemplates = isUpcoming
    ? {
        dh: t('startsIn', { day: '{d}', hour: '{h}' }),
        d: t('startsInDays', { day: '{d}' }),
        h: t('startsInHours', { hour: '{h}' }),
        m: t('startsInMinutes', { min: '{m}' }),
      }
    : {
        dh: t('remainingTime', { day: '{d}', hour: '{h}' }),
        d: t('remainingDays', { day: '{d}' }),
        h: t('remainingHours', { hour: '{h}' }),
        m: t('remainingMinutes', { min: '{m}' }),
      };
  const detailed: DetailedTemplates = isUpcoming
    ? {
        dhm: t('startsInDHM', { day: '{d}', hour: '{h}', min: '{m}' }),
        dh: tpl.dh,
        hms: t('startsInHMS', { hour: '{h}', min: '{m}', sec: '{s}' }),
        hm: t('startsInHM', { hour: '{h}', min: '{m}' }),
        h: tpl.h,
        ms: t('startsInMS', { min: '{m}', sec: '{s}' }),
        m: tpl.m,
      }
    : {
        dhm: t('remainingDHM', { day: '{d}', hour: '{h}', min: '{m}' }),
        dh: tpl.dh,
        hms: t('remainingHMS', { hour: '{h}', min: '{m}', sec: '{s}' }),
        hm: t('remainingHM', { hour: '{h}', min: '{m}' }),
        h: tpl.h,
        ms: t('remainingMS', { min: '{m}', sec: '{s}' }),
        m: tpl.m,
      };
  const tplJson = JSON.stringify(tpl);
  const detailedJson = JSON.stringify(detailed);
  const targetMs = targetDate.getTime();

  // Re-render only when the shown value can change: every second while seconds are shown, else per minute
  useEffect(() => {
    const update = () => {
      const n = Date.now();
      const step = showsSecondsRef.current ? 1000 : 60000;
      setNowMs((prev) => (prev !== null && Math.floor((targetMs - prev) / step) === Math.floor((targetMs - n) / step) ? prev : n));
    };
    setNowMs(Date.now());
    return subscribeTick(update);
  }, [targetMs]);

  const diffMs = nowMs === null ? null : targetMs - nowMs;
  const parts = diffMs !== null && diffMs > 0 ? splitRemaining(diffMs) : null;
  // Hour/minute/second digits are measured as "00", so the fit only changes with the largest unit or the day value
  const fitLevel = parts && !compact && extendable ? parts.level : null;
  const fitDay = parts ? String(parts.day) : '';
  const fitKey = fitLevel === null ? null : `${fitLevel}|${fitDay}|${detailedJson}`;

  let str: string | null = null;
  let detailKey: DetailKey | null = null;
  if (nowMs !== null) {
    if (!parts || compact) {
      str = formatRemaining(targetMs, nowMs, tpl, compact);
    } else {
      const ladder = LADDER[parts.level];
      detailKey = ladder[fit && fit.key === fitKey ? fit.index : ladder.length - 1];
      str = fillDetailed(detailed[detailKey], String(parts.day), String(parts.hour), String(parts.min), String(parts.sec));
    }
  }
  const showsSeconds = detailKey === 'hms' || detailKey === 'ms';

  useEffect(() => {
    showsSecondsRef.current = showsSeconds;
  }, [showsSeconds]);

  useEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent || fitKey === null || fitLevel === null) return;
    const tplMap = JSON.parse(detailedJson) as DetailedTemplates;
    const job: FitJob = {
      el,
      candidates: LADDER[fitLevel].map((k) => fillDetailed(tplMap[k], fitDay, '00', '00', '00')),
      onPick: (index) => setFit({ key: fitKey, index }),
    };
    let alive = true;
    requestFit(job);
    const observer = new ResizeObserver(() => requestFit(job));
    observer.observe(parent);
    void document.fonts.ready.then(() => {
      if (alive) requestFit(job);
    });
    return () => {
      alive = false;
      observer.disconnect();
      cancelFit(job);
    };
  }, [fitKey, fitLevel, fitDay, detailedJson]);

  return (
    <span ref={ref} className={className} data-rt={targetMs} data-rt-tpl={tplJson} data-rt-compact={compact ? '' : undefined} suppressHydrationWarning>
      {str ?? fallbackDateStr(targetDate)}
    </span>
  );
}
