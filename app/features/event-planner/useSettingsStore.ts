// app/store/planner/useSettingsStore.ts
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeLocalStorage } from '~/store/history/localPersistence';
import type { CardShopRates, CardShopStrategy, SimulationResult as CardSimulationResult } from '~/types/minigame/cardShop';
import type { TreasureCertainOpenMode, TreasureRoundStats } from '~/features/event-planner/sim/simDefs';
import type { FarmingTab } from '~/features/event-planner/components/FarmingPlannerTypes';
import type { DiceRaceTab } from '~/types/minigame/diceRace';
import type { AvgPtDisplayMode, DreamMakerResult, DreamMakerSimResult, DreamMakerTab } from '~/features/event-planner/minigames/dreamMaker/type';
import type { CardMatchResult, CardMatchTab, CardMatchViewMode } from '~/types/minigame/cardMatch';
import type { FortuneGachaAvgRates } from '~/types/minigame/fortuneGacha';
import type { ClueSearchTab } from '~/types/minigame/clueSearch';
import type { FieldEventTab } from '~/types/minigame/fieldEvent';

interface EventSettings {
  // FarmingPlanner.tsx
  showOneTimeRewards: boolean;
  farmingActiveTab: FarmingTab;
  minimizeRepeatableInfo: boolean;

  // ShopPlanner.tsx
  shopDisplayUnit: 'currency' | 'ap';
  shopActiveTab: string | null;

  // CardShopPlanner.tsx
  cardSimResult: CardSimulationResult | null;
  // Per-round averages of the last card shop run, and the strategy they were run with; the event totals read them too
  cardShopRates: CardShopRates | null;
  cardShopRatesStrategy: CardShopStrategy | null;

  // TreasurePlanner.tsx: cells-per-round figures per simulation settings key, so changing a setting never shows
  // figures computed under another one. Kept on this device only (they can be recomputed, and the plan store syncs).
  treasureSimResults: Record<string, Record<number, TreasureRoundStats>>;
  // How the simulation spends guaranteed-open charges; saving charges needs the fewest cells, so 'bank' is the default.
  treasureCertainOpenMode: TreasureCertainOpenMode;

  // DiceRacePlanner.tsx
  diceRaceActiveTab: DiceRaceTab;
  diceRaceSimResult: {
    avgCost: Record<string, number>;
    avgRewards: Record<string, number>;
    avgRolls: number;
    // Standard deviation of the rolls one run takes
    stdRolls?: number;
    // Snapshot of the inputs the result was computed for, to flag results that no longer match the form
    inputKey?: string;
  } | null;

  // DreamMakerPlanner
  dreamMakerActiveTab: DreamMakerTab;
  dreamMakerSimResult: DreamMakerSimResult | null;
  dreamMakerResult: DreamMakerResult | null;
  dreamMakerInteractiveResult: DreamMakerSimResult | null; // Direct Play Results
  dreamMakerAvgPtDisplayMode: AvgPtDisplayMode;
  dreamMakerShowInteractiveSim: boolean;

  cardMatchActiveTab: CardMatchTab;
  cardMatchViewMode: CardMatchViewMode;
  cardMatchDisplayResult: CardMatchResult | null;

  // FortuneGachaPlanner: per-pull rates of the last run. Kept here, not in the synced plan, like the other minigame results.
  fortuneGachaAvgRates: FortuneGachaAvgRates | null;
  // Simulation settings key the rates were computed for; rates for other settings count as missing.
  fortuneGachaRatesKey: string | null;

  // ClueSearchPlanner.tsx
  clueSearchActiveTab: ClueSearchTab;

  // FieldEventPlanner.tsx
  fieldEventActiveTab: FieldEventTab;
}

// Store Status Type
interface SettingsState {
  // Map with eventId as key and event setting as value
  settings: Record<string, EventSettings>;

  // Defaults for State Initialization
  // Used during initialization by the component.
  getDefaultSettings: () => EventSettings;

  // Action
  // Functions that get or update the status of the eventId
  getSettings: (eventId: number) => EventSettings;

  // Status update (partial update)
  updateSettings: (eventId: number, partialState: Partial<EventSettings>) => void;

