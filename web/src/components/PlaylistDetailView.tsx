import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  Shuffle,
  Search,
  Clock,
  Heart,
  Sliders,
  Pin,
  Trash2,
  FolderPlus,
  Share2,
} from 'lucide-react';
import type { Playlist, TrackCell } from '../types';
import { YouTubeIcon } from './YouTubeIcon';
import { getPlaylistCovers, getTrackArtworkUrl } from '../utils/coverArt';
import { PlaylistCoverCollage, TrackCoverArt } from './VinylDisc';

interface PlaylistDetailViewProps {
  playlist: Playlist;
  tracks: TrackCell[];
  currentTrack: TrackCell | null;
  isPlaying: boolean;
  onBack: () => void;
  onPlayTrack: (track: TrackCell, playlistTracks: TrackCell[], startIndex?: number) => void;
  onPlayAll: (shuffle?: boolean) => void;
  onOpenPicker: (track: TrackCell) => void;
  onToggleFavorite: (trackId: string) => void;
  onAddToPlaylist: (track: TrackCell) => void;
  onShareTrack?: (track: TrackCell) => void;
  onSharePlaylist?: (playlist: Playlist) => void;
  onRemoveFromPlaylist: (trackId: string) => void;
  onOpenAsYouTubePlaylist?: (playlist: Playlist) => void;
  onSelectArtist?: (artistName: string) => void;
}

