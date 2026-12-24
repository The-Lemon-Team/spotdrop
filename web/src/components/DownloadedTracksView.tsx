import React, { useMemo, useState } from 'react';
import {
  DownloadCloud,
  Play,
  Pause,
  Shuffle,
  Trash2,
  HardDrive,
  Search,
  WifiOff,
  CheckCircle2,
  Music,
  RefreshCw,
} from 'lucide-react';
import type { CachedTrackEntry, TrackCell } from '../types';
import {
  clearAllCachedTracks,
  formatBytes,
  isAutoCacheEnabled,
  removeCachedTrack,
  setAutoCacheEnabled,
} from '../cache/audioCache';
import { isCapacitorEnvironment } from '../auth/authManager';
import { TrackCoverArt } from './VinylDisc';
import { getVideoThumbnailUrl, proxyThumbnailUrl } from '../utils/coverArt';

interface DownloadedTracksViewProps {
  cachedEntries: CachedTrackEntry[];
  allTracks: TrackCell[];
  currentTrack: TrackCell | null;
  isPlaying: boolean;
  cachingCount: number;
  onPlayTrack: (track: TrackCell, newQueue?: TrackCell[], startIndex?: number) => void;
  onShuffleAndPlay: (tracks: TrackCell[]) => void;
  onGoToAllTracks: () => void;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

function buildTrackFromCacheEntry(entry: CachedTrackEntry, trackMap: Map<string, TrackCell>): TrackCell {
  const existing = trackMap.get(entry.trackId);
  if (existing) {
    return existing;
  }
  return {
    id: entry.trackId,
    profileId: entry.profileId,
    title: entry.title,
    artist: entry.artist,
    album: entry.album,
    tags: ['#all', '#downloaded'],
    isFavorite: false,
    pinnedVideoId: entry.videoId,
    pinnedTitle: entry.title,
    pinnedChannel: entry.artist,
    pinnedDuration: entry.durationText,
    pinnedThumbnail: entry.thumbnailUrl,
    playCount: 1,
    addedAt: entry.cachedAt,
  };
}

function formatCachedTime(ts: number): string {
  try {
    const d = new Date(ts);
    const now = new Date();
    const sameDay =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    if (sameDay) return `сегодня в ${hh}:${mm}`;
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}.${mo} в ${hh}:${mm}`;
  } catch {
    return '';
  }
}

export const DownloadedTracksView: React.FC<DownloadedTracksViewProps> = ({
  cachedEntries,
  allTracks,
  currentTrack,
  isPlaying,
  cachingCount,
  onPlayTrack,
  onShuffleAndPlay,
  onGoToAllTracks,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [autoCache, setAutoCache] = useState(() => isAutoCacheEnabled());
  const [confirmClear, setConfirmClear] = useState(false);

  const trackMap = useMemo(() => {
    const map = new Map<string, TrackCell>();
    for (const t of allTracks) {
      map.set(t.id, t);
    }
    return map;
  }, [allTracks]);

  const sortedEntries = useMemo(() => {
    return cachedEntries.slice().sort((a, b) => b.cachedAt - a.cachedAt);
  }, [cachedEntries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedEntries;
    return sortedEntries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.artist.toLowerCase().includes(q) ||
        e.album.toLowerCase().includes(q)
    );
  }, [sortedEntries, search]);

  const playableQueue = useMemo(() => {
    return filteredEntries.map((entry) => buildTrackFromCacheEntry(entry, trackMap));
  }, [filteredEntries, trackMap]);

  const totalBytes = useMemo(() => {
    return cachedEntries.reduce((sum, item) => sum + (item.sizeBytes || 0), 0);
  }, [cachedEntries]);

  const handleToggleAutoCache = () => {
    const next = !autoCache;
    setAutoCache(next);
    setAutoCacheEnabled(next);
    onToast(
      next
        ? 'Автокэш включён: прослушанные треки сохраняются в приложении'
        : 'Автокэш выключен: треки воспроизводятся только с сервера',
      'info'
    );
  };

  const handleRemoveOne = async (entry: CachedTrackEntry) => {
    await removeCachedTrack(entry.trackId);
    onToast(`Удалён из кэша: «${entry.title}»`, 'info');
  };

  const handleClearAll = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    await clearAllCachedTracks();
    setConfirmClear(false);
    onToast('Кэш загруженных треков очищен', 'success');
  };

  const isNative = isCapacitorEnvironment();

  return (
    <div className="space-y-4">
      {/* Hero Summary Card */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-[#161822] to-[#161822] border border-emerald-500/30 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start space-x-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0 text-emerald-400">
              <DownloadCloud className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <h2 className="text-base sm:text-lg font-bold text-white">Загруженные треки</h2>
                <span className="inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  <WifiOff className="w-3 h-3" />
                  <span>Доступно оффлайн</span>
                </span>
              </div>
              <p className="text-xs text-[#B2B9C8] mt-0.5">
                Треки автоматически кэшируются при прослушивании по Tailscale и мгновенно играют из памяти устройства.
              </p>
            </div>
          </div>

          {/* Stats Pills */}
          <div className="flex items-center space-x-2 shrink-0 flex-wrap gap-y-1.5">
            <div className="px-3 py-1.5 rounded-xl bg-[#0D0E15] border border-[#2B2F42] text-xs font-mono text-emerald-300 flex items-center space-x-1.5">
              <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
              <span>{formatBytes(totalBytes)}</span>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-[#0D0E15] border border-[#2B2F42] text-xs font-mono text-[#00E5FF]">
              {cachedEntries.length} трек{cachedEntries.length === 1 ? '' : cachedEntries.length >= 2 && cachedEntries.length <= 4 ? 'а' : 'ов'}
            </div>
            <span className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-[#212433] text-[#8E95A5]">
              {isNative ? 'Android ФС' : 'IndexedDB'}
            </span>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#2B2F42]/60">
          {/* Auto-cache toggle */}
          <button
            onClick={handleToggleAutoCache}
            className="flex items-center space-x-2.5 px-3 py-1.5 rounded-xl bg-[#0D0E15] border border-[#2B2F42] hover:border-emerald-500/40 transition-colors cursor-pointer"
          >
            <span
              className={`w-8 h-4.5 rounded-full relative transition-colors flex items-center px-0.5 ${
                autoCache ? 'bg-emerald-500' : 'bg-[#2B2F42]'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                  autoCache ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </span>
            <span className="text-xs font-semibold text-[#F3F4F6]">
              Автокэш при прослушивании
            </span>
          </button>

          {/* Action Buttons */}
          <div className="flex items-center space-x-2">
            {cachingCount > 0 && (
              <span className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-full bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/30 text-[11px] font-semibold">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>Кэшируется: {cachingCount}</span>
              </span>
            )}

            {playableQueue.length > 0 && (
              <>
                <button
                  onClick={() => onPlayTrack(playableQueue[0], playableQueue, 0)}
                  className="flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-[#0D0E15] font-bold text-xs shadow-md shadow-emerald-500/20 transition-all active:scale-95 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Играть</span>
                </button>

                <button
                  onClick={() => onShuffleAndPlay(playableQueue)}
                  className="flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-[#00E5FF] hover:bg-[#00E5FF]/90 text-[#0D0E15] font-bold text-xs shadow-md shadow-[#00E5FF]/15 transition-all active:scale-95 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Shuffle</span>
                </button>

                <button
                  onClick={handleClearAll}
                  className={`flex items-center space-x-1.5 px-3 py-2 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                    confirmClear
                      ? 'bg-rose-500 text-white border-rose-400'
                      : 'bg-[#0D0E15] hover:bg-rose-500/15 text-[#B2B9C8] hover:text-rose-300 border-[#2B2F42] hover:border-rose-500/40'
                  }`}
                  title="Очистить весь локальный кэш"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{confirmClear ? 'Точно очистить?' : 'Очистить'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Search within downloaded tracks */}
      {cachedEntries.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 text-[#8E95A5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск среди загруженных треков..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#161822] border border-[#2B2F42] focus:border-emerald-500/60 text-sm text-white placeholder-[#8E95A5] outline-none transition-colors"
          />
        </div>
      )}

      {/* List or Empty State */}
      {cachedEntries.length === 0 ? (
        <div className="py-16 px-4 text-center flex flex-col items-center justify-center bg-[#161822]/60 border border-[#2B2F42]/70 rounded-2xl">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-4 text-emerald-400">
            <DownloadCloud className="w-8 h-8" />
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white mb-1.5">
            Пока нет загруженных треков
          </h3>
          <p className="text-xs text-[#B2B9C8] max-w-md mb-5 leading-relaxed">
            Включите любой трек в разделе «Все треки» — он начнёт играть с сервера по Tailscale и автоматически сохранится в кэш приложения. После этого его можно слушать даже без интернета!
          </p>
          <button
            onClick={onGoToAllTracks}
            className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#00E5FF]/90 text-[#0D0E15] font-bold text-xs shadow-lg shadow-[#00E5FF]/20 cursor-pointer transition-all active:scale-95"
          >
            <Music className="w-4 h-4" />
            <span>Выбрать треки для прослушивания</span>
          </button>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="py-12 text-center text-[#B2B9C8] text-sm">
          Среди загруженных ничего не найдено по запросу «{search}»
        </div>
      ) : (
        <div className="space-y-2">
          {filteredEntries.map((entry, idx) => {
            const track = playableQueue[idx];
            const isCurrent = currentTrack?.id === entry.trackId;
            const isTrackPlaying = isCurrent && isPlaying;

            return (
              <div
                key={entry.trackId}
                onClick={() => onPlayTrack(track, playableQueue, idx)}
                className={`group flex items-center justify-between p-3 sm:p-3.5 rounded-xl border transition-all cursor-pointer ${
                  isCurrent
                    ? 'bg-[#1D2130] border-emerald-400/70 shadow-lg shadow-emerald-500/10'
                    : 'bg-[#161822] hover:bg-[#1D202D] border-[#2B2F42] hover:border-emerald-500/40'
                }`}
              >
                <div className="flex items-center space-x-3 min-w-0 flex-1">
                  {/* Cover Art with Play/Pause Overlay */}
                  <div className="relative shrink-0">
                    <TrackCoverArt
                      artworkUrl={
                        proxyThumbnailUrl(entry.thumbnailUrl, 'mq') ||
                        getVideoThumbnailUrl(entry.videoId, 'mq')
                      }
                      title={entry.title}
                      artist={entry.artist}
                      sizeClass="w-11 h-11"
                      roundedClass="rounded-xl"
                      isPlaying={isTrackPlaying}
                    />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayTrack(track, playableQueue, idx);
                      }}
                      className={`absolute inset-0 z-20 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                        isTrackPlaying
                          ? 'bg-black/55 opacity-100 text-emerald-400'
                          : 'bg-black/45 opacity-0 group-hover:opacity-100 text-emerald-300'
                      }`}
                    >
                      {isTrackPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 ml-0.5 fill-current" />
                      )}
                    </button>
                  </div>

                  {/* Track Info */}
                  <div className="min-w-0 flex-1">
                    <h3
                      className={`text-sm font-semibold truncate ${
                        isCurrent ? 'text-emerald-300' : 'text-[#F3F4F6] group-hover:text-white'
                      }`}
                    >
                      {entry.title}
                    </h3>
                    <p className="text-xs text-[#B2B9C8] truncate">
                      {entry.artist} <span className="text-[#8E95A5]">•</span> {entry.album}
                    </p>
                    <div className="flex items-center space-x-2 mt-1 flex-wrap gap-y-1">
                      <span className="inline-flex items-center space-x-1 text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-md border border-emerald-500/30">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        <span>В кэше • {formatBytes(entry.sizeBytes)}</span>
                      </span>
                      {entry.durationText && (
                        <span className="text-[10px] font-mono text-[#8E95A5]">
                          {entry.durationText}
                        </span>
                      )}
                      <span className="text-[10px] text-[#8E95A5]">
                        {formatCachedTime(entry.cachedAt)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Delete from cache button */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveOne(entry);
                  }}
                  className="p-2 rounded-lg text-[#8E95A5] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer ml-2 shrink-0"
                  title="Удалить из локального кэша"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