  setFarmingActiveTab: (eventId: number, tab: FarmingTab) => void;
  setShowOneTimeRewards: (eventId: number, show: boolean) => void;
  setMinimizeRepeatableInfo: (eventId: number, show: boolean) => void;

  // Regarding ShopPlanner
  setShopActiveTab: (eventId: number, tab: string | null) => void;
  setShopDisplayUnit: (eventId: number, displayUnit: 'currency' | 'ap') => void;

  // Regarding CardShopPlanner
  setCardSimResult: (eventId: number, result: CardSimulationResult | null) => void;

  setCardShopRates: (eventId: number, rates: CardShopRates | null, strategy: CardShopStrategy | null) => void;

  // Regarding TreasurePlanner
  setTreasureSimResults: (eventId: number, settingsKey: string, stats: Record<number, TreasureRoundStats>) => void;
  setTreasureCertainOpenMode: (eventId: number, mode: TreasureCertainOpenMode) => void;

  // Regarding DiceRacePlanner
  setDiceRaceActiveTab: (eventId: number, tab: DiceRaceTab) => void;
  setDiceRaceSimResult: (eventId: number, result: EventSettings['diceRaceSimResult']) => void;

  setDreamMakerActiveTab: (eventId: number, tab: DreamMakerTab) => void;
  setDreamMakerSimResult: (eventId: number, result: DreamMakerSimResult | null) => void;
  setDreamMakerResult: (eventId: number, result: DreamMakerResult | null) => void;
  setDreamMakerAvgPtDisplayMode: (eventId: number, mode: AvgPtDisplayMode) => void;
  setDreamMakerShowInteractiveSim: (eventId: number, show: boolean) => void;

  setCardMatchActiveTab: (eventId: number, tab: CardMatchTab) => void;
  setCardMatchViewMode: (eventId: number, mode: CardMatchViewMode) => void;
  setCardMatchDisplayResult: (eventId: number, result: CardMatchResult | null) => void;
  setFortuneGachaAvgRates: (eventId: number, rates: FortuneGachaAvgRates | null, settingsKey: string | null) => void;

  setClueSearchActiveTab: (eventId: number, tab: ClueSearchTab) => void;

  setFieldEventActiveTab: (eventId: number, tab: FieldEventTab) => void;
}

const initialSettings: EventSettings = {
  shopDisplayUnit: 'currency',
  showOneTimeRewards: true,
  minimizeRepeatableInfo: true,
  farmingActiveTab: 'repeatable',
  shopActiveTab: null,
  cardSimResult: null,
  cardShopRates: null,
  cardShopRatesStrategy: null,
  treasureSimResults: {},
  treasureCertainOpenMode: 'bank',
  diceRaceActiveTab: 'overview',
  diceRaceSimResult: null,
  // diceRaceFinalRolls: 0,
  dreamMakerActiveTab: 'overview',
  dreamMakerSimResult: null,
  dreamMakerResult: null,
  dreamMakerInteractiveResult: null,
  dreamMakerAvgPtDisplayMode: 'per_day',
  dreamMakerShowInteractiveSim: false,
  cardMatchActiveTab: 'simulation',
  cardMatchViewMode: 'total',
  cardMatchDisplayResult: null,
  fortuneGachaAvgRates: null,
  fortuneGachaRatesKey: null,
  clueSearchActiveTab: 'info',
  fieldEventActiveTab: 'quest',
};

// Simulation figures the event totals are computed from (and the settings that pick them), kept on this device so the
// totals survive a reload without running the simulations again. Results are keyed by their simulation inputs, so they
// hold for any profile. Tab and view choices stay in memory, and so does the card match result: its tab shows totals
// for the start round and clears it ran with and reruns only when it has none, so a stored one would show stale totals.
const PERSISTED_KEYS = [
  'cardSimResult',
  'cardShopRates',
  'cardShopRatesStrategy',
  'treasureSimResults',
  'treasureCertainOpenMode',
  'diceRaceSimResult',
  'fortuneGachaAvgRates',
  'fortuneGachaRatesKey',
] as const satisfies readonly (keyof EventSettings)[];
type PersistedSettings = Pick<EventSettings, (typeof PERSISTED_KEYS)[number]>;

