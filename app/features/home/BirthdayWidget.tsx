import { useEffect } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import birthdays from '~/data/birthdays.json';
import { cdn } from '~/utils/cdn';
import { gameDataFor, type Locale } from '~/utils/i18n/config';
import { useStudentLink } from '~/features/students/logic/useStudentLink';
import { loadBirthdayPortraits, updateBirthdayDates } from './birthdayStyles.js';
import birthdayScript from './birthdayStyles.js?raw';

const portraitIndexUrl = cdn('/w/icons/student.json');
const portraitSheetUrl = cdn('/w/icons/student.webp');
// Use the source text so SSR and the obfuscated client bundle emit identical scripts.
const bootstrap = `(()=>{${birthdayScript.replace(/^export /gm, '')}\nupdateBirthdayDates();loadBirthdayPortraits(${JSON.stringify(portraitIndexUrl)},${JSON.stringify(portraitSheetUrl)});})();`;

// Party hat with confetti drawn in SVG; shown only for students whose birthday is today (see updateBirthdayDates).
function BirthdayHat() {
  // No clipPath: a reference into a display:none svg breaks, so the stripes follow the cone edges directly.
  return (
    <svg data-birthday-hat aria-hidden="true" viewBox="0 0 48 26" className="absolute -top-3.5 left-[64%] -ml-[18px] w-[48px] h-[26px] pointer-events-none">
      <g transform="translate(9 2) rotate(32 9 22)">
        <path d="M9 3.5 L16 20 Q9 22.5 2 20 Z" fill="#77e0ff" />
        <path d="M6.67 9 Q9 10.3 11.33 9 L12.18 11 Q9 12.5 5.82 11 Z" fill="#ffffff" />
        <path d="M4.55 15 Q9 16.6 13.45 15 L14.3 17 Q9 18.8 3.7 17 Z" fill="#ffffff" />
        <path d="M9 3.5 L16 20 Q9 22.5 2 20 Z" fill="none" stroke="#5bc4e0" strokeWidth="1" strokeLinejoin="round" />
        <circle cx="9" cy="3.2" r="2.2" fill="#f6e94b" stroke="#d9c92a" strokeWidth="0.7" />
      </g>
      {/* Confetti: scattered on purpose (some hugging the hat, some far away, some falling onto the hair), not on a ring */}
      <circle cx="23.5" cy="6.5" r="0.9" fill="#ff8fb1" />
      <path d="M31.5 3 c2.2 -1.5 4.2 0.3 2.6 1.8 c-1 0.9 -2.4 0 -1.4 -0.7" stroke="#f6e94b" strokeWidth="1" strokeLinecap="round" fill="none" />
      <rect x="11" y="7" width="3.2" height="1.6" rx="0.5" fill="#6ee7a0" transform="rotate(-50 12.6 7.8)" />
      <rect x="2" y="3" width="2.6" height="1.3" rx="0.4" fill="#77e0ff" transform="rotate(20 3.3 3.65)" />
      <circle cx="44" cy="2.5" r="1.5" fill="#77e0ff" />
      <rect x="38" y="6.5" width="3" height="1.5" rx="0.5" fill="#ff8fb1" transform="rotate(35 39.5 7.25)" />
      <path d="M33 11 c3 -1.5 6 1 3.5 3 c-2 1.5 -4 -0.5 -2 -1.5" stroke="#ff8fb1" strokeWidth="1.1" strokeLinecap="round" fill="none" />
      <path d="M41 16 c2 0 2.5 2.5 0.5 3 c-1.5 0.4 -2 -1.5 -0.5 -1.8" stroke="#6ee7a0" strokeWidth="1" strokeLinecap="round" fill="none" />
      <path d="M6 12 l0 2.2 M4.9 13.1 l2.2 0" stroke="#f6e94b" strokeWidth="0.9" strokeLinecap="round" />
      <circle cx="15" cy="17.5" r="1" fill="#ff8fb1" />
      <rect x="25" y="20.5" width="2.6" height="1.3" rx="0.4" fill="#77e0ff" transform="rotate(-20 26.3 21.15)" />
    </svg>
  );
}

