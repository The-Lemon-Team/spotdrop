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

interface BottomPlayerBarProps {
  onShareTrack?: (track: TrackCell) => void;
  onAddToPlaylist?: (track: TrackCell) => void;
  onToggleFavorite?: (trackId: string) => void;
}

export const BottomPlayerBar: React.FC<BottomPlayerBarProps> = memo(function BottomPlayerBar({
  onAddToPlaylist,
  onToggleFavorite,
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
      className="fixed bottom-0 inset-x-0 z-40 bg-[#161822] border-t border-[#2B2F42] shadow-2xl backdrop-blur-md"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {/* Clickable Progress Bar */}
      <div
        onClick={handleSeek}
        className="w-full h-1.5 bg-[#2B2F42] hover:h-2 transition-all cursor-pointer group relative"
      >
        <div
          className="h-full bg-[#00E5FF] transition-[width] duration-150 ease-linear relative"
          style={{ width: `${progressPercent}%` }}
        >
          <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full shadow-md opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </div>

      <div className="px-3 sm:px-4 py-2.5 flex items-center justify-between max-w-7xl mx-auto">
        {/* Left: Track Info & Artwork (Click cover or title to expand/collapse playlist) */}
        <div className="flex-1 min-w-0 flex items-center justify-start pr-2">
          <div
            onClick={toggleQueueView}
            className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 max-w-full sm:max-w-xs cursor-pointer group select-none"
            title={isQueueView ? 'Свернуть треклист' : 'Открыть треклист (кликните на обложку)'}
          >
            <div className="relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden shrink-0 border border-[#2B2F42] group-hover:border-[#00E5FF]/60 bg-[#0D0E15] transition-colors">
              {activeCandidate?.thumbnailUrl ? (
                <img
                  src={activeCandidate.thumbnailUrl}
                  alt=""
                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                  loading="lazy"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xl">🎵</div>
              )}
              {isBuffering && (
                <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                  <div className="w-4 h-4 border-2 border-[#00E5FF] border-t-transparent rounded-full animate-spin" />
                </div>
              )}
              {/* Expand indicator icon on hover */}
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-[#00E5FF]">
                {isQueueView ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-semibold text-[#F3F4F6] group-hover:text-[#00E5FF] transition-colors truncate">
                {currentTrack.title}
              </h4>
              <div className="flex items-center space-x-1.5 text-xs text-[#B2B9C8]">
                <span className="truncate">{currentTrack.artist}</span>
                {playbackSource === 'cache' ? (
                  <span className="inline-flex items-center space-x-0.5 text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded border border-emerald-500/30 shrink-0">
                    <HardDrive className="w-2.5 h-2.5" />
                    <span>Кэш</span>
                  </span>
                ) : cachingTrackIds.has(currentTrack.id) ? (
                  <span className="inline-flex items-center space-x-0.5 text-[10px] font-semibold text-[#00E5FF] bg-[#00E5FF]/15 px-1.5 py-0.5 rounded border border-[#00E5FF]/30 shrink-0">
                    <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                    <span>Кэш...</span>
                  </span>
                ) : currentTrack.pinnedVideoId ? (
                  <span className="text-[#00E5FF] font-medium shrink-0 hidden sm:flex items-center space-x-0.5">
                    <span className="text-[#8E95A5] mr-1.5">•</span>
                    <Pin className="w-2.5 h-2.5 fill-current" />
                    <span>Pinned</span>
                  </span>
                ) : (
                  <span className="text-[#8E95A5] shrink-0 hidden sm:inline">
                    <span className="text-[#8E95A5] mr-1.5">•</span>
                    Auto
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Center: Playback Controls */}
        <div className="shrink-0 flex flex-col items-center space-y-1 px-1 sm:px-2">
          <div className="flex items-center space-x-2 sm:space-x-5">
            <button
              onClick={toggleShuffle}
              className={`w-7 h-7 transition-all cursor-pointer hidden sm:flex items-center justify-center rounded-lg ${
                isShuffle
                  ? 'text-[#00E5FF] bg-[#00E5FF]/15 shadow-[0_0_12px_rgba(0,229,255,0.25)]'
                  : 'text-[#8E95A5] hover:text-[#00E5FF]'
              }`}
              title={isShuffle ? 'Shuffle включен (нажмите для выключения)' : 'Shuffle выключен (нажмите для включения)'}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              onClick={playPrevious}
              className="w-8 h-8 flex items-center justify-center text-[#B2B9C8] hover:text-[#F3F4F6] transition-colors cursor-pointer shrink-0"
              title="Previous"
            >
              <SkipBack className="w-5 h-5 fill-current" />
            </button>

            <button
              onClick={togglePlayPause}
              className="w-10 h-10 rounded-full bg-[#00E5FF] hover:bg-[#00E5FF]/90 text-[#0D0E15] flex items-center justify-center shadow-lg shadow-[#00E5FF]/20 transition-transform active:scale-95 cursor-pointer shrink-0"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 ml-0.5 fill-current" />
              )}
            </button>

            <button
              onClick={playNext}
              className="w-8 h-8 flex items-center justify-center text-[#B2B9C8] hover:text-[#F3F4F6] transition-colors cursor-pointer shrink-0"
              title="Next"
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>

            {/* Balancing placeholder matching Shuffle button width (desktop only) */}
            <div className="w-7 h-7 hidden sm:block pointer-events-none" aria-hidden="true" />
          </div>

          {audioError ? (
            <div className="text-[11px] text-[#FF2E93] font-semibold truncate max-w-xs text-center">
              ⚠️ {audioError}
            </div>
          ) : (
            <div className="text-[11px] font-mono text-[#8E95A5] hidden sm:flex items-center justify-center tabular-nums select-none">
              <span className="w-14 text-right">{formatTime(currentTime)}</span>
              <span className="mx-1.5 text-[#8E95A5]/60">/</span>
              <span className="w-14 text-left">{formatTime(duration)}</span>
            </div>
          )}
        </div>

        {/* Right: Actions, Volume & Queue (Desktop/Mobile) */}
        <div className="shrink-0 sm:flex-1 sm:basis-0 min-w-0 flex items-center justify-end space-x-1 sm:space-x-2">
          {onAddToPlaylist && currentTrack && (
            <button
              onClick={() => onAddToPlaylist(currentTrack)}
              className="p-2 rounded-xl text-[#8E95A5] hover:text-[#00E5FF] hover:bg-[#2B2F42]/50 transition-colors cursor-pointer shrink-0"
              title="Добавить в плейлист"
            >
              <FolderPlus className="w-4 h-4" />
            </button>
          )}

          {onToggleFavorite && currentTrack && (
            <button
              onClick={() => onToggleFavorite(currentTrack.id)}
              className={`p-2 rounded-xl transition-colors cursor-pointer hidden sm:flex shrink-0 ${
                currentTrack.isFavorite
                  ? 'text-[#FF2E93] hover:text-[#FF2E93]/80'
                  : 'text-[#8E95A5] hover:text-white'
              }`}
              title={currentTrack.isFavorite ? 'Удалить из избранного' : 'В избранное'}
            >
              <Heart className={`w-4 h-4 ${currentTrack.isFavorite ? 'fill-[#FF2E93]' : ''}`} />
            </button>
          )}

          <button
            onClick={toggleQueueView}
            className={`p-2 rounded-xl transition-all cursor-pointer hidden sm:flex items-center space-x-1.5 shrink-0 ${
              isQueueView
                ? 'text-[#00E5FF] bg-[#00E5FF]/20 border border-[#00E5FF]/40 shadow-[0_0_12px_rgba(0,229,255,0.25)]'
                : 'text-[#8E95A5] hover:text-[#F3F4F6] hover:bg-[#2B2F42]/50'
            }`}
            title={isQueueView ? 'Свернуть треклист' : `Открыть треклист (${queue.length} треков)`}
          >
            {isQueueView ? <ChevronDown className="w-4 h-4" /> : <ListMusic className="w-4 h-4" />}
            {queue.length > 0 && (
              <span className="text-[10px] font-mono font-bold leading-none hidden sm:inline">
                {queue.length}
              </span>
            )}
          </button>

          <div className="hidden md:flex items-center space-x-2">
            <button
              onClick={() => setVolume(volume > 0 ? 0 : 0.8)}
              className="text-[#8E95A5] hover:text-[#F3F4F6] transition-colors cursor-pointer"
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
              className="w-20 accent-[#00E5FF] cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
});
