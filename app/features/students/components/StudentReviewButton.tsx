import { createContext, lazy, Suspense, useContext, useEffect, useId, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { SheetIcon } from '~/components/common/SheetIcon';
import type { StudentUsagePreview } from './StudentUsageSummary';
import type { Locale } from '~/utils/i18n/config';
import { localeLink } from '~/utils/localeLink';

const StudentUsageSummary = lazy(() => import('./StudentUsageSummary').then(({ StudentUsageSummary }) => ({ default: StudentUsageSummary })));

export type ReviewStudent = { id: number; name: string };
type StudentReviewState = [string | null, Dispatch<SetStateAction<string | null>>];
const StudentReviewContext = createContext<StudentReviewState | null>(null);

export function StudentReviewProvider({ children }: { children: ReactNode }) {
  const state = useState<string | null>(null);
  return <StudentReviewContext value={state}>{children}</StudentReviewContext>;
}

function StudentReview({ student, locale }: { student: ReviewStudent; locale: Locale }) {
  const { t } = useTranslation('planner');
  const { t: ui } = useTranslation('ui');
  const [review, setReview] = useState<StudentUsagePreview | null>();
  const [hoverReady, setHoverReady] = useState(false);
  const studentPath = localeLink(locale, `/students/${student.id}`);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${studentPath}/usage-preview`, { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then((response) => (response.ok ? response.json<StudentUsagePreview>() : null))
      .then((result) => {
        if (!controller.signal.aborted) setReview(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReview(null);
      });
    return () => controller.abort();
  }, [studentPath]);

  const loading = <p role="status">{ui('loading')}</p>;
  return (
    <div className="space-y-2">
      <div className="min-h-28">
        {review === undefined ? (
          loading
        ) : !review?.summary ? (
          <p>{ui('noData')}</p>
        ) : (
          <Suspense fallback={loading}>
            <div
              onPointerMove={
                hoverReady
                  ? undefined
                  : (event) => {
                      if (event.pointerType === 'mouse') setHoverReady(true);
                    }
              }
            >
              <StudentUsageSummary summary={review.summary} student={review.student} summons={review.summons} locale={locale} tooltipInteraction={hoverReady ? 'hover' : 'click'} />
            </div>
          </Suspense>
        )}
      </div>
      <Link to={studentPath} target="_blank" rel="noopener" className="inline-block text-blue-700 underline underline-offset-2 dark:text-ba-btn-blue">
        {t('gacha.v3.banner.student_details')}
      </Link>
    </div>
  );
}

export function StudentReviewPanel({ students, locale }: { students: readonly ReviewStudent[]; locale: Locale }) {
  const [studentId, setStudentId] = useState(students[0]?.id);
  const student = students.find((candidate) => candidate.id === studentId) ?? students[0];
  if (!student) return null;
  return (
    <div className="w-[25rem] max-w-[calc(100vw-2.5rem)] space-y-2 text-xs leading-relaxed">
      {students.length > 1 ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1 border-b border-neutral-200 pb-1 dark:border-neutral-700">
          {students.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              aria-pressed={candidate.id === student.id}
              onClick={() => setStudentId(candidate.id)}
              className="inline-flex min-h-7 items-center gap-1.5 text-left text-neutral-600 hover:underline aria-pressed:font-semibold aria-pressed:text-blue-700 dark:text-neutral-300 dark:aria-pressed:text-ba-btn-blue"
            >
              <SheetIcon
                sheet="student"
                id={candidate.id}
                alt=""
                className="size-5 shrink-0 rounded-sm"
                fallback={<span aria-hidden="true" className="size-5 shrink-0 rounded-sm bg-neutral-200 dark:bg-neutral-700" />}
              />
              {candidate.name}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm font-semibold">{student.name}</p>
      )}
      <StudentReview key={`${locale}:${student.id}`} student={student} locale={locale} />
    </div>
  );
}

export function StudentReviewButton({ students }: { students: readonly ReviewStudent[] }) {
  const { t, i18n } = useTranslation('planner');
  const locale = i18n.language as Locale;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const state = useContext(StudentReviewContext);
  if (!state) throw new Error('StudentReviewButton requires a StudentReviewProvider');
  const [active, setActive] = state;
  const open = active === id;

  if (!students.length) return null;

  return (
    <div
      data-student-review
      className="relative inline-flex shrink-0"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setActive(null);
        trigger.current?.focus();
      }}
    >
      <Tooltip
        trigger={['click']}
        motion={{ motionAppear: false, motionEnter: false, motionLeave: false }}
        placement="top"
        visible={open}
        onVisibleChange={(visible) => setActive((current) => (visible ? id : current === id ? null : current))}
        getTooltipContainer={(node) => node.parentElement ?? node.ownerDocument.body}
        overlay={open ? <StudentReviewPanel students={students} locale={locale} /> : null}
        showArrow={false}
        classNames={{ body: 'border border-neutral-300 bg-white! text-neutral-900! dark:border-neutral-700 dark:bg-neutral-900! dark:text-neutral-100!' }}
        styles={{ root: { opacity: 1 }, body: { borderRadius: 4 } }}
        destroyTooltipOnHide
      >
        <button
          ref={trigger}
          type="button"
          aria-label={students.length === 1 ? t('gacha.v3.banner.student_review', { name: students[0].name }) : t('gacha.v3.banner.student_reviews')}
          aria-expanded={open}
          className="grid h-7 w-6 shrink-0 place-items-center text-neutral-500 hover:text-neutral-900 aria-expanded:text-blue-700 dark:text-neutral-400 dark:hover:text-white dark:aria-expanded:text-ba-btn-blue"
        >
          <span aria-hidden="true" className="grid size-3.5 place-items-center rounded-full border border-current text-[10px] font-semibold leading-none">
            ?
          </span>
        </button>
      </Tooltip>
    </div>
  );
}
