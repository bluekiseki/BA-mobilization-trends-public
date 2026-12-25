import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_DUNGEON_SETTINGS } from '~/utils/dungeonTickets';
import { chooseAutoIncomeMode, getAutoIncomeSettings, readAutoIncomeSettings, setAutoIncomeIncluded, updateAutoIncomeAp, updateAutoIncomeDungeons } from './autoEventIncomeSettings';
import { DEFAULT_AUTO_INCOME_AP } from './useAutoEventIncomeStore';
import { useResourcePlanStore } from './useResourcePlanStore';

beforeEach(() => useResourcePlanStore.getState().resetAll());

describe('readAutoIncomeSettings', () => {
  it('reads every default when nothing is saved', () => {
    const view = readAutoIncomeSettings({});
    expect(view.dungeons).toEqual(DEFAULT_DUNGEON_SETTINGS);
    expect(view.ap).toEqual(DEFAULT_AUTO_INCOME_AP);
    expect(view).toMatchObject({ mode: 'off', highAreaFirst: true, defaultLeftover: 'auto', included: {} });
  });

  it('lays saved fields over the defaults and works the scrimmage AP out from the dungeon settings', () => {
    const view = readAutoIncomeSettings({ monthlyPass: true, tempAutoEventIncomeV1: { scrimmage: 'even', ap: { gemRefills: 5 }, includedOn: [3], includedOff: [4] } });
    expect(view.ap.gemRefills).toBe(5);
    expect(view.ap.cafeRank).toBe(DEFAULT_AUTO_INCOME_AP.cafeRank);
    expect(view.ap.exchangeRuns).toBeGreaterThan(0);
    expect(view.included).toEqual({ 3: true, 4: false });
  });
});

describe('settings actions', () => {
  it('stores the passes and difficulty flat and the modes in the saved block', () => {
    updateAutoIncomeDungeons({ halfPass: true, scrimmageDifficulty: 2, bounty: 'shortage' });
    const plan = useResourcePlanStore.getState();
    expect(plan.halfPass).toBe(true);
    expect(plan.scrimmageDifficulty).toBe(2);
    expect(plan.tempAutoEventIncomeV1?.bounty).toBe('shortage');
    expect(getAutoIncomeSettings().dungeons).toMatchObject({ halfPass: true, scrimmageDifficulty: 2, bounty: 'shortage' });
  });

  it('keeps each server apart', () => {
    const plan = useResourcePlanStore.getState();
    plan.setServer('jp');
    updateAutoIncomeAp({ gemRefills: 9 });
    useResourcePlanStore.getState().setServer('kr');
    expect(getAutoIncomeSettings().ap.gemRefills).toBe(DEFAULT_AUTO_INCOME_AP.gemRefills);
    useResourcePlanStore.getState().setServer('jp');
    expect(getAutoIncomeSettings().ap.gemRefills).toBe(9);
  });

  it('puts an event in exactly one of the chosen and left-out lists', () => {
    setAutoIncomeIncluded([1, 2], true);
    setAutoIncomeIncluded([2], false);
    expect(useResourcePlanStore.getState().tempAutoEventIncomeV1).toMatchObject({ includedOn: [1], includedOff: [2] });
    setAutoIncomeIncluded([2], true);
    expect(getAutoIncomeSettings().included).toEqual({ 1: true, 2: true });
  });

  it('drops earlier exclusions when the user chooses a mode', () => {
    setAutoIncomeIncluded([1], true);
    setAutoIncomeIncluded([2, 3], false);
    chooseAutoIncomeMode('all');
    expect(getAutoIncomeSettings()).toMatchObject({ mode: 'all', included: { 1: true } });
    expect(getAutoIncomeSettings().included).toEqual({ 1: true });
  });
});
