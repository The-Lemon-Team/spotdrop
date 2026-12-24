import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ListMusic,
  Play,
  Shuffle,
  Plus,
  Search,
  Trash2,
  Clock,
  Share2,
} from 'lucide-react';
import { db, createPlaylist, deletePlaylist } from '../db/banditaDb';
import type { Playlist, TrackCell } from '../types';
import { YouTubeIcon } from './YouTubeIcon';
import { getPlaylistCovers } from '../utils/coverArt';
import { PlaylistCoverCollage } from './VinylDisc';

interface PlaylistsViewProps {
  profileId: string;
  onSelectPlaylist: (playlistId: string) => void;
  onPlayPlaylist: (playlist: Playlist, shuffle?: boolean) => void;
  onSharePlaylist?: (playlist: Playlist) => void;
  onToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onOpenAsYouTubePlaylist?: (playlist: Playlist) => void;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({
  profileId,
  onSelectPlaylist,
  onPlayPlaylist,
  onSharePlaylist,
  onToast,
  onOpenAsYouTubePlaylist,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const playlists =
    useLiveQuery(
      () => db.playlists.where('profileId').equals(profileId).toArray(),
      [profileId]
    ) || [];

  const profileTracks =
    useLiveQuery(
      () => db.tracks.where('profileId').equals(profileId).toArray(),
      [profileId]
    ) || [];

  const trackMap = useMemo(() => {
    const map = new Map<string, TrackCell>();
    for (let i = 0; i < profileTracks.length; i++) {
      const t = profileTracks[i];
      map.set(t.id, t);
      map.set(`${t.artist.toLowerCase().trim()}|${t.title.toLowerCase().trim()}`, t);
    }
    return map;
  }, [profileTracks]);

  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter((pl) => pl.name.toLowerCase().includes(q));
  }, [playlists, searchQuery]);

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;

