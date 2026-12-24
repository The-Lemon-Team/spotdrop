import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  Play,
  Pause,
  Shuffle,
  Clock,
  Flame,
  Sparkles,
  TrendingUp,
  ListMusic,
  Plus,
  Check,
  ChevronRight,
  Disc3,
  Heart,
  RefreshCw,
} from 'lucide-react';
import type { CachedTrackEntry, ChartTrack, Playlist, TrackCell } from '../types';
import { apiFetch } from '../auth/authManager';
import { getPlaylistCovers, getTrackArtworkUrl, getVinylPalette, proxyThumbnailUrl } from '../utils/coverArt';
import { VinylDisc, TrackCoverArt, PlaylistCoverCollage } from './VinylDisc';

interface HomeShowcaseViewProps {
  profileId: string;
  profileName: string;
  tracks: TrackCell[];
  playlists: Playlist[];
  cachedTracks: CachedTrackEntry[];
  currentTrack: TrackCell | null;
  activeThumbnail?: string | null;
  isPlaying: boolean;
  isPublicMode: boolean;
  onPlayTrack: (track: TrackCell, queue?: TrackCell[]) => void;
  onShuffleLibrary: (tracks: TrackCell[]) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onPlayPlaylist: (playlist: Playlist, shuffle?: boolean) => void;
  onAddChartTrackToLibrary: (chart: ChartTrack) => Promise<void>;
  onPlayChartTrack: (chart: ChartTrack, allCharts: ChartTrack[]) => void;
  onSelectArtist?: (artistName: string) => void;
  onNavigateTab: (tab: 'tracks' | 'playlists' | 'favorites' | 'downloaded' | 'youtube_playlist') => void;
}

type ChartRegion = 'us' | 'ru' | 'trance' | 'house' | 'electronic' | 'gb';

const CHART_TABS: Array<{ id: ChartRegion; label: string }> = [
  { id: 'us', label: 'Топ Мир' },
  { id: 'ru', label: 'Россия' },
  { id: 'trance', label: 'Trance' },
  { id: 'house', label: 'House' },
  { id: 'electronic', label: 'Электроника' },
  { id: 'gb', label: 'UK' },
];

