import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import BugReportModal from '~/components/common/BugReportModal';
import ContactButton from '~/components/shell/ContactButton';
import { issuesURL, repositoryURL } from '~/data/livedataServer.json';
import { useAuthStore } from '~/store/authStore';
import type { Locale } from '~/utils/i18n/config';

const linkClass = 'text-blue-600 dark:text-blue-400 hover:underline';

function FeedbackLink({ children, onClick }: { children?: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={linkClass}>
      {children}
    </button>
  );
}

function EmailLink({ children }: { children?: ReactNode }) {
  return (
    <ContactButton>
      <span className={linkClass}>{children}</span>
    </ContactButton>
  );
}

function GithubLink({ children }: { children?: ReactNode }) {
  return (
    <a href={repositoryURL} target="_blank" rel="noreferrer" className={linkClass}>
      {children}
    </a>
  );
}

const TYPE_INTERVAL_MS = 45;
const WORD_PAUSE_MS = 70;
// If the session never resolves (e.g. a failed recovery request), stop waiting for a name and show the default greeting.
const SESSION_WAIT_MS = 3000;

const subscribeNothing = () => () => {};

// The worker marks the shared SSR greeting with data-greeting="pending" for logged-in users who have a nickname
// (workers/session-inject.ts). The server snapshot is false so hydration matches the server markup; the client
// snapshot then reads the real attribute. "typing" and "revealed" are the values this component sets while animating
// and once finished; keeping "revealed" counts as marked so the finished text never flips to another variant.
function readGreetingMarked(): boolean {
  const state = document.getElementById('home-greeting')?.dataset.greeting;
  return state === 'pending' || state === 'typing' || state === 'revealed';
}

// Local hour of the visitor; -1 on the server so hydration matches. Only used inside the typing flow, where the
// text is hidden until typed, so a time-based variant never replaces already painted text.
function readLocalHour(): number {
  return new Date().getHours();
}

const MORNING_START_HOUR = 4;
const MORNING_END_HOUR = 11;

function readReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Short site introduction that replaces the former full-width hero.
export function HomeIntro({ locale }: { locale: Locale }) {
  const { t } = useTranslation('common');
  const [isBugModalOpen, setIsBugModalOpen] = useState(false);
  // Empty when logged out, or when the active profile has no in-game nickname.
  const nickname = useAuthStore((s) => s.user?.profiles?.find((p) => p.id === s.activeProfileId)?.nickname?.trim() ?? '');
  const sessionReady = useAuthStore((s) => s.activeProfileId !== null);
  const marked = useSyncExternalStore(subscribeNothing, readGreetingMarked, () => false);
  const reducedMotion = useSyncExternalStore(subscribeNothing, readReducedMotion, () => false);
  const localHour = useSyncExternalStore(subscribeNothing, readLocalHour, () => -1);
  const [typedCount, setTypedCount] = useState(0);
  const [waitExpired, setWaitExpired] = useState(false);

  // Morning wording applies only to the marked (typing) greeting; everyone else keeps the shared default text.
  const morning = marked && localHour >= MORNING_START_HOUR && localHour < MORNING_END_HOUR;
  const namedKey = morning ? 'home.intro.greetingNamedMorning' : 'home.intro.greetingNamed';
  const plainKey = morning ? 'home.intro.greetingMorning' : 'home.intro.greeting';

  // Text before the name, so the opening can be typed before the name is known.
  const [before = ''] = t(namedKey, { name: '\u0000' }).split('\u0000');
  const resolved = nickname !== '' || sessionReady || waitExpired;
  // Only a marked greeting waits for the session; everyone else shows the default text straight away.
  const text = nickname ? t(namedKey, { name: nickname }) : marked && !resolved ? before : t(plainKey);
  const typing = marked && !reducedMotion && !(resolved && typedCount >= text.length);

  useEffect(() => {
    if (!marked) return;
    const timer = window.setTimeout(() => setWaitExpired(true), SESSION_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [marked]);

  useEffect(() => {
    if (!typing || typedCount >= text.length) return;
    // A short extra beat after a space reads like natural typing.
    const delay = text[typedCount - 1] === ' ' ? TYPE_INTERVAL_MS + WORD_PAUSE_MS : TYPE_INTERVAL_MS;
    const timer = window.setTimeout(() => setTypedCount(typedCount + 1), delay);
    return () => window.clearTimeout(timer);
  }, [typing, typedCount, text]);

  // The marker must be rewritten even without animation, otherwise the stylesheet keeps the heading hidden.
  const greetingState = typing ? 'typing' : marked ? 'revealed' : 'done';

  return (
    <section className={'pt-10 md:pt-14 space-y-2.5 ' + (locale === 'ko' ? 'break-keep' : '')}>
      <h1
        id="home-greeting"
        data-greeting={greetingState}
        aria-label={typing ? text : undefined}
        suppressHydrationWarning
        className="min-h-7 md:min-h-8 text-xl md:text-2xl font-bold text-neutral-900 dark:text-neutral-100 break-words"
      >
        {typing ? (
          <>
            {text.slice(0, typedCount)}
            <span aria-hidden="true" className="greeting-caret" />
            <span className="invisible">{text.slice(typedCount)}</span>
          </>
        ) : (
          text
        )}
      </h1>
      {/* One short sentence per line: a single long block goes unread */}
      <div className="space-y-0.5 text-sm md:text-base text-neutral-600 dark:text-neutral-300">
        <p>
          <Trans
            t={t}
            i18nKey="home.intro.body"
            components={{ strong: <strong className="font-bold text-transparent bg-clip-text bg-linear-to-r from-blue-500 to-[color-mix(in_oklab,var(--color-blue-500),var(--color-blue-400))]" /> }}
          />
        </p>
        <p>{t('home.intro.support')}</p>
      </div>
      <p className="text-xs md:text-sm text-neutral-500 dark:text-neutral-400">
        <Trans
          t={t}
          i18nKey="home.intro.feedback"
          components={{
            feedback: <FeedbackLink onClick={() => setIsBugModalOpen(true)} />,
            email: <EmailLink />,
            github: <GithubLink />,
          }}
        />
      </p>
      {isBugModalOpen && <BugReportModal onClose={() => setIsBugModalOpen(false)} issuesURL={issuesURL} />}
    </section>
  );
}
