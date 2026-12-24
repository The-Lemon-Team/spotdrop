import React, { memo } from 'react';
import {
  Play,
  Pause,
  Heart,
  Sliders,
  Pin,
  FolderPlus,
  CheckCircle2,
  Download,
  RefreshCw,
} from 'lucide-react';
import type { TrackCell } from '../types';
import { TrackCoverArt } from './VinylDisc';
import { getTrackArtworkUrl } from '../utils/coverArt';

interface TrackCellCardProps {
  track: TrackCell;
  trackNumber?: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isCached?: boolean;
  isCaching?: boolean;
  hideCacheAction?: boolean;
  onPlay: (track: TrackCell) => void;
  onOpenPicker: (track: TrackCell) => void;
  onToggleFavorite: (trackId: string) => void;
  onAddToPlaylist?: (track: TrackCell) => void;
  onDownloadToCache?: (track: TrackCell) => void;
  onShareTrack?: (track: TrackCell) => void;
  onSelectArtist?: (artistName: string) => void;
}

export const TrackCellCard = memo<TrackCellCardProps>(function TrackCellCard({
  track,
  trackNumber,
  isCurrent,
  isPlaying,
  isCached,
  isCaching,
  hideCacheAction = false,
  onPlay,
  onOpenPicker,
  onToggleFavorite,
  onAddToPlaylist,
  onDownloadToCache,
  onSelectArtist,
}) {
  const artworkUrl = getTrackArtworkUrl(track);

  const handlePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    onPlay(track);
  };

  return (
    <div
      onClick={handlePlay}
      className={`content-visibility-auto group flex items-center justify-between px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-2xl border transition-all cursor-pointer gap-2 ${
        isCurrent
          ? 'bg-[#1A1A23] border-[#E8FF47]/45 shadow-lg shadow-[#E8FF47]/5'
          : 'bg-[#111115]/80 hover:bg-[#17171F] border-white/[0.05] hover:border-white/[0.13]'
      }`}
    >
      <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 flex-1">
        {/* Track Number or Active Soundwave */}
        {trackNumber !== undefined && (
          <div className="w-6 sm:w-7 shrink-0 flex items-center justify-center">
            {isCurrent && isPlaying ? (
              <div className="flex items-end space-x-0.5 h-3.5">
                <span className="w-0.5 h-full bg-[#E8FF47] rounded-full animate-soundwave-1" />
                <span className="w-0.5 h-full bg-[#E8FF47] rounded-full animate-soundwave-2" />
                <span className="w-0.5 h-full bg-[#E8FF47] rounded-full animate-soundwave-3" />
              </div>
            ) : (
              <span
                className={`text-xs font-mono-tabular font-semibold ${
                  isCurrent ? 'text-[#E8FF47]' : 'text-zinc-500'
                }`}
              >
                {trackNumber}
              </span>
            )}
          </div>
        )}

        {/* Square Vinyl Cover with Play Overlay */}
        <div className="relative shrink-0">
          <TrackCoverArt
            artworkUrl={artworkUrl}
            title={track.title}
            artist={track.artist}
            sizeClass="w-10 h-10 sm:w-11 sm:h-11"
            roundedClass="rounded-xl"
            isPlaying={isCurrent && isPlaying}
          />
          <button
            onClick={handlePlay}
            className={`absolute inset-0 z-20 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              isCurrent && isPlaying
                ? 'bg-black/55 opacity-100'
                : 'bg-black/55 opacity-0 group-hover:opacity-100'
            }`}
            title={isCurrent && isPlaying ? 'Пауза' : 'Воспроизвести'}
          >
            {isCurrent && isPlaying ? (
              <Pause className="w-4 h-4 text-[#E8FF47] fill-current" />
            ) : (
              <Play className="w-4 h-4 text-[#E8FF47] fill-current ml-0.5" />
            )}
          </button>
        </div>

        {/* Editorial Track Metadata (clean, low-noise, ample width on mobile) */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 min-w-0">
            <h3
              className={`text-xs sm:text-sm font-bold truncate ${
                isCurrent ? 'text-[#E8FF47]' : 'text-[#F5F5F0] group-hover:text-white'
              }`}
            >
              {track.title}
            </h3>
            {track.pinnedVideoId && (
              <span
                className="hidden sm:inline-flex shrink-0 text-amber-300/80"
                title="Закреплена конкретная версия YouTube"
              >
                <Pin className="w-3 h-3 fill-current" />
              </span>
            )}
            {!hideCacheAction && isCached && (
              <span
                className="shrink-0 text-emerald-400"
                title="Доступен оффлайн (в локальном кэше)"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-zinc-400 min-w-0 mt-0.5">
            {onSelectArtist ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectArtist(track.artist);
                }}
                className="truncate max-w-full text-left hover:text-[#E8FF47] hover:underline transition-colors cursor-pointer"
                title={`Страница артиста: ${track.artist}`}
              >
                {track.artist}
              </button>
            ) : (
              <span className="truncate">{track.artist}</span>
            )}
            {track.album && (
              <>
                <span className="text-zinc-600 hidden sm:inline shrink-0">•</span>
                <span className="truncate text-zinc-500 hidden sm:inline">{track.album}</span>
              </>
            )}
            {track.pinnedDuration && (
              <>
                <span className="text-zinc-600 hidden md:inline shrink-0">•</span>
                <span className="font-mono-tabular text-[11px] text-zinc-500 hidden md:inline shrink-0">
                  {track.pinnedDuration}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right-Side Compact Actions */}
      <div className="flex items-center space-x-0.5 sm:space-x-1 shrink-0">
        {track.playCount > 0 && (
          <span className="hidden md:inline-block text-[10px] font-mono-tabular text-zinc-500 mr-1.5">
            ×{track.playCount}
          </span>
        )}

        {!hideCacheAction && onDownloadToCache && !isCached && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDownloadToCache(track);
            }}
            disabled={isCaching}
            className="hidden sm:inline-flex p-1.5 sm:p-2 rounded-xl text-zinc-500 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer disabled:opacity-50 opacity-80 group-hover:opacity-100"
            title="Сохранить в оффлайн-кэш"
          >
            {isCaching ? (
              <RefreshCw className="w-4 h-4 animate-spin text-[#E8FF47]" />
            ) : (
              <Download className="w-4 h-4" />
            )}
          </button>
        )}

        {onAddToPlaylist && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAddToPlaylist(track);
            }}
            className="hidden sm:inline-flex p-1.5 sm:p-2 rounded-xl text-zinc-500 hover:text-[#E8FF47] hover:bg-white/[0.06] transition-colors cursor-pointer opacity-80 group-hover:opacity-100"
            title="Добавить в плейлист"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
        )}

        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(track.id);
          }}
          className={`p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer ${
            track.isFavorite
              ? 'text-rose-400 hover:text-rose-300'
              : 'text-zinc-500 hover:text-white opacity-80 group-hover:opacity-100'
          }`}
          title={track.isFavorite ? 'Убрать из избранного' : 'В избранное'}
        >
          <Heart className={`w-4 h-4 ${track.isFavorite ? 'fill-rose-400' : ''}`} />
        </button>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpenPicker(track);
          }}
          className={`p-1.5 sm:p-2 rounded-xl transition-all cursor-pointer ${
            track.pinnedVideoId
              ? 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-400/25'
              : 'text-zinc-500 hover:text-[#E8FF47] hover:bg-white/[0.06]'
          }`}
          title="Выбрать версию трека (YouTube)"
        >
          <Sliders className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});