export const PlaylistDetailView: React.FC<PlaylistDetailViewProps> = ({
  playlist,
  tracks,
  currentTrack,
  isPlaying,
  onBack,
  onPlayTrack,
  onPlayAll,
  onOpenPicker,
  onToggleFavorite,
  onAddToPlaylist,
  onShareTrack,
  onSharePlaylist,
  onRemoveFromPlaylist,
  onOpenAsYouTubePlaylist,
  onSelectArtist,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  // Map tracks preserving exact order from playlist.trackIds
  const { orderedTracks, playlistCovers } = useMemo(() => {
    const trackMap = new Map<string, TrackCell>();
    for (const t of tracks) {
      trackMap.set(t.id, t);
      const normKey = `${t.artist.toLowerCase().trim()}|${t.title.toLowerCase().trim()}`;
      trackMap.set(normKey, t);
    }

    const list: TrackCell[] = [];
    const ids = Array.isArray(playlist.trackIds) ? playlist.trackIds : [];

    for (const id of ids) {
      const match = trackMap.get(id) || trackMap.get(id.toLowerCase().trim());
      if (match) {
        list.push(match);
      }
    }

    return {
      orderedTracks: list,
      playlistCovers: getPlaylistCovers(playlist, trackMap, 4),
    };
  }, [playlist, tracks]);

  const handleTrackClick = (track: TrackCell, indexInFiltered?: number) => {
    const queueToPlay = orderedTracks.length > 0 ? orderedTracks : [track];
    const resolvedIndex = orderedTracks.indexOf(track);
    onPlayTrack(
      track,
      queueToPlay,
      resolvedIndex >= 0 ? resolvedIndex : indexInFiltered
    );
  };

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orderedTracks;
    return orderedTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [orderedTracks, searchQuery]);

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Back Button */}
      <button
        onClick={onBack}
        className="flex items-center space-x-2 text-xs font-semibold text-[#8E95A5] hover:text-[#00E5FF] transition-colors cursor-pointer group"
      >
        <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
        <span>Назад ко всем плейлистам</span>
      </button>

      {/* Playlist Hero Header */}
      <div className="p-4 sm:p-6 rounded-3xl bg-[#111115] border border-white/[0.08] shadow-xl flex flex-col sm:flex-row items-center sm:items-center gap-4 sm:gap-5">
        <div className="w-28 h-28 sm:w-32 sm:h-32 shrink-0">
          <PlaylistCoverCollage
            covers={playlistCovers}
            name={playlist.name}
            sizeClass="w-full h-full"
            roundedClass="rounded-2xl"
            subtitle="Vinyl Mix"
          />
        </div>

        <div className="flex-1 min-w-0 w-full text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-start space-x-2 text-[11px] font-bold text-[#E8FF47] uppercase tracking-wider mb-1">
            <span>Плейлист</span>
            <span>•</span>
            <span>SpotDrop</span>
          </div>

          <h1 className="font-display text-xl sm:text-3xl font-extrabold text-[#F5F5F0] tracking-tight leading-tight line-clamp-2 mb-2">
            {playlist.name}
          </h1>

          <div className="flex items-center justify-center sm:justify-start space-x-2 text-xs text-zinc-400 flex-wrap gap-y-1">
            <span className="text-white font-semibold font-mono-tabular">{orderedTracks.length} треков</span>
            {playlist.lastModifiedDate && (
              <>
                <span>•</span>
                <span className="flex items-center space-x-1">
                  <Clock className="w-3 h-3" />
                  <span>Изменен {playlist.lastModifiedDate}</span>
                </span>
              </>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-center sm:justify-start gap-2 mt-4 flex-wrap">
            <button
              onClick={() => onPlayAll(false)}
              disabled={orderedTracks.length === 0}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] disabled:opacity-40 text-[#09090B] font-extrabold text-xs shadow-lg shadow-[#E8FF47]/20 transition-all active:scale-95 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
              <span>Слушать всё</span>
            </button>

            <button
              onClick={() => onPlayAll(true)}
              disabled={orderedTracks.length === 0}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-40 text-[#F5F5F0] font-semibold text-xs border border-white/[0.1] transition-colors cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#E8FF47]" />
              <span>Перемешать</span>
            </button>

            {onOpenAsYouTubePlaylist && (
              <button
                onClick={() => onOpenAsYouTubePlaylist(playlist)}
                className="flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-red-600/15 hover:bg-red-600/25 text-red-400 hover:text-red-300 text-xs font-semibold border border-red-500/30 transition-all cursor-pointer"
                title="Собрать и открыть как YouTube-плейлист"
              >
                <YouTubeIcon className="w-3.5 h-3.5" />
                <span>YouTube</span>
              </button>
            )}

            {onSharePlaylist && (
              <button
                onClick={() => onSharePlaylist(playlist)}
                className="flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#F5F5F0] text-xs font-semibold border border-white/[0.1] transition-colors cursor-pointer"
                title="Поделиться внешней ссылкой на плейлист"
              >
                <Share2 className="w-3.5 h-3.5 text-[#E8FF47]" />
                <span className="hidden sm:inline">Поделиться</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Search in Playlist */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          placeholder={`Поиск среди ${orderedTracks.length} треков...`}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full bg-[#111115] border border-white/[0.08] focus:border-[#E8FF47]/60 rounded-2xl pl-10 pr-4 py-2.5 text-xs sm:text-sm text-[#F5F5F0] placeholder-zinc-500 outline-none transition-colors"
        />
      </div>

      {/* Tracks List */}
      {filteredTracks.length === 0 ? (
        <div className="py-16 text-center text-xs text-zinc-400">
          {orderedTracks.length === 0
            ? 'В этом плейлисте пока нет треков. Добавьте треки с помощью кнопки «+» на любом треке!'
            : `Ничего не найдено по запросу «${searchQuery}»`}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredTracks.map((track, idx) => {
            const isCurrent = currentTrack?.id === track.id;
            const isTrackPlaying = isCurrent && isPlaying;
            const artworkUrl = getTrackArtworkUrl(track);

            return (
              <div
                key={track.id + '_' + idx}
                onClick={() => handleTrackClick(track, idx)}
                className={`group flex items-center justify-between gap-2 px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-2xl border transition-all cursor-pointer ${
                  isCurrent
                    ? 'bg-[#1A1A23] border-[#E8FF47]/45 shadow-lg shadow-[#E8FF47]/5'
                    : 'bg-[#111115]/80 hover:bg-[#17171F] border-white/[0.05] hover:border-white/[0.13]'
                }`}
              >
                <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 flex-1">
                  {/* Position number */}
                  <div className="w-5 sm:w-7 flex items-center justify-center shrink-0">
                    {isTrackPlaying ? (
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
                        {idx + 1}
                      </span>
                    )}
                  </div>

                  {/* Cover Art */}
                  <div className="relative shrink-0">
                    <TrackCoverArt
                      artworkUrl={artworkUrl}
                      title={track.title}
                      artist={track.artist}
                      sizeClass="w-10 h-10 sm:w-11 sm:h-11"
                      roundedClass="rounded-xl"
                      isPlaying={isTrackPlaying}
                    />
                    <div
                      className={`absolute inset-0 z-20 rounded-xl flex items-center justify-center transition-all pointer-events-none ${
                        isTrackPlaying
                          ? 'bg-black/55 opacity-100'
                          : 'bg-black/55 opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {isTrackPlaying ? (
                        <Pause className="w-4 h-4 text-[#E8FF47] fill-current" />
                      ) : (
                        <Play className="w-4 h-4 text-[#E8FF47] fill-current ml-0.5" />
                      )}
                    </div>
                  </div>

                  {/* Track Info */}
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
                        <span className="hidden sm:inline-flex shrink-0 text-amber-300/80" title="Pinned YouTube">
                          <Pin className="w-3 h-3 fill-current" />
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
                    </div>
                  </div>
                </div>

                {/* Actions (compact on mobile so titles stay wide and readable) */}
                <div className="flex items-center space-x-0.5 sm:space-x-1 shrink-0">
                  {onShareTrack && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onShareTrack(track);
                      }}
                      className="hidden md:inline-flex p-1.5 rounded-xl text-zinc-500 hover:text-[#E8FF47] hover:bg-white/[0.06] transition-colors cursor-pointer"
                      title="Поделиться треком"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToPlaylist(track);
                    }}
                    className="hidden sm:inline-flex p-1.5 rounded-xl text-zinc-500 hover:text-[#E8FF47] hover:bg-white/[0.06] transition-colors cursor-pointer"
                    title="Добавить в плейлист"
                  >
                    <FolderPlus className="w-4 h-4" />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(track.id);
                    }}
                    className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                      track.isFavorite
                        ? 'text-rose-400 hover:text-rose-300'
                        : 'text-zinc-500 hover:text-white'
                    }`}
                    title={track.isFavorite ? 'Удалить из избранного' : 'В избранное'}
                  >
                    <Heart className={`w-4 h-4 ${track.isFavorite ? 'fill-rose-400' : ''}`} />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPicker(track);
                    }}
                    className="hidden sm:inline-flex p-1.5 rounded-xl text-zinc-500 hover:text-[#E8FF47] hover:bg-white/[0.06] transition-colors cursor-pointer"
                    title="Выбрать версию на YouTube"
                  >
                    <Sliders className="w-4 h-4" />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFromPlaylist(track.id);
                    }}
                    className="p-1.5 rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors cursor-pointer"
                    title="Удалить из этого плейлиста"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
