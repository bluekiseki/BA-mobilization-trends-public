import type { EventData, IconInfos } from '~/types/plannerData';
import { cdn } from '~/utils/cdn';

let iconInfoRequest: Promise<Partial<IconInfos>> | null = null;

function fetchIconInfo(): Promise<Partial<IconInfos>> {
  iconInfoRequest ??= fetch(cdn('/ew/icon_info.json'))
    .then((response) => {
      if (!response.ok) throw new Error(`icon_info: ${response.status}`);
      return response.json<Partial<IconInfos>>();
    })
    .catch((error: unknown) => {
      iconInfoRequest = null; // retry on the next call
      throw error;
    });
  return iconInfoRequest;
}

/** An event's data with the shared item catalog (icon_info.json) merged into its icons, as the event planner uses it. */
export async function fetchEventWithCatalog(eventId: number): Promise<EventData> {
  const [eventData, iconInfo] = await Promise.all([
    fetch(cdn(`/ew/event.${eventId}.json`)).then((response) => {
      if (!response.ok) throw new Error(`event ${eventId}: ${response.status}`);
      return response.json<EventData>();
    }),
    fetchIconInfo(),
  ]);
  for (const key in iconInfo) {
    const k = key as keyof IconInfos;
    Object.assign(eventData.icons, { [k]: { ...eventData.icons[k], ...iconInfo[k] } });
  }
  return eventData;
}
