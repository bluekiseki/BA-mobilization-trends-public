// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { PYROXENE_KEY } from '~/utils/ownedPyroxene';
import { useIncomeConfig } from './useIncomeConfig';

interface Config {
  currentPyroxene: number;
  monthlyCard: boolean;
  extra: number;
}
let root: Root;
let saves = 0;
let stored: Config;
let hook: ReturnType<typeof useIncomeConfig<Config>>;
function Harness() {
  const [value, setValue] = useState<Config>({ currentPyroxene: 700, monthlyCard: false, extra: 1 });
  stored = value;
  hook = useIncomeConfig(value, (update) => {
    saves++;
    setValue(update);
  });
  return null;
}
const inventory = () => useGlobalStore.getState().materialInventory;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  saves = 0;
  useGlobalStore.setState({ materialInventory: {} });
  root = createRoot(document.createElement('div'));
  act(() => {
    root.render(createElement(Harness));
  });
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  vi.unstubAllGlobals();
});

it('shows the old planner number until the inventory has one', () => {
  expect(hook[0].currentPyroxene).toBe(700);
  act(() => {
    useGlobalStore.getState().updateMaterialInventory(PYROXENE_KEY, 40416);
  });
  expect(hook[0].currentPyroxene).toBe(40416);
});

it('writes pyroxenes to the inventory only, and a cleared field stays 0', () => {
  act(() => {
    hook[1]((previous) => ({ ...previous, currentPyroxene: 1200.9 }));
  });
  expect(inventory()).toEqual({ [PYROXENE_KEY]: 1200 });
  act(() => {
    hook[1]((previous) => ({ ...previous, currentPyroxene: 0 }));
  });
  expect(hook[0].currentPyroxene).toBe(0);
  expect(saves).toBe(0);
});

it('keeps both changes when two updates run before the next render', () => {
  act(() => {
    hook[1]((previous) => ({ ...previous, currentPyroxene: 50 }));
    hook[1]((previous) => ({ ...previous, monthlyCard: true }));
    hook[1]((previous) => ({ ...previous, extra: previous.extra + 1 }));
  });
  expect(hook[0]).toEqual({ currentPyroxene: 50, monthlyCard: true, extra: 2 });
  expect(stored).toEqual({ currentPyroxene: 700, monthlyCard: true, extra: 2 });
});
