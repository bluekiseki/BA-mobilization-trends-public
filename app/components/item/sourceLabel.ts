import type { useTranslation } from 'react-i18next';
import type { SourceLabelKey } from '~/utils/eventPlanner/resourceApCost';

/** Text of a resource efficiency source label; `t` must cover the planner and game namespaces. */
export function renderSourceLabel(label: SourceLabelKey, t: ReturnType<typeof useTranslation>['t'], resourceName: (key: string) => string): string {
  return label.parts
    .map((part) => {
      if (part.type === 'resource') return resourceName(part.value);
      if (part.type === 'key') return t(part.value, label.params ?? {});
      return part.value.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(label.params?.[key] ?? ''));
    })
    .join('');
}
