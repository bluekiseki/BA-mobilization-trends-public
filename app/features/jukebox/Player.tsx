import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VolumeIcon } from '~/features/jukebox/jukeboxMetadata';
import MarqueeText from './MarqueeText';

interface Song {
  id: string;
  title?: string;
  youtube_url?: string;
  composer?: string;
}

interface YouTubePlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  setVolume: (volume: number) => void;
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YouTubeEvent {
  data: number;
  target: YouTubePlayer;
}

interface YouTubePlayerState {
  PLAYING: number;
  PAUSED: number;
  ENDED: number;
}

interface YouTubeAPI {
  Player: new (
    elementId: string,
    options: {
      videoId: string;
      height: string | number;
      width: string | number;
      playerVars: { autoplay: number; controls: number };
      events: {
        onReady: (event: YouTubeEvent) => void;
        onStateChange: (event: YouTubeEvent) => void;
        onError: (event: YouTubeEvent) => void;
      };
    },
  ) => YouTubePlayer;
  PlayerState: YouTubePlayerState;
}

declare global {
  interface Window {
    YT: YouTubeAPI;
    onYouTubeIframeAPIReady: () => void;
  }
}

const getYouTubeId = (url: string): string | null => url.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/)?.[2] || null;

export interface PlayerProps {
  song: Song | null;
  onClose: () => void;
  onSongEnd: (player: YouTubePlayer) => void;
  onTitleClick: (id: string) => void;
  onNextSong: () => void;
  /** Undefined when there is no earlier track in the play history. */
  onPreviousSong?: () => void;
}

const formatTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

