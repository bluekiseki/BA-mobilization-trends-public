import { createContext, useContext } from 'react';
import type { BgmEntry } from '~/features/jukebox/BgmItem';
import type { PlaybackMode, PlayOrder } from '~/features/jukebox/jukeboxMetadata';

export interface JukeboxPlayerValue {
  currentSong: BgmEntry | null;
  playbackMode: PlaybackMode;
  setPlaybackMode: (mode: PlaybackMode) => void;
  playOrder: PlayOrder;
  changePlayOrder: (order: PlayOrder) => void;
  /** Plays a track and records it in the play history. */
  playEntry: (entry: BgmEntry, newRound?: boolean) => void;
  /** Selects a track from a link; does nothing when it is already the current track. */
  selectLinkedSong: (entry: BgmEntry) => void;
  playRandomSong: () => void;
  /** The jukebox page publishes its track list and filtered playlist so next/previous keep working on other pages. */
  setLibrary: (allBgm: BgmEntry[], playlist: BgmEntry[]) => void;
  /** The jukebox page registers how to scroll its list to a track; pass null when it unmounts. */
  registerScrollHandler: (handler: ((id: string) => void) | null) => void;
}

export const JukeboxPlayerContext = createContext<JukeboxPlayerValue | null>(null);

export function useJukeboxPlayer(): JukeboxPlayerValue {
  const value = useContext(JukeboxPlayerContext);
  if (!value) throw new Error('useJukeboxPlayer must be used inside JukeboxPlayerProvider');
  return value;
}
