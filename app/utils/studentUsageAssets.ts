import type { GameServer, RaidInfo } from '~/types/data';
import { getLocaleShortName, type Locale } from './i18n/config';

export const studentTablePath = (server: GameServer, studentId: number | null) => `/w/v2/map/${server}/${studentId}.bin`;

export const usageRaidInfoPath = (server: GameServer, locale: Locale) => `/w/v2/${server}/${getLocaleShortName(locale)}.raid_info.bin`;

export const usageRaidKey = ({ Id, Type }: Pick<RaidInfo, 'Id' | 'Type'>) => `${Id}/${Type ?? ''}`;

export type UsageRankSelection = 'platinum' | number;
export type UsageRankLimit = number | Readonly<Record<string, number>> | null;
