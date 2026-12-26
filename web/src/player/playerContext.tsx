import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import type { TrackCell, YouTubeCandidate, TrackMemoryOrigin, GenreCalendarKey } from '../types';
import { db, recordTrackHeard } from '../db/banditaDb';
import {
  apiFetch,
  checkAndEnsureConnection,
  getAudioStreamUrl,
  isCapacitorEnvironment,
} from '../auth/authManager';
import {
  cacheTrackAudio,
  getCachingTrackIds,
  isAutoCacheEnabled,
  resolveCachedAudioPlaybackUrl,
  subscribeCachingState,
  touchCachedTrackPlayed,
} from '../cache/audioCache';
import { getVideoThumbnailUrl, proxyThumbnailUrl } from '../utils/coverArt';
import {
  stopNativePlaybackService,
  subscribeNativeRemoteActions,
  syncNativePlaybackState,
} from './backgroundAudioBridge';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

function triggerLightHaptic() {
  if (!isCapacitorEnvironment()) return;
  Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

export type PlaybackSource = 'cache' | 'server' | null;

export interface PlayerContextType {
  currentTrack: TrackCell | null;
  activeCandidate: YouTubeCandidate | null;
  playbackSource: PlaybackSource;
  cachingTrackIds: Set<string>;
  isPlaying: boolean;
  isBuffering: boolean;
  queue: TrackCell[];
  queueIndex: number;
  isShuffle: boolean;
  isQueueView: boolean;
  setIsQueueView: (show: boolean) => void;
  toggleQueueView: () => void;
  volume: number;
  setVolume: (vol: number) => void;
  playTrack: (track: TrackCell, newQueue?: TrackCell[], startIndex?: number) => void;
  shuffleAndPlay: (tracks: TrackCell[]) => void;
  playFromQueue: (index: number) => void;
  playCandidateForTrack: (track: TrackCell, candidate: YouTubeCandidate) => void;
  downloadTrackToCache: (track: TrackCell) => Promise<boolean>;
  togglePlayPause: () => void;
  playNext: () => void;
  playPrevious: () => void;
  retryCurrentTrack: () => void;
  seekTo: (seconds: number) => void;
  toggleShuffle: () => void;
  shuffleQueue: () => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  audioError: string | null;
}

export interface PlayerTimeContextType {
  currentTime: number;
  duration: number;
  progressPercent: number;
}

const PlayerContext = createContext<PlayerContextType | null>(null);
const PlayerTimeContext = createContext<PlayerTimeContextType>({
  currentTime: 0,
  duration: 0,
  progressPercent: 0,
});

export function parseDurationText(text?: string | null): number {
  if (!text || typeof text !== 'string') return 0;
  const parts = text.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some((p) => isNaN(p) || p < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

export function fisherYatesShuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

function PlayerTimeProvider({
  audio,
  activeCandidate,
  currentTrack,
  onApproachingEnd,
  children,
}: {
  audio: HTMLAudioElement;
  activeCandidate: YouTubeCandidate | null;
  currentTrack: TrackCell | null;
  onApproachingEnd?: () => void;
  children: React.ReactNode;
}) {
  const fallbackDuration = useMemo(() => {
    return parseDurationText(activeCandidate?.durationText || currentTrack?.pinnedDuration);
  }, [activeCandidate?.durationText, currentTrack?.pinnedDuration]);

  const [timeState, setTimeState] = useState({ currentTime: 0, duration: 0 });
  const approachingFiredRef = useRef<string | null>(null);
  const onApproachingEndRef = useRef(onApproachingEnd);
  onApproachingEndRef.current = onApproachingEnd;

  // Whenever the active track/candidate changes, reset currentTime and seed duration with candidate duration if available
  useEffect(() => {
    approachingFiredRef.current = null;
    setTimeState({
      currentTime: 0,
      duration: fallbackDuration > 0 ? fallbackDuration : 0,
    });
  }, [currentTrack?.id, activeCandidate?.videoId, fallbackDuration]);

  useEffect(() => {
    const resolveDuration = (prevDuration: number) => {
      if (audio.duration && Number.isFinite(audio.duration) && audio.duration > 0) {
        return audio.duration;
      }
      if (fallbackDuration > 0) {
        return fallbackDuration;
      }
      return prevDuration > 0 ? prevDuration : 0;
    };

    const onTimeUpdate = () => {
      const cur = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      const trackKey = `${currentTrack?.id || ''}:${activeCandidate?.videoId || ''}`;

      setTimeState((prev) => {
        const dur = resolveDuration(prev.duration);

        // Pre-warm next track ~25 seconds before end (or at 72% progress)
        if (
          dur > 15 &&
          trackKey &&
          approachingFiredRef.current !== trackKey &&
          (dur - cur <= 25 || cur / dur >= 0.72)
        ) {
          approachingFiredRef.current = trackKey;
          onApproachingEndRef.current?.();
        }

        if (Math.abs(prev.currentTime - cur) < 0.25 && prev.duration === dur) {
          return prev;
        }
        return {
          currentTime: cur,
          duration: dur,
        };
      });
    };

    const onDurationOrMetadataChange = () => {
      setTimeState((prev) => {
        const dur = resolveDuration(prev.duration);
        if (prev.duration === dur) return prev;
        return { ...prev, duration: dur };
      });
    };

    const onReset = () => {
      setTimeState({
        currentTime: 0,
        duration: fallbackDuration > 0 ? fallbackDuration : 0,
      });
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('durationchange', onDurationOrMetadataChange);
    audio.addEventListener('loadedmetadata', onDurationOrMetadataChange);
    audio.addEventListener('canplay', onDurationOrMetadataChange);
    audio.addEventListener('emptied', onReset);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('durationchange', onDurationOrMetadataChange);
      audio.removeEventListener('loadedmetadata', onDurationOrMetadataChange);
      audio.removeEventListener('canplay', onDurationOrMetadataChange);
      audio.removeEventListener('emptied', onReset);
    };
  }, [audio, fallbackDuration, currentTrack?.id, activeCandidate?.videoId]);

  const progressPercent = useMemo(() => {
    if (!Number.isFinite(timeState.duration) || timeState.duration <= 0) return 0;
    const cur = Number.isFinite(timeState.currentTime) ? timeState.currentTime : 0;
    return Math.max(0, Math.min(100, (cur / timeState.duration) * 100));
  }, [timeState.currentTime, timeState.duration]);

  const value = useMemo(
    () => ({
      currentTime: Number.isFinite(timeState.currentTime) ? timeState.currentTime : 0,
      duration: Number.isFinite(timeState.duration) ? timeState.duration : 0,
      progressPercent,
    }),
    [timeState.currentTime, timeState.duration, progressPercent]
  );

  return <PlayerTimeContext.Provider value={value}>{children}</PlayerTimeContext.Provider>;
}

const MAX_AUTO_RETRIES = 3;

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [audio] = useState(() => {
    const el = new Audio();
    el.preload = 'auto';
    el.setAttribute('playsinline', 'true');
    return el;
  });

  const [currentTrack, setCurrentTrack] = useState<TrackCell | null>(null);
  const [activeCandidate, setActiveCandidate] = useState<YouTubeCandidate | null>(null);
  const [playbackSource, setPlaybackSource] = useState<PlaybackSource>(null);
  const [cachingTrackIds, setCachingTrackIds] = useState<Set<string>>(() => getCachingTrackIds());
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [queue, setQueue] = useState<TrackCell[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(0);
  const [isShuffle, setIsShuffle] = useState<boolean>(false);
  const [isQueueView, setIsQueueView] = useState<boolean>(false);
  const [volume, setVolumeState] = useState<number>(0.8);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeCachingState(() => {
      setCachingTrackIds(getCachingTrackIds());
    });
  }, []);

  const queueRef = useRef<TrackCell[]>([]);
  const queueIndexRef = useRef<number>(0);
  const originalQueueRef = useRef<TrackCell[]>([]);
  const currentTrackRef = useRef<TrackCell | null>(null);
  const activeCandidateRef = useRef<YouTubeCandidate | null>(null);

  // Playback lifecycle & anti-pause-glitch refs
  const playRequestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const playCountTimerRef = useRef<number | null>(null);
  const cacheDelayTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const desiredPlayingRef = useRef<boolean>(false);
  const isTransitioningRef = useRef<boolean>(false);
  const retryCountRef = useRef<number>(0);
  const resumePositionRef = useRef<number>(0);
  const isRecoveringRef = useRef<boolean>(false);

  // In-memory prefetch cache for instant zero-lag next-track switching
  const prefetchedCandidatesRef = useRef<Map<string, YouTubeCandidate>>(new Map());
  const prewarmedVideoIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    queueIndexRef.current = queueIndex;
  }, [queueIndex]);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useEffect(() => {
    activeCandidateRef.current = activeCandidate;
  }, [activeCandidate]);

  // Dedicated volume sync effect — NEVER tears down audio listeners or pauses playback!
  useEffect(() => {
    audio.volume = volume;
  }, [audio, volume]);

  const setVolume = useCallback(
    (vol: number) => {
      setVolumeState(vol);
      audio.volume = vol;
    },
    [audio]
  );

  const clearPendingTimers = useCallback(() => {
    if (playCountTimerRef.current) {
      clearTimeout(playCountTimerRef.current);
      playCountTimerRef.current = null;
    }
    if (cacheDelayTimerRef.current) {
      clearTimeout(cacheDelayTimerRef.current);
      cacheDelayTimerRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (stallTimerRef.current) {
      clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  const playTrackInternalRef = useRef<(track: TrackCell) => Promise<void>>(async () => {});
  const recoverActivePlaybackRef = useRef<(reason: string) => void>(() => {});

  // Pre-resolve & pre-warm the upcoming track so background transitions never stall on network
  const prewarmNextInQueue = useCallback(() => {
    const curQ = queueRef.current;
    const curIdx = queueIndexRef.current;
    if (curQ.length <= 1) return;

    const nextTrack = curQ[(curIdx + 1) % curQ.length];
    if (!nextTrack) return;

    const prewarmVideo = (videoId: string) => {
      if (!videoId || prewarmedVideoIdsRef.current.has(videoId)) return;
      prewarmedVideoIdsRef.current.add(videoId);
      // Keep set bounded
      if (prewarmedVideoIdsRef.current.size > 60) {
        const first = prewarmedVideoIdsRef.current.values().next().value;
        if (first) prewarmedVideoIdsRef.current.delete(first);
      }
      apiFetch(`/api/prewarm?videoId=${encodeURIComponent(videoId)}`).catch(() => {
        prewarmedVideoIdsRef.current.delete(videoId);
      });
    };

    // Check if already cached locally first (if cached, no server prewarm needed)
    resolveCachedAudioPlaybackUrl(nextTrack.id, nextTrack.pinnedVideoId)
      .then((cached) => {
        if (cached) return;

        if (nextTrack.pinnedVideoId) {
          prewarmVideo(nextTrack.pinnedVideoId);
          return;
        }

        const existingCand = prefetchedCandidatesRef.current.get(nextTrack.id);
        if (existingCand?.videoId) {
          prewarmVideo(existingCand.videoId);
          return;
        }

        const nextQuery = `${nextTrack.artist} ${nextTrack.title} audio`;
        apiFetch(`/api/search?q=${encodeURIComponent(nextQuery)}`)
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            const first = data?.candidates?.[0];
            if (first?.videoId) {
              const cand: YouTubeCandidate = {
                videoId: first.videoId,
                title: first.title,
                channel: first.channel,
                durationText: first.durationText || '',
                thumbnailUrl: first.thumbnailUrl || '',
                isPinned: false,
              };
              prefetchedCandidatesRef.current.set(nextTrack.id, cand);
              prewarmVideo(cand.videoId);
            }
          })
          .catch(() => {});
      })
      .catch(() => {});
  }, []);

  const attemptSafePlay = useCallback(
    (requestId: number) => {
      const playPromise = audio.play();
      if (!playPromise) return;

      playPromise
        .then(() => {
          if (requestId !== playRequestIdRef.current) return;
          isTransitioningRef.current = false;
          isRecoveringRef.current = false;
          retryCountRef.current = 0;
          setIsBuffering(false);
          setIsPlaying(true);
          setAudioError(null);

          const track = currentTrackRef.current;
          if (track) {
            syncNativePlaybackState({
              title: track.title,
              artist: track.artist,
              album: track.album,
              isPlaying: true,
              isTransitioning: false,
            });
          }
        })
        .catch((err: unknown) => {
          const e = err as { name?: string };
          if (e?.name === 'AbortError') {
            // Expected when a newer track load supersedes this one
            return;
          }
          if (requestId !== playRequestIdRef.current) return;

          console.warn('[Player] play() rejected:', err);
          if (e?.name === 'NotAllowedError') {
            isTransitioningRef.current = false;
            desiredPlayingRef.current = false;
            setIsBuffering(false);
            setIsPlaying(false);
            setAudioError('Нажмите Play для воспроизведения (ограничение автоплея)');
          } else {
            // Network/media error during play() -> trigger automatic recovery
            recoverActivePlaybackRef.current('play-reject');
          }
        });
    },
    [audio]
  );

  // Initialize HTML5 audio element event listeners (strictly bound to [audio] so nothing ever unmounts mid-play!)
  useEffect(() => {
    const onPlaying = () => {
      if (stallTimerRef.current) {
        clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
      isTransitioningRef.current = false;
      isRecoveringRef.current = false;
      retryCountRef.current = 0;
      setIsPlaying(true);
      setIsBuffering(false);
      setAudioError(null);

      // Restore seek position after a mid-track network recovery
      if (resumePositionRef.current > 2) {
        const targetPos = resumePositionRef.current;
        resumePositionRef.current = 0;
        try {
          if (Number.isFinite(audio.duration) && targetPos < audio.duration - 2) {
            audio.currentTime = targetPos;
          }
        } catch {
          // ignore
        }
      }

      const track = currentTrackRef.current;
      if (track) {
        syncNativePlaybackState({
          title: track.title,
          artist: track.artist,
          album: track.album,
          isPlaying: true,
          isTransitioning: false,
        });
      }
    };

    const onCanPlay = () => {
      // Anti-pause-glitch guard: if user wants playback & browser briefly paused during buffering/metadata load, auto-resume!
      if (
        desiredPlayingRef.current &&
        audio.paused &&
        !audio.ended &&
        !isRecoveringRef.current
      ) {
        attemptSafePlay(playRequestIdRef.current);
      }
    };

    const onPause = () => {
      // Ignore transient pauses caused by track switching or track ending so the OS/Android player NEVER closes between tracks!
      if (isTransitioningRef.current || audio.ended) {
        return;
      }
      // If user still wants playback and we are simply buffering/recovering, keep UI in active/buffering state and auto-resume
      if (desiredPlayingRef.current && (isRecoveringRef.current || audio.readyState < 3)) {
        setIsBuffering(true);
        return;
      }
      setIsPlaying(false);
      const track = currentTrackRef.current;
      if (track) {
        syncNativePlaybackState({
          title: track.title,
          artist: track.artist,
          album: track.album,
          isPlaying: false,
          isTransitioning: false,
        });
      }
    };

    const onWaiting = () => {
      if (desiredPlayingRef.current) {
        setIsBuffering(true);
      }
    };

    const onStalled = () => {
      if (!desiredPlayingRef.current || audio.ended || isRecoveringRef.current) return;
      setIsBuffering(true);
      if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
      stallTimerRef.current = window.setTimeout(() => {
        if (desiredPlayingRef.current && !audio.ended && (audio.readyState < 3 || audio.paused)) {
          recoverActivePlaybackRef.current('stalled');
        }
      }, 10000);
    };

    const onEnded = () => {
      const curQ = queueRef.current;
      if (curQ.length > 0) {
        const nextIdx = (queueIndexRef.current + 1) % curQ.length;
        queueIndexRef.current = nextIdx;
        setQueueIndex(nextIdx);
        const nextTrack = curQ[nextIdx];
        if (nextTrack) {
          // Keep transitioning flag & foreground service alive across track switch!
          isTransitioningRef.current = true;
          desiredPlayingRef.current = true;
          syncNativePlaybackState({
            title: nextTrack.title,
            artist: nextTrack.artist,
            album: nextTrack.album,
            isPlaying: true,
            isTransitioning: true,
          });
          playTrackInternalRef.current(nextTrack);
          return;
        }
      }

      desiredPlayingRef.current = false;
      isTransitioningRef.current = false;
      setIsPlaying(false);
      const track = currentTrackRef.current;
      if (track) {
        syncNativePlaybackState({
          title: track.title,
          artist: track.artist,
          album: track.album,
          isPlaying: false,
          isTransitioning: false,
        });
      }
    };

    const onError = () => {
      // Ignore expected aborts when swapping src to a new track
      if (!audio.src || (audio.error && audio.error.code === MediaError.MEDIA_ERR_ABORTED)) {
        return;
      }
      if (isTransitioningRef.current && audio.readyState === 0 && !desiredPlayingRef.current) {
        return;
      }
      recoverActivePlaybackRef.current(`media-error-${audio.error?.code ?? 'unknown'}`);
    };

    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('loadeddata', onCanPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('stalled', onStalled);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      clearPendingTimers();
      audio.pause();
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('loadeddata', onCanPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('stalled', onStalled);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [audio, attemptSafePlay, clearPendingTimers]);

  const startPlaybackWithCandidate = useCallback(
    (
      track: TrackCell,
      candidate: YouTubeCandidate,
      requestId: number,
      cachedLocalUrl?: string,
      retryNonce?: number
    ) => {
      if (requestId !== playRequestIdRef.current) return;

      clearPendingTimers();
      isTransitioningRef.current = true;
      desiredPlayingRef.current = true;

      setCurrentTrack(track);
      setActiveCandidate(candidate);
      setIsBuffering(!cachedLocalUrl);
      setAudioError(null);
      setPlaybackSource(cachedLocalUrl ? 'cache' : 'server');

      // Keep Android Foreground Service + WakeLock + WifiLock alive during track switch!
      syncNativePlaybackState({
        title: track.title,
        artist: track.artist,
        album: track.album,
        isPlaying: true,
        isTransitioning: true,
      });

      // Debounce play count increment in IndexedDB (only commit if track plays for at least 7 seconds)
      playCountTimerRef.current = window.setTimeout(() => {
        if (requestId !== playRequestIdRef.current) return;
        db.tracks
          .where('id')
          .equals(track.id)
          .modify((t) => {
            t.playCount = (t.playCount || 0) + 1;
            t.lastPlayedAt = Date.now();
          })
          .catch(() => {});

        // Record calm time-tree memory ("heard") for both library and calendar tracks
        let origin: TrackMemoryOrigin | undefined;
        const calMatch = /^cal-(trance|techno|deep_house)-(\d{4})-(\d{2})-/.exec(track.id || '');
        if (calMatch) {
          origin = {
            genre: calMatch[1] as GenreCalendarKey,
            year: Number(calMatch[2]),
            month: Number(calMatch[3]),
            monthKey: `${calMatch[2]}-${calMatch[3]}`,
          };
        }
        recordTrackHeard(
          track.profileId || 'profile_default',
          {
            trackId: track.id,
            title: track.title,
            artist: track.artist,
            album: track.album,
            artworkUrl: track.pinnedThumbnail || candidate?.thumbnailUrl,
          },
          origin
        ).catch(() => {});
      }, 7000);

      const streamEndpoint = getAudioStreamUrl(candidate.videoId, track.profileId);
      const playbackUrl =
        cachedLocalUrl ||
        (retryNonce ? `${streamEndpoint}&_r=${retryNonce}` : streamEndpoint);

      // CRITICAL: Do NOT call audio.pause() or audio.load() before assigning audio.src!
      // Directly swapping src + calling play() keeps Android WebView AudioFocus & MediaSession continuous
      // instead of closing the player notification before every new track.
      audio.src = playbackUrl;
      attemptSafePlay(requestId);

      // Record recent playback timestamp for "Продолжить слушать" shelf
      db.tracks
        .where('id')
        .equals(track.id)
        .modify((t) => {
          t.lastPlayedAt = Date.now();
        })
        .catch(() => {});

      if (cachedLocalUrl) {
        touchCachedTrackPlayed(track.id).catch(() => {});
      } else if (isAutoCacheEnabled() && !track.profileId.startsWith('spot_')) {
        // Delay auto-caching by 5 seconds so it NEVER steals bandwidth or spawns competing /api/stream requests during startup!
        cacheDelayTimerRef.current = window.setTimeout(() => {
          if (requestId !== playRequestIdRef.current) return;
          if (!desiredPlayingRef.current || audio.paused) return;
          cacheTrackAudio(track, candidate, streamEndpoint).catch(() => {});
        }, 5000);
      }

      // Pre-resolve & pre-warm the next track shortly after startup
      window.setTimeout(() => {
        if (requestId === playRequestIdRef.current) {
          prewarmNextInQueue();
        }
      }, 2500);
    },
    [audio, attemptSafePlay, clearPendingTimers, prewarmNextInQueue]
  );

  // Automatic network recovery on stream error/stall (handles background Tailscale/Wi-Fi handoffs)
  useEffect(() => {
    recoverActivePlaybackRef.current = (reason: string) => {
      const track = currentTrackRef.current;
      const cand = activeCandidateRef.current;
      const requestId = playRequestIdRef.current;

      if (!track || !desiredPlayingRef.current) return;

      const nextAttempt = retryCountRef.current + 1;
      if (nextAttempt > MAX_AUTO_RETRIES) {
        isRecoveringRef.current = false;
        isTransitioningRef.current = false;
        setIsBuffering(false);
        setIsPlaying(false);
        setAudioError(
          'Сбой сети при загрузке трека. Проверьте Tailscale / интернет или нажмите «Повторить».'
        );
        syncNativePlaybackState({
          title: track.title,
          artist: track.artist,
          album: track.album,
          isPlaying: false,
          isTransitioning: false,
        });
        return;
      }

      retryCountRef.current = nextAttempt;
      isRecoveringRef.current = true;
      isTransitioningRef.current = true;
      if (Number.isFinite(audio.currentTime) && audio.currentTime > 2) {
        resumePositionRef.current = audio.currentTime;
      }

      setIsBuffering(true);
      setAudioError(null);
      console.warn(
        `[Player] Auto-recovering "${track.title}" (attempt ${nextAttempt}/${MAX_AUTO_RETRIES}, reason=${reason})`
      );

      syncNativePlaybackState({
        title: track.title,
        artist: track.artist,
        album: track.album,
        isPlaying: true,
        isTransitioning: true,
      });

      const backoffMs = nextAttempt === 1 ? 800 : nextAttempt === 2 ? 1800 : 3200;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);

      retryTimerRef.current = window.setTimeout(async () => {
        if (requestId !== playRequestIdRef.current || !desiredPlayingRef.current) return;

        // 1. Check if track finished caching locally in the meantime
        try {
          const cached = await resolveCachedAudioPlaybackUrl(
            track.id,
            cand?.videoId || track.pinnedVideoId
          );
          if (requestId !== playRequestIdRef.current) return;
          if (cached && cand) {
            startPlaybackWithCandidate(track, cand, requestId, cached.url);
            return;
          }
        } catch {
          // ignore
        }

        // 2. Re-probe active server & allow automatic fallback (Tailscale -> Funnel -> LAN)
        try {
          await checkAndEnsureConnection(true);
        } catch {
          // ignore
        }
        if (requestId !== playRequestIdRef.current || !desiredPlayingRef.current) return;

        // 3. Restart stream with fresh URL / retry nonce
        if (cand) {
          startPlaybackWithCandidate(track, cand, requestId, undefined, Date.now());
        } else {
          playTrackInternalRef.current(track);
        }
      }, backoffMs);
    };
  }, [audio, startPlaybackWithCandidate]);

  const playTrackInternal = useCallback(
    async (track: TrackCell) => {
      const requestId = ++playRequestIdRef.current;

      // Abort in-flight network search if any
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      clearPendingTimers();
      isTransitioningRef.current = true;
      desiredPlayingRef.current = true;
      isRecoveringRef.current = false;
      retryCountRef.current = 0;
      resumePositionRef.current = 0;

      setCurrentTrack(track);
      setIsBuffering(true);
      setAudioError(null);

      // Immediately inform Android Foreground Service that a track transition is underway
      syncNativePlaybackState({
        title: track.title,
        artist: track.artist,
        album: track.album,
        isPlaying: true,
        isTransitioning: true,
      });

      // 1. Check local device cache FIRST (instant start & full offline support!)
      try {
        const cached = await resolveCachedAudioPlaybackUrl(track.id, track.pinnedVideoId);
        if (requestId !== playRequestIdRef.current) return;
        if (cached) {
          const cachedCandidate: YouTubeCandidate = {
            videoId: cached.entry.videoId,
            title: track.pinnedTitle || cached.entry.title || track.title,
            channel: track.pinnedChannel || cached.entry.artist || track.artist,
            durationText: track.pinnedDuration || cached.entry.durationText || '',
            thumbnailUrl:
              cached.entry.thumbnailUrl ||
              track.pinnedThumbnail ||
              getVideoThumbnailUrl(cached.entry.videoId) ||
              '',
            isPinned: Boolean(track.pinnedVideoId),
          };
          startPlaybackWithCandidate(track, cachedCandidate, requestId, cached.url);
          return;
        }
      } catch {
        // Proceed to server streaming
      }

      // 2. Strategy: Pinned version vs Prefetched candidate vs Auto Match over server
      if (track.pinnedVideoId) {
        const candidate: YouTubeCandidate = {
          videoId: track.pinnedVideoId,
          title: track.pinnedTitle || track.title,
          channel: track.pinnedChannel || track.artist,
          durationText: track.pinnedDuration || '',
          thumbnailUrl:
            track.pinnedThumbnail || getVideoThumbnailUrl(track.pinnedVideoId) || '',
          isPinned: true,
        };
        startPlaybackWithCandidate(track, candidate, requestId);
        return;
      }

      const prefetched = prefetchedCandidatesRef.current.get(track.id);
      if (prefetched?.videoId) {
        const cachedByVid = await resolveCachedAudioPlaybackUrl(track.id, prefetched.videoId);
        if (requestId !== playRequestIdRef.current) return;
        startPlaybackWithCandidate(track, prefetched, requestId, cachedByVid?.url);
        return;
      }

      // Query search candidate over Tailscale / API server (with 1 automatic reconnect retry!)
      const fetchCandidate = async (): Promise<YouTubeCandidate> => {
        const query = `${track.artist} ${track.title} audio`;
        const res = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Ошибка поиска: ${res.statusText}`);
        const data = await res.json();
        const first = data.candidates?.[0];
        if (!first?.videoId) {
          throw new Error('Трек не найден на сервере');
        }
        return {
          videoId: first.videoId,
          title: first.title,
          channel: first.channel,
          durationText: first.durationText || '',
          thumbnailUrl: first.thumbnailUrl || '',
          isPinned: false,
        };
      };

      try {
        let candidate: YouTubeCandidate;
        try {
          candidate = await fetchCandidate();
        } catch (firstErr: unknown) {
          if (firstErr instanceof Error && firstErr.name === 'AbortError') {
            throw firstErr;
          }
          // Network hiccup during background track switch? Re-ensure server connection and retry once!
          await checkAndEnsureConnection(true);
          if (requestId !== playRequestIdRef.current) return;
          candidate = await fetchCandidate();
        }

        if (requestId !== playRequestIdRef.current) return;
        prefetchedCandidatesRef.current.set(track.id, candidate);

        const cachedByVid = await resolveCachedAudioPlaybackUrl(track.id, candidate.videoId);
        if (requestId !== playRequestIdRef.current) return;
        startPlaybackWithCandidate(track, candidate, requestId, cachedByVid?.url);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        if (requestId !== playRequestIdRef.current) return;

        isTransitioningRef.current = false;
        const errorMsg =
          err instanceof Error ? err.message : 'Ошибка подключения к серверу';
        setAudioError(errorMsg);
        setIsBuffering(false);
        setIsPlaying(false);
        syncNativePlaybackState({
          title: track.title,
          artist: track.artist,
          album: track.album,
          isPlaying: false,
          isTransitioning: false,
        });
      }
    },
    [clearPendingTimers, startPlaybackWithCandidate]
  );

  // Explicit one-tap download to local device cache (works even without playing)
  const downloadTrackToCache = useCallback(async (track: TrackCell): Promise<boolean> => {
    try {
      let candidate: YouTubeCandidate | null = null;
      if (track.pinnedVideoId) {
        candidate = {
          videoId: track.pinnedVideoId,
          title: track.pinnedTitle || track.title,
          channel: track.pinnedChannel || track.artist,
          durationText: track.pinnedDuration || '',
          thumbnailUrl:
            track.pinnedThumbnail || getVideoThumbnailUrl(track.pinnedVideoId) || '',
          isPinned: true,
        };
      } else {
        const query = `${track.artist} ${track.title} audio`;
        const res = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`);
        if (!res.ok) return false;
        const data = await res.json();
        const first = data.candidates?.[0];
        if (!first?.videoId) return false;
        candidate = {
          videoId: first.videoId,
          title: first.title,
          channel: first.channel,
          durationText: first.durationText || '',
          thumbnailUrl: first.thumbnailUrl || getVideoThumbnailUrl(first.videoId) || '',
          isPinned: false,
        };
      }

      const streamUrl = getAudioStreamUrl(candidate.videoId, track.profileId);
      const saved = await cacheTrackAudio(track, candidate, streamUrl);
      return Boolean(saved);
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    playTrackInternalRef.current = playTrackInternal;
  }, [playTrackInternal]);

  const playTrack = useCallback(
    (track: TrackCell, newQueue?: TrackCell[], startIndex?: number) => {
      if (newQueue) {
        originalQueueRef.current = newQueue;
        if (isShuffle) {
          const others = newQueue.filter((t) => t.id !== track.id);
          const shuffled = [track, ...fisherYatesShuffle(others)];
          setQueue(shuffled);
          queueRef.current = shuffled;
          setQueueIndex(0);
          queueIndexRef.current = 0;
        } else {
          setQueue(newQueue);
          queueRef.current = newQueue;
          let resolvedIdx = 0;
          if (
            typeof startIndex === 'number' &&
            startIndex >= 0 &&
            startIndex < newQueue.length &&
            newQueue[startIndex].id === track.id
          ) {
            resolvedIdx = startIndex;
          } else {
            const idx = newQueue.findIndex((t) => t.id === track.id);
            resolvedIdx = idx >= 0 ? idx : 0;
          }
          setQueueIndex(resolvedIdx);
          queueIndexRef.current = resolvedIdx;
        }
      }
      playTrackInternal(track);
    },
    [isShuffle, playTrackInternal]
  );

  // Header "Shuffle Play" action
  const shuffleAndPlay = useCallback(
    (tracks: TrackCell[]) => {
      if (!tracks || tracks.length === 0) return;

      originalQueueRef.current = tracks;
      setIsShuffle(true);

      const startIndex = Math.floor(Math.random() * tracks.length);
      const startTrack = tracks[startIndex];
      const otherTracks = tracks.filter((_, idx) => idx !== startIndex);
      const shuffledOthers = fisherYatesShuffle(otherTracks);

      const newQueue = [startTrack, ...shuffledOthers];
      setQueue(newQueue);
      queueRef.current = newQueue;
      setQueueIndex(0);
      queueIndexRef.current = 0;

      playTrackInternal(startTrack);
    },
    [playTrackInternal]
  );

  // Bottom player bar "Shuffle Toggle"
  const toggleShuffle = useCallback(() => {
    const curQ = queueRef.current;
    if (curQ.length === 0) return;

    if (!isShuffle) {
      if (originalQueueRef.current.length === 0) {
        originalQueueRef.current = curQ;
      }
      const current = currentTrack;
      if (current) {
        const others = originalQueueRef.current.filter((t) => t.id !== current.id);
        const shuffled = [current, ...fisherYatesShuffle(others)];
        setQueue(shuffled);
        queueRef.current = shuffled;
        setQueueIndex(0);
        queueIndexRef.current = 0;
      } else {
        const shuffled = fisherYatesShuffle(curQ);
        setQueue(shuffled);
        queueRef.current = shuffled;
      }
      setIsShuffle(true);
    } else {
      const orig = originalQueueRef.current;
      if (orig && orig.length > 0) {
        const current = currentTrack;
        let newIdx = 0;
        if (current) {
          const foundIdx = orig.findIndex((t) => t.id === current.id);
          if (foundIdx >= 0) newIdx = foundIdx;
        }
        setQueue(orig);
        queueRef.current = orig;
        setQueueIndex(newIdx);
        queueIndexRef.current = newIdx;
      }
      setIsShuffle(false);
    }
  }, [isShuffle, currentTrack]);

  const playFromQueue = useCallback(
    (index: number) => {
      const curQ = queueRef.current;
      if (index < 0 || index >= curQ.length) return;
      setQueueIndex(index);
      queueIndexRef.current = index;
      const track = curQ[index];
      if (track) {
        playTrackInternal(track);
      }
    },
    [playTrackInternal]
  );

  const toggleQueueView = useCallback(() => {
    setIsQueueView((prev) => !prev);
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    const curQ = queueRef.current;
    if (index < 0 || index >= curQ.length) return;
    const removedTrack = curQ[index];
    const newQ = curQ.filter((_, i) => i !== index);
    setQueue(newQ);
    queueRef.current = newQ;
    originalQueueRef.current = originalQueueRef.current.filter((t) => t.id !== removedTrack.id);

    if (index < queueIndexRef.current) {
      const nextIdx = Math.max(0, queueIndexRef.current - 1);
      setQueueIndex(nextIdx);
      queueIndexRef.current = nextIdx;
    } else if (index === queueIndexRef.current) {
      if (newQ.length === 0) {
        setQueueIndex(0);
        queueIndexRef.current = 0;
      } else if (index >= newQ.length) {
        setQueueIndex(newQ.length - 1);
        queueIndexRef.current = newQ.length - 1;
      }
    }
  }, []);

  const clearQueue = useCallback(() => {
    if (currentTrack) {
      setQueue([currentTrack]);
      queueRef.current = [currentTrack];
      setQueueIndex(0);
      queueIndexRef.current = 0;
      originalQueueRef.current = [currentTrack];
    } else {
      setQueue([]);
      queueRef.current = [];
      setQueueIndex(0);
      queueIndexRef.current = 0;
      originalQueueRef.current = [];
      stopNativePlaybackService();
    }
  }, [currentTrack]);

  const playCandidateForTrack = useCallback(
    (track: TrackCell, candidate: YouTubeCandidate) => {
      const requestId = ++playRequestIdRef.current;
      startPlaybackWithCandidate(track, candidate, requestId);
    },
    [startPlaybackWithCandidate]
  );

  const retryCurrentTrack = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    retryCountRef.current = 0;
    isRecoveringRef.current = false;
    setAudioError(null);
    playTrackInternal(track);
  }, [playTrackInternal]);

  const pauseExplicitly = useCallback(() => {
    desiredPlayingRef.current = false;
    isTransitioningRef.current = false;
    isRecoveringRef.current = false;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    audio.pause();
    setIsPlaying(false);
    setIsBuffering(false);
    const track = currentTrackRef.current;
    if (track) {
      syncNativePlaybackState({
        title: track.title,
        artist: track.artist,
        album: track.album,
        isPlaying: false,
        isTransitioning: false,
      });
    }
  }, [audio]);

  const resumeExplicitly = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    desiredPlayingRef.current = true;
    setAudioError(null);
    if (!audio.src || audio.error) {
      playTrackInternal(track);
      return;
    }
    attemptSafePlay(playRequestIdRef.current);
  }, [audio, attemptSafePlay, playTrackInternal]);

  const togglePlayPause = useCallback(() => {
    if (!currentTrackRef.current) return;
    triggerLightHaptic();
    if (audio.paused && !isTransitioningRef.current) {
      resumeExplicitly();
    } else {
      pauseExplicitly();
    }
  }, [audio, pauseExplicitly, resumeExplicitly]);

  const playNext = useCallback(() => {
    const curQ = queueRef.current;
    if (curQ.length === 0) return;
    triggerLightHaptic();
    const nextIdx = (queueIndexRef.current + 1) % curQ.length;
    queueIndexRef.current = nextIdx;
    setQueueIndex(nextIdx);
    const track = curQ[nextIdx];
    if (track) {
      playTrackInternal(track);
    }
  }, [playTrackInternal]);

  const playPrevious = useCallback(() => {
    const curQ = queueRef.current;
    if (curQ.length === 0) return;
    triggerLightHaptic();
    const prevIdx = queueIndexRef.current - 1 < 0 ? curQ.length - 1 : queueIndexRef.current - 1;
    queueIndexRef.current = prevIdx;
    setQueueIndex(prevIdx);
    const track = curQ[prevIdx];
    if (track) {
      playTrackInternal(track);
    }
  }, [playTrackInternal]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!Number.isFinite(seconds) || isNaN(seconds) || seconds < 0) return;
      try {
        audio.currentTime = seconds;
      } catch (err) {
        console.warn('seekTo error:', err);
      }
    },
    [audio]
  );

  const shuffleQueue = useCallback(() => {
    if (!isShuffle) {
      toggleShuffle();
    } else {
      const curQ = queueRef.current;
      const current = currentTrack;
      if (current) {
        const others = curQ.filter((t) => t.id !== current.id);
        const reshuffled = [current, ...fisherYatesShuffle(others)];
        setQueue(reshuffled);
        queueRef.current = reshuffled;
        setQueueIndex(0);
        queueIndexRef.current = 0;
      } else {
        const reshuffled = fisherYatesShuffle(curQ);
        setQueue(reshuffled);
        queueRef.current = reshuffled;
      }
    }
  }, [isShuffle, toggleShuffle, currentTrack]);

  // Listen for native Android notification / audio focus remote actions
  useEffect(() => {
    return subscribeNativeRemoteActions((action) => {
      if (action === 'play') {
        resumeExplicitly();
      } else if (action === 'pause') {
        pauseExplicitly();
      } else if (action === 'toggle') {
        togglePlayPause();
      } else if (action === 'next') {
        playNext();
      } else if (action === 'previous') {
        playPrevious();
      } else if (action === 'stop') {
        pauseExplicitly();
        stopNativePlaybackService();
      }
    });
  }, [pauseExplicitly, playNext, playPrevious, resumeExplicitly, togglePlayPause]);

  // Update MediaSession API for OS controls (Windows, macOS, Mobile)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;

    const artworkUrl =
      proxyThumbnailUrl(activeCandidate?.thumbnailUrl) ||
      getVideoThumbnailUrl(activeCandidate?.videoId || currentTrack.pinnedVideoId) ||
      '';

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: artworkUrl
          ? [{ src: artworkUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
    } catch {
      // ignore MediaMetadata errors on older WebViews
    }

    navigator.mediaSession.setActionHandler('play', () => {
      resumeExplicitly();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      pauseExplicitly();
    });
    navigator.mediaSession.setActionHandler('nexttrack', () => {
      playNext();
    });
    navigator.mediaSession.setActionHandler('previoustrack', () => {
      playPrevious();
    });
    try {
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          seekTo(details.seekTime);
        }
      });
    } catch {
      // ignore unsupported action
    }
  }, [
    currentTrack,
    activeCandidate,
    pauseExplicitly,
    playNext,
    playPrevious,
    resumeExplicitly,
    seekTo,
  ]);

  useEffect(() => {
    if ('mediaSession' in navigator) {
      // Keep playbackState as 'playing' during seamless track transitions so OS/Android never tears down the player!
      navigator.mediaSession.playbackState =
        isPlaying || isTransitioningRef.current ? 'playing' : 'paused';
    }
  }, [isPlaying, isBuffering]);

  const contextValue = useMemo(
    () => ({
      currentTrack,
      activeCandidate,
      playbackSource,
      cachingTrackIds,
      isPlaying,
      isBuffering,
      queue,
      queueIndex,
      isShuffle,
      isQueueView,
      setIsQueueView,
      toggleQueueView,
      volume,
      setVolume,
      playTrack,
      shuffleAndPlay,
      playFromQueue,
      playCandidateForTrack,
      downloadTrackToCache,
      togglePlayPause,
      playNext,
      playPrevious,
      retryCurrentTrack,
      seekTo,
      toggleShuffle,
      shuffleQueue,
      removeFromQueue,
      clearQueue,
      audioError,
    }),
    [
      currentTrack,
      activeCandidate,
      playbackSource,
      cachingTrackIds,
      isPlaying,
      isBuffering,
      queue,
      queueIndex,
      isShuffle,
      isQueueView,
      setIsQueueView,
      toggleQueueView,
      volume,
      setVolume,
      playTrack,
      shuffleAndPlay,
      playFromQueue,
      playCandidateForTrack,
      downloadTrackToCache,
      togglePlayPause,
      playNext,
      playPrevious,
      retryCurrentTrack,
      seekTo,
      toggleShuffle,
      shuffleQueue,
      removeFromQueue,
      clearQueue,
      audioError,
    ]
  );

  return (
    <PlayerContext.Provider value={contextValue}>
      <PlayerTimeProvider
        audio={audio}
        activeCandidate={activeCandidate}
        currentTrack={currentTrack}
        onApproachingEnd={prewarmNextInQueue}
      >
        {children}
      </PlayerTimeProvider>
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) throw new Error('usePlayer must be used within PlayerProvider');
  return context;
}

export function usePlayerTime() {
  return useContext(PlayerTimeContext);
}
