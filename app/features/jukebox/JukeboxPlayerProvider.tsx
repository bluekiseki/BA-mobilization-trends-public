import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import Player from '~/features/jukebox/Player';
import type { BgmEntry, YTPlayer } from '~/features/jukebox/BgmItem';
import type { PlaybackMode, PlayOrder } from '~/features/jukebox/jukeboxMetadata';
import { EMPTY_HISTORY, nextId, previousId, pushTrack, roundPlayedIds, startRound, stepBack, stepForward, type PlayHistory } from '~/features/jukebox/playHistory';
import { JukeboxPlayerContext, type JukeboxPlayerValue } from '~/features/jukebox/jukeboxPlayerContext';
import { localeLink } from '~/utils/localeLink';

const JUKEBOX_PATH = '/utils/jukebox';
// Class on <body> while a track is active; app.css reserves space so the mobile bar does not cover the footer.
const ACTIVE_BODY_CLASS = 'jukebox-active';

/** Owns the playback state and the fixed player, so music keeps playing while navigating between pages. */
export function JukeboxPlayerProvider({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  const [currentSong, setCurrentSong] = useState<BgmEntry | null>(null);
  const [playHistory, setPlayHistory] = useState<PlayHistory>(EMPTY_HISTORY);
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('autoplay');
  const [playOrder, setPlayOrder] = useState<PlayOrder>('random');
  const [library, setLibraryState] = useState<{ allBgm: BgmEntry[]; playlist: BgmEntry[] }>({ allBgm: [], playlist: [] });
  const scrollHandlerRef = useRef<((id: string) => void) | null>(null);

  const bgmById = useMemo(() => new Map(library.allBgm.map((bgm) => [bgm.id, bgm])), [library.allBgm]);

  const setLibrary = useCallback((allBgm: BgmEntry[], playlist: BgmEntry[]) => setLibraryState({ allBgm, playlist }), []);
  const registerScrollHandler = useCallback((handler: ((id: string) => void) | null) => {
    scrollHandlerRef.current = handler;
  }, []);

  // Every new track goes through here so the history feeds both the previous button and the 'unique' order.
  const playEntry = useCallback((entry: BgmEntry, newRound = false) => {
    setCurrentSong(entry);
    setPlayHistory((h) => pushTrack(newRound ? startRound(h) : h, entry.id));
  }, []);

  const selectLinkedSong = useCallback(
    (entry: BgmEntry) => {
      if (currentSong?.id === entry.id) return;
      playEntry(entry);
    },
    [currentSong?.id, playEntry],
  );

  const changePlayOrder = useCallback((order: PlayOrder) => {
    setPlayOrder(order);
    // Switching into the order starts a fresh round from the current track.
    if (order === 'unique') setPlayHistory(startRound);
  }, []);

  // Picks from the filtered list, so the search, story filters and the id range all limit what plays.
  const playSong = useCallback(
    (order: PlayOrder) => {
      const playable = library.playlist.filter((bgm) => bgm.youtube_url);
      if (playable.length === 0) return;
      if (order === 'sequential') {
        // Follows the list order and wraps around; starts from the first track if the current one is not in the list.
        const index = playable.findIndex((bgm) => bgm.id === currentSong?.id);
        playEntry(playable[(index + 1) % playable.length]);
        return;
      }
      let candidates = playable.length > 1 ? playable.filter((bgm) => bgm.id !== currentSong?.id) : playable;
      let newRound = false;
      if (order === 'unique') {
        // Skips tracks already played in this round; once every track has played, a new round starts.
        const played = roundPlayedIds(playHistory);
        const unplayed = candidates.filter((bgm) => !played.has(bgm.id));
        if (unplayed.length > 0) candidates = unplayed;
        else newRound = true;
      }
      playEntry(candidates[Math.floor(Math.random() * candidates.length)], newRound);
    },
    [library.playlist, currentSong?.id, playHistory, playEntry],
  );
  // Keeps the no-duplicate rule when that order is selected.
  const playRandomSong = useCallback(() => playSong(playOrder === 'unique' ? 'unique' : 'random'), [playSong, playOrder]);

  const previousSong = useMemo(() => {
    const id = previousId(playHistory);
    return id ? (bgmById.get(id) ?? null) : null;
  }, [playHistory, bgmById]);
  const playPreviousSong = useCallback(() => {
    if (!previousSong) return;
    setCurrentSong(previousSong);
    setPlayHistory(stepBack);
  }, [previousSong]);

  // After stepping back, next walks forward through the history before picking a new track.
  const playNextSong = useCallback(() => {
    const id = nextId(playHistory);
    const forward = id ? bgmById.get(id) : undefined;
    if (forward) {
      setCurrentSong(forward);
      setPlayHistory(stepForward);
      return;
    }
    playSong(playOrder);
  }, [playHistory, bgmById, playSong, playOrder]);

  const playNextRef = useRef(playNextSong);
  useEffect(() => {
    playNextRef.current = playNextSong;
  }, [playNextSong]);

  const handleSongEnd = useCallback(
    (player: YTPlayer | null) => {
      if (playbackMode === 'autoplay') playNextRef.current();
      else if (playbackMode === 'repeat' && player) {
        player.seekTo(0);
        player.playVideo();
      }
    },
    [playbackMode],
  );

  const handleClose = useCallback(() => setCurrentSong(null), []);

  // Outside the jukebox page the title opens it; inside, it scrolls the list to the track.
  const handleTitleClick = useCallback(
    (id: string) => {
      const path = location.pathname.replace(/\/$/, '');
      if (path.endsWith(JUKEBOX_PATH)) scrollHandlerRef.current?.(id);
      else void navigate(localeLink(i18n.language, JUKEBOX_PATH));
    },
    [location.pathname, navigate, i18n.language],
  );

  // Load YouTube API once, when the first track is selected
  useEffect(() => {
    if (!currentSong || window.YT) return;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    const first = document.getElementsByTagName('script')[0];
    first.parentNode?.insertBefore(tag, first);
  }, [currentSong]);

  const isActive = currentSong !== null;
  useEffect(() => {
    document.body.classList.toggle(ACTIVE_BODY_CLASS, isActive);
    return () => document.body.classList.remove(ACTIVE_BODY_CLASS);
  }, [isActive]);

  const value = useMemo<JukeboxPlayerValue>(
    () => ({ currentSong, playbackMode, setPlaybackMode, playOrder, changePlayOrder, playEntry, selectLinkedSong, playRandomSong, setLibrary, registerScrollHandler }),
    [currentSong, playbackMode, playOrder, changePlayOrder, playEntry, selectLinkedSong, playRandomSong, setLibrary, registerScrollHandler],
  );

  return (
    <JukeboxPlayerContext.Provider value={value}>
      {children}
      <Player
        song={currentSong}
        onClose={handleClose}
        onSongEnd={handleSongEnd}
        onTitleClick={handleTitleClick}
        onNextSong={playNextSong}
        onPreviousSong={previousSong ? playPreviousSong : undefined}
      />
    </JukeboxPlayerContext.Provider>
  );
}
