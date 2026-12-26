import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Play,
  Pause,
  Shuffle,
  Heart,
  Plus,
  Check,
  Sparkles,
  RefreshCw,
  SlidersHorizontal,
  Star,
  EyeOff,
  StickyNote,
  ListPlus,
  UserCheck,
  Search,
  ChevronDown,
  ChevronUp,
  Disc3,
  Clock,
} from 'lucide-react';
import type {
  CalendarMonthData,
  CalendarTrackItem,
  CalendarTreeSummary,
  ChartTrack,
  GenreCalendarKey,
  RadarConfig,
  TrackCell,
  TrackMemoryEntry,
} from '../types';
import { apiFetch } from '../auth/authManager';
import {
  addTrackToLibrary,
  createPlaylist,
  normalizeTrackKey,
  recordTrackHeard,
  setTrackNote,
} from '../db/banditaDb';
import {
  getAccountSnapshot,
  subscribeAccount,
  toggleFavoriteRadarArtist,
  toggleMutedRadarArtist,
  updateRadarPreferences,
} from '../auth/accountManager';
import { proxyThumbnailUrl } from '../utils/coverArt';

interface CalendarTreeViewProps {
  profileId: string;
  libraryTracks: TrackCell[];
  memoryEntries: TrackMemoryEntry[];
  currentTrack: TrackCell | null;
  isPlaying: boolean;
  onPlayCalendarTrack: (track: ChartTrack, allTracks: ChartTrack[]) => void;
  onSelectArtist?: (artistName: string) => void;
  onOpenAccountModal: () => void;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

type GenreFilter = 'all' | GenreCalendarKey;
type StatusFilter = 'all' | 'unheard' | 'heard' | 'kept' | 'fav_artists';

const GENRE_STYLES: Record<
  GenreCalendarKey,
  { label: string; dot: string; activeBg: string; badge: string }
> = {
  trance: {
    label: 'Trance',
    dot: 'bg-[#00E5FF]',
    activeBg: 'bg-[#00E5FF] text-[#09090B] shadow-lg shadow-[#00E5FF]/20',
    badge: 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/35',
  },
  techno: {
    label: 'Techno',
    dot: 'bg-[#E8FF47]',
    activeBg: 'bg-[#E8FF47] text-[#09090B] shadow-lg shadow-[#E8FF47]/20',
    badge: 'bg-[#E8FF47]/15 text-[#E8FF47] border-[#E8FF47]/35',
  },
  deep_house: {
    label: 'Deep House',
    dot: 'bg-[#FF7A59]',
    activeBg: 'bg-[#FF7A59] text-[#09090B] shadow-lg shadow-[#FF7A59]/20',
    badge: 'bg-[#FF7A59]/15 text-[#FF7A59] border-[#FF7A59]/35',
  },
};

function toChartTrack(item: CalendarTrackItem): ChartTrack {
  return {
    id: item.id,
    rank: item.rank || 1,
    title: item.title,
    artist: item.artist,
    album: item.album,
    artworkUrl: item.artworkUrl,
    genre: GENRE_STYLES[item.genre]?.label || item.genre,
    releaseDate: item.releaseDate,
    source: item.source,
    durationText: item.durationText,
  };
}

export const CalendarTreeView: React.FC<CalendarTreeViewProps> = React.memo(
  function CalendarTreeView({
    profileId,
    libraryTracks,
    memoryEntries,
    currentTrack,
    isPlaying,
    onPlayCalendarTrack,
    onSelectArtist,
    onOpenAccountModal,
    onToast,
  }) {
    const [tree, setTree] = useState<CalendarTreeSummary | null>(null);
    const [radar, setRadar] = useState<RadarConfig | null>(null);
    const [selectedYear, setSelectedYear] = useState<number>(2026);
    // 'summary' = "Итоги года · Прижилось", otherwise 'YYYY-MM'
    const [selectedMonthKey, setSelectedMonthKey] = useState<string>('2026-12');
    const [monthData, setMonthData] = useState<CalendarMonthData | null>(null);
    const [genreFilter, setGenreFilter] = useState<GenreFilter>('all');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [isLoadingTree, setIsLoadingTree] = useState(true);
    const [isLoadingMonth, setIsLoadingMonth] = useState(false);
    const [isRefreshingServer, setIsRefreshingServer] = useState(false);

    // Artist Radar drawer
    const [showRadarPanel, setShowRadarPanel] = useState(false);
    const [radarGenreTab, setRadarGenreTab] = useState<GenreCalendarKey>('trance');
    const [radarSearch, setRadarSearch] = useState('');
    const [newRadarArtist, setNewRadarArtist] = useState('');

    // Inline Note Editor
    const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
    const [noteDraft, setNoteDraft] = useState('');

    // Account state
    const [accountSnap, setAccountSnap] = useState(() => getAccountSnapshot());
    useEffect(() => {
      setAccountSnap(getAccountSnapshot());
      return subscribeAccount(() => setAccountSnap(getAccountSnapshot()));
    }, []);

    // Quick lookup maps
    const libraryByKey = useMemo(() => {
      const map = new Map<string, TrackCell>();
      for (const t of libraryTracks) {
        map.set(normalizeTrackKey(t.artist, t.title), t);
      }
      return map;
    }, [libraryTracks]);

    const memoryByKey = useMemo(() => {
      const map = new Map<string, TrackMemoryEntry>();
      for (const m of memoryEntries) {
        map.set(m.trackKey, m);
      }
      return map;
    }, [memoryEntries]);

    const favArtistSets = useMemo(() => {
      const prefs = accountSnap.radarPrefs.favoriteArtists;
      return {
        trance: new Set((prefs.trance || []).map((a) => a.toLowerCase())),
        techno: new Set((prefs.techno || []).map((a) => a.toLowerCase())),
        deep_house: new Set((prefs.deep_house || []).map((a) => a.toLowerCase())),
      };
    }, [accountSnap.radarPrefs.favoriteArtists]);

    const mutedArtistSets = useMemo(() => {
      const prefs = accountSnap.radarPrefs.mutedArtists;
      return {
        trance: new Set((prefs.trance || []).map((a) => a.toLowerCase())),
        techno: new Set((prefs.techno || []).map((a) => a.toLowerCase())),
        deep_house: new Set((prefs.deep_house || []).map((a) => a.toLowerCase())),
      };
    }, [accountSnap.radarPrefs.mutedArtists]);

    // Load Calendar Tree + Radar
    const loadTreeAndRadar = useCallback(async () => {
      setIsLoadingTree(true);
      try {
        const [treeRes, radarRes] = await Promise.all([
          apiFetch('/api/calendar/tree'),
          apiFetch('/api/calendar/radar'),
        ]);
        if (treeRes.ok) {
          const data: CalendarTreeSummary = await treeRes.json();
          setTree(data);
          setIsRefreshingServer(Boolean(data.refreshStatus?.running));
          if (data.years.length > 0) {
            const firstYear = data.years[0];
            setSelectedYear((prev) =>
              data.years.some((y) => y.year === prev) ? prev : firstYear.year
            );
            const months = firstYear.months;
            if (months.length > 0) {
              setSelectedMonthKey((prev) => {
                if (prev === 'summary') return prev;
                if (months.some((m) => m.monthKey === prev)) return prev;
                return months[months.length - 1].monthKey;
              });
            }
          }
        }
        if (radarRes.ok) {
          setRadar(await radarRes.json());
        }
      } catch {
        // ignore gracefully
      } finally {
        setIsLoadingTree(false);
      }
    }, []);

    useEffect(() => {
      loadTreeAndRadar();
    }, [loadTreeAndRadar]);

    // Load selected month tracks
    const monthReqSeq = useRef(0);
    const loadMonth = useCallback(async (monthKey: string) => {
      if (!monthKey || monthKey === 'summary') return;
      const [y, m] = monthKey.split('-');
      if (!y || !m) return;
      const seq = ++monthReqSeq.current;
      setIsLoadingMonth(true);
      try {
        const res = await apiFetch(
          `/api/calendar/month?year=${encodeURIComponent(y)}&month=${encodeURIComponent(m)}`
        );
        if (seq !== monthReqSeq.current) return;
        if (res.ok) {
          setMonthData(await res.json());
        }
      } catch {
        // ignore
      } finally {
        if (seq === monthReqSeq.current) {
          setIsLoadingMonth(false);
        }
      }
    }, []);

    useEffect(() => {
      if (selectedMonthKey !== 'summary') {
        loadMonth(selectedMonthKey);
      }
    }, [selectedMonthKey, loadMonth]);

    // Poll refresh status while server is rebuilding calendar
    useEffect(() => {
      if (!isRefreshingServer) return;
      const timer = window.setInterval(async () => {
        try {
          const res = await apiFetch('/api/calendar/status');
          if (res.ok) {
            const st = await res.json();
            if (!st.running) {
              setIsRefreshingServer(false);
              await loadTreeAndRadar();
              if (selectedMonthKey !== 'summary') {
                await loadMonth(selectedMonthKey);
              }
              onToast('Календарь релизов обновлён!', 'success');
            }
          }
        } catch {
          // ignore
        }
      }, 3000);
      return () => window.clearInterval(timer);
    }, [isRefreshingServer, loadTreeAndRadar, loadMonth, selectedMonthKey, onToast]);

    const handleTriggerRefresh = async (fromMonth?: string) => {
      try {
        setIsRefreshingServer(true);
        const res = await apiFetch('/api/calendar/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fromMonth: fromMonth || '2026-06',
            extraArtistsByGenre: accountSnap.radarPrefs.customArtists,
            async: true,
          }),
        });
        if (res.ok) {
          onToast('Обновление календаря запущено в фоне...', 'info');
        } else {
          setIsRefreshingServer(false);
          onToast('Не удалось запустить обновление календаря', 'error');
        }
      } catch {
        setIsRefreshingServer(false);
        onToast('Сервер недоступен для обновления календаря', 'error');
      }
    };

    const handleAddRadarArtist = async () => {
      const clean = newRadarArtist.trim();
      if (!clean) return;
      const g = radarGenreTab;

      // Update local account custom artists
      updateRadarPreferences(profileId, (prev) => ({
        ...prev,
        customArtists: {
          ...prev.customArtists,
          [g]: Array.from(new Set([...(prev.customArtists[g] || []), clean])),
        },
        favoriteArtists: {
          ...prev.favoriteArtists,
          [g]: Array.from(new Set([...(prev.favoriteArtists[g] || []), clean])),
        },
      }));

      // Also persist to server global radar.json
      if (radar) {
        const nextList = Array.from(new Set([clean, ...(radar[g] || [])]));
        try {
          const res = await apiFetch('/api/calendar/radar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [g]: nextList }),
          });
          if (res.ok) {
            setRadar(await res.json());
          }
        } catch {
          // keep local update
        }
      }

      setNewRadarArtist('');
      onToast(
        `Артист «${clean}» добавлен в радар (${GENRE_STYLES[g].label}). Нажмите «Обновить», чтобы подтянуть его релизы.`,
        'success'
      );
    };

    // Active Year Node
    const activeYearNode = useMemo(() => {
      if (!tree || tree.years.length === 0) return null;
      return tree.years.find((y) => y.year === selectedYear) || tree.years[0];
    }, [tree, selectedYear]);

    // Group months of active year by season
    const seasonsGrouped = useMemo(() => {
      if (!activeYearNode) return [];
      const order: Array<'summer' | 'autumn' | 'winter' | 'spring'> = [
        'summer',
        'autumn',
        'winter',
        'spring',
      ];
      const map = new Map<
        string,
        { id: string; label: string; emoji: string; months: typeof activeYearNode.months }
      >();
      for (const m of activeYearNode.months) {
        if (!map.has(m.season.id)) {
          map.set(m.season.id, {
            id: m.season.id,
            label: m.season.label,
            emoji: m.season.emoji,
            months: [],
          });
        }
        map.get(m.season.id)!.months.push(m);
      }
      return order.map((id) => map.get(id)).filter(Boolean) as Array<{
        id: string;
        label: string;
        emoji: string;
        months: typeof activeYearNode.months;
      }>;
    }, [activeYearNode]);

    // Summary tracks across the selected year ("Итоги года · Прижилось")
    const yearSummaryEntries = useMemo(() => {
      const yearPrefix = `${selectedYear}-`;
      return memoryEntries
        .filter((m) => {
          const inYear =
            m.origin?.year === selectedYear ||
            m.activeMonths.some((mk) => mk.startsWith(yearPrefix)) ||
            (m.savedAt && new Date(m.savedAt).getFullYear() === selectedYear) ||
            (m.firstHeardAt && new Date(m.firstHeardAt).getFullYear() === selectedYear);
          if (!inYear) return false;
          if (genreFilter !== 'all' && m.origin?.genre && m.origin.genre !== genreFilter) {
            return false;
          }
          return true;
        })
        .sort((a, b) => {
          // Kept + multi-month lingered first
          const scoreA =
            (a.status === 'kept' ? 100 : 10) +
            a.activeMonths.length * 20 +
            (a.note ? 5 : 0);
          const scoreB =
            (b.status === 'kept' ? 100 : 10) +
            b.activeMonths.length * 20 +
            (b.note ? 5 : 0);
          if (scoreB !== scoreA) return scoreB - scoreA;
          return (b.lastHeardAt || b.updatedAt) - (a.lastHeardAt || a.updatedAt);
        });
    }, [memoryEntries, selectedYear, genreFilter]);

    // Visible tracks for the currently selected month
    const displayedMonthTracks = useMemo(() => {
      if (!monthData) return [];
      const genres: GenreCalendarKey[] =
        genreFilter === 'all' ? ['trance', 'techno', 'deep_house'] : [genreFilter];

      const list: CalendarTrackItem[] = [];
      for (const g of genres) {
        const items = monthData.genres?.[g] || [];
        for (const item of items) {
          const artistLower = (item.radarArtist || item.artist || '').toLowerCase();
          // Hide muted artists unless user specifically searches for them
          if (!searchQuery.trim() && mutedArtistSets[g].has(artistLower)) {
            continue;
          }
          list.push(item);
        }
      }

      // Sort: starred radar artists slightly boosted when viewing 'all' or normal, then by releaseDate / score
      const q = searchQuery.trim().toLowerCase();
      return list
        .filter((item) => {
          if (q) {
            const hay = `${item.title} ${item.artist} ${item.album}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }

          const mem = memoryByKey.get(item.trackKey);
          const inLib = libraryByKey.has(item.trackKey);
          const isKept = inLib || mem?.status === 'kept';
          const isHeard = isKept || mem?.status === 'heard';

          if (statusFilter === 'unheard' && isHeard) return false;
          if (statusFilter === 'heard' && !isHeard) return false;
          if (statusFilter === 'kept' && !isKept) return false;
          if (statusFilter === 'fav_artists') {
            const aLower = (item.radarArtist || item.artist || '').toLowerCase();
            if (!favArtistSets[item.genre].has(aLower)) return false;
          }
          return true;
        })
        .sort((a, b) => {
          const favA = favArtistSets[a.genre].has((a.radarArtist || a.artist || '').toLowerCase())
            ? 1
            : 0;
          const favB = favArtistSets[b.genre].has((b.radarArtist || b.artist || '').toLowerCase())
            ? 1
            : 0;
          if (favB !== favA) return favB - favA;
          return (b.score || 0) - (a.score || 0);
        });
    }, [
      monthData,
      genreFilter,
      searchQuery,
      statusFilter,
      memoryByKey,
      libraryByKey,
      favArtistSets,
      mutedArtistSets,
    ]);

    const monthStats = useMemo(() => {
      if (!monthData) return { total: 0, heard: 0, kept: 0 };
      const all = [
        ...(monthData.genres.trance || []),
        ...(monthData.genres.techno || []),
        ...(monthData.genres.deep_house || []),
      ];
      let heard = 0;
      let kept = 0;
      for (const item of all) {
        const mem = memoryByKey.get(item.trackKey);
        const inLib = libraryByKey.has(item.trackKey);
        if (inLib || mem?.status === 'kept') {
          kept++;
          heard++;
        } else if (mem?.status === 'heard') {
          heard++;
        }
      }
      return { total: all.length, heard, kept };
    }, [monthData, memoryByKey, libraryByKey]);

    const handleSaveTrack = async (item: CalendarTrackItem, likeIt: boolean) => {
      const [yStr, mStr] = item.monthKey.split('-');
      const res = await addTrackToLibrary(profileId, {
        title: item.title,
        artist: item.artist,
        album: item.album,
        artworkUrl: item.artworkUrl,
        isFavorite: likeIt,
        tags: [`#${item.genre}`, `#${item.monthKey}`],
        origin: {
          year: Number(yStr),
          month: Number(mStr),
          monthKey: item.monthKey,
          genre: item.genre,
        },
      });
      if (likeIt) {
        onToast(`Лайк и сохранение в библиотеку: «${item.title}»`, 'success');
      } else if (res.alreadyExists) {
        onToast(`«${item.title}» уже есть в библиотеке`, 'info');
      } else {
        onToast(`Добавлено в библиотеку: «${item.title}»`, 'success');
      }
    };

    const handleMarkHeardManually = async (item: CalendarTrackItem) => {
      const [yStr, mStr] = item.monthKey.split('-');
      await recordTrackHeard(
        profileId,
        {
          trackId: item.id,
          title: item.title,
          artist: item.artist,
          album: item.album,
          artworkUrl: item.artworkUrl,
        },
        {
          year: Number(yStr),
          month: Number(mStr),
          monthKey: item.monthKey,
          genre: item.genre,
        }
      );
      onToast(`Отмечено как прослушанное: «${item.title}»`, 'info');
    };

    const handleSaveNote = async (item: {
      trackKey: string;
      id?: string;
      title: string;
      artist: string;
      album?: string;
      artworkUrl?: string;
      monthKey?: string;
      genre?: GenreCalendarKey;
    }) => {
      const origin =
        item.monthKey && item.genre
          ? {
              year: Number(item.monthKey.split('-')[0]),
              month: Number(item.monthKey.split('-')[1]),
              monthKey: item.monthKey,
              genre: item.genre,
            }
          : undefined;
      await setTrackNote(
        profileId,
        {
          trackId: item.id,
          title: item.title,
          artist: item.artist,
          album: item.album,
          artworkUrl: item.artworkUrl,
        },
        noteDraft,
        origin
      );
      setEditingNoteKey(null);
      setNoteDraft('');
      onToast(noteDraft.trim() ? 'Заметка сохранена' : 'Заметка очищена', 'success');
    };

    const handleCreateYearPlaylist = async () => {
      const kept = yearSummaryEntries.filter(
        (m) => m.status === 'kept' || m.activeMonths.length >= 2
      );
      if (kept.length === 0) {
        onToast('Пока нет прижившихся треков для плейлиста', 'info');
        return;
      }
      const trackIds: string[] = [];
      for (const entry of kept) {
        const lib = libraryByKey.get(entry.trackKey);
        if (lib) {
          trackIds.push(lib.id);
        } else {
          const added = await addTrackToLibrary(profileId, {
            title: entry.title,
            artist: entry.artist,
            album: entry.album,
            artworkUrl: entry.artworkUrl,
            origin: entry.origin,
          });
          trackIds.push(added.track.id);
        }
      }
      const plName = `Прижилось за ${selectedYear} (Календарь)`;
      await createPlaylist(profileId, plName, trackIds);
      onToast(`Создан плейлист «${plName}» (${trackIds.length} треков)!`, 'success');
    };

    const handlePlayList = (items: CalendarTrackItem[], shuffle = false) => {
      if (items.length === 0) return;
      const chartList = items.map(toChartTrack);
      const queue = shuffle
        ? [...chartList].sort(() => Math.random() - 0.5)
        : chartList;
      onPlayCalendarTrack(queue[0], queue);
    };

    const totalRadarCount = radar
      ? radar.trance.length + radar.techno.length + radar.deep_house.length
      : 120;

    return (
      <div className="space-y-5">
        {/* Hero Header */}
        <div className="rounded-3xl bg-gradient-to-br from-[#14151D] via-[#101118] to-[#0B0C10] border border-white/[0.08] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center flex-wrap gap-2">
                <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-[#E8FF47]/15 border border-[#E8FF47]/35 text-[11px] font-bold text-[#E8FF47]">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Дерево времени · с лета 2026</span>
                </span>
                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] text-zinc-400">
                  <Clock className="w-3 h-3" />
                  <span>Спокойное обновление раз в неделю</span>
                </span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#F5F5F0]">
                Календарь релизов: Trance · Techno · Deep House
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl">
                Релизы сильных артистов сцены по месяцам (включая Claptone, Boris Brejcha и ещё{' '}
                {totalRadarCount - 2} имён). Дерево мягко помнит, что ты уже слушал, какие треки
                забрал в плейлист и что осталось с тобой надолго.
              </p>
            </div>

            <div className="flex items-center flex-wrap gap-2 shrink-0">
              <button
                onClick={onOpenAccountModal}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  accountSnap.account
                    ? 'bg-emerald-400/15 border-emerald-400/40 text-emerald-300'
                    : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.1] text-zinc-200'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  {accountSnap.account
                    ? `${accountSnap.account.avatarEmoji} @${accountSnap.account.username}`
                    : 'Войти для синхронизации'}
                </span>
              </button>

              <button
                onClick={() => setShowRadarPanel((v) => !v)}
                className={`inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  showRadarPanel
                    ? 'bg-[#E8FF47] text-[#09090B] border-[#E8FF47]'
                    : 'bg-[#161822] hover:bg-[#1E2130] border-white/[0.1] text-zinc-200'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Радар ({totalRadarCount})</span>
                {showRadarPanel ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                onClick={() => handleTriggerRefresh('2026-06')}
                disabled={isRefreshingServer}
                className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 disabled:opacity-60 cursor-pointer"
                title="Обновить релизы по текущему радару"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#E8FF47] ${
                    isRefreshingServer ? 'animate-spin' : ''
                  }`}
                />
                <span>{isRefreshingServer ? 'Сбор...' : 'Обновить'}</span>
              </button>
            </div>
          </div>

          {/* Expandable Artist Radar Curation Panel */}
          {showRadarPanel && radar && (
            <div className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(['trance', 'techno', 'deep_house'] as GenreCalendarKey[]).map((g) => (
                    <button
                      key={g}
                      onClick={() => setRadarGenreTab(g)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center space-x-1.5 ${
                        radarGenreTab === g
                          ? GENRE_STYLES[g].activeBg
                          : 'bg-[#161822] text-zinc-400 hover:text-white border border-white/[0.08]'
                      }`}
                    >
                      <span>{GENRE_STYLES[g].label}</span>
                      <span className="font-mono-tabular text-[10px] opacity-80">
                        ({radar[g].length})
                      </span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={radarSearch}
                      onChange={(e) => setRadarSearch(e.target.value)}
                      placeholder="Поиск в радаре..."
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-[#09090B] border border-white/[0.08] text-xs text-white placeholder-zinc-500 outline-none focus:border-[#E8FF47]/60 w-40 sm:w-48"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newRadarArtist}
                      onChange={(e) => setNewRadarArtist(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddRadarArtist()}
                      placeholder="+ Добавить артиста..."
                      className="px-3 py-1.5 rounded-xl bg-[#09090B] border border-white/[0.08] text-xs text-white placeholder-zinc-500 outline-none focus:border-[#E8FF47]/60 w-36 sm:w-44"
                    />
                    <button
                      onClick={handleAddRadarArtist}
                      className="px-2.5 py-1.5 rounded-xl bg-[#E8FF47] text-[#09090B] font-bold text-xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-zinc-400">
                Нажмите <strong className="text-[#E8FF47]">★</strong> чтобы отметить любимых
                артистов (их релизы поднимаются наверх), или{' '}
                <strong className="text-zinc-200">глаз</strong> чтобы скрыть артиста из календаря.
                Выбор синхронизируется с вашим аккаунтом.
              </p>

              <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1">
                {Array.from(
                  new Set([
                    ...(accountSnap.radarPrefs.customArtists[radarGenreTab] || []),
                    ...(radar[radarGenreTab] || []),
                  ])
                )
                  .filter(
                    (name) =>
                      !radarSearch.trim() ||
                      name.toLowerCase().includes(radarSearch.trim().toLowerCase())
                  )
                  .map((artistName) => {
                    const lower = artistName.toLowerCase();
                    const isFav = favArtistSets[radarGenreTab].has(lower);
                    const isMuted = mutedArtistSets[radarGenreTab].has(lower);
                    return (
                      <div
                        key={artistName}
                        className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs border transition-all ${
                          isFav
                            ? 'bg-[#E8FF47]/15 border-[#E8FF47]/50 text-[#E8FF47]'
                            : isMuted
                            ? 'bg-white/[0.02] border-white/[0.05] text-zinc-600 line-through'
                            : 'bg-[#161822] border-white/[0.08] text-zinc-200'
                        }`}
                      >
                        <button
                          onClick={() => onSelectArtist?.(artistName)}
                          className="hover:underline cursor-pointer font-medium"
                          title="Открыть страницу артиста"
                        >
                          {artistName}
                        </button>
                        <button
                          onClick={() => {
                            const added = toggleFavoriteRadarArtist(
                              profileId,
                              radarGenreTab,
                              artistName
                            );
                            onToast(
                              added
                                ? `★ ${artistName} — в любимых радара`
                                : `${artistName} убран из любимых радара`,
                              'info'
                            );
                          }}
                          className={`p-0.5 rounded cursor-pointer ${
                            isFav ? 'text-[#E8FF47]' : 'text-zinc-500 hover:text-[#E8FF47]'
                          }`}
                          title="В любимые артисты радара"
                        >
                          <Star className={`w-3 h-3 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          onClick={() => {
                            const muted = toggleMutedRadarArtist(
                              profileId,
                              radarGenreTab,
                              artistName
                            );
                            onToast(
                              muted
                                ? `${artistName} скрыт из выдачи календаря`
                                : `${artistName} возвращён в календарь`,
                              'info'
                            );
                          }}
                          className={`p-0.5 rounded cursor-pointer ${
                            isMuted ? 'text-rose-400' : 'text-zinc-500 hover:text-rose-300'
                          }`}
                          title={isMuted ? 'Показать артиста' : 'Скрыть артиста'}
                        >
                          <EyeOff className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>

        {/* Time Tree Navigator: Year -> Seasons -> Months */}
        {isLoadingTree ? (
          <div className="py-12 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-2 border-[#E8FF47] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-zinc-400">Загрузка дерева календаря...</p>
          </div>
        ) : activeYearNode ? (
          <div className="rounded-2xl bg-[#111115] border border-white/[0.08] p-4 space-y-3.5">
            {/* Root row: Years + Yearly "Прижилось" node */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                {tree?.years.map((y) => (
                  <button
                    key={y.year}
                    onClick={() => setSelectedYear(y.year)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                      selectedYear === y.year
                        ? 'bg-white text-[#09090B]'
                        : 'bg-[#161822] text-zinc-400 hover:text-white border border-white/[0.08]'
                    }`}
                  >
                    {y.year} · {y.totalTracks} треков
                  </button>
                ))}

                <button
                  onClick={() => setSelectedMonthKey('summary')}
                  className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                    selectedMonthKey === 'summary'
                      ? 'bg-emerald-400 text-[#09090B] border-emerald-400 shadow-md shadow-emerald-400/20'
                      : 'bg-emerald-400/10 text-emerald-300 border-emerald-400/30 hover:bg-emerald-400/20'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Итоги {selectedYear} · Прижилось ({yearSummaryEntries.length})</span>
                </button>
              </div>
            </div>

            {/* Season branches */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {seasonsGrouped.map((season) => (
                <div
                  key={season.id}
                  className="rounded-xl bg-[#0D0E14] border border-white/[0.06] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-300 flex items-center space-x-1.5">
                      <span>{season.emoji}</span>
                      <span>
                        {season.label} {selectedYear}
                      </span>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {season.months.map((m) => {
                      const isSel = selectedMonthKey === m.monthKey;
                      return (
                        <button
                          key={m.monthKey}
                          onClick={() => setSelectedMonthKey(m.monthKey)}
                          className={`flex-1 min-w-[82px] px-2.5 py-2 rounded-xl text-left border transition-all cursor-pointer ${
                            isSel
                              ? 'bg-[#E8FF47]/15 border-[#E8FF47] text-white shadow-sm'
                              : 'bg-[#161822]/80 hover:bg-[#1C1F2D] border-white/[0.07] text-zinc-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-bold ${
                                isSel ? 'text-[#E8FF47]' : 'text-[#F5F5F0]'
                              }`}
                            >
                              {m.label}
                            </span>
                            <span className="text-[10px] font-mono-tabular text-zinc-400">
                              {m.totalTracks}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1 text-[10px] font-mono-tabular text-zinc-500">
                            <span className="text-[#00E5FF]/85">T:{m.counts.trance}</span>
                            <span className="text-[#E8FF47]/85">Tc:{m.counts.techno}</span>
                            <span className="text-[#FF7A59]/85">D:{m.counts.deep_house}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Genre + Status Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center flex-wrap gap-1.5">
            <button
              onClick={() => setGenreFilter('all')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                genreFilter === 'all'
                  ? 'bg-white text-[#09090B]'
                  : 'bg-[#111115] text-zinc-400 hover:text-white border border-white/[0.08]'
              }`}
            >
              Все 3 жанра
            </button>
            {(['trance', 'techno', 'deep_house'] as GenreCalendarKey[]).map((g) => {
              const count =
                selectedMonthKey === 'summary'
                  ? yearSummaryEntries.filter((e) => e.origin?.genre === g).length
                  : monthData?.genres?.[g]?.length || 0;
              return (
                <button
                  key={g}
                  onClick={() => setGenreFilter(g)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center space-x-1.5 ${
                    genreFilter === g
                      ? GENRE_STYLES[g].activeBg
                      : 'bg-[#111115] text-zinc-300 hover:text-white border border-white/[0.08]'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      genreFilter === g ? 'bg-[#09090B]' : GENRE_STYLES[g].dot
                    }`}
                  />
                  <span>{GENRE_STYLES[g].label}</span>
                  <span className="font-mono-tabular text-[11px] opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          {selectedMonthKey !== 'summary' ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => handlePlayList(displayedMonthTracks, false)}
                disabled={displayedMonthTracks.length === 0}
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Слушать выпуск</span>
              </button>
              <button
                onClick={() => handlePlayList(displayedMonthTracks, true)}
                disabled={displayedMonthTracks.length === 0}
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] disabled:opacity-40 text-xs font-extrabold text-[#09090B] cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Микс</span>
              </button>
            </div>
          ) : (
            <button
              onClick={handleCreateYearPlaylist}
              disabled={yearSummaryEntries.length === 0}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-full bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-[#09090B] font-extrabold text-xs cursor-pointer"
            >
              <ListPlus className="w-4 h-4" />
              <span>Собрать плейлист {selectedYear}</span>
            </button>
          )}
        </div>

        {/* Sub-filters for month view */}
        {selectedMonthKey !== 'summary' && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `Все (${monthStats.total})` },
                  { id: 'unheard', label: 'Не слушал' },
                  { id: 'heard', label: `Прослушано (${monthStats.heard})` },
                  { id: 'kept', label: `В библиотеке (${monthStats.kept})` },
                  { id: 'fav_artists', label: '★ Любимые артисты' },
                ] as Array<{ id: StatusFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-[#E8FF47]/20 border-[#E8FF47]/50 text-[#E8FF47]'
                      : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Фильтр по треку или артисту..."
                className="pl-8 pr-3 py-1.5 rounded-full bg-[#111115] border border-white/[0.08] text-xs text-white placeholder-zinc-500 outline-none focus:border-[#E8FF47]/50 w-52 sm:w-64"
              />
            </div>
          </div>
        )}

        {/* Content List: Either Yearly Summary ("Прижилось") or Selected Month Tracks */}
        {selectedMonthKey === 'summary' ? (
          <div className="space-y-2.5">
            {yearSummaryEntries.length === 0 ? (
              <div className="py-16 text-center rounded-2xl bg-[#111115] border border-white/[0.07] space-y-2 px-4">
                <Disc3 className="w-10 h-10 text-zinc-600 mx-auto" />
                <h3 className="text-sm font-bold text-white">
                  Ветка «Прижилось в {selectedYear}» пока ждёт первых прослушиваний
                </h3>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  Выберите любой месяц выше (например, Июль или Декабрь 2026), послушайте треки или
                  добавьте понравившиеся в медиатеку — дерево автоматически соберёт здесь вашу
                  золотую полку года.
                </p>
              </div>
            ) : (
              yearSummaryEntries.map((entry) => {
                const isCurrent =
                  currentTrack &&
                  normalizeTrackKey(currentTrack.artist, currentTrack.title) === entry.trackKey;
                const chartItem: ChartTrack = {
                  id: entry.trackId || `mem-${entry.trackKey}`,
                  rank: 1,
                  title: entry.title,
                  artist: entry.artist,
                  album: entry.album || `Календарь ${selectedYear}`,
                  artworkUrl: entry.artworkUrl,
                  genre: entry.origin ? GENRE_STYLES[entry.origin.genre]?.label : undefined,
                };
                const allSummaryCharts: ChartTrack[] = yearSummaryEntries.map((e, idx) => ({
                  id: e.trackId || `mem-${e.trackKey}`,
                  rank: idx + 1,
                  title: e.title,
                  artist: e.artist,
                  album: e.album || `Календарь ${selectedYear}`,
                  artworkUrl: e.artworkUrl,
                }));

                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition-all ${
                      isCurrent
                        ? 'bg-[#1A1C28] border-[#E8FF47]/60'
                        : 'bg-[#111115] hover:bg-[#161822] border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center space-x-3 min-w-0 flex-1">
                      <button
                        onClick={() => onPlayCalendarTrack(chartItem, allSummaryCharts)}
                        className="relative w-12 h-12 rounded-xl overflow-hidden bg-[#1D2030] shrink-0 group cursor-pointer"
                      >
                        {entry.artworkUrl ? (
                          <img
                            src={proxyThumbnailUrl(entry.artworkUrl) || undefined}
                            alt={entry.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-500">
                            <Disc3 className="w-5 h-5" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          {isCurrent && isPlaying ? (
                            <Pause className="w-5 h-5 text-[#E8FF47] fill-current" />
                          ) : (
                            <Play className="w-5 h-5 text-[#E8FF47] fill-current" />
                          )}
                        </div>
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <h4 className="text-sm font-bold text-[#F5F5F0] truncate">
                            {entry.title}
                          </h4>
                          {entry.origin && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                GENRE_STYLES[entry.origin.genre].badge
                              }`}
                            >
                              {GENRE_STYLES[entry.origin.genre].label} · {entry.origin.monthKey}
                            </span>
                          )}
                          {entry.activeMonths.length >= 2 && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-400/15 text-emerald-300 border border-emerald-400/30">
                              🌿 Прижился ({entry.activeMonths.length} мес.)
                            </span>
                          )}
                          {entry.status === 'kept' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                              В медиатеке
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                          <button
                            onClick={() => onSelectArtist?.(entry.artist)}
                            className="hover:text-[#E8FF47] hover:underline cursor-pointer"
                          >
                            {entry.artist}
                          </button>
                          {entry.album ? ` · ${entry.album}` : ''}
                        </p>
                        {entry.note && (
                          <p className="text-[11px] text-[#E8FF47]/90 mt-1 italic">
                            📝 {entry.note}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setEditingNoteKey(
                          editingNoteKey === entry.trackKey ? null : entry.trackKey
                        );
                        setNoteDraft(entry.note || '');
                      }}
                      className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] text-zinc-400 hover:text-[#E8FF47] cursor-pointer shrink-0"
                      title="Личная заметка"
                    >
                      <StickyNote className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : isLoadingMonth ? (
          <div className="py-16 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-2 border-[#E8FF47] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-zinc-400">Загрузка релизов за {selectedMonthKey}...</p>
          </div>
        ) : displayedMonthTracks.length === 0 ? (
          <div className="py-16 text-center rounded-2xl bg-[#111115] border border-white/[0.07] space-y-2 px-4">
            <p className="text-sm font-semibold text-zinc-300">
              По текущему фильтру за {selectedMonthKey} треков нет
            </p>
            <p className="text-xs text-zinc-500">
              Попробуйте сбросить фильтр статуса или переключить жанр.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {displayedMonthTracks.map((item) => {
              const mem = memoryByKey.get(item.trackKey);
              const libTrack = libraryByKey.get(item.trackKey);
              const isKept = Boolean(libTrack) || mem?.status === 'kept';
              const isLiked = Boolean(libTrack?.isFavorite);
              const isHeard = isKept || mem?.status === 'heard';
              const isLingered = (mem?.activeMonths?.length || 0) >= 2;
              const isCurrent =
                currentTrack &&
                normalizeTrackKey(currentTrack.artist, currentTrack.title) === item.trackKey;
              const artistForRadar = item.radarArtist || item.artist;
              const isFavArtist = favArtistSets[item.genre].has(artistForRadar.toLowerCase());
              const isEditingThisNote = editingNoteKey === item.trackKey;

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border transition-all p-3 ${
                    isCurrent
                      ? 'bg-[#1A1C28] border-[#E8FF47]/60 shadow-md shadow-[#E8FF47]/10'
                      : isKept
                      ? 'bg-[#12161E] hover:bg-[#171C27] border-emerald-400/20'
                      : 'bg-[#111115] hover:bg-[#161822] border-white/[0.07]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    {/* Left: Cover + Meta */}
                    <div className="flex items-center space-x-3 min-w-0 flex-1">
                      <button
                        onClick={() =>
                          onPlayCalendarTrack(
                            toChartTrack(item),
                            displayedMonthTracks.map(toChartTrack)
                          )
                        }
                        className="relative w-12 h-12 rounded-xl overflow-hidden bg-[#1D2030] shrink-0 group cursor-pointer"
                      >
                        {item.artworkUrl ? (
                          <img
                            src={proxyThumbnailUrl(item.artworkUrl) || undefined}
                            alt={item.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-500">
                            <Disc3 className="w-5 h-5" />
                          </div>
                        )}
                        <div
                          className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
                            isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {isCurrent && isPlaying ? (
                            <Pause className="w-5 h-5 text-[#E8FF47] fill-current" />
                          ) : (
                            <Play className="w-5 h-5 text-[#E8FF47] fill-current" />
                          )}
                        </div>
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <h4
                            onClick={() =>
                              onPlayCalendarTrack(
                                toChartTrack(item),
                                displayedMonthTracks.map(toChartTrack)
                              )
                            }
                            className={`text-sm font-bold truncate cursor-pointer ${
                              isCurrent
                                ? 'text-[#E8FF47]'
                                : isHeard && !isKept
                                ? 'text-zinc-300'
                                : 'text-[#F5F5F0]'
                            }`}
                          >
                            {item.title}
                          </h4>

                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              GENRE_STYLES[item.genre].badge
                            }`}
                          >
                            {GENRE_STYLES[item.genre].label}
                          </span>

                          {isLingered && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-400/15 text-emerald-300 border border-emerald-400/30">
                              🌿 Прижился ({mem!.activeMonths.length} мес.)
                            </span>
                          )}

                          {isKept ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                              ✓ В библиотеке
                            </span>
                          ) : isHeard ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-white/[0.06] text-zinc-400">
                              ✓ Прослушано
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-0.5">
                          <button
                            onClick={() => onSelectArtist?.(item.artist)}
                            className={`hover:text-[#E8FF47] hover:underline cursor-pointer font-medium ${
                              isFavArtist ? 'text-[#E8FF47]' : 'text-zinc-300'
                            }`}
                          >
                            {isFavArtist ? `★ ${item.artist}` : item.artist}
                          </button>
                          <span className="text-zinc-600">•</span>
                          <span className="truncate max-w-[180px] sm:max-w-[260px]">
                            {item.album}
                          </span>
                          <span className="text-zinc-600">•</span>
                          <span className="font-mono-tabular text-[11px] text-zinc-500">
                            {item.releaseDate}
                          </span>
                          {item.durationText && (
                            <>
                              <span className="text-zinc-600 hidden sm:inline">•</span>
                              <span className="font-mono-tabular text-[11px] text-zinc-500 hidden sm:inline">
                                {item.durationText}
                              </span>
                            </>
                          )}
                        </div>

                        {mem?.note && !isEditingThisNote && (
                          <p className="text-[11px] text-[#E8FF47]/90 mt-1 italic">
                            📝 {mem.note}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Right: Calm Actions */}
                    <div className="flex items-center space-x-1 sm:space-x-1.5 shrink-0">
                      <button
                        onClick={() => {
                          const added = toggleFavoriteRadarArtist(
                            profileId,
                            item.genre,
                            artistForRadar
                          );
                          onToast(
                            added
                              ? `★ ${artistForRadar} добавлен в любимые артисты радара`
                              : `${artistForRadar} убран из любимых радара`,
                            'info'
                          );
                        }}
                        className={`p-2 rounded-xl border transition-all cursor-pointer hidden sm:flex ${
                          isFavArtist
                            ? 'bg-[#E8FF47]/15 border-[#E8FF47]/40 text-[#E8FF47]'
                            : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.07] text-zinc-500 hover:text-[#E8FF47]'
                        }`}
                        title="Отметить артиста как любимого в радаре"
                      >
                        <Star className={`w-3.5 h-3.5 ${isFavArtist ? 'fill-current' : ''}`} />
                      </button>

                      {!isHeard && (
                        <button
                          onClick={() => handleMarkHeardManually(item)}
                          className="p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.07] text-zinc-400 hover:text-white transition-all cursor-pointer hidden md:flex"
                          title="Отметить как прослушанный"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        onClick={() => {
                          setEditingNoteKey(isEditingThisNote ? null : item.trackKey);
                          setNoteDraft(mem?.note || '');
                        }}
                        className={`p-2 rounded-xl border transition-all cursor-pointer ${
                          mem?.note || isEditingThisNote
                            ? 'bg-[#E8FF47]/15 border-[#E8FF47]/40 text-[#E8FF47]'
                            : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.07] text-zinc-400 hover:text-white'
                        }`}
                        title="Личная заметка к треку"
                      >
                        <StickyNote className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => handleSaveTrack(item, true)}
                        className={`p-2 rounded-xl border transition-all cursor-pointer ${
                          isLiked
                            ? 'bg-rose-500/20 border-rose-500/50 text-rose-400'
                            : 'bg-white/[0.03] hover:bg-rose-500/15 border-white/[0.07] text-zinc-400 hover:text-rose-400'
                        }`}
                        title="Лайкнуть и сохранить в библиотеку"
                      >
                        <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        onClick={() => handleSaveTrack(item, false)}
                        className={`p-2 rounded-xl border transition-all cursor-pointer ${
                          isKept
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                            : 'bg-white/[0.03] hover:bg-[#E8FF47]/15 border-white/[0.07] text-zinc-300 hover:text-[#E8FF47]'
                        }`}
                        title={isKept ? 'Уже в библиотеке' : 'Добавить в библиотеку'}
                      >
                        {isKept ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Inline Personal Note Editor */}
                  {isEditingThisNote && (
                    <div className="mt-3 pt-2.5 border-t border-white/[0.07] flex items-center gap-2">
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSaveNote(item)}
                        placeholder="Например: «Огонь для ночной поездки» или «Забрать в зимний сет»..."
                        className="flex-1 px-3 py-1.5 rounded-xl bg-[#09090B] border border-[#E8FF47]/40 text-xs text-white placeholder-zinc-500 outline-none"
                        autoFocus
                      />
                      <button
                        onClick={() => handleSaveNote(item)}
                        className="px-3 py-1.5 rounded-xl bg-[#E8FF47] text-[#09090B] font-bold text-xs cursor-pointer shrink-0"
                      >
                        Сохранить
                      </button>
                      <button
                        onClick={() => setEditingNoteKey(null)}
                        className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] text-zinc-400 hover:text-white text-xs cursor-pointer shrink-0"
                      >
                        Отмена
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);
