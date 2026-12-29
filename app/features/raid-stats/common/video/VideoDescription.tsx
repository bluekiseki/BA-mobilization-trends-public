import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MdTranslate } from 'react-icons/md';
import { FiCheck, FiCopy } from 'react-icons/fi';
import { segmentTitle, type TitleDictionary } from './titleTranslation';
import { segmentDescription } from './descriptionTranslation';
import { linkDescription } from './descriptionLinks';
import { DescriptionUrl } from './DescriptionUrl';
import { VideoDialog } from '~/components/raidPlan/VideoDialog';

interface VideoDescriptionOptions {
  description?: string | null;
  tactic?: string | null;
  title: string;
  url: string;
  dict: TitleDictionary | null;
}

/** Text with dictionary matches shown as ruby: the translation with the original above it. */
function renderSegments(segments: ReturnType<typeof segmentDescription>, keyPrefix: string | number) {
  return segments.map((segment, index) =>
    typeof segment === 'string' ? (
      segment
    ) : (
      <ruby key={`${keyPrefix}-${index}`}>
        {segment.dst}
        <rt className="text-[9px] text-neutral-500 dark:text-neutral-400">{segment.src}</rt>
      </ruby>
    ),
  );
}

/**
 * State and dialog of a video's description and timeline. The card renders its trigger buttons wherever the layout
 * needs them (they share this one dialog), so a card never mounts the dialog twice.
 */
export function useVideoDescription({ description, tactic, title, url, dict }: VideoDescriptionOptions): { has: boolean; hasTactic: boolean; open: () => void; dialog: ReactNode } {
  const { t } = useTranslation('dashboard');
  const { t: t_ui } = useTranslation('ui');
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const text = description?.trim();
  const timeline = tactic?.trim();
  const parts = useMemo(
    () => (open ? linkDescription(text ?? '', url).map((part) => (part.type === 'text' ? { ...part, segments: dict ? segmentDescription(part.text, dict) : [part.text] } : part)) : []),
    [open, text, dict, url],
  );
  // Times in a timeline are battle clock readings, not positions in the video, so they are not linked
  const timelineSegments = useMemo(() => (open && timeline ? (dict ? segmentDescription(timeline, dict) : [timeline]) : []), [open, timeline, dict]);
  const titleSegments = useMemo(() => (dict ? segmentTitle(title, dict) : [title]), [title, dict]);
  const hasTranslation =
    [...titleSegments, ...timelineSegments].some((segment) => typeof segment !== 'string') ||
    parts.some((part) => part.type === 'text' && part.segments.some((segment) => typeof segment !== 'string'));

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  // The untranslated text, so that it can be pasted into another translator
  const copyOriginal = () => {
    const original = [title, timeline && `TL\n${timeline}`, text].filter(Boolean).join('\n\n');
    void navigator.clipboard.writeText(original).then(() => setCopied(true), console.error);
  };

  const dialog =
    text || timeline ? (
      <VideoDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('videos_description')}
        headerExtra={
          <>
            <button
              type="button"
              onClick={copyOriginal}
              className="flex min-h-9 shrink-0 items-center gap-1 rounded-sm px-1 text-xs font-normal text-neutral-600 hover:text-neutral-950 focus-visible:outline-2 dark:text-neutral-300 dark:hover:text-white"
            >
              {copied ? <FiCheck size={14} aria-hidden="true" /> : <FiCopy size={14} aria-hidden="true" />}
              {copied ? t_ui('copied') : t_ui('copy')}
            </button>
            {hasTranslation && (
              <button
                type="button"
                onClick={() => setShowOriginal((current) => !current)}
                className="flex min-h-9 shrink-0 items-center gap-1 rounded-sm px-1 text-xs font-normal text-neutral-600 hover:text-neutral-950 focus-visible:outline-2 dark:text-neutral-300 dark:hover:text-white"
              >
                <MdTranslate size={14} aria-hidden="true" />
                {showOriginal ? t('videos_view_translation') : t('videos_view_original')}
              </button>
            )}
          </>
        }
      >
        <p className={`wrap-anywhere text-base font-bold ${hasTranslation && !showOriginal ? 'leading-8' : ''}`}>
          {showOriginal
            ? title
            : titleSegments.map((segment, index) =>
                typeof segment === 'string' ? (
                  segment
                ) : (
                  <ruby key={index}>
                    {segment.dst}
                    <rt className="text-[9px] font-normal text-neutral-500 dark:text-neutral-400">{segment.src}</rt>
                  </ruby>
                ),
              )}
        </p>
        <div className="-mx-4 mt-1 mb-4 border-b border-neutral-200 px-4 pb-3 text-xs dark:border-neutral-700">
          <DescriptionUrl url={url} />
        </div>
        {hasTranslation && !showOriginal && <p className="mb-3 text-xs text-neutral-500 dark:text-neutral-400">{t('videos_description_translation_note')}</p>}
        {timeline && (
          <section className={text ? 'mb-4 border-b border-neutral-200 pb-4 dark:border-neutral-700' : ''}>
            <h3 className="mb-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">TL</h3>
            <p className={`whitespace-pre-wrap wrap-anywhere text-neutral-700 dark:text-neutral-300 ${hasTranslation && !showOriginal ? 'leading-8' : 'leading-relaxed'}`}>
              {showOriginal ? timeline : renderSegments(timelineSegments, 'tl')}
            </p>
          </section>
        )}
        <p className={`whitespace-pre-wrap wrap-anywhere text-neutral-700 dark:text-neutral-300 ${hasTranslation && !showOriginal ? 'leading-8' : 'leading-relaxed'}`}>
          {parts.map((part, index) => {
            if (part.type === 'text') {
              return showOriginal ? part.text : renderSegments(part.segments, index);
            }
            return part.kind === 'url' ? (
              <DescriptionUrl key={index} url={part.href} />
            ) : (
              <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className="font-mono text-blue-600 hover:underline dark:text-blue-400">
                {part.text}
              </a>
            );
          })}
        </p>
      </VideoDialog>
    ) : null;

  return {
    has: Boolean(text || timeline),
    hasTactic: Boolean(timeline),
    open: () => {
      setShowOriginal(false);
      setOpen(true);
    },
    dialog,
  };
}

/** Short text trigger for the description dialog. `inline` sits in running text (title) with a padded hit area that does not change the line height. */
export function DescriptionButton({ onClick, inline = false, hasTactic = false }: { onClick: () => void; inline?: boolean; hasTactic?: boolean }) {
  const { t } = useTranslation('dashboard');
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className={`${inline ? '-my-1.5 inline-block px-1 py-1.5 align-baseline' : 'min-h-6 px-1'} shrink-0 rounded-sm font-pretendard text-[11px] font-normal text-neutral-500 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-neutral-400 dark:hover:text-white dark:focus-visible:outline-blue-400`}
      title={t('videos_description')}
    >
      {hasTactic && 'TL · '}
      {t('videos_description_short')}
    </button>
  );
}
