import React, { memo } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Volume2,
  VolumeX,
  Pin,
  ListMusic,
  ChevronDown,
  ChevronUp,
  FolderPlus,
  Heart,
  HardDrive,
  RefreshCw,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../player/playerContext';
import type { TrackCell } from '../types';
import { VinylDisc } from './VinylDisc';
import { getTrackArtworkUrl, getVinylPalette, proxyThumbnailUrl } from '../utils/coverArt';

interface BottomPlayerBarProps {
  onShareTrack?: (track: TrackCell) => void;
  onAddToPlaylist?: (track: TrackCell) => void;
  onToggleFavorite?: (trackId: string) => void;
  onSelectArtist?: (artistName: string) => void;
  isPublicMode?: boolean;
}

export const BottomPlayerBar: React.FC<BottomPlayerBarProps> = memo(function BottomPlayerBar({
  onAddToPlaylist,
  onToggleFavorite,
  onSelectArtist,
  isPublicMode = false,
}) {
  const {
    currentTrack,
    activeCandidate,
    playbackSource,
    cachingTrackIds,
    isPlaying,
    isBuffering,
    togglePlayPause,
    playNext,
    playPrevious,
    retryCurrentTrack,
    seekTo,
    isShuffle,
    toggleShuffle,
    isQueueView,
    toggleQueueView,
    queue,
    volume,
    setVolume,
    audioError,
  } = usePlayer();

  const { currentTime, duration, progressPercent } = usePlayerTime();

  if (!currentTrack) return null;

  const artworkUrl =
    proxyThumbnailUrl(activeCandidate?.thumbnailUrl) || getTrackArtworkUrl(currentTrack);
  const palette = getVinylPalette(`${currentTrack.artist}|${currentTrack.title}`);

  const formatTime = (secs: number) => {
    if (!Number.isFinite(secs) || isNaN(secs) || secs <= 0) {
      return '0:00';
    }
    const totalSeconds = Math.floor(secs);
    const hours = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const remaining = totalSeconds % 60;
    if (hours > 0) {
      return `${hours}:${mins < 10 ? '0' : ''}${mins}:${remaining < 10 ? '0' : ''}${remaining}`;
    }
    return `${mins}:${remaining < 10 ? '0' : ''}${remaining}`;
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const clickX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const targetSeconds = (clickX / rect.width) * duration;
    seekTo(Math.max(0, Math.min(duration, targetSeconds)));
  };

  return (
    <div
      className="fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.09] bg-[#0D0D11]/94 backdrop-blur-2xl shadow-[0_-12px_40px_rgba(0,0,0,0.65)] max-w-full overflow-x-clip"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {/* Full-width mobile-safe error banner (never overflows transport controls) */}
      {audioError && (
        <div className="px-3 sm:px-5 py-1.5 bg-rose-950/85 border-b border-rose-500/30 flex items-center justify-between gap-2 text-[11px] text-rose-200">
          <span className="truncate font-medium">⚠️ {audioError}</span>
          <button
            onClick={retryCurrentTrack}
            className="px-2.5 py-0.5 rounded-full bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/40 text-rose-100 font-bold shrink-0 cursor-pointer transition-colors"
          >
            Повторить
          </button>
        </div>
      )}

      {/* Subtle Ambient Glow Line from Active Track */}
      <div
        className="absolute inset-x-0 top-0 h-20 opacity-15 pointer-events-none transition-all duration-1000"
        style={{
          background: `radial-gradient(ellipse at 25% 0%, ${palette.primary}, transparent 65%)`,
        }}
      />

      {/* Tactile Progress Scrubber (larger invisible touch target on mobile) */}
      <div
        onClick={handleSeek}
        className="w-full py-1.5 -mt-1.5 cursor-pointer group relative"
      >
        <div className="w-full h-1.5 bg-white/[0.08] group-hover:h-2 transition-all relative">
          <div
            className="h-full bg-gradient-to-r from-[#E8FF47] to-[#F59E0B] transition-[width] duration-150 ease-linear relative"
            style={{ width: `${progressPercent}%` }}
          >
            <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3.5 h-3.5 bg-[#E8FF47] border-2 border-[#09090B] rounded-full shadow-lg opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>
      </div>

      <div className="relative z-10 px-2.5 sm:px-5 py-2 sm:py-2.5 flex items-center justify-between gap-2 max-w-7xl mx-auto">
        {/* Left: Spinning Mini Vinyl & Track Info */}
        <div className="flex-1 min-w-0 flex items-center justify-start">
          <div
            onClick={toggleQueueView}
            className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 w-full max-w-full sm:max-w-xs cursor-pointer group select-none"
            title={isQueueView ? 'Свернуть очередь' : 'Открыть очередь воспроизведения'}
          >
            <div className="relative shrink-0">
              <VinylDisc
                artworkUrl={artworkUrl}
                title={currentTrack.title}
                artist={currentTrack.artist}
                isPlaying={isPlaying && !isBuffering}
                size="sm"
              />
              {isBuffering && (
                <div className="absolute inset-0 rounded-full bg-black/60 flex items-center justify-center">
                  <div className="w-4 h-4 border-2 border-[#E8FF47] border-t-transparent rounded-full animate-spin" />
                </div>
              )}
              <div className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-[#E8FF47]">
                {isQueueView ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <h4 className="text-xs sm:text-sm font-bold text-[#F5F5F0] group-hover:text-[#E8FF47] transition-colors truncate">
                {currentTrack.title}
              </h4>
              <div className="flex items-center space-x-1.5 text-[11px] sm:text-xs text-zinc-400 min-w-0">
                {onSelectArtist ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectArtist(currentTrack.artist);
                    }}
                    className="truncate max-w-full text-left hover:text-[#E8FF47] hover:underline transition-colors cursor-pointer"
                    title={`Открыть страницу артиста ${currentTrack.artist}`}
                  >
                    {currentTrack.artist}
                  </button>
                ) : (
                  <span className="truncate">{currentTrack.artist}</span>
                )}
                {!isPublicMode && playbackSource === 'cache' ? (
                  <span className="hidden xs:inline-flex sm:inline-flex items-center space-x-0.5 text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded-md border border-emerald-500/30 shrink-0">
                    <HardDrive className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">Оффлайн</span>
                  </span>
                ) : !isPublicMode && cachingTrackIds.has(currentTrack.id) ? (
                  <span className="hidden sm:inline-flex items-center space-x-0.5 text-[10px] font-semibold text-[#E8FF47] bg-[#E8FF47]/10 px-1.5 py-0.5 rounded-md border border-[#E8FF47]/30 shrink-0">
                    <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                    <span>Кэш...</span>
                  </span>
                ) : currentTrack.pinnedVideoId ? (
                  <span className="text-amber-300/90 font-medium shrink-0 hidden sm:flex items-center space-x-0.5">
                    <span className="text-zinc-600 mr-1">•</span>
                    <Pin className="w-2.5 h-2.5 fill-current" />
                    <span>Pinned</span>
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {/* Center: Transport Controls */}
        <div className="shrink-0 flex flex-col items-center space-y-1">
          <div className="flex items-center space-x-1.5 sm:space-x-5">
            <button
              onClick={toggleShuffle}
              className={`w-7 h-7 transition-all cursor-pointer hidden sm:flex items-center justify-center rounded-full ${
                isShuffle
                  ? 'text-[#E8FF47] bg-[#E8FF47]/15'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
              title={isShuffle ? 'Shuffle включен' : 'Включить Shuffle'}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              onClick={playPrevious}
              className="w-8 h-8 flex items-center justify-center text-zinc-300 hover:text-white transition-colors cursor-pointer shrink-0"
              title="Предыдущий трек"
            >
              <SkipBack className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
            </button>

            <button
              onClick={togglePlayPause}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] flex items-center justify-center shadow-lg shadow-[#E8FF47]/25 transition-transform active:scale-95 cursor-pointer shrink-0"
              title={isPlaying ? 'Пауза' : 'Воспроизвести'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
              ) : (
                <Play className="w-4 h-4 sm:w-5 sm:h-5 ml-0.5 fill-current" />
              )}
            </button>

            <button
              onClick={playNext}
              className="w-8 h-8 flex items-center justify-center text-zinc-300 hover:text-white transition-colors cursor-pointer shrink-0"
              title="Следующий трек"
            >
              <SkipForward className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
            </button>

            <div className="w-7 h-7 hidden sm:block pointer-events-none" aria-hidden="true" />
          </div>

          <div className="text-[11px] font-mono-tabular text-zinc-500 hidden sm:flex items-center justify-center select-none">
            <span className="w-12 text-right text-zinc-300">{formatTime(currentTime)}</span>
            <span className="mx-1.5 text-zinc-600">/</span>
            <span className="w-12 text-left">{formatTime(duration)}</span>
          </div>
        </div>

        {/* Right: Actions, Volume & Queue */}
        <div className="shrink-0 sm:flex-1 sm:basis-0 min-w-0 flex items-center justify-end space-x-0.5 sm:space-x-2">
          {onAddToPlaylist && currentTrack && (
            <button
              onClick={() => onAddToPlaylist(currentTrack)}
              className="hidden sm:inline-flex p-2 rounded-xl text-zinc-400 hover:text-[#E8FF47] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
              title="Добавить в плейлист"
            >
              <FolderPlus className="w-4 h-4" />
            </button>
          )}

          {onToggleFavorite && currentTrack && (
            <button
              onClick={() => onToggleFavorite(currentTrack.id)}
              className={`p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer flex shrink-0 ${
                currentTrack.isFavorite
                  ? 'text-rose-400 hover:text-rose-300'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title={currentTrack.isFavorite ? 'Убрать из избранного' : 'В избранное'}
            >
              <Heart className={`w-4 h-4 ${currentTrack.isFavorite ? 'fill-rose-400' : ''}`} />
            </button>
          )}

          <button
            onClick={toggleQueueView}
            className={`p-1.5 sm:p-2 rounded-xl transition-all cursor-pointer hidden sm:flex items-center space-x-1.5 shrink-0 ${
              isQueueView
                ? 'text-[#E8FF47] bg-[#E8FF47]/15 border border-[#E8FF47]/35'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
            }`}
            title={isQueueView ? 'Свернуть очередь' : `Очередь (${queue.length})`}
          >
            {isQueueView ? <ChevronDown className="w-4 h-4" /> : <ListMusic className="w-4 h-4" />}
            {queue.length > 0 && (
              <span className="text-[10px] font-mono-tabular font-bold leading-none hidden sm:inline">
                {queue.length}
              </span>
            )}
          </button>

          <div className="hidden md:flex items-center space-x-2 pl-1">
            <button
              onClick={() => setVolume(volume > 0 ? 0 : 0.8)}
              className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-20 accent-[#E8FF47] cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
});
