import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  Shuffle,
  Disc3,
  Plus,
  Check,
  RefreshCw,
  Sparkles,
  Users,
  Calendar,
  Library,
  X,
} from 'lucide-react';
import type { ArtistProfileData, ArtistRelease, ChartTrack, TrackCell } from '../types';
import { apiFetch } from '../auth/authManager';
import { getVinylPalette } from '../utils/coverArt';
import { TrackCoverArt } from './VinylDisc';
import { TrackCellCard } from './TrackCellCard';

interface ArtistProfileViewProps {
  artistName: string;
  libraryTracks: TrackCell[];
  cachedTrackIdSet: Set<string>;
  cachingTrackIds: Set<string>;
  currentTrack: TrackCell | null;
  isPlaying: boolean;
  isPublicMode: boolean;
  onBack: () => void;
  onSelectArtist: (artistName: string) => void;
  onPlayLibraryTrack: (track: TrackCell, queue?: TrackCell[]) => void;
  onPlayExternalTrack: (track: ChartTrack, allTracks: ChartTrack[]) => void;
  onShuffleTracks: (tracks: TrackCell[]) => void;
  onAddExternalTrackToLibrary: (track: ChartTrack) => Promise<void>;
  onOpenPicker: (track: TrackCell) => void;
  onToggleFavorite: (trackId: string) => void;
  onAddToPlaylist: (track: TrackCell) => void;
  onDownloadToCache?: (track: TrackCell) => void;
}

type ReleaseFilter = 'all' | 'album' | 'single';