export const HomeShowcaseView: React.FC<HomeShowcaseViewProps> = ({
  profileName,
  tracks,
  playlists,
  cachedTracks,
  currentTrack,
  activeThumbnail,
  isPlaying,
  isPublicMode,
  onPlayTrack,
  onShuffleLibrary,
  onSelectPlaylist,
  onPlayPlaylist,
  onAddChartTrackToLibrary,
  onPlayChartTrack,
  onSelectArtist,
  onNavigateTab,
}) => {
  const [chartRegion, setChartRegion] = useState<ChartRegion>('us');
  const [chartTracks, setChartTracks] = useState<ChartTrack[]>([]);
  const [chartSource, setChartSource] = useState<string>('Свежие чарты');
  const [isLoadingCharts, setIsLoadingCharts] = useState<boolean>(false);
  const [addingChartIds, setAddingChartIds] = useState<Set<string>>(new Set());
  const chartReqSeqRef = useRef(0);

  const loadCharts = useCallback(async (region: ChartRegion) => {
    const seq = ++chartReqSeqRef.current;
    setIsLoadingCharts(true);
    try {
      const res = await apiFetch(`/api/charts?region=${encodeURIComponent(region)}`);
      if (seq !== chartReqSeqRef.current) return;
      if (res.ok) {
        const data = await res.json();
        if (seq !== chartReqSeqRef.current) return;
        if (Array.isArray(data.tracks)) {
          setChartTracks(data.tracks);
          setChartSource(data.source || 'Свежие чарты');
        }
      }
    } catch {
      // keep previous or empty state gracefully
    } finally {
      if (seq === chartReqSeqRef.current) {
        setIsLoadingCharts(false);
      }
    }
  }, []);

  useEffect(() => {
    loadCharts(chartRegion);
  }, [chartRegion, loadCharts]);

  // Quick track map for playlist covers & chart matching
  const trackMap = useMemo(() => {
    const map = new Map<string, TrackCell>();
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      map.set(t.id, t);
      map.set(`${t.artist.toLowerCase().trim()}|${t.title.toLowerCase().trim()}`, t);
    }
    return map;
  }, [tracks]);

  const cachedLastPlayedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < cachedTracks.length; i++) {
      map.set(cachedTracks[i].trackId, cachedTracks[i].lastPlayedAt || cachedTracks[i].cachedAt);
    }
    return map;
  }, [cachedTracks]);

  // Shelf 1: «Продолжить слушать»
  const continueListeningTracks = useMemo(() => {
    const withRecency = tracks
      .map((t) => ({
        track: t,
        recency: Math.max(t.lastPlayedAt || 0, cachedLastPlayedMap.get(t.id) || 0),
      }))
      .filter((item) => item.recency > 0)
      .sort((a, b) => b.recency - a.recency)
      .map((item) => item.track);

    if (withRecency.length >= 4) {
      return withRecency.slice(0, 14);
    }

    // Seed with pinned/favorite tracks if history is still young
    const seen = new Set(withRecency.map((t) => t.id));
    const extras = tracks
      .filter((t) => !seen.has(t.id) && (t.isFavorite || t.pinnedVideoId))
      .slice(0, 12 - withRecency.length);
    return [...withRecency, ...extras].slice(0, 14);
  }, [tracks, cachedLastPlayedMap]);

  // Shelf 2: «Чаще всего на повторе»
  const mostReplayedTracks = useMemo(() => {
    const played = tracks
      .filter((t) => (t.playCount || 0) > 0)
      .slice()
      .sort((a, b) => (b.playCount || 0) - (a.playCount || 0));

    if (played.length >= 4) {
      return played.slice(0, 14);
    }

    const seen = new Set(played.map((t) => t.id));
    const favFallback = tracks
      .filter((t) => !seen.has(t.id) && t.isFavorite)
      .slice(0, 12 - played.length);
    return [...played, ...favFallback].slice(0, 14);
  }, [tracks]);

  // Shelf 3: «Недавно добавленные»
  const recentlyAddedTracks = useMemo(() => {
    return tracks
      .slice()
      .sort((a, b) => {
        const diffAdded = (b.addedAt || 0) - (a.addedAt || 0);
        if (Math.abs(diffAdded) > 1000) return diffAdded;
        return (b.spotifyOrder ?? -1) - (a.spotifyOrder ?? -1);
      })
      .slice(0, 14);
  }, [tracks]);

  // Featured hero track (active track, or first in continue listening, or first in library)
  const heroTrack = currentTrack || continueListeningTracks[0] || tracks[0] || null;
  const heroArtwork =
    (currentTrack && proxyThumbnailUrl(activeThumbnail)) || getTrackArtworkUrl(heroTrack) || null;
  const heroPalette = getVinylPalette(
    heroTrack ? `${heroTrack.artist}|${heroTrack.title}` : profileName
  );

  const handleSaveChartTrack = async (chart: ChartTrack) => {
    setAddingChartIds((prev) => new Set(prev).add(chart.id));
    try {
      await onAddChartTrackToLibrary(chart);
    } finally {
      setAddingChartIds((prev) => {
        const next = new Set(prev);
        next.delete(chart.id);
        return next;
      });
    }
  };

  return (
    <div className="space-y-9 pb-6">
      {/* HERO VINYL STAGE */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#111115] p-5 sm:p-8 shadow-2xl">
        {/* Dynamic Ambient Backlight */}
        <div
          className="absolute -top-24 -right-24 w-80 h-80 rounded-full blur-3xl opacity-35 transition-all duration-1000 pointer-events-none"
          style={{ background: heroPalette.primary }}
        />
        <div
          className="absolute -bottom-28 -left-20 w-72 h-72 rounded-full blur-3xl opacity-20 transition-all duration-1000 pointer-events-none"
          style={{ background: heroPalette.secondary }}
        />

        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6 md:gap-10">
          {/* Left: Editorial Copy & Controls */}
          <div className="w-full min-w-0 flex-1 text-center md:text-left space-y-4">
            <div className="inline-flex max-w-full items-center space-x-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.09] text-[11px] font-semibold tracking-wide text-zinc-300">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isPlaying ? 'bg-[#E8FF47] animate-pulse' : 'bg-zinc-500'
                }`}
              />
              <span className="truncate">
                {currentTrack
                  ? isPlaying
                    ? 'Сейчас на пластинке'
                    : 'Пауза · Готово к запуску'
                  : isPublicMode
                  ? 'Публичный треклист · Постоянная ссылка'
                  : 'Личная виниловая коллекция · Lemon Music'}
              </span>
            </div>

            {heroTrack ? (
              <div className="w-full min-w-0 space-y-1.5">
                <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[#F5F5F0] leading-tight line-clamp-2 break-words">
                  {heroTrack.title}
                </h2>
                <p className="w-full text-sm sm:text-base text-zinc-400 font-medium truncate">
                  {onSelectArtist ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectArtist(heroTrack.artist);
                      }}
                      className="hover:text-[#E8FF47] hover:underline transition-colors cursor-pointer"
                      title={`Открыть страницу артиста ${heroTrack.artist}`}
                    >
                      {heroTrack.artist}
                    </button>
                  ) : (
                    heroTrack.artist
                  )}
                  {heroTrack.album && (
                    <>
                      <span className="mx-2 text-zinc-600">•</span>
                      <span className="text-zinc-500">{heroTrack.album}</span>
                    </>
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[#F5F5F0]">
                  {profileName}
                </h2>
                <p className="text-sm text-zinc-400">
                  Включи любой трек из свежих чартов или добавь свою коллекцию.
                </p>
              </div>
            )}

            {/* Primary CTA Buttons */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 pt-1">
              {heroTrack && (
                <button
                  onClick={() => onPlayTrack(heroTrack, tracks)}
                  className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] font-extrabold text-xs sm:text-sm shadow-lg shadow-[#E8FF47]/20 transition-all active:scale-95 cursor-pointer"
                >
                  {currentTrack?.id === heroTrack.id && isPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-current" />
                      <span>Пауза</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                      <span>{currentTrack?.id === heroTrack.id ? 'Продолжить' : 'Поставить пластинку'}</span>
                    </>
                  )}
                </button>
              )}

              <button
                onClick={() => onShuffleLibrary(tracks)}
                disabled={tracks.length === 0}
                className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-[#F5F5F0] font-semibold text-xs sm:text-sm transition-all disabled:opacity-40 cursor-pointer"
              >
                <Shuffle className="w-4 h-4 text-[#E8FF47]" />
                <span>Винил-микс</span>
              </button>

              <button
                onClick={() => onNavigateTab('tracks')}
                className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-full bg-transparent hover:bg-white/[0.06] border border-white/[0.08] text-zinc-300 hover:text-white font-semibold text-xs sm:text-sm transition-all cursor-pointer"
              >
                <span>Вся медиатека</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Compact Studio Stats */}
            <div className="flex items-center justify-center md:justify-start gap-5 pt-2 text-xs text-zinc-400">
              <div>
                <span className="font-mono-tabular font-bold text-[#F5F5F0]">
                  {tracks.length.toLocaleString()}
                </span>{' '}
                треков
              </div>
              <div className="w-1 h-1 rounded-full bg-zinc-700" />
              <div>
                <span className="font-mono-tabular font-bold text-[#F5F5F0]">
                  {playlists.length}
                </span>{' '}
                плейлистов
              </div>
              {!isPublicMode && (
                <>
                  <div className="w-1 h-1 rounded-full bg-zinc-700" />
                  <button
                    onClick={() => onNavigateTab('downloaded')}
                    className="hover:text-[#E8FF47] transition-colors cursor-pointer"
                  >
                    <span className="font-mono-tabular font-bold text-emerald-400">
                      {cachedTracks.length}
                    </span>{' '}
                    оффлайн
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Right: Interactive Spinning Vinyl Disc */}
          <div
            onClick={() => heroTrack && onPlayTrack(heroTrack, tracks)}
            className="shrink-0 cursor-pointer group"
            title={isPlaying ? 'Нажмите для паузы' : 'Нажмите для воспроизведения'}
          >
            <VinylDisc
              artworkUrl={heroArtwork}
              title={heroTrack?.title}
              artist={heroTrack?.artist}
              isPlaying={Boolean(currentTrack && isPlaying)}
              size="xl"
              showTonearm
              className="transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </div>
        </div>
      </section>

      {/* SHELF 1: ПРОДОЛЖИТЬ СЛУШАТЬ */}
      {continueListeningTracks.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#E8FF47]/10 border border-[#E8FF47]/25 flex items-center justify-center text-[#E8FF47]">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F0] leading-tight">
                  Продолжить слушать
                </h3>
                <p className="text-[11px] text-zinc-500">
                  Недавние пластинки и быстрый возврат в поток
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab('tracks')}
              className="text-xs font-semibold text-zinc-400 hover:text-[#E8FF47] flex items-center space-x-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>Все</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 no-scrollbar snap-x">
            {continueListeningTracks.map((track) => {
              const isCurr = currentTrack?.id === track.id;
              const isActivelyPlaying = isCurr && isPlaying;
              const cover = getTrackArtworkUrl(track);

              return (
                <div
                  key={track.id}
                  onClick={() => onPlayTrack(track, continueListeningTracks)}
                  className={`group snap-start shrink-0 w-36 sm:w-44 rounded-2xl p-2.5 sm:p-3 border transition-all duration-300 cursor-pointer overflow-hidden ${
                    isCurr
                      ? 'bg-[#1A1A22] border-[#E8FF47]/50 shadow-lg shadow-[#E8FF47]/5'
                      : 'bg-[#111115] hover:bg-[#17171E] border-white/[0.06] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="relative mb-2.5 sm:mb-3 pr-4">
                    <TrackCoverArt
                      artworkUrl={cover}
                      title={track.title}
                      artist={track.artist}
                      sizeClass="w-full aspect-square"
                      roundedClass="rounded-xl"
                      isPlaying={isActivelyPlaying}
                      showPeekingVinyl
                    />
                    <div
                      className={`absolute bottom-2 left-2 z-20 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center shadow-xl transition-all duration-200 pointer-events-none ${
                        isActivelyPlaying
                          ? 'bg-[#E8FF47] text-[#09090B] opacity-100 scale-100'
                          : 'bg-[#E8FF47] text-[#09090B] opacity-90 sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0'
                      }`}
                    >
                      {isActivelyPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </div>
                  </div>
                  <h4
                    className={`text-xs sm:text-sm font-bold truncate ${
                      isCurr ? 'text-[#E8FF47]' : 'text-[#F5F5F0]'
                    }`}
                  >
                    {track.title}
                  </h4>
                  {onSelectArtist ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectArtist(track.artist);
                      }}
                      className="block max-w-full text-left text-[11px] text-zinc-400 hover:text-[#E8FF47] hover:underline truncate mt-0.5 transition-colors cursor-pointer"
                      title={`Страница артиста: ${track.artist}`}
                    >
                      {track.artist}
                    </button>
                  ) : (
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">{track.artist}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SHELF 2: ПЛЕЙЛИСТЫ-КАРТОЧКИ С ОБЛОЖКАМИ */}
      {playlists.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/25 flex items-center justify-center text-amber-300 shrink-0">
                <ListMusic className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-xl font-bold text-[#F5F5F0] leading-tight truncate">
                  Плейлисты-карточки
                </h3>
                <p className="text-[11px] text-zinc-500 truncate">
                  Виниловые конверты вашей коллекции ({playlists.length})
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab('playlists')}
              className="text-xs font-semibold text-zinc-400 hover:text-[#E8FF47] flex items-center space-x-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>Все</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 no-scrollbar snap-x">
            {playlists.slice(0, 12).map((pl) => {
              const covers = getPlaylistCovers(pl, trackMap, 4);
              const count = pl.trackCount || pl.trackIds?.length || 0;

              return (
                <div
                  key={pl.id}
                  onClick={() => onSelectPlaylist(pl.id)}
                  className="group snap-start shrink-0 w-40 sm:w-48 rounded-2xl p-2.5 sm:p-3 bg-[#111115] hover:bg-[#17171E] border border-white/[0.07] hover:border-white/[0.16] transition-all duration-300 cursor-pointer"
                >
                  {/* Vinyl Sleeve Cover Collage */}
                  <div className="relative w-full aspect-square mb-2.5 sm:mb-3">
                    <PlaylistCoverCollage
                      covers={covers}
                      name={pl.name}
                      subtitle="Vinyl Mix"
                    />

                    {/* Subtle gradient & Play Controls (touch-safe: never invisible hit targets on mobile) */}
                    <div className="absolute inset-0 rounded-xl bg-gradient-to-t from-black/75 via-black/10 to-transparent opacity-60 group-hover:opacity-90 transition-opacity pointer-events-none" />
                    <div className="absolute bottom-2 right-2 flex items-center space-x-1.5 z-20">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayPlaylist(pl, true);
                        }}
                        className="hidden sm:flex w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white border border-white/15 items-center justify-center backdrop-blur-md cursor-pointer opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto transition-opacity"
                        title="Перемешать плейлист"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayPlaylist(pl, false);
                        }}
                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] flex items-center justify-center shadow-lg cursor-pointer opacity-95 sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 transition-all"
                        title="Слушать плейлист"
                      >
                        <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current ml-0.5" />
                      </button>
                    </div>
                  </div>

                  <h4 className="text-xs sm:text-sm font-bold text-[#F5F5F0] group-hover:text-[#E8FF47] transition-colors truncate">
                    {pl.name}
                  </h4>
                  <p className="text-[11px] text-zinc-500 font-mono-tabular mt-0.5 whitespace-nowrap">
                    {count} треков
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SHELF 3: СВЕЖИЕ ЧАРТЫ */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-400/25 flex items-center justify-center text-rose-300">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F0] leading-tight">
                Свежие чарты
              </h3>
              <p className="text-[11px] text-zinc-500">
                {chartSource} · Прослушивание через YouTube и сохранение в библиотеку в 1 клик
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {CHART_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setChartRegion(tab.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap border ${
                  chartRegion === tab.id
                    ? 'bg-[#E8FF47] text-[#09090B] border-[#E8FF47] font-bold'
                    : 'bg-[#14141A] text-zinc-400 hover:text-white border-white/[0.08]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isLoadingCharts && chartTracks.length === 0 ? (
          <div className="flex gap-3.5 overflow-x-auto pb-2 no-scrollbar">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="shrink-0 w-64 h-24 rounded-2xl bg-[#111115] border border-white/[0.06] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {chartTracks.slice(0, 12).map((item) => {
              const normKey = `${item.artist.toLowerCase().trim()}|${item.title.toLowerCase().trim()}`;
              const inLibrary = trackMap.has(normKey);
              const isCurr =
                currentTrack?.title.toLowerCase() === item.title.toLowerCase() &&
                currentTrack?.artist.toLowerCase() === item.artist.toLowerCase();
              const isAdding = addingChartIds.has(item.id);

              return (
                <div
                  key={item.id}
                  onClick={() => onPlayChartTrack(item, chartTracks)}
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
                      {String(item.rank).padStart(2, '0')}
                    </span>

                    <div className="relative shrink-0">
                      <TrackCoverArt
                        artworkUrl={item.artworkUrl}
                        title={item.title}
                        artist={item.artist}
                        sizeClass="w-12 h-12"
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
                      {onSelectArtist ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectArtist(item.artist);
                          }}
                          className="block max-w-full text-left text-[11px] text-zinc-400 hover:text-[#E8FF47] hover:underline truncate transition-colors cursor-pointer"
                          title={`Страница артиста: ${item.artist}`}
                        >
                          {item.artist}
                        </button>
                      ) : (
                        <p className="text-[11px] text-zinc-400 truncate">{item.artist}</p>
                      )}
                      {item.genre && (
                        <span className="inline-block mt-0.5 text-[10px] text-zinc-500">
                          {item.genre}
                        </span>
                      )}
                    </div>
                  </div>

                  {!isPublicMode && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!inLibrary && !isAdding) handleSaveChartTrack(item);
                      }}
                      disabled={inLibrary || isAdding}
                      className={`p-2 rounded-xl border transition-all shrink-0 cursor-pointer ${
                        inLibrary
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : 'bg-white/[0.05] hover:bg-[#E8FF47] border-white/[0.09] text-zinc-300 hover:text-[#09090B]'
                      }`}
                      title={inLibrary ? 'Уже в вашей библиотеке' : 'Добавить в личную библиотеку'}
                    >
                      {isAdding ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : inLibrary ? (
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
        )}
      </section>

      {/* SHELF 4: ЧАЩЕ ВСЕГО НА ПОВТОРЕ */}
      {mostReplayedTracks.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-orange-500/15 border border-orange-400/25 flex items-center justify-center text-orange-300">
                <Flame className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F0] leading-tight">
                  Чаще всего на повторе
                </h3>
                <p className="text-[11px] text-zinc-500">
                  Золотая ротация вашей фонотеки
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab('favorites')}
              className="text-xs font-semibold text-zinc-400 hover:text-[#E8FF47] flex items-center space-x-1 transition-colors cursor-pointer"
            >
              <span>Избранное</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex gap-3.5 overflow-x-auto pb-2 no-scrollbar snap-x">
            {mostReplayedTracks.map((track, idx) => {
              const isCurr = currentTrack?.id === track.id;
              const cover = getTrackArtworkUrl(track);
              return (
                <div
                  key={track.id}
                  onClick={() => onPlayTrack(track, mostReplayedTracks)}
                  className={`group snap-start shrink-0 w-64 flex items-center gap-3 p-3 rounded-2xl border transition-all cursor-pointer ${
                    isCurr
                      ? 'bg-[#1B1B24] border-[#E8FF47]/50'
                      : 'bg-[#111115] hover:bg-[#17171F] border-white/[0.06] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <TrackCoverArt
                      artworkUrl={cover}
                      title={track.title}
                      artist={track.artist}
                      sizeClass="w-14 h-14"
                      roundedClass="rounded-xl"
                    />
                    <span className="absolute -top-1.5 -left-1.5 z-20 px-1.5 py-0.5 rounded-md bg-[#09090B] border border-white/15 font-mono-tabular text-[10px] font-bold text-[#E8FF47]">
                      #{idx + 1}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4
                      className={`text-xs sm:text-sm font-bold truncate ${
                        isCurr ? 'text-[#E8FF47]' : 'text-[#F5F5F0]'
                      }`}
                    >
                      {track.title}
                    </h4>
                    {onSelectArtist ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectArtist(track.artist);
                        }}
                        className="block max-w-full text-left text-[11px] text-zinc-400 hover:text-[#E8FF47] hover:underline truncate transition-colors cursor-pointer"
                        title={`Страница артиста: ${track.artist}`}
                      >
                        {track.artist}
                      </button>
                    ) : (
                      <p className="text-[11px] text-zinc-400 truncate">{track.artist}</p>
                    )}
                    <div className="flex items-center gap-2 mt-1 text-[10px] text-zinc-500">
                      {track.playCount > 0 ? (
                        <span className="font-mono-tabular text-amber-300/90 font-semibold">
                          ×{track.playCount} прослуш.
                        </span>
                      ) : track.isFavorite ? (
                        <span className="inline-flex items-center gap-1 text-rose-400">
                          <Heart className="w-2.5 h-2.5 fill-current" /> Любимый
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SHELF 5: НЕДАВНО ДОБАВЛЕННЫЕ */}
      {recentlyAddedTracks.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center text-emerald-300 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-xl font-bold text-[#F5F5F0] leading-tight truncate">
                  Недавно добавленные
                </h3>
                <p className="text-[11px] text-zinc-500 truncate">
                  Новые поступления в библиотеку
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab('tracks')}
              className="text-xs font-semibold text-zinc-400 hover:text-[#E8FF47] flex items-center space-x-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span className="sm:hidden">Все</span>
              <span className="hidden sm:inline">Открыть список</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar snap-x">
            {recentlyAddedTracks.map((track) => {
              const isCurr = currentTrack?.id === track.id;
              const isActivelyPlaying = isCurr && isPlaying;
              const cover = getTrackArtworkUrl(track);

              return (
                <div
                  key={track.id}
                  onClick={() => onPlayTrack(track, recentlyAddedTracks)}
                  className={`group snap-start shrink-0 w-36 sm:w-40 rounded-2xl p-2.5 border transition-all cursor-pointer ${
                    isCurr
                      ? 'bg-[#1A1A22] border-[#E8FF47]/50'
                      : 'bg-[#111115] hover:bg-[#17171E] border-white/[0.06] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="relative mb-2.5">
                    <TrackCoverArt
                      artworkUrl={cover}
                      title={track.title}
                      artist={track.artist}
                      sizeClass="w-full aspect-square"
                      roundedClass="rounded-xl"
                    />
                    <div
                      className={`absolute bottom-2 right-2 z-20 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all ${
                        isActivelyPlaying
                          ? 'bg-[#E8FF47] text-[#09090B] opacity-100'
                          : 'bg-[#E8FF47] text-[#09090B] opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {isActivelyPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </div>
                  </div>
                  <h4
                    className={`text-xs font-bold truncate ${
                      isCurr ? 'text-[#E8FF47]' : 'text-[#F5F5F0]'
                    }`}
                  >
                    {track.title}
                  </h4>
                  {onSelectArtist ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectArtist(track.artist);
                      }}
                      className="block max-w-full text-left text-[11px] text-zinc-500 hover:text-[#E8FF47] hover:underline truncate mt-0.5 transition-colors cursor-pointer"
                      title={`Страница артиста: ${track.artist}`}
                    >
                      {track.artist}
                    </button>
                  ) : (
                    <p className="text-[11px] text-zinc-500 truncate mt-0.5">{track.artist}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