const pickPersisted = (settings: EventSettings): PersistedSettings => Object.fromEntries(PERSISTED_KEYS.map((key) => [key, settings[key]])) as PersistedSettings;

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      settings: {},

      getDefaultSettings: () => initialSettings,

      getSettings: (eventId) => {
        // Returns default values if no settings are saved in the eventId
        return get().settings[eventId] || initialSettings;
      },

      updateSettings: (eventId, partialState) => {
        set((state) => ({
          settings: {
            ...state.settings,
            [eventId]: {
              // Merge Existing State + Default + Merge New Partial State
              ...initialSettings,
              ...state.settings[eventId],
              ...partialState,
            },
          },
        }));
      },

      // related FarmingPlanner
      setFarmingActiveTab: (eventId, tab) => {
        get().updateSettings(eventId, { farmingActiveTab: tab });
      },

      setShowOneTimeRewards: (eventId, show) => {
        get().updateSettings(eventId, { showOneTimeRewards: show });
      },
      setMinimizeRepeatableInfo: (eventId, show) => {
        get().updateSettings(eventId, { minimizeRepeatableInfo: show });
      },

      // related ShopPlanner
      setShopActiveTab: (eventId, tab) => {
        get().updateSettings(eventId, { shopActiveTab: tab });
      },

      setShopDisplayUnit: (eventId, displayUnit) => {
        get().updateSettings(eventId, { shopDisplayUnit: displayUnit });
      },

      // related CardShopPlanner
      setCardSimResult: (eventId, result) => {
        get().updateSettings(eventId, { cardSimResult: result });
      },

      setCardShopRates: (eventId, rates, strategy) => get().updateSettings(eventId, { cardShopRates: rates, cardShopRatesStrategy: strategy }),

      // related TreasurePlanner
      setTreasureSimResults: (eventId, settingsKey, stats) => get().updateSettings(eventId, { treasureSimResults: { ...get().getSettings(eventId).treasureSimResults, [settingsKey]: stats } }),
      setTreasureCertainOpenMode: (eventId, mode) => get().updateSettings(eventId, { treasureCertainOpenMode: mode }),

      // related DiceRacePlanner
      setDiceRaceActiveTab: (eventId, tab) => {
        get().updateSettings(eventId, { diceRaceActiveTab: tab });
      },
      setDiceRaceSimResult: (eventId, result) => {
        get().updateSettings(eventId, { diceRaceSimResult: result });
      },

      setDreamMakerActiveTab: (eventId, tab) => get().updateSettings(eventId, { dreamMakerActiveTab: tab }),
      setDreamMakerSimResult: (eventId, result) => get().updateSettings(eventId, { dreamMakerSimResult: result }),
      setDreamMakerResult: (eventId, result) => get().updateSettings(eventId, { dreamMakerResult: result }),
      setDreamMakerAvgPtDisplayMode: (eventId, mode) => get().updateSettings(eventId, { dreamMakerAvgPtDisplayMode: mode }),
      setDreamMakerShowInteractiveSim: (eventId, show) => get().updateSettings(eventId, { dreamMakerShowInteractiveSim: show }),

      setCardMatchActiveTab: (eventId, tab) => get().updateSettings(eventId, { cardMatchActiveTab: tab }),
      setCardMatchViewMode: (eventId, mode) => get().updateSettings(eventId, { cardMatchViewMode: mode }),
      setCardMatchDisplayResult: (eventId, result) => get().updateSettings(eventId, { cardMatchDisplayResult: result }),
      setFortuneGachaAvgRates: (eventId, rates, settingsKey) => get().updateSettings(eventId, { fortuneGachaAvgRates: rates, fortuneGachaRatesKey: settingsKey }),

      setClueSearchActiveTab: (eventId, tab) => get().updateSettings(eventId, { clueSearchActiveTab: tab }),

      setFieldEventActiveTab: (eventId, tab) => get().updateSettings(eventId, { fieldEventActiveTab: tab }),
    }),
    {
      name: 'event-sim-results-v1',
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({ settings: Object.fromEntries(Object.entries(state.settings).map(([eventId, settings]) => [eventId, pickPersisted(settings)])) }),
      // Stored events hold only the persisted fields; the rest start from the defaults.
      merge: (persisted, current) => {
        const stored = (persisted as { settings?: Record<string, Partial<EventSettings>> } | undefined)?.settings ?? {};
        return { ...current, settings: Object.fromEntries(Object.entries(stored).map(([eventId, settings]) => [eventId, { ...initialSettings, ...settings }])) };
      },
    },
  ),
);