function formatFansCount(fans: number): string {
  if (!fans || fans <= 0) return '';
  if (fans >= 1_000_000) return `${(fans / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
  if (fans >= 1_000) return `${(fans / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(fans);
}

export const ArtistProfileView: React.FC<ArtistProfileViewProps> = ({
  artistName,
  libraryTracks,
  cachedTrackIdSet,
  cachingTrackIds,
  currentTrack,
  isPlaying,
  isPublicMode,
  onBack,
  onSelectArtist,
  onPlayLibraryTrack,
  onPlayExternalTrack,
  onShuffleTracks,
  onAddExternalTrackToLibrary,
  onOpenPicker,
  onToggleFavorite,
  onAddToPlaylist,
  onDownloadToCache,
}) => {
  const [profile, setProfile] = useState<ArtistProfileData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [releaseFilter, setReleaseFilter] = useState<ReleaseFilter>('all');
  const [addingTrackIds, setAddingTrackIds] = useState<Set<string>>(new Set());
  const [portraitFailed, setPortraitFailed] = useState(false);
  const [failedRelatedIds, setFailedRelatedIds] = useState<Set<string>>(() => new Set());

  // Selected release modal/drawer state
  const [selectedRelease, setSelectedRelease] = useState<ArtistRelease | null>(null);
  const [releaseTracks, setReleaseTracks] = useState<ChartTrack[]>([]);
  const [isLoadingRelease, setIsLoadingRelease] = useState<boolean>(false);

  const reqSeqRef = useRef(0);

  useEffect(() => {
    const seq = ++reqSeqRef.current;
    setIsLoading(true);
    setError(null);
    setSelectedRelease(null);
    setReleaseTracks([]);
    setReleaseFilter('all');
    setPortraitFailed(false);
    setFailedRelatedIds(new Set());

    window.scrollTo({ top: 0, behavior: 'smooth' });

    apiFetch(`/api/artist?name=${encodeURIComponent(artistName)}`)
      .then(async (res) => {
        if (seq !== reqSeqRef.current) return;
        if (!res.ok) throw new Error('Не удалось загрузить профиль артиста');
        const data: ArtistProfileData = await res.json();
        if (seq !== reqSeqRef.current) return;
        setProfile(data);
      })
      .catch((err) => {
        if (seq !== reqSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Ошибка загрузки данных артиста');
        setProfile(null);
      })
      .finally(() => {
        if (seq === reqSeqRef.current) {
          setIsLoading(false);
        }
      });
  }, [artistName]);

  const displayName = profile?.name || artistName;
  const palette = getVinylPalette(displayName);

  // Match tracks in user's personal library belonging to this artist
  const savedArtistTracks = useMemo(() => {
    const targetLower = artistName.trim().toLowerCase();
    const profileLower = (profile?.name || '').trim().toLowerCase();
    return libraryTracks.filter((t) => {
      const a = t.artist.toLowerCase();
      return (
        a === targetLower ||
        (profileLower && a === profileLower) ||
        a.includes(targetLower) ||
        (profileLower && a.includes(profileLower))
      );
    });
  }, [libraryTracks, artistName, profile?.name]);

  // Fast lookup map for "already in library" badge on top tracks & releases
  const libraryKeySet = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < libraryTracks.length; i++) {
      const t = libraryTracks[i];
      set.add(`${t.artist.toLowerCase().trim()}|${t.title.toLowerCase().trim()}`);
      set.add(t.title.toLowerCase().trim());
    }
    return set;
  }, [libraryTracks]);

  const filteredReleases = useMemo(() => {
    const all = profile?.releases || [];
    if (releaseFilter === 'all') return all;
    if (releaseFilter === 'album') return all.filter((r) => r.recordType === 'album');
    return all.filter((r) => r.recordType === 'single' || r.recordType === 'ep');
  }, [profile?.releases, releaseFilter]);

  const handleOpenRelease = async (release: ArtistRelease) => {
    if (selectedRelease?.id === release.id) {
      setSelectedRelease(null);
      return;
    }
    setSelectedRelease(release);
    setReleaseTracks([]);
    setIsLoadingRelease(true);
    try {
      const res = await apiFetch(
        `/api/artist/album?id=${encodeURIComponent(release.externalAlbumId)}&provider=${encodeURIComponent(release.provider)}`
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.tracks)) {
          setReleaseTracks(data.tracks);
        }
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingRelease(false);
    }
  };

  const handleSaveExternalTrack = async (track: ChartTrack) => {
    setAddingTrackIds((prev) => new Set(prev).add(track.id));
    try {
      await onAddExternalTrackToLibrary(track);
    } finally {
      setAddingTrackIds((prev) => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
    }
  };

  const handlePlayTopAll = () => {
    if (profile?.topTracks && profile.topTracks.length > 0) {
      onPlayExternalTrack(profile.topTracks[0], profile.topTracks);
    } else if (savedArtistTracks.length > 0) {
      onPlayLibraryTrack(savedArtistTracks[0], savedArtistTracks);
    }
  };

  const isTrackInLibrary = (track: ChartTrack) => {
    const exact = `${(track.artist || displayName).toLowerCase().trim()}|${track.title.toLowerCase().trim()}`;
    return libraryKeySet.has(exact);
  };

  return (
    <div className="space-y-8 pb-8">
      {/* Back Button */}
      <button
        onClick={onBack}
        className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-[#E8FF47] transition-all cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Назад</span>
      </button>

      {/* ARTIST HERO BANNER */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-[#111115] p-6 sm:p-8 shadow-2xl">
        <div
          className="absolute -top-24 -right-24 w-96 h-96 rounded-full blur-3xl opacity-30 pointer-events-none"
          style={{ background: palette.primary }}
        />
        <div
          className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ background: palette.secondary }}
        />

        <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-end gap-6 sm:gap-8">
          {/* Artist Portrait */}
          <div className="relative shrink-0">
            <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-full overflow-hidden border-2 border-white/15 bg-[#18181F] shadow-2xl flex items-center justify-center">
              {profile?.pictureUrl && !portraitFailed ? (
                <img
                  src={profile.pictureUrl}
                  alt={displayName}
                  className="w-full h-full object-cover"
                  onError={() => setPortraitFailed(true)}
                />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${palette.gradient} flex items-center justify-center`}
                >
                  <Disc3 className="w-14 h-14 text-white/70" />
                </div>
              )}
            </div>
            <div className="absolute -bottom-1 -right-1 px-2.5 py-1 rounded-full bg-[#09090B] border border-[#E8FF47]/40 text-[10px] font-extrabold uppercase tracking-wider text-[#E8FF47] shadow-lg">
              Artist
            </div>
          </div>

          {/* Artist Info & Controls */}
          <div className="w-full flex-1 min-w-0 text-center sm:text-left space-y-3">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-zinc-400">
              {profile?.genre && (
                <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-zinc-200 font-semibold">
                  {profile.genre}
                </span>
              )}
              {profile && profile.fans > 0 && (
                <span className="inline-flex items-center gap-1 font-mono-tabular">
                  <Users className="w-3.5 h-3.5 text-[#E8FF47]" />
                  <span>{formatFansCount(profile.fans)} слушателей</span>
                </span>
              )}
              {savedArtistTracks.length > 0 && (
                <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                  <Library className="w-3.5 h-3.5" />
                  <span>В библиотеке: {savedArtistTracks.length}</span>
                </span>
              )}
            </div>

            <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#F5F5F0] leading-none break-words">
              {displayName}
            </h2>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
              <button
                onClick={handlePlayTopAll}
                disabled={
                  (!profile?.topTracks || profile.topTracks.length === 0) &&
                  savedArtistTracks.length === 0
                }
                className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] disabled:opacity-40 text-[#09090B] font-extrabold text-xs sm:text-sm shadow-lg shadow-[#E8FF47]/20 transition-all active:scale-95 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current ml-0.5" />
                <span>Слушать популярное</span>
              </button>

              {savedArtistTracks.length > 0 && (
                <button
                  onClick={() => onShuffleTracks(savedArtistTracks)}
                  className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-[#F5F5F0] font-semibold text-xs sm:text-sm transition-all cursor-pointer"
                >
                  <Shuffle className="w-4 h-4 text-[#E8FF47]" />
                  <span>Микс из моей библиотеки</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Loading / Error State */}
      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center space-y-3 text-zinc-400">
          <div className="w-9 h-9 border-2 border-[#E8FF47] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold">Загрузка дискографии и популярных треков...</p>
        </div>
      ) : error && savedArtistTracks.length === 0 ? (
        <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-center text-sm text-rose-300">
          {error}
        </div>
      ) : (
        <>
          {/* SECTION 1: ПОПУЛЯРНЫЕ ТРЕКИ */}
          {profile && profile.topTracks.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#E8FF47]/15 border border-[#E8FF47]/30 flex items-center justify-center text-[#E8FF47]">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F0]">
                    Популярные треки
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    Главные хиты исполнителя · воспроизведение через YouTube
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {profile.topTracks.slice(0, 10).map((item) => {
                  const inLib = isTrackInLibrary(item);
                  const isAdding = addingTrackIds.has(item.id);
                  const isCurr =
                    currentTrack?.title.toLowerCase() === item.title.toLowerCase() &&
                    currentTrack?.artist.toLowerCase().includes(displayName.toLowerCase());

                  return (
                    <div
                      key={item.id}
                      onClick={() => onPlayExternalTrack(item, profile.topTracks)}
                      className={`group flex items-center justify-between gap-3 p-2.5 rounded-2xl border transition-all cursor-pointer ${
                        isCurr
                          ? 'bg-[#1B1B24] border-[#E8FF47]/50'
                          : 'bg-[#111115] hover:bg-[#17171F] border-white/[0.06] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span
                          className={`font-mono-tabular text-xs font-bold w-6 text-center shrink-0 ${
                            item.rank <= 3 ? 'text-[#E8FF47]' : 'text-zinc-500'
                          }`}
                        >
                          {item.rank}
                        </span>

                        <div className="relative shrink-0">
                          <TrackCoverArt
                            artworkUrl={item.artworkUrl}
                            title={item.title}
                            artist={item.artist}
                            sizeClass="w-11 h-11"
                            roundedClass="rounded-xl"
                          />
                          <div className="absolute inset-0 z-20 rounded-xl bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                            {isCurr && isPlaying ? (
                              <Pause className="w-4 h-4 text-[#E8FF47] fill-current" />
                            ) : (
                              <Play className="w-4 h-4 text-[#E8FF47] fill-current ml-0.5" />
                            )}
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <h4
                            className={`text-xs sm:text-sm font-bold truncate ${
                              isCurr ? 'text-[#E8FF47]' : 'text-[#F5F5F0]'
                            }`}
                          >
                            {item.title}
                          </h4>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {item.album || displayName}
                            {item.durationText && (
                              <span className="font-mono-tabular text-zinc-500">
                                {' '}
                                • {item.durationText}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      {!isPublicMode && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!inLib && !isAdding) handleSaveExternalTrack(item);
                          }}
                          disabled={inLib || isAdding}
                          className={`p-2 rounded-xl border transition-all shrink-0 cursor-pointer ${
                            inLib
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                              : 'bg-white/[0.05] hover:bg-[#E8FF47] border-white/[0.09] text-zinc-300 hover:text-[#09090B]'
                          }`}
                          title={inLib ? 'Уже в библиотеке' : 'Добавить в библиотеку'}
                        >
                          {isAdding ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : inLib ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION 2: ПОСЛЕДНИЕ РЕЛИЗЫ (ДИСКОГРАФИЯ) */}
          {profile && profile.releases.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F0]">
                      Последние релизы
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      Нажмите на релиз, чтобы открыть и послушать треклист
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Все' },
                      { id: 'album', label: 'Альбомы' },
                      { id: 'single', label: 'Синглы и EP' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setReleaseFilter(f.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                        releaseFilter === f.id
                          ? 'bg-[#E8FF47] text-[#09090B] border-[#E8FF47] font-bold'
                          : 'bg-[#111115] text-zinc-400 hover:text-white border-white/[0.08]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar snap-x">
                {filteredReleases.map((rel) => {
                  const isSelected = selectedRelease?.id === rel.id;
                  return (
                    <div
                      key={rel.id}
                      onClick={() => handleOpenRelease(rel)}
                      className={`group snap-start shrink-0 w-40 sm:w-44 rounded-2xl p-3 border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#1B1B24] border-[#E8FF47]/60 shadow-lg shadow-[#E8FF47]/10'
                          : 'bg-[#111115] hover:bg-[#17171F] border-white/[0.06] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="relative mb-3 pr-2.5">
                        <TrackCoverArt
                          artworkUrl={rel.artworkUrl}
                          title={rel.title}
                          artist={displayName}
                          sizeClass="w-full aspect-square"
                          roundedClass="rounded-xl"
                          showPeekingVinyl
                        />
                        <span className="absolute top-2 left-2 z-20 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[10px] font-bold uppercase tracking-wider text-zinc-200 border border-white/10">
                          {rel.recordType === 'single'
                            ? 'Сингл'
                            : rel.recordType === 'ep'
                            ? 'EP'
                            : 'Альбом'}
                        </span>
                      </div>
                      <h4
                        className={`text-xs sm:text-sm font-bold truncate ${
                          isSelected ? 'text-[#E8FF47]' : 'text-[#F5F5F0]'
                        }`}
                      >
                        {rel.title}
                      </h4>
                      <p className="text-[11px] font-mono-tabular text-zinc-500 mt-0.5">
                        {rel.releaseDate || rel.year || 'Релиз'}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Expanded Release Tracklist Panel */}
              {selectedRelease && (
                <div className="rounded-3xl bg-[#14141B] border border-[#E8FF47]/30 p-4 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <TrackCoverArt
                        artworkUrl={selectedRelease.artworkUrl}
                        title={selectedRelease.title}
                        artist={displayName}
                        sizeClass="w-14 h-14 sm:w-16 sm:h-16"
                        roundedClass="rounded-xl"
                      />
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8FF47]">
                          {selectedRelease.recordType === 'single'
                            ? 'Сингл'
                            : selectedRelease.recordType === 'ep'
                            ? 'EP'
                            : 'Альбом'}{' '}
                          • {selectedRelease.releaseDate || selectedRelease.year}
                        </span>
                        <h4 className="font-display text-base sm:text-lg font-extrabold text-[#F5F5F0] truncate">
                          {selectedRelease.title}
                        </h4>
                        <p className="text-xs text-zinc-400">
                          {displayName}
                          {releaseTracks.length > 0 && ` • ${releaseTracks.length} треков`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {releaseTracks.length > 0 && (
                        <button
                          onClick={() => onPlayExternalTrack(releaseTracks[0], releaseTracks)}
                          className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] font-extrabold text-xs cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          <span>Слушать</span>
                        </button>
                      )}
                      <button
                        onClick={() => setSelectedRelease(null)}
                        className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 hover:text-white cursor-pointer"
                        title="Закрыть треклист"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isLoadingRelease ? (
                    <div className="py-6 flex justify-center">
                      <div className="w-6 h-6 border-2 border-[#E8FF47] border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : releaseTracks.length === 0 ? (
                    <p className="text-xs text-zinc-500 text-center py-4">
                      Треклист этого релиза недоступен
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                      {releaseTracks.map((rt) => {
                        const inLib = isTrackInLibrary(rt);
                        const isAdding = addingTrackIds.has(rt.id);
                        return (
                          <div
                            key={rt.id}
                            onClick={() => onPlayExternalTrack(rt, releaseTracks)}
                            className="group flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#0D0D12]/80 hover:bg-[#1A1A24] border border-white/[0.04] hover:border-white/[0.12] transition-all cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className="font-mono-tabular text-xs text-zinc-500 w-5 text-right shrink-0">
                                {rt.rank}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-semibold text-[#F5F5F0] group-hover:text-[#E8FF47] truncate">
                                  {rt.title}
                                </p>
                                <p className="text-[11px] text-zinc-500 truncate">
                                  {rt.artist || displayName}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {rt.durationText && (
                                <span className="font-mono-tabular text-[11px] text-zinc-500">
                                  {rt.durationText}
                                </span>
                              )}
                              {!isPublicMode && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!inLib && !isAdding) handleSaveExternalTrack(rt);
                                  }}
                                  disabled={inLib || isAdding}
                                  className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                                    inLib
                                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                      : 'bg-white/[0.05] hover:bg-[#E8FF47] border-white/[0.08] text-zinc-300 hover:text-[#09090B]'
                                  }`}
                                  title={inLib ? 'Уже в библиотеке' : 'В библиотеку'}
                                >
                                  {isAdding ? (
                                    <RefreshCw className="w-3 h-3 animate-spin" />
                                  ) : inLib ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <Plus className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* SECTION 3: В ВАШЕЙ БИБЛИОТЕКЕ */}
          {savedArtistTracks.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                    <Library className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F0]">
                      В вашей библиотеке ({savedArtistTracks.length})
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      Сохранённые треки этого артиста и оффлайн-кэш
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {savedArtistTracks.map((track, idx) => {
                  const isCurr = currentTrack?.id === track.id;
                  return (
                    <TrackCellCard
                      key={track.id}
                      track={track}
                      trackNumber={idx + 1}
                      isCurrent={isCurr}
                      isPlaying={isCurr && isPlaying}
                      isCached={cachedTrackIdSet.has(track.id)}
                      isCaching={cachingTrackIds.has(track.id)}
                      hideCacheAction={isPublicMode}
                      onPlay={(t) => onPlayLibraryTrack(t, savedArtistTracks)}
                      onOpenPicker={onOpenPicker}
                      onToggleFavorite={onToggleFavorite}
                      onAddToPlaylist={onAddToPlaylist}
                      onDownloadToCache={isPublicMode ? undefined : onDownloadToCache}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION 4: ПОХОЖИЕ АРТИСТЫ */}
          {profile && profile.relatedArtists.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center text-violet-300">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F0]">
                    Похожие артисты
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    Поклонникам также нравится — кликните для перехода
                  </p>
                </div>
              </div>

              <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar snap-x">
                {profile.relatedArtists.map((rel) => (
                  <button
                    key={rel.id}
                    onClick={() => onSelectArtist(rel.name)}
                    className="group snap-start shrink-0 w-32 sm:w-36 rounded-2xl p-3 bg-[#111115] hover:bg-[#181822] border border-white/[0.06] hover:border-[#E8FF47]/40 transition-all text-center cursor-pointer"
                  >
                    <div className="w-24 h-24 mx-auto rounded-full overflow-hidden border border-white/10 bg-[#18181F] mb-2.5 shadow-lg">
                      {rel.pictureUrl && !failedRelatedIds.has(rel.id) ? (
                        <img
                          src={rel.pictureUrl}
                          alt={rel.name}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          loading="lazy"
                          onError={() =>
                            setFailedRelatedIds((prev) => {
                              const next = new Set(prev);
                              next.add(rel.id);
                              return next;
                            })
                          }
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Disc3 className="w-8 h-8 text-zinc-600" />
                        </div>
                      )}
                    </div>
                    <p className="text-xs font-bold text-[#F5F5F0] group-hover:text-[#E8FF47] truncate">
                      {rel.name}
                    </p>
                    {rel.fans ? (
                      <p className="text-[10px] font-mono-tabular text-zinc-500 mt-0.5">
                        {formatFansCount(rel.fans)} слуш.
                      </p>
                    ) : null}
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
