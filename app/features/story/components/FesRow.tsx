import type { FesEvent } from '../logic/fes';
import type { StoryLang } from '../logic/types';
import { anniversaryLabel } from '../logic/uiText';
import { CategoryPill, ReleaseLine, storyRowGridClass } from './StorySections';
import { SheetIcon } from '~/components/common/SheetIcon';
import { useStudentNames } from './useStoryIndex';

// A Fes recruitment on the timeline, laid out like the stories around it: a pill, the students it introduces, the date on each server.
export function FesRow({ event, lang }: { event: FesEvent; lang: StoryLang }) {
  const names = useStudentNames(lang);
  return (
    <li className={`${storyRowGridClass} px-1 py-3`}>
      <ul className="flex flex-wrap content-start items-start gap-1">
        {event.students.map((student) => (
          <li key={student.id}>
            <span className="block size-8 rounded-full bg-neutral-100 sm:size-10 dark:bg-neutral-800" title={names[student.id] ?? student.name}>
              <SheetIcon sheet="student" id={student.id} alt="" className="size-8 rounded-full sm:size-10" />
            </span>
          </li>
        ))}
      </ul>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex items-start gap-2">
          <CategoryPill category="Fes" lang={lang} />
          {event.anniversary !== null && (
            <span className="inline-flex shrink-0 self-start rounded bg-ba-btn-yellow px-2 py-1 text-xs font-bold leading-none text-neutral-900">{anniversaryLabel(event.anniversary, lang)}</span>
          )}
          <span className="text-sm font-semibold leading-relaxed">{event.students.map((student) => names[student.id] ?? student.name).join(', ')}</span>
        </span>
        <ReleaseLine releases={event.releases} lang={lang} />
      </span>
    </li>
  );
}
