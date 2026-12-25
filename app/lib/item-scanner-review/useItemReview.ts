import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loadIcons } from '~/features/scanner/core/iconLoader';
import { aggregateConfirmedDetails, sumsDuplicateStacks } from '~/features/scanner/item/aggregateQuantities';
import { makeInstanceKey, type IconEntry, type ImageScanResult, type ScanResult } from '~/features/scanner/core/types';
import { resolveIconName } from '~/features/scanner/core/iconLoader';
import type { ItemDetection, ItemScanOutput } from '~/lib/item-scanner-v2';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { groupMaterialNeeds } from '~/utils/groupMaterialNeeds';
import { PYROXENE_KEY } from '~/utils/ownedPyroxene';
import { isReliableReviewDetection, resolveCurrencies, resolveProvisionalQuantity, resolveRepeatedQuantity, type ProvisionalQuantity } from './reviewRules';

export interface ItemReviewRow {
  key: string;
  name: string;
  group: string;
  current: number;
  quantity: number;
  selected: boolean;
  uncertain: boolean;
  confidence: number;
  crops: string[];
  /** Owned item that the scan did not detect; applying it sets the amount to the chosen value (0 by default). */
  missing: boolean;
}

const GROUP_ORDER = ['credits', 'eligma', 'eleph', 'xpReports', 'equipEnh', 'uwGrowth', 'potential', 'opart', 'tacticalBD', 'techNote', 'equipment', 'skill', 'gifts', 'other'];

export function groupCategory(icon: IconEntry): string {
  if (icon.isGift) return 'gifts';
  const category = groupMaterialNeeds({ [icon.inventoryKey]: 1 })[0]?.categoryKey;
  return icon.itemCategory === 2 && category !== 'eligma' ? 'eleph' : (category ?? 'other');
}

function inventoryKeyFor(detection: ItemDetection): string | null {
  return detection.iconKey;
}

function materialKeyFor(icon: IconEntry): string {
  const match = icon.inventoryKey.match(/^Equipment_(\d+)$/);
  if (!match) return icon.inventoryKey;
  const id = Number(match[1]);
  return id >= 100000 && id < 200000 ? `Equipment_${id - 100000}` : icon.inventoryKey;
}

function currentValue(icon: IconEntry, materialInventory: Record<string, number>, ownedGifts: Record<string, number>): number {
  return icon.isGift ? (ownedGifts[icon.numericId] ?? 0) : (materialInventory[materialKeyFor(icon)] ?? 0);
}

