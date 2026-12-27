import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import ContentGroupedStudentView from './ContentGroupedStudentView';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('~/hooks/useDisplayTime', () => ({ useScheduleDay: () => (date: string) => date }));
vi.mock('./useContentGoalGroups', () => ({
  useContentGoalGroups: () => ({
    groups: [{ key: 'raid-1_end', date: '2026-12-31', label: 'Raid 1', timing: 'end', contentId: 'raid-1', entries: [] }],
    contentMap: { 'raid-1': { date: '2026-12-01' } },
  }),
}));

it.each([
  { descending: false, expected: ['grouped', 'standalone', 'undated'] },
  { descending: true, expected: ['standalone', 'grouped', 'undated'] },
])('sorts grouped and standalone raid plans together by start date (descending: $descending)', ({ descending, expected }) => {
  const plan = (id: string) => createElement('span', { 'data-plan': id });
  const html = renderToStaticMarkup(
    createElement(ContentGroupedStudentView, {
      contentItems: [],
      growthPlans: [],
      allStudents: {},
      planContentIds: ['raid-1'],
      renderPlans: () => plan('grouped'),
      raidPlanOrder: {
        descending,
        standalonePlans: [
          { id: 'undated', date: undefined, content: plan('undated') },
          { id: 'standalone', date: '2026-12-15', content: plan('standalone') },
        ],
      },
    }),
  );

  expect([...html.matchAll(/data-plan="([^"]+)"/g)].map((match) => match[1])).toEqual(expected);
});
