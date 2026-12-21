import { IconSelect } from '~/features/event-planner/components/IconSelect';
import type { ContentItem } from '~/types/plannerData';

/** The schedule content (raid, grand assault, ...) a goal is tied to, picked from the shared dropdown. An empty value means none yet. */
export function ContentSelect({
  value,
  onChange,
  contentItems,
  emptyLabel,
  className = '',
}: {
  value: string;
  onChange: (id: string) => void;
  contentItems: ContentItem[];
  emptyLabel: string;
  className?: string;
}) {
  return (
    <IconSelect
      className={className}
      value={value}
      onChange={onChange}
      groups={[
        {
          options: [{ value: '', label: emptyLabel }, ...contentItems.map((item) => ({ value: item.id, label: `${item.prefix}${item.season} ${item.bossTitle} (${item.date})` }))],
        },
      ]}
    />
  );
}
