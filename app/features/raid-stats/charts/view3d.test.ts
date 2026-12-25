// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider, type ShouldRevalidateFunctionArgs } from 'react-router';
import { isView3dPath, shouldRevalidateExceptView3d, useView3d } from './view3d';

const args = (from: string, to: string) => ({ currentUrl: new URL(from, 'http://x.test'), nextUrl: new URL(to, 'http://x.test'), defaultShouldRevalidate: true }) as ShouldRevalidateFunctionArgs;

describe('isView3dPath', () => {
  it('matches only the last segment', () => {
    expect(isView3dPath('/ko/charts/jp/ranking/3d')).toBe(true);
    expect(isView3dPath('/students/10000/3d/')).toBe(true);
    expect(isView3dPath('/ko/charts/jp/ranking')).toBe(false);
  });
});

describe('shouldRevalidateExceptView3d', () => {
  it('skips the loader when only the 3D view opens or closes', () => {
    expect(shouldRevalidateExceptView3d(args('/ko/charts/jp/ranking', '/ko/charts/jp/ranking/3d'))).toBe(false);
    expect(shouldRevalidateExceptView3d(args('/students/10000/3d?tab=stats', '/students/10000?tab=stats'))).toBe(false);
  });
  it('keeps the default for any other move', () => {
    expect(shouldRevalidateExceptView3d(args('/ko/charts/jp/ranking', '/ko/charts/kr/ranking'))).toBe(true);
    expect(shouldRevalidateExceptView3d(args('/students/10000/3d?tab=stats', '/students/10001?tab=stats'))).toBe(true);
    expect(shouldRevalidateExceptView3d(args('/students/10000?tab=stats', '/students/10000?tab=growth'))).toBe(true);
    expect(shouldRevalidateExceptView3d(args('/ko/charts/jp/ranking', '/ko/charts/jp/ranking'))).toBe(true);
  });
});

it('opens only one history entry even if the 3D button is activated again', () => {
  function Chart() {
    const { open, close } = useView3d();
    return createElement('div', null, createElement('button', { onClick: open }, 'Open'), createElement('button', { onClick: close }, 'Close'));
  }

  const basePath = '/charts/jp/heatmap';
  const router = createMemoryRouter([{ path: '/charts/:server/heatmap/3d?', Component: Chart }], { initialEntries: [`${basePath}?view=stats`] });
  const container = document.createElement('div');
  const root = createRoot(container);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    act(() => root.render(createElement(RouterProvider, { router })));
    const [open, close] = container.querySelectorAll('button');
    act(() => open.click());
    act(() => open.click());
    expect(router.state.location.pathname).toBe(`${basePath}/3d`);
    expect(router.state.location.search).toBe('?view=stats');
    act(() => close.click());
    expect(router.state.location.pathname).toBe(basePath);
  } finally {
    act(() => root.unmount());
    router.dispose();
    vi.unstubAllGlobals();
  }
});
