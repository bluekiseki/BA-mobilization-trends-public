import { lazy, Suspense, type ComponentProps } from 'react';
import type { useEventItemSources } from '~/hooks/useAutoEventIncome';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { IncomeSettingsButton } from './IncomeSettings';
import { ItemDropList } from './ItemDropList';
import { MultifloorFloorInput } from './MultifloorFloorInput';
import { ShopAutoBuyToggle } from './ShopAutoBuyToggle';

// The chart library only loads once an item with a timeline opens.
const ResourceTimelinePanel = lazy(() => import('./ResourceTimelinePanel'));

type TimelineProps = ComponentProps<typeof ResourceTimelinePanel>;

interface ItemProjectionSectionProps {
  itemKey: string;
  sources: ReturnType<typeof useEventItemSources>;
  getTitle: ComponentProps<typeof ItemDropList>['getTitle'];
  /** Highest known floor when the item is a multifloor reward. */
  floorCap: number | null;
  autoBuyable: boolean;
  /** The item's balance over time; null for items the planner does not model. */
  timeline: Pick<TimelineProps, 'projection' | 'iconInfos' | 'locale' | 'optionalByDate' | 'goalLine' | 'past'> | null;
  onOpenSettings: () => void;
}

/** Where the open item comes from: the events that yield it, its income settings and its balance over time. */
export function ItemProjectionSection({ itemKey, sources, getTitle, floorCap, autoBuyable, timeline, onOpenSettings }: ItemProjectionSectionProps) {
  const plan = useResourcePlanStore();
  const controls = (
    <>
      {floorCap !== null && <MultifloorFloorInput value={plan.multifloorDefaultMaxFloor} max={floorCap} onChange={(floor) => plan.update({ multifloorDefaultMaxFloor: floor })} />}
      {autoBuyable && <ShopAutoBuyToggle checked={!!plan.autoBuyShopItems?.[itemKey]} onChange={(checked) => plan.update({ autoBuyShopItems: { ...plan.autoBuyShopItems, [itemKey]: checked } })} />}
    </>
  );
  return (
    <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
      {sources.rows.length > 0 && (
        <div className="px-4 py-3">
          <ItemDropList rows={sources.rows} pending={sources.pending} getTitle={getTitle} />
        </div>
      )}
      {timeline ? (
        <div>
          <Suspense fallback={<div className="h-96" />}>
            <ResourceTimelinePanel
              {...timeline}
              controls={
                <>
                  {controls}
                  <IncomeSettingsButton onOpen={onOpenSettings} />
                </>
              }
              selectedKey={itemKey}
              gachaEligmaPercentile={plan.gachaEligmaPercentile}
              gachaEligmaUseMean={plan.gachaEligmaUseMean}
              onSetPercentile={plan.setGachaEligmaPercentile}
              onSetUseMean={plan.setGachaEligmaUseMean}
            />
          </Suspense>
        </div>
      ) : (
        (floorCap !== null || autoBuyable) && <div className="space-y-3 px-4 py-3">{controls}</div>
      )}
    </div>
  );
}