const Player: React.FC<PlayerProps> = React.memo(({ song, onClose, onSongEnd, onTitleClick, onNextSong, onPreviousSong }) => {
  const { t } = useTranslation(['jukebox', 'ui']);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState<number>(() => {
    if (typeof window === 'undefined') return 100;
    const saved = localStorage.getItem('jukebox-volume');
    return saved !== null ? Number(saved) : 100;
  });
  const [showVolume, setShowVolume] = useState(false);
  const volumeRef = useRef<HTMLDivElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Reset progress on new song; the video is only force-expanded when playback fails (see onError)
  useEffect(() => {
    if (song) {
      setCurrentTime(0);
      setDuration(0);
    }
  }, [song?.id]);

  // Poll playback position when collapsed
  useEffect(() => {
    if (!isPlaying /* || isExpanded */) return;
    const timer = setInterval(() => {
      setCurrentTime(playerRef.current?.getCurrentTime?.() ?? 0);
      setDuration(playerRef.current?.getDuration?.() ?? 0);
    }, 500);
    return () => clearInterval(timer);
  }, [isPlaying, isExpanded]);

  useEffect(() => {
    if (!showVolume) return;
    const handler = (e: MouseEvent) => {
      if (volumeRef.current && !volumeRef.current.contains(e.target as Node)) setShowVolume(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showVolume]);

  const onSongEndRef = useRef(onSongEnd);
  useEffect(() => {
    onSongEndRef.current = onSongEnd;
  }, [onSongEnd]);

  useEffect(() => {
    const videoId = song?.youtube_url ? getYouTubeId(song.youtube_url) : null;
    if (!videoId) {
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
      return;
    }
    const initPlayer = () => {
      if (playerRef.current) playerRef.current.destroy();
      playerRef.current = new window.YT.Player('youtube-player', {
        videoId,
        height: '100%',
        width: '100%',
        playerVars: { autoplay: 1, controls: 1 },
        events: {
          onReady: (e: YouTubeEvent) => {
            e.target.setVolume(volume);
            setIsPlaying(true);
          },
          onStateChange: (e: YouTubeEvent) => {
            if (e.data === window.YT.PlayerState.PLAYING) setIsPlaying(true);
            else if (e.data === window.YT.PlayerState.PAUSED) setIsPlaying(false);
            else if (e.data === window.YT.PlayerState.ENDED) {
              setIsPlaying(false);
              onSongEndRef.current(e.target);
            }
          },
          // Unplayable video (removed, private, embedding disabled, ...): show the player so the reason is visible
          onError: () => {
            setIsPlaying(false);
            setIsExpanded(true);
          },
        },
      });
    };
    if (window.YT?.Player) initPlayer();
    else window.onYouTubeIframeAPIReady = initPlayer;
    // onSongEnd is read via onSongEndRef so playback-option changes don't restart the video
  }, [song]);

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    localStorage.setItem('jukebox-volume', String(v));
    playerRef.current?.setVolume(v);
  };

  if (!song) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 md:bottom-4 md:right-4 md:left-auto md:w-100 md:shadow-2xl">
      {/* YouTube iframe — collapsed via max-height so audio/ads remain accessible */}
      <div className="overflow-hidden transition-all duration-300 ease-in-out bg-black" style={{ maxHeight: isExpanded ? '360px' : 0 }}>
        <div className="relative aspect-video w-full max-h-90 max-w-160 mx-auto">
          <div id="youtube-player" className="absolute inset-0 w-full h-full" />
          <div ref={volumeRef} className="absolute bottom-2 left-2 flex items-center gap-1.5 z-10">
            <button
              onClick={() => setShowVolume((v) => !v)}
              className={`p-1.5 rounded-md backdrop-blur-sm transition-colors ${showVolume ? 'bg-sky-500/80 text-white' : 'bg-black/60 text-white/70 hover:text-white'}`}
            >
              <VolumeIcon volume={volume} />
            </button>
            {showVolume && (
              <div className="flex items-center gap-1.5 bg-black/70 backdrop-blur-sm rounded-lg px-2 py-1">
                <input type="range" min={0} max={100} value={volume} onChange={(e) => handleVolumeChange(Number(e.target.value))} className="w-20 h-1 accent-sky-400 cursor-pointer" />
                <span className="text-[10px] text-white/80 w-5 text-right">{volume}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Persistent bar */}
      <div className="relative bg-white/95 dark:bg-neutral-900/97 backdrop-blur-xl border-t border-neutral-200 dark:border-neutral-700/80 flex items-center gap-2 px-3 py-2">
        {/* Progress bar — collapsed only */}
        {
          /*! isExpanded && */ duration > 0 && (
            <div
              className="absolute top-0 left-0 right-0 h-0.5 bg-neutral-200 dark:bg-neutral-700 cursor-pointer group/progress"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = (e.clientX - rect.left) / rect.width;
                const target = ratio * duration;
                playerRef.current?.seekTo(target);
                setCurrentTime(target);
              }}
            >
              <div className="h-full bg-sky-500 transition-none" style={{ width: `${(currentTime / duration) * 100}%` }} />
            </div>
          )
        }
        <button
          onClick={() => setIsExpanded((p) => !p)}
          className="shrink-0 p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 dark:text-neutral-400 transition-colors"
          title={isExpanded ? t('player.minimize') : t('player.expand')}
          aria-label={isExpanded ? t('player.minimize') : t('player.expand')}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            {isExpanded ? <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /> : <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />}
          </svg>
        </button>

        <div className="flex-1 min-w-0 cursor-pointer group" onClick={() => onTitleClick(song.id)}>
          <MarqueeText
            text={song.title || `BGM ${song.id}`}
            className="text-sm font-bold text-neutral-800 dark:text-neutral-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors"
          />
          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 truncate">
            {`${Number(song.id) < 10000 ? '#' + song.id + ' ' : ''}${
              song.composer
                ?.split('/')
                .map((v) => '#' + v.trim().replace(/\s/gi, '_'))
                .join(' ') || ''
            }`}
          </p>
        </div>

        {/* Time display — collapsed only */}
        {!isExpanded && duration > 0 && (
          <span className="shrink-0 text-[10px] tabular-nums text-neutral-400 dark:text-neutral-500">
            {formatTime(currentTime)}
            <span className="opacity-50">/{formatTime(duration)}</span>
          </span>
        )}

        {/* Previous song */}
        <button
          onClick={onPreviousSong}
          disabled={!onPreviousSong}
          className="shrink-0 p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
          title={t('player.previous')}
          aria-label={t('player.previous')}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
            <path d="M6 6h2v12H6V6zm3.5 6l8.5 6V6l-8.5 6z" />
          </svg>
        </button>

        {/* Play / Pause */}
        <button
          onClick={() => (isPlaying ? playerRef.current?.pauseVideo() : playerRef.current?.playVideo())}
          className="shrink-0 p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 transition-colors"
          title={isPlaying ? t('player.pause') : t('player.play')}
          aria-label={isPlaying ? t('player.pause') : t('player.play')}
        >
          {isPlaying ? (
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        {/* Next song */}
        <button
          onClick={onNextSong}
          className="shrink-0 p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 transition-colors"
          title={t('player.next')}
          aria-label={t('player.next')}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
            <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
          </svg>
        </button>

        {/* Close */}
        <button
          onClick={onClose}
          className="shrink-0 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/30 text-neutral-400 hover:text-red-500 dark:hover:text-red-400 transition-colors"
          title={t('ui:close')}
          aria-label={t('ui:close')}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
});

export default Player;