export function BirthdayWidget({ locale, className = '' }: { locale: Locale; className?: string }) {
  const { t } = useTranslation('common');
  const nameKey = ({ En: 'name_en', Kr: 'name_ko', Jp: 'name_ja', Tw: 'name_zh' } as const)[gameDataFor(locale).field];
  const studentLink = useStudentLink(locale);

  useEffect(() => {
    // Inline scripts run during HTML parsing; effects also cover client navigation.
    updateBirthdayDates();
    loadBirthdayPortraits(portraitIndexUrl, portraitSheetUrl);
    const timer = window.setInterval(updateBirthdayDates, 60_000);
    window.addEventListener('pageshow', updateBirthdayDates);
    document.addEventListener('visibilitychange', updateBirthdayDates);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pageshow', updateBirthdayDates);
      document.removeEventListener('visibilitychange', updateBirthdayDates);
    };
  }, []);

  return (
    <>
      {/* CSSOM updates leave the cached markup unchanged, including during hydration. */}
      <style>{`[data-birthday]{display:none}[data-day-label]{display:none}[data-day-label="date"]{display:inline}[data-birthday-hat]{display:none}`}</style>
      <style id="birthday-dates" />
      <style id="birthday-portraits" />
      {/*
        Mobile: titled horizontal strip.
        md and up: a card beside the status cards. Its content is absolutely positioned so the card always takes the
        status cards' height whatever the number of birthdays; extra rows scroll inside the card.
      */}
      <div
        data-birthday-widget
        className={`w-full md:relative md:min-h-60 md:rounded-sm md:border md:border-neutral-200 md:dark:border-neutral-700 md:bg-white/70 md:dark:bg-neutral-800/70 ${className}`}
      >
        <div className="md:absolute md:inset-0 md:flex md:flex-col md:px-3.5 md:pt-3.5">
          <h2 className="text-sm font-bold uppercase tracking-widest text-neutral-400 dark:text-neutral-500 mb-3 md:mb-0 md:text-xs">{t('home.birthdaySoon')}</h2>
          {/* Scroll area; pt leaves room for the party hat above the first row */}
          <div className="px-4 py-3 overflow-x-auto border-y border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 md:flex md:flex-col md:flex-1 md:min-h-0 md:px-0 md:pt-4 md:pb-3.5 md:border-0 md:bg-transparent md:dark:bg-transparent md:overflow-x-hidden md:overflow-y-auto">
            {/* my-auto centers few rows vertically in the card, and falls back to top alignment once rows overflow */}
            <div className="flex gap-3 md:grid md:my-auto md:grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] xl:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] md:gap-x-2 md:gap-y-3 xl:gap-y-4">
              {Object.entries(birthdays).flatMap(([dateKey, students]) =>
                students.map((student) => {
                  const name = student[nameKey] || student.name_en;
                  return (
                    <Link key={`${student.id}-${dateKey}`} data-birthday={dateKey} to={studentLink(student.id)} className="flex-col xl:flex-row items-center gap-1 xl:gap-2.5 shrink-0 min-w-0 group">
                      <div
                        data-birthday-portrait={student.id}
                        role="img"
                        aria-label={name}
                        className="relative shrink-0 w-12 h-12 rounded-full border-2 border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 transition-transform group-hover:scale-105"
                      >
                        <BirthdayHat />
                      </div>
                      {/* Stacked under the portrait, beside it on wide screens */}
                      <span className="flex flex-col items-center xl:items-start gap-1 min-w-0 max-w-full">
                        <span
                          className="text-xs xl:text-sm font-semibold text-center xl:text-left w-14 xl:w-full truncate leading-tight text-neutral-600 dark:text-neutral-400 xl:text-neutral-800 xl:dark:text-neutral-100 group-hover:text-blue-600 dark:group-hover:text-blue-400"
                          title={name}
                        >
                          {name}
                        </span>
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          <span data-day-label="-1">{t('yesterday')}</span>
                          <span data-day-label="0">{t('today')}</span>
                          <span data-day-label="1">{t('tomorrow')}</span>
                          <span data-day-label="date">{dateKey}</span>
                        </span>
                      </span>
                    </Link>
                  );
                }),
              )}
            </div>
          </div>
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: bootstrap }} />
    </>
  );
}
