import type { EventSeason } from '~/types/plannerData';

/** For item components that take `EventData` where there is no event, only an item catalog. */
export const EMPTY_EVENT_SEASON: EventSeason = { Name: '', EventContentOpenTime: '', EventContentCloseTime: '', ExtensionTime: '', EventContentTypeStr: [] };