export function useItemReview(results: ItemScanOutput[]) {
  const { i18n } = useTranslation();
  const { t } = useTranslation('planner', { keyPrefix: 'itemScanner' });
  const { t: tGame } = useTranslation('game');
  const { t: tUi } = useTranslation('ui');
  const [iconMap, setIconMap] = useState<Map<string, IconEntry>>(() => new Map());
  const [selectedOverrides, setSelectedOverrides] = useState<Record<string, boolean>>({});
  const [quantityOverrides, setQuantityOverrides] = useState<Record<string, number>>({});
  const [cropUrls, setCropUrls] = useState<Map<string, string[]>>(() => new Map());
  const [loadingIcons, setLoadingIcons] = useState(true);
  const [iconError, setIconError] = useState<string | null>(null);
  const materialInventory = useGlobalStore((state) => state.materialInventory);
  const ownedGifts = useGlobalStore((state) => state.ownedGifts);
  const updateMaterialInventory = useGlobalStore((state) => state.updateMaterialInventory);
  const updateOwnedGifts = useGlobalStore((state) => state.updateOwnedGifts);

  useEffect(() => {
    let active = true;
    void loadIcons()
      .then(({ iconMap: loaded }) => {
        if (active) {
          setIconMap(loaded);
          setLoadingIcons(false);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setIconError(error instanceof Error ? error.message : String(error));
          setLoadingIcons(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const urls = new Map<string, string[]>();
    for (const media of results) {
      for (const detection of media.items) {
        const key = inventoryKeyFor(detection);
        if (!key || !detection.crop) continue;
        urls.set(key, [...(urls.get(key) ?? []), URL.createObjectURL(detection.crop)]);
      }
    }
    for (const { key, crop } of resolveCurrencies(results)) if (crop) urls.set(key, [URL.createObjectURL(crop)]);
    setCropUrls(urls);
    return () => {
      for (const urlsForKey of urls.values()) urlsForKey.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [results]);

  useEffect(() => {
    if (results.length !== 0) return;
    setSelectedOverrides({});
    setQuantityOverrides({});
  }, [results]);

  const aggregates = useMemo(() => {
    const entries: ImageScanResult[] = [];
    const confirmed: Record<string, boolean> = {};
    const edited: Record<string, number> = {};
    const confidence = new Map<string, number>();
    const uncertainKeys = new Set<string>();
    const guesses = new Map<string, ProvisionalQuantity[]>();
    const repeatedValues = new Map<string, number[]>();

    for (const media of results) {
      const scanned: ScanResult[] = [];
      media.items.forEach((detection) => {
        const key = inventoryKeyFor(detection);
        if (!key) return;
        const icon = iconMap.get(key);
        if (!icon) return;
        const instanceKey = makeInstanceKey(media.mediaId, scanned.length);
        const isReliable = isReliableReviewDetection(detection);
        scanned.push({
          cell: { x: detection.box.x, y: detection.box.y, w: detection.box.w, h: detection.box.h },
          icon,
          similarity: detection.iconConfidence,
          quantity: detection.quantity ?? 0,
          quantityConfidence: detection.quantityConfidence,
        });
        if (isReliable) {
          confirmed[instanceKey] = true;
          edited[instanceKey] = detection.quantity ?? 0;
          // Eleph, gifts and base OOParts seen again in the same scan are the same holding, not another stack.
          if (sumsDuplicateStacks(icon)) repeatedValues.set(key, [...(repeatedValues.get(key) ?? []), detection.quantity ?? 0]);
        } else {
          uncertainKeys.add(key);
          if (detection.quantity !== null && detection.quantity > 0) {
            guesses.set(key, [...(guesses.get(key) ?? []), { quantity: detection.quantity, confidence: detection.quantityConfidence }]);
          }
        }
        confidence.set(key, Math.max(confidence.get(key) ?? 0, detection.iconConfidence));
      });
      entries.push({ kind: 'image', id: media.mediaId, fileName: media.mediaName, objectUrl: '', results: scanned });
    }
    const details = aggregateConfirmedDetails(entries, confirmed, edited);
    for (const [key, values] of repeatedValues) {
      const detail = details.get(key);
      if (!detail) continue;
      details.set(key, { ...detail, total: resolveRepeatedQuantity(values), parts: [resolveRepeatedQuantity(values)], mode: 'max' });
    }
    return { details, confidence, uncertainKeys, guesses };
  }, [results, iconMap]);

  const rows = useMemo<ItemReviewRow[]>(() => {
    const keys = new Set<string>();
    const categoryOrder = new Map<string, number>();
    for (const media of results)
      for (const detection of media.items) {
        const key = inventoryKeyFor(detection);
        if (key && iconMap.has(key)) keys.add(key);
      }
    const rows = [...keys].flatMap((key) => {
      const icon = iconMap.get(key);
      if (!icon) return [];
      const detail = aggregates.details.get(key);
      const current = currentValue(icon, materialInventory, ownedGifts);
      const hasReliableDetection = Boolean(detail);
      const selected = selectedOverrides[key] ?? hasReliableDetection;
      const category = groupCategory(icon);
      categoryOrder.set(key, GROUP_ORDER.indexOf(category));
      const groupLabels: Record<string, string> = {
        credits: tGame('credit'),
        eligma: tGame('eligma'),
        eleph: tGame('eleph'),
        xpReports: tGame('report'),
        equipEnh: t('categoryEquipEnh'),
        uwGrowth: t('categoryUwGrowth'),
        potential: tGame('potential'),
        engrave: tGame('engrave'),
        opart: tGame('opart'),
        tacticalBD: t('categoryTacticalBD'),
        techNote: t('categoryTechNote'),
        equipment: tGame('equipment'),
        skill: t('categorySkill'),
        gifts: tGame('gift'),
        other: tUi('etc'),
      };
      const group = groupLabels[category] ?? groupLabels.other;
      return [
        {
          key,
          name: resolveIconName(icon, i18n.language),
          group,
          current,
          // Unreliable readings fall back to the best guess, then the owned amount, so the field is never blank.
          quantity: quantityOverrides[key] ?? detail?.total ?? resolveProvisionalQuantity(aggregates.guesses.get(key) ?? []) ?? current,
          selected,
          uncertain: aggregates.uncertainKeys.has(key) || !hasReliableDetection,
          confidence: aggregates.confidence.get(key) ?? 0,
          crops: cropUrls.get(key) ?? [],
          missing: false,
        },
      ];
    });
    // Owned items in a scanned category that never appeared: the game hides zero-quantity items, so they may be used up.
    const foundCategories = new Set<string>();
    const foundMaterialKeys = new Set<string>();
    for (const key of keys) {
      const icon = iconMap.get(key);
      if (!icon) continue;
      foundCategories.add(groupCategory(icon));
      foundMaterialKeys.add(icon.isGift ? `gift:${icon.numericId}` : materialKeyFor(icon));
    }
    const missingIcons = new Map<string, IconEntry>();
    for (const icon of iconMap.values()) {
      if (keys.has(icon.inventoryKey)) continue;
      const materialKey = icon.isGift ? `gift:${icon.numericId}` : materialKeyFor(icon);
      if (foundMaterialKeys.has(materialKey) || !foundCategories.has(groupCategory(icon))) continue;
      if (currentValue(icon, materialInventory, ownedGifts) <= 0) continue;
      const existing = missingIcons.get(materialKey);
      if (!existing || icon.inventoryKey === materialKey) missingIcons.set(materialKey, icon);
    }
    const groupLabelsFor = (category: string): string =>
      ({
        credits: tGame('credit'),
        eligma: tGame('eligma'),
        eleph: tGame('eleph'),
        xpReports: tGame('report'),
        equipEnh: t('categoryEquipEnh'),
        uwGrowth: t('categoryUwGrowth'),
        potential: tGame('potential'),
        engrave: tGame('engrave'),
        opart: tGame('opart'),
        tacticalBD: t('categoryTacticalBD'),
        techNote: t('categoryTechNote'),
        equipment: tGame('equipment'),
        skill: t('categorySkill'),
        gifts: tGame('gift'),
      })[category] ?? tUi('etc');
    for (const icon of missingIcons.values()) {
      const category = groupCategory(icon);
      categoryOrder.set(icon.inventoryKey, GROUP_ORDER.indexOf(category));
      rows.push({
        key: icon.inventoryKey,
        name: resolveIconName(icon, i18n.language),
        group: groupLabelsFor(category),
        current: currentValue(icon, materialInventory, ownedGifts),
        quantity: quantityOverrides[icon.inventoryKey] ?? 0,
        selected: selectedOverrides[icon.inventoryKey] ?? false,
        uncertain: false,
        confidence: 0,
        crops: [],
        missing: true,
      });
    }
    // Top bar amounts are kept out of `keys`: they say nothing about which item categories the scan covered.
    const currencyRows = resolveCurrencies(results).flatMap<ItemReviewRow>(({ key, quantity, uncertain }) => {
      const icon = iconMap.get(key);
      if (!icon) return [];
      return [
        {
          key,
          name: resolveIconName(icon, i18n.language),
          group: key === PYROXENE_KEY ? tGame('pyroxene') : tGame('credit'),
          current: currentValue(icon, materialInventory, ownedGifts),
          quantity: quantityOverrides[key] ?? quantity,
          selected: selectedOverrides[key] ?? !uncertain,
          uncertain,
          confidence: uncertain ? 0 : 1,
          crops: cropUrls.get(key) ?? [],
          missing: false,
        },
      ];
    });
    // Stable sort by category only: within a category, rows keep recognition order (missing rows last).
    return [...currencyRows, ...rows.sort((a, b) => (categoryOrder.get(a.key) ?? GROUP_ORDER.length) - (categoryOrder.get(b.key) ?? GROUP_ORDER.length))];
  }, [results, iconMap, aggregates, selectedOverrides, quantityOverrides, materialInventory, ownedGifts, cropUrls, i18n.language, t, tGame, tUi]);

  function setSelected(key: string, selected: boolean): void {
    setSelectedOverrides((current) => ({ ...current, [key]: selected }));
  }

  function setQuantity(key: string, quantity: number): void {
    setQuantityOverrides((current) => ({ ...current, [key]: Math.max(0, Number.isFinite(quantity) ? quantity : 0) }));
  }

  function selectAll(selected: boolean, keys?: string[]): void {
    const targetKeys = keys ?? rows.map((row) => row.key);
    setSelectedOverrides((current) => ({
      ...current,
      ...Object.fromEntries(targetKeys.map((key) => [key, selected])),
    }));
  }

  function apply(): number {
    // The top bar always shows both currencies, so a clearly read 0 there is a real amount.
    const readCurrencies = new Set<string>(resolveCurrencies(results).flatMap(({ key, uncertain }) => (uncertain ? [] : [key])));
    // Any other 0 only counts when the user typed it or the row is a selected 'missing' row, so an unread row does not wipe the saved amount.
    const targets = rows.filter((row) => row.selected && (row.missing || row.quantity > 0 || row.key in quantityOverrides || readCurrencies.has(row.key)));
    for (const row of targets) {
      const icon = iconMap.get(row.key);
      if (!icon) continue;
      if (icon.isGift) updateOwnedGifts(icon.numericId, row.quantity);
      else updateMaterialInventory(materialKeyFor(icon), row.quantity);
    }
    return targets.length;
  }

  return { rows, iconMap, setSelected, setQuantity, selectAll, apply, loadingIcons, iconError };
}
