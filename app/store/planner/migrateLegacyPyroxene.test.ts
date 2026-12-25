// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PYROXENE_KEY, keepOwnedPyroxene, readLegacyPyroxene, resolveOwnedPyroxene, toPyroxeneAmount } from '~/utils/ownedPyroxene';
import { SESSION_HINT_KEY, useAuthStore } from '../authStore';
import { editHistory } from '../history/history';
import { useSyncStore } from '../syncStore';
import { useGlobalStore } from './useGlobalStore';
import { useSyncWatcher } from './useSyncWatcher';

let root: Root;
function Harness() {
  useSyncWatcher();
  return null;
}
const owned = () => useGlobalStore.getState().materialInventory[PYROXENE_KEY];
const storePrefs = (currentPyroxene: unknown) => localStorage.setItem('gacha_prefs_v1', JSON.stringify({ server: 'JP', incomeConfig: { currentPyroxene, monthlyCard: true } }));
const mount = () =>
  act(async () => {
    root.render(createElement(Harness));
    await Promise.resolve();
  });
/** Server rows for the next pull; pushed changes are recorded and accepted. */
function serve(rows: { key: string; value: unknown }[]) {
  const pushed: { key: string; value: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof init?.body !== 'string') throw new Error('Expected a GraphQL request body');
      const request = JSON.parse(init.body) as { query: string; variables: { changes?: { key: string; value: unknown }[] } };
      if (request.query.includes('profileAllData')) {
        return Promise.resolve(Response.json({ data: { profileAllData: rows.map((row) => ({ ...row, revision: 3, schemaVersion: 1, updatedAt: 1 })) } }));
      }
      const changes = request.variables.changes ?? [];
      pushed.push(...changes);
      return Promise.resolve(Response.json({ data: { syncProfileData: changes.map(({ key }) => ({ key, status: 'APPLIED', revision: 4, updatedAt: 2 })) } }));
    }),
  );
  return pushed;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  useAuthStore.setState({ user: null });
  useSyncStore.getState().clearAccountData();
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  useSyncStore.getState().clearAccountData();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('signed out', () => {
  it('copies the recruit planner amount into the inventory without an undo step and keeps the old preferences', async () => {
    storePrefs(24000);
    const before = localStorage.getItem('gacha_prefs_v1');
    await mount();
    expect(owned()).toBe(24000);
    expect(localStorage.getItem('gacha_prefs_v1')).toBe(before);
    expect(editHistory.entries).toHaveLength(0);
  });

  it('never replaces an inventory amount, including 0', async () => {
    storePrefs(24000);
    useGlobalStore.getState().updateMaterialInventory(PYROXENE_KEY, 500);
    await mount();
    expect(owned()).toBe(500);
    useGlobalStore.getState().updateMaterialInventory(PYROXENE_KEY, 0);
    act(() => {
      root.unmount();
    });
    root = createRoot(document.createElement('div'));
    await mount();
    expect(owned()).toBe(0);
  });

  it('waits while a known session is still being restored', async () => {
    storePrefs(24000);
    localStorage.setItem(SESSION_HINT_KEY, '1');
    await mount();
    expect(owned()).toBeUndefined();
  });
});

describe('signed in', () => {
  it('copies the amount after the profile was downloaded and saves only the inventory', async () => {
    const pushed = serve([
      { key: 'gacha_prefs', value: { incomeConfig: { currentPyroxene: 31000 } } },
      { key: 'growthPlans', value: { growthPlans: [], ownedGifts: {}, materialInventory: { Currency_1: 7 } } },
    ]);
    await mount();
    useSyncStore.setState({ currentProfileId: 'profile-1' });
    await act(async () => {
      await useSyncStore.getState().pullAll();
    });
    expect(useGlobalStore.getState().materialInventory).toEqual({ Currency_1: 7, [PYROXENE_KEY]: 31000 });
    await useSyncStore.getState().flush();
    expect(pushed.map(({ key }) => key)).toEqual(['growthPlans']);
    expect(pushed[0].value).toMatchObject({ materialInventory: { Currency_1: 7, [PYROXENE_KEY]: 31000 } });
  });

  it('does not adopt preferences left on this device by another profile', async () => {
    storePrefs(99999);
    serve([{ key: 'growthPlans', value: { growthPlans: [], ownedGifts: {}, materialInventory: {} } }]);
    await mount();
    act(() => {
      useGlobalStore.setState({ materialInventory: {} });
      useSyncStore.setState({ currentProfileId: 'profile-2' });
    });
    await act(async () => {
      await useSyncStore.getState().pullAll();
    });
    expect(owned()).toBeUndefined();
  });
});

describe('amounts', () => {
  it('reads only usable old numbers', () => {
    expect(readLegacyPyroxene(null)).toBe(0);
    expect(readLegacyPyroxene('{broken')).toBe(0);
    expect(readLegacyPyroxene('{"server":"JP"}')).toBe(0);
    expect(readLegacyPyroxene('{"incomeConfig":{"currentPyroxene":"12"}}')).toBe(0);
    expect(readLegacyPyroxene('{"incomeConfig":{"currentPyroxene":1200.7}}')).toBe(1200);
    expect(toPyroxeneAmount(-3)).toBe(0);
    expect(toPyroxeneAmount(Number.NaN)).toBe(0);
  });

  it('prefers the inventory over the old number', () => {
    expect(resolveOwnedPyroxene({}, 900)).toBe(900);
    expect(resolveOwnedPyroxene({ [PYROXENE_KEY]: 0 }, 900)).toBe(0);
  });

  it('keeps the current amount when an imported inventory has none', () => {
    expect(keepOwnedPyroxene({ Item_1: 2 }, { [PYROXENE_KEY]: 5000, Item_9: 1 })).toEqual({ Item_1: 2, [PYROXENE_KEY]: 5000 });
    expect(keepOwnedPyroxene({ [PYROXENE_KEY]: 0 }, { [PYROXENE_KEY]: 5000 })).toEqual({ [PYROXENE_KEY]: 0 });
    expect(keepOwnedPyroxene({ Item_1: 2 }, {})).toEqual({ Item_1: 2 });
  });
});