    try {
      const created = await createPlaylist(profileId, name, []);
      setNewPlaylistName('');
      setShowCreateModal(false);
      onToast(`Плейлист «${created.name}» создан!`, 'success');
      onSelectPlaylist(created.id);
    } catch {
      onToast('Ошибка создания плейлиста', 'error');
    }
  };

  const handleDelete = async (e: React.MouseEvent, pl: Playlist) => {
    e.stopPropagation();
    if (window.confirm(`Удалить плейлист «${pl.name}»?`)) {
      await deletePlaylist(pl.id);
      onToast(`Плейлист «${pl.name}» удален`, 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Actions */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F5F5F0] tracking-tight flex items-center space-x-2.5">
            <span>Плейлисты</span>
            <span className="text-xs font-mono-tabular px-2.5 py-0.5 rounded-full bg-[#E8FF47]/15 text-[#E8FF47] border border-[#E8FF47]/30 font-bold">
              {playlists.length}
            </span>
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Виниловые конверты вашей коллекции с обложками и быстрым запуском
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="w-full sm:w-auto flex items-center justify-center space-x-1.5 px-4 py-2.5 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] font-extrabold text-xs shadow-lg shadow-[#E8FF47]/20 transition-all active:scale-95 cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Создать плейлист</span>
        </button>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          placeholder="Поиск по названию плейлиста..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full bg-[#111115] border border-white/[0.08] focus:border-[#E8FF47]/60 rounded-2xl pl-10 pr-4 py-3 text-xs sm:text-sm text-[#F5F5F0] placeholder-zinc-500 outline-none transition-colors"
        />
      </div>

      {/* Playlists Vinyl Sleeve Grid */}
      {filteredPlaylists.length === 0 ? (
        <div className="py-20 text-center flex flex-col items-center justify-center">
          <div className="w-14 h-14 rounded-2xl bg-[#111115] border border-white/[0.08] flex items-center justify-center mb-3 text-[#E8FF47]">
            <ListMusic className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-[#F5F5F0] mb-1">
            {searchQuery.trim() ? 'Плейлисты не найдены' : 'Пока нет плейлистов'}
          </h3>
          <p className="text-xs text-zinc-400 max-w-sm">
            {searchQuery.trim()
              ? `По запросу «${searchQuery}» ничего не найдено`
              : 'Создайте свой первый плейлист или импортируйте JSON-подборку'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {filteredPlaylists.map((pl) => {
            const covers = getPlaylistCovers(pl, trackMap, 4);
            const trackCount = pl.trackCount || (pl.trackIds ? pl.trackIds.length : 0);

            return (
              <div
                key={pl.id}
                onClick={() => onSelectPlaylist(pl.id)}
                className="group relative bg-[#111115] hover:bg-[#17171F] border border-white/[0.07] hover:border-white/[0.16] rounded-2xl p-2.5 sm:p-3 transition-all duration-300 cursor-pointer flex flex-col justify-between shadow-lg min-w-0"
              >
                <div className="min-w-0">
                  {/* Cover Art Square */}
                  <div className="relative w-full aspect-square mb-2.5 sm:mb-3">
                    <PlaylistCoverCollage
                      covers={covers}
                      name={pl.name}
                      subtitle="Playlist"
                    />

                    {/* Top-right hover utility buttons (desktop hover only — never invisible touch traps on mobile) */}
                    <div className="hidden sm:flex absolute top-2 right-2 items-center space-x-1 opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto transition-opacity z-20">
                      {onSharePlaylist && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSharePlaylist(pl);
                          }}
                          className="p-1.5 rounded-lg bg-black/70 hover:bg-black text-zinc-200 hover:text-[#E8FF47] backdrop-blur-md cursor-pointer"
                          title="Поделиться ссылкой"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onOpenAsYouTubePlaylist && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenAsYouTubePlaylist(pl);
                          }}
                          className="p-1.5 rounded-lg bg-black/70 hover:bg-black text-zinc-200 hover:text-red-400 backdrop-blur-md cursor-pointer"
                          title="Открыть как YouTube-плейлист"
                        >
                          <YouTubeIcon className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {pl.id.startsWith('pl_') && !pl.id.includes('summer') && !pl.id.includes('feb') && (
                        <button
                          onClick={(e) => handleDelete(e, pl)}
                          className="p-1.5 rounded-lg bg-black/70 hover:bg-rose-950 text-zinc-200 hover:text-rose-400 backdrop-blur-md cursor-pointer"
                          title="Удалить плейлист"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Bottom-right Play / Shuffle (Play always visible on touch devices; Shuffle hover-only on sm+) */}
                    <div className="absolute inset-0 rounded-xl bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-60 group-hover:opacity-90 transition-opacity pointer-events-none" />
                    <div className="absolute bottom-2 right-2 flex items-center space-x-1.5 z-20">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayPlaylist(pl, true);
                        }}
                        disabled={trackCount === 0}
                        className="hidden sm:flex w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white border border-white/15 items-center justify-center disabled:opacity-40 cursor-pointer opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto transition-opacity"
                        title="Перемешать"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayPlaylist(pl, false);
                        }}
                        disabled={trackCount === 0}
                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] flex items-center justify-center shadow-lg disabled:opacity-40 cursor-pointer opacity-95 sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 transition-all"
                        title="Слушать"
                      >
                        <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current ml-0.5" />
                      </button>
                    </div>
                  </div>

                  {/* Playlist Name & Meta */}
                  <h3 className="text-xs sm:text-sm font-bold text-[#F5F5F0] group-hover:text-[#E8FF47] transition-colors truncate">
                    {pl.name}
                  </h3>
                  <div className="flex items-center space-x-1.5 text-[11px] text-zinc-500 mt-0.5 min-w-0">
                    <span className="font-mono-tabular text-zinc-300 font-semibold whitespace-nowrap shrink-0">
                      {trackCount} треков
                    </span>
                    {pl.lastModifiedDate && (
                      <>
                        <span className="hidden sm:inline shrink-0">•</span>
                        <span className="hidden sm:flex items-center space-x-0.5 truncate">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span className="truncate">{pl.lastModifiedDate}</span>
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Playlist Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-sm bg-[#14141A] border border-white/[0.1] rounded-3xl p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-extrabold text-[#F5F5F0] mb-1">
              Новый плейлист
            </h3>
            <p className="text-xs text-zinc-400 mb-4">
              Соберите свою виниловую подборку треков
            </p>
            <form onSubmit={handleCreatePlaylist} className="space-y-4">
              <input
                type="text"
                autoFocus
                placeholder="Например: Ночной винил"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                className="w-full bg-[#09090B] border border-white/[0.1] focus:border-[#E8FF47] rounded-xl px-4 py-2.5 text-sm text-[#F5F5F0] placeholder-zinc-500 outline-none"
              />
              <div className="flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-semibold text-zinc-300 cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={!newPlaylistName.trim()}
                  className="px-4 py-2 rounded-xl bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] text-xs font-extrabold disabled:opacity-40 cursor-pointer"
                >
                  Создать
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
