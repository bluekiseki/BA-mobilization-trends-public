import { useMemo } from 'react';
import { relationGraph } from '../logic/relationGraph';
import { seriesLabel } from '../logic/storyIndex';
import type { StoryIndex, StoryLang } from '../logic/types';
import { storyCopy } from '../logic/uiText';
import { CategoryPill, Section, seriesPath, SeriesTitle, StoryLink } from './StorySections';

interface RelationGraphProps {
  index: StoryIndex;
  seriesId: string;
  lang: StoryLang;
  langQuery: string;
  onSelect?: (id: string) => void;
}

const cardClass = 'flex w-full items-start rounded border border-neutral-200 px-3 py-2 text-left transition-colors hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500';

// The series read right before and right after this one, as two small groups of cards (the page itself is the current one, so it is
// not repeated). A series with no links at all has no flow section.
export function RelationGraphSection({ index, seriesId, lang, langQuery, onSelect }: RelationGraphProps) {
  const graph = useMemo(() => relationGraph(index, seriesId, 1), [index, seriesId]);
  const t = storyCopy(lang);
  const before = graph.nodes.filter((node) => node.depth < 0);
  const after = graph.nodes.filter((node) => node.depth > 0);
  if (before.length === 0 && after.length === 0) return null;

  const group = (title: string, nodes: typeof before, className = '') => (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <h3 className="text-xs text-neutral-500 dark:text-neutral-400">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {nodes.map((node) => {
          const series = index.series[node.id];
          const content = <SeriesTitle label={seriesLabel(node.id, series, lang)} main={series.c === 'Main'} pill={<CategoryPill category={series.c} lang={lang} />} />;
          return (
            <li key={node.id}>
              {onSelect ? (
                <button type="button" onClick={() => onSelect(node.id)} className={cardClass}>
                  {content}
                </button>
              ) : (
                <StoryLink to={seriesPath(index, node.id, langQuery)} className={`group ${cardClass}`}>
                  {content}
                </StoryLink>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <Section title={t.flow}>
      <div className="grid gap-4 sm:grid-cols-2">
        {before.length > 0 && group(`← ${t.before}`, before)}
        {after.length > 0 && group(`${t.after} →`, after, 'sm:col-start-2')}
      </div>
    </Section>
  );
}