export const useEventSettings = (eventId: number) => {
  // Get the entire store (not to follow Zustand's selector pattern)
  const store = useSettingsStore();

  // 1. Status: Gets the current setting status of the eventId (reflects the latest status on each rendering)
  const settings: EventSettings = useSettingsStore((state) => state.getSettings(eventId));

  // 2. Action: Create an easy-to-use action object in a component with eventId injected.
  //     can use use Callback or useMemo to prevent the regeneration of action objects.
  const actions = {
    // FarmingPlanner
    setFarmingActiveTab: (tab: FarmingTab) => {
      store.setFarmingActiveTab(eventId, tab);
    },
    setShowOneTimeRewards: (show: boolean) => {
      store.setShowOneTimeRewards(eventId, show);
    },
    setMinimizeRepeatableInfo: (show: boolean) => {
      store.setMinimizeRepeatableInfo(eventId, show);
    },

    // ShopPlanner
    setShopActiveTab: (tab: string | null) => {
      store.setShopActiveTab(eventId, tab);
    },

    setShopDisplayUnit: (displayUnit: 'currency' | 'ap') => {
      store.setShopDisplayUnit(eventId, displayUnit);
    },

    // CardShopPlanner
    setCardSimResult: (result: CardSimulationResult | null) => {
      store.setCardSimResult(eventId, result);
    },

    setCardShopRates: (rates: CardShopRates | null, strategy: CardShopStrategy | null) => store.setCardShopRates(eventId, rates, strategy),

    // TreasurePlanner
    setTreasureSimResults: (settingsKey: string, stats: Record<number, TreasureRoundStats>) => store.setTreasureSimResults(eventId, settingsKey, stats),
    setTreasureCertainOpenMode: (mode: TreasureCertainOpenMode) => store.setTreasureCertainOpenMode(eventId, mode),

    // DiceRacePlanner
    setDiceRaceActiveTab: (tab: DiceRaceTab) => {
      store.setDiceRaceActiveTab(eventId, tab);
    },
    setDiceRaceSimResult: (result: EventSettings['diceRaceSimResult']) => {
      store.setDiceRaceSimResult(eventId, result);
    },

    setDreamMakerActiveTab: (tab: DreamMakerTab) => store.setDreamMakerActiveTab(eventId, tab),
    setDreamMakerSimResult: (result: DreamMakerSimResult | null) => store.setDreamMakerSimResult(eventId, result),
    setDreamMakerResult: (result: DreamMakerResult | null) => store.setDreamMakerResult(eventId, result),
    setDreamMakerAvgPtDisplayMode: (mode: AvgPtDisplayMode) => store.setDreamMakerAvgPtDisplayMode(eventId, mode),
    setDreamMakerShowInteractiveSim: (show: boolean) => store.setDreamMakerShowInteractiveSim(eventId, show),

    setCardMatchActiveTab: (tab: CardMatchTab) => store.setCardMatchActiveTab(eventId, tab),
    setCardMatchViewMode: (mode: CardMatchViewMode) => store.setCardMatchViewMode(eventId, mode),
    setCardMatchDisplayResult: (result: CardMatchResult | null) => store.setCardMatchDisplayResult(eventId, result),
    setFortuneGachaAvgRates: (rates: FortuneGachaAvgRates | null, settingsKey: string | null) => store.setFortuneGachaAvgRates(eventId, rates, settingsKey),

    setClueSearchActiveTab: (tab: ClueSearchTab) => store.setClueSearchActiveTab(eventId, tab),

    setFieldEventActiveTab: (tab: FieldEventTab) => store.setFieldEventActiveTab(eventId, tab),
  };

  return {
    ...settings, // Current status value (e.g: farmingActiveTab, showOneTimeRewards ...)
    ...actions, // Action function injected with eventId, (e.g: setFarmingActiveTab, setShopActiveTab ...)
  };
};
