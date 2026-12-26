import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useDeferredValue,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Shuffle,
  ListMusic,
  Sparkles,
  Heart,
  Music,
  Headphones,
  ArrowUpDown,
  DownloadCloud,
  Disc3,
  Link2,
  Copy,
  Calendar,
} from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Network as CapNetwork } from '@capacitor/network';
import {
  db,
  toggleFavoriteTrack,
  removeTrackFromPlaylist,
  addTrackToLibrary,
} from './db/banditaDb';
import { loadProfileBySlug, ensurePlaylistsSynced, ensureSpotifyOrderSynced } from './importer/spotifyImporter';
import {
  isTauriEnvironment,
  isCapacitorEnvironment,
  hydrateServerConfigFromNative,
  checkAndEnsureConnection,
} from './auth/authManager';
import { hydrateAccountSession } from './auth/accountManager';
import { Header } from './components/Header';
import { SearchBar } from './components/SearchBar';
import { TagsBar } from './components/TagsBar';
import { TrackCellCard } from './components/TrackCellCard';
import { CellVersionPickerModal } from './components/CellVersionPickerModal';
import { ProfileModal } from './components/ProfileModal';
import { AccountModal } from './components/AccountModal';
import { BottomPlayerBar } from './components/BottomPlayerBar';
import { PlaylistDrawer } from './components/PlaylistDrawer';
import { TailscaleInfoModal } from './components/TailscaleInfoModal';
import { LandingScreen } from './components/LandingScreen';
import { AddToPlaylistModal } from './components/AddToPlaylistModal';
import { PlaylistsView } from './components/PlaylistsView';
import { PlaylistDetailView } from './components/PlaylistDetailView';
import { YouTubePlaylistView } from './components/YouTubePlaylistView';
import { DownloadedTracksView } from './components/DownloadedTracksView';
import { HomeShowcaseView } from './components/HomeShowcaseView';
import { ArtistProfileView } from './components/ArtistProfileView';
import { CalendarTreeView } from './components/CalendarTreeView';
import {
  TimeTreeFilterBar,
  filterTracksByTimeTree,
  type TimeTreeFilterState,
} from './components/TimeTreeFilterBar';
import { YouTubeIcon } from './components/YouTubeIcon';
import { SpotifyIcon } from './components/SpotifyIcon';
import { Toast, type ToastData } from './components/Toast';
import { DesktopSettingsModal } from './components/DesktopSettingsModal';
import { usePlayer } from './player/playerContext';
import type { TrackCell, Playlist, ChartTrack, TrackMemoryEntry } from './types';

const PAGE_SIZE = 50;

type NavTab =
  | 'home'
  | 'calendar'
  | 'tracks'
  | 'downloaded'
  | 'spotify_order'
  | 'playlists'
  | 'playlist_detail'
  | 'favorites'
  | 'youtube_playlist'
  | 'artist';

export interface ParsedRoute {
  slug: string | null;
  tab: NavTab | null;
  playlistId: string | null;
  trackId: string | null;
  tag: string | null;
  artistName: string | null;
}

export function parseRouteFromUrl(): ParsedRoute {
  if (typeof window === 'undefined') {
    return { slug: null, tab: null, playlistId: null, trackId: null, tag: null, artistName: null };
  }

  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  let slug: string | null = null;
  let tab: NavTab | null = null;

  // Pattern 1: /p/:slug/youtube, /p/:slug/playlists etc.
  const matchProfileWithSub = path.match(/^\/p\/([^/?#]+)\/([^/?#]+)/);
  if (matchProfileWithSub) {
    slug = decodeURIComponent(matchProfileWithSub[1]).toLowerCase();
    const sub = decodeURIComponent(matchProfileWithSub[2]).toLowerCase();
    if (sub === 'youtube' || sub === 'youtube_playlist') {
      tab = 'youtube_playlist';
    } else if (sub === 'downloaded' || sub === 'cache') {
      tab = 'downloaded';
    } else if (sub === 'playlists') {
      tab = 'playlists';
    } else if (sub === 'favorites') {
      tab = 'favorites';
    } else if (sub === 'spotify_order') {
      tab = 'spotify_order';
    } else if (sub === 'calendar') {
      tab = 'calendar';
    }
  } else {
    // Pattern 2: /p/:slug
    const matchProfile = path.match(/^\/p\/([^/?#]+)/);
    if (matchProfile) {
      slug = decodeURIComponent(matchProfile[1]).toLowerCase();
    } else if (path === '/youtube' || path.startsWith('/youtube/')) {
      tab = 'youtube_playlist';
    }
  }

  // Query parameter overrides or fallbacks
  const p = params.get('p') || params.get('profile');
  if (p) {
    slug = p.toLowerCase().trim();
  }

  const tabParam = params.get('tab') || params.get('view');
  if (tabParam) {
    const t = tabParam.toLowerCase().trim();
    if (t === 'youtube' || t === 'youtube_playlist') {
      tab = 'youtube_playlist';
    } else if (t === 'downloaded' || t === 'cache') {
      tab = 'downloaded';
    } else if (t === 'playlists') {
      tab = 'playlists';
    } else if (t === 'favorites') {
      tab = 'favorites';
    } else if (t === 'spotify_order') {
      tab = 'spotify_order';
    } else if (t === 'tracks') {
      tab = 'tracks';
    } else if (t === 'calendar') {
      tab = 'calendar';
    } else if (t === 'home') {
      tab = 'home';
    }
  }

  const playlistId = params.get('playlist');
  const trackId = params.get('track');
  const rawTag = params.get('tag');
  const tag = rawTag ? (rawTag.startsWith('#') ? rawTag : `#${rawTag}`) : null;
  const artistName = params.get('artist');

  return { slug, tab, playlistId, trackId, tag, artistName };
}

export function buildRouteUrl(
  slug: string | null,
  tab: NavTab,
  options?: { playlistId?: string | null; youtubeSourcePlaylistId?: string | null; artistName?: string | null }
): string {
  const profileSlug = slug && slug !== 'profile_default' ? slug : 'beta';

  if (tab === 'artist' && options?.artistName) {
    return `/p/${profileSlug}?artist=${encodeURIComponent(options.artistName)}`;
  }

  if (tab === 'youtube_playlist') {
    const base = `/p/${profileSlug}/youtube`;
    if (options?.youtubeSourcePlaylistId && options.youtubeSourcePlaylistId !== 'all') {
      return `${base}?playlist=${encodeURIComponent(options.youtubeSourcePlaylistId)}`;
    }
    return base;
  }

  if (tab === 'playlist_detail' && options?.playlistId) {
    return `/p/${profileSlug}?playlist=${encodeURIComponent(options.playlistId)}`;
  }

  if (tab === 'downloaded') {
    return `/p/${profileSlug}?tab=downloaded`;
  }

  if (tab === 'playlists') {
    return `/p/${profileSlug}?tab=playlists`;
  }

  if (tab === 'favorites') {
    return `/p/${profileSlug}?tab=favorites`;
  }

  if (tab === 'spotify_order') {
    return `/p/${profileSlug}?tab=spotify_order`;
  }

  if (tab === 'tracks') {
    return `/p/${profileSlug}?tab=tracks`;
  }

  if (tab === 'calendar') {
    return `/p/${profileSlug}?tab=calendar`;
  }

  // Default: home showcase
  return `/p/${profileSlug}`;
}

export function App() {
  const {
    currentTrack,
    activeCandidate,
    isPlaying,
    cachingTrackIds,
    playTrack,
    togglePlayPause,
    shuffleAndPlay,
    downloadTrackToCache,
    queue,
    isQueueView,
    setIsQueueView,
  } = usePlayer();

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedTag, setSelectedTag] = useState('#all');
  const [inspectingTrack, setInspectingTrack] = useState<TrackCell | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isTailscaleModalOpen, setIsTailscaleModalOpen] = useState(false);
  const [isDesktopSettingsOpen, setIsDesktopSettingsOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [timeTreeFilter, setTimeTreeFilter] = useState<TimeTreeFilterState>({
    axis: 'added',
    year: null,
    month: null,
    onlyLingered: false,
    onlyWithNotes: false,
  });

  const [activeNavTab, setActiveNavTab] = useState<NavTab>('home');
  const [spotifyOrderSortDesc, setSpotifyOrderSortDesc] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);
  const [prevTabBeforeArtist, setPrevTabBeforeArtist] = useState<NavTab>('home');
  const [youtubeSourcePlaylistId, setYoutubeSourcePlaylistId] = useState<string | null>(null);
  const [trackForPlaylistModal, setTrackForPlaylistModal] = useState<TrackCell | null>(null);
  const [toast, setToast] = useState<ToastData | null>(null);

  const [view, setView] = useState<'landing' | 'player'>('landing');
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(false);

  const hasCheckedSharedTrack = useRef(false);

  // Reactive queries from Dexie.js (IndexedDB)
  const profiles = useLiveQuery(() => db.profiles.toArray()) || [];
  const currentProfile = useMemo(() => {
    return profiles.find((p) => p.isCurrent) || profiles[0] || null;
  }, [profiles]);

  const profileId = currentProfile?.id || 'profile_default';

  // Public Mode: shared/imported non-master profiles (YouTube tracklist + permanent URL, no audio cache layer)
  const isPublicMode = useMemo(() => {
    if (!currentProfile) return false;
    if (currentProfile.isMaster) return false;
    return currentProfile.id.startsWith('spot_') || currentProfile.cacheAudio === false;
  }, [currentProfile]);

  // Live query for all tracks belonging to current profile
  const rawTracks =
    useLiveQuery(
      () => db.tracks.where('profileId').equals(profileId).toArray(),
      [profileId]
    ) || [];

  // Live query for all playlists belonging to current profile
  const playlists =
    useLiveQuery(
      () => db.playlists.where('profileId').equals(profileId).toArray(),
      [profileId]
    ) || [];

  // Live query for locally cached/downloaded tracks across device
  const cachedTracks = useLiveQuery(() => db.cachedTracks.toArray(), []) || [];

  // Live query for calm personal track memory (heard, kept, notes, activeMonths)
  const memoryEntries =
    useLiveQuery(
      () => db.trackMemory.where('profileId').equals(profileId).toArray(),
      [profileId]
    ) || [];

  const memoryMap = useMemo(() => {
    const map = new Map<string, TrackMemoryEntry>();
    for (let i = 0; i < memoryEntries.length; i++) {
      map.set(memoryEntries[i].trackKey, memoryEntries[i]);
    }
    return map;
  }, [memoryEntries]);

  // Hydrate local account & sync personal memory when in personal mode
  useEffect(() => {
    if (isPublicMode) return;
    hydrateAccountSession(profileId).catch(() => {});
  }, [profileId, isPublicMode]);
  const cachedTrackIdSet = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < cachedTracks.length; i++) {
      set.add(cachedTracks[i].trackId);
    }
    return set;
  }, [cachedTracks]);

  const selectedPlaylist = useMemo(() => {
    if (!selectedPlaylistId) return null;
    const cleanTarget = selectedPlaylistId.toLowerCase().trim();
    return (
      playlists.find(
        (p) =>
          p.id === selectedPlaylistId ||
          p.name.toLowerCase().trim() === cleanTarget ||
          p.name.toLowerCase().includes(cleanTarget) ||
          p.id.toLowerCase().includes(cleanTarget)
      ) || null
    );
  }, [playlists, selectedPlaylistId]);

  const favoritesCount = useMemo(() => {
    return rawTracks.filter((t) => t.isFavorite).length;
  }, [rawTracks]);

  const spotifyOrderCount = useMemo(() => {
    return rawTracks.filter((t) => t.spotifyOrder !== undefined || t.isFavorite).length;
  }, [rawTracks]);

  const youtubePinnedCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < rawTracks.length; i++) {
      if (rawTracks[i].pinnedVideoId) count++;
    }
    return count;
  }, [rawTracks]);

  // Toast notifier helper
  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  // Centralized tab/route navigation with browser history sync
  const navigateToTab = useCallback(
    (
      tab: NavTab,
      opts?: {
        playlistId?: string | null;
        youtubeSourcePlaylistId?: string | null;
        artistName?: string | null;
        replace?: boolean;
      }
    ) => {
      const currentSlug = profileId === 'profile_default' ? 'beta' : profileId;
      const targetPlId =
        opts?.playlistId !== undefined
          ? opts.playlistId
          : tab === 'playlist_detail'
          ? selectedPlaylistId
          : null;
      const targetYtPlId =
        opts?.youtubeSourcePlaylistId !== undefined
          ? opts.youtubeSourcePlaylistId
          : tab === 'youtube_playlist'
          ? youtubeSourcePlaylistId
          : null;
      const targetArtist =
        opts?.artistName !== undefined
          ? opts.artistName
          : tab === 'artist'
          ? selectedArtistName
          : null;

      const targetUrl = buildRouteUrl(currentSlug, tab, {
        playlistId: targetPlId,
        youtubeSourcePlaylistId: targetYtPlId,
        artistName: targetArtist,
      });

      if (!isCapacitorEnvironment()) {
        if (opts?.replace) {
          window.history.replaceState(
            { tab, playlistId: targetPlId, youtubeSourcePlaylistId: targetYtPlId, artistName: targetArtist },
            '',
            targetUrl
          );
        } else {
          window.history.pushState(
            { tab, playlistId: targetPlId, youtubeSourcePlaylistId: targetYtPlId, artistName: targetArtist },
            '',
            targetUrl
          );
        }
      }

      setActiveNavTab(tab);
      if (tab !== 'playlist_detail') {
        setSelectedPlaylistId(null);
      } else if (targetPlId) {
        setSelectedPlaylistId(targetPlId);
      }

      if (tab !== 'artist') {
        setSelectedArtistName(null);
      } else if (targetArtist) {
        setSelectedArtistName(targetArtist);
      }

      if (tab === 'youtube_playlist' && targetYtPlId !== undefined) {
        setYoutubeSourcePlaylistId(targetYtPlId);
      }
    },
    [profileId, selectedPlaylistId, youtubeSourcePlaylistId, selectedArtistName]
  );

  const handleSelectArtist = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      if (activeNavTab !== 'artist') {
        setPrevTabBeforeArtist(activeNavTab);
      }
      setIsQueueView(false);
      navigateToTab('artist', { artistName: clean });
    },
    [activeNavTab, navigateToTab, setIsQueueView]
  );

  // Capacitor Native Shell Setup (StatusBar, Network watcher, Hardware Back button)
  const navStateRef = useRef({
    inspectingTrack: null as TrackCell | null,
    trackForPlaylistModal: null as TrackCell | null,
    isProfileModalOpen: false,
    isTailscaleModalOpen: false,
    isDesktopSettingsOpen: false,
    isQueueView: false,
    activeNavTab: 'tracks' as NavTab,
  });
  navStateRef.current = {
    inspectingTrack,
    trackForPlaylistModal,
    isProfileModalOpen,
    isTailscaleModalOpen,
    isDesktopSettingsOpen,
    isQueueView,
    activeNavTab,
  };

  useEffect(() => {
    if (!isCapacitorEnvironment()) return;

    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor({ color: '#09090B' }).catch(() => {});

    let backHandle: { remove: () => Promise<void> } | null = null;
    let netHandle: { remove: () => Promise<void> } | null = null;

    CapApp.addListener('backButton', () => {
      const st = navStateRef.current;
      if (st.inspectingTrack) {
        setInspectingTrack(null);
        return;
      }
      if (st.trackForPlaylistModal) {
        setTrackForPlaylistModal(null);
        return;
      }
      if (st.isTailscaleModalOpen) {
        setIsTailscaleModalOpen(false);
        return;
      }
      if (st.isProfileModalOpen) {
        setIsProfileModalOpen(false);
        return;
      }
      if (st.isDesktopSettingsOpen) {
        setIsDesktopSettingsOpen(false);
        return;
      }
      if (st.isQueueView) {
        setIsQueueView(false);
        return;
      }
      if (st.activeNavTab === 'artist') {
        setActiveNavTab('home');
        setSelectedArtistName(null);
        return;
      }
      if (st.activeNavTab === 'playlist_detail') {
        setActiveNavTab('playlists');
        setSelectedPlaylistId(null);
        return;
      }
      if (st.activeNavTab !== 'home') {
        setActiveNavTab('home');
        return;
      }
      CapApp.minimizeApp().catch(() => {});
    }).then((h) => {
      backHandle = h;
    });

    CapNetwork.addListener('networkStatusChange', (status) => {
      if (status.connected) {
        checkAndEnsureConnection(true).catch(() => {});
      }
    }).then((h) => {
      netHandle = h;
    });

    return () => {
      backHandle?.remove().catch(() => {});
      netHandle?.remove().catch(() => {});
    };
  }, [setIsQueueView]);

  // Routing on mount & popstate
  useEffect(() => {
    const initApp = async () => {
      await hydrateServerConfigFromNative();
      const conn = await checkAndEnsureConnection(true);
      const route = parseRouteFromUrl();
      const activeSlug = route.slug;

      const isImportPath =
        typeof window !== 'undefined' &&
        (window.location.pathname === '/import' || window.location.pathname === '/public');

      if (isImportPath) {
        setView('landing');
        return;
      }

      if (activeSlug) {
        setIsLoadingProfile(true);
        try {
          const success = await loadProfileBySlug(activeSlug);
          if (success) {
            setView('player');
          } else {
            setView('landing');
          }
        } catch (err) {
          console.error('Error loading profile from URL:', err);
          setView('landing');
        } finally {
          setIsLoadingProfile(false);
        }
      } else {
        const count = await db.tracks.count();
        const isLocalOrPersonalHost =
          typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1' ||
            window.location.hostname.startsWith('192.168.') ||
            window.location.hostname.startsWith('100.') ||
            window.location.hostname.startsWith('10.'));

        if (count > 0) {
          setView('player');
          // Also sync playlists and spotifyOrder if needed
          if (conn.connected) {
            ensurePlaylistsSynced(profileId).catch(() => {});
            ensureSpotifyOrderSynced(profileId).catch(() => {});
          }
        } else if (
          isTauriEnvironment() ||
          isCapacitorEnvironment() ||
          isLocalOrPersonalHost ||
          route.tab === 'youtube_playlist'
        ) {
          // Personal Library first: auto-load personal master collection
          setIsLoadingProfile(true);
          try {
            const success = await loadProfileBySlug('beta');
            if (success) {
              setView('player');
            } else if (isCapacitorEnvironment()) {
              setView('player');
            } else {
              setView('landing');
            }
          } catch (err) {
            console.error('Failed to pre-load personal library:', err);
            setView(isCapacitorEnvironment() ? 'player' : 'landing');
          } finally {
            setIsLoadingProfile(false);
          }
        } else {
          setView('landing');
        }
      }

      // Restore view tab & playlist from URL route
      if (route.tag) {
        setSelectedTag(route.tag);
      }
      if (route.artistName) {
        setSelectedArtistName(route.artistName);
        setActiveNavTab('artist');
      } else if (route.tab === 'youtube_playlist') {
        setActiveNavTab('youtube_playlist');
        if (route.playlistId) {
          setYoutubeSourcePlaylistId(route.playlistId);
        }
      } else if (route.playlistId) {
        setSelectedPlaylistId(route.playlistId);
        setActiveNavTab('playlist_detail');
      } else if (route.tab) {
        setActiveNavTab(route.tab);
      }
    };

    initApp();

    // Handle browser back/forward buttons
    const onPopState = async () => {
      const route = parseRouteFromUrl();
      if (route.slug) {
        await loadProfileBySlug(route.slug);
        setView('player');
      } else {
        const count = await db.tracks.count();
        if (count > 0 || isTauriEnvironment()) {
          setView('player');
        } else {
          setView('landing');
          return;
        }
      }

      if (route.tag) {
        setSelectedTag(route.tag);
      }
      if (route.artistName) {
        setSelectedArtistName(route.artistName);
        setActiveNavTab('artist');
        setSelectedPlaylistId(null);
      } else if (route.tab === 'youtube_playlist') {
        setActiveNavTab('youtube_playlist');
        setYoutubeSourcePlaylistId(route.playlistId || null);
        setSelectedPlaylistId(null);
        setSelectedArtistName(null);
      } else if (route.playlistId) {
        setSelectedPlaylistId(route.playlistId);
        setActiveNavTab('playlist_detail');
        setSelectedArtistName(null);
      } else if (route.tab) {
        setActiveNavTab(route.tab);
        setSelectedPlaylistId(null);
        setSelectedArtistName(null);
      } else {
        setActiveNavTab('home');
        setSelectedPlaylistId(null);
        setSelectedArtistName(null);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [profileId]);

  // Check URL parameters for shared track
  useEffect(() => {
    if (hasCheckedSharedTrack.current || rawTracks.length === 0) return;

    const route = parseRouteFromUrl();
    if (route.trackId) {
      const found = rawTracks.find(
        (t) => t.id === route.trackId || t.id.toLowerCase().includes(route.trackId!.toLowerCase())
      );
      if (found) {
        hasCheckedSharedTrack.current = true;
        playTrack(found, rawTracks);
        showToast(`Воспроизведение трека: «${found.title}»`, 'info');
      }
    }
  }, [rawTracks, playTrack, showToast]);

  const handleOpenProfileFromLanding = async (slug: string) => {
    setIsLoadingProfile(true);
    try {
      const targetSlug = slug === 'profile_default' ? 'beta' : slug;
      if (!isCapacitorEnvironment()) {
        window.history.pushState({}, '', `/p/${targetSlug}`);
      }
      const success = await loadProfileBySlug(targetSlug);
      if (success) {
        setView('player');
      }
    } finally {
      setIsLoadingProfile(false);
    }
  };

  const handleGoToLanding = () => {
    if (!isCapacitorEnvironment()) {
      window.history.pushState({}, '', '/import');
    }
    setView('landing');
  };

  const handleCopyPermanentLink = useCallback(async () => {
    const currentSlug = profileId === 'profile_default' ? 'beta' : profileId;
    const permUrl = `${window.location.origin}/p/${currentSlug}`;
    try {
      await navigator.clipboard.writeText(permUrl);
      showToast(`Постоянная ссылка скопирована: /p/${currentSlug}`, 'success');
    } catch {
      showToast('Не удалось скопировать ссылку', 'error');
    }
  }, [profileId, showToast]);

  const handleAddChartTrackToLibrary = useCallback(
    async (chart: ChartTrack) => {
      const res = await addTrackToLibrary(profileId, {
        title: chart.title,
        artist: chart.artist,
        album: chart.album,
        artworkUrl: chart.artworkUrl,
        tags: chart.genre ? [`#${chart.genre.toLowerCase().replace(/[^a-zа-я0-9]+/gi, '')}`] : [],
      });
      if (res.alreadyExists) {
        showToast(`«${chart.title}» уже есть в вашей библиотеке`, 'info');
      } else {
        showToast(`Добавлено в библиотеку: «${chart.title}»`, 'success');
      }
    },
    [profileId, showToast]
  );

  const handlePlayChartTrack = useCallback(
    (chart: ChartTrack, allCharts: ChartTrack[]) => {
      if (
        currentTrackRef.current &&
        currentTrackRef.current.title.toLowerCase() === chart.title.toLowerCase() &&
        currentTrackRef.current.artist.toLowerCase() === chart.artist.toLowerCase()
      ) {
        togglePlayPause();
        return;
      }
      const chartQueue: TrackCell[] = allCharts.map((c) => ({
        id: c.id,
        profileId,
        title: c.title,
        artist: c.artist,
        album: c.album || 'Свежие чарты',
        tags: ['#charts'],
        isFavorite: false,
        pinnedThumbnail: c.artworkUrl,
        playCount: 0,
        addedAt: Date.now(),
      }));
      const targetIdx = allCharts.findIndex((c) => c.id === chart.id);
      const targetTrack = chartQueue[targetIdx >= 0 ? targetIdx : 0];
      if (targetTrack) {
        playTrack(targetTrack, chartQueue, targetIdx >= 0 ? targetIdx : 0);
      }
    },
    [profileId, playTrack, togglePlayPause]
  );

  const handleDownloadTrackToCache = useCallback(
    async (track: TrackCell) => {
      showToast(`Загрузка в кэш: «${track.title}»...`, 'info');
      const ok = await downloadTrackToCache(track);
      if (ok) {
        showToast(`Сохранено в «Загруженные»: «${track.title}»`, 'success');
      } else {
        showToast(`Не удалось кэшировать «${track.title}»`, 'error');
      }
    },
    [downloadTrackToCache, showToast]
  );

  const handleServerChanged = useCallback(
    async (message: string) => {
      showToast(message, 'info');
      const count = await db.tracks.count();
      if (count === 0) {
        setIsLoadingProfile(true);
        try {
          await loadProfileBySlug('beta');
        } finally {
          setIsLoadingProfile(false);
        }
      }
    },
    [showToast]
  );

  // Pre-normalized search index for O(1) string lookup per track
  const searchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < rawTracks.length; i++) {
      const t = rawTracks[i];
      const norm = `${t.title.toLowerCase()} ${t.artist.toLowerCase()} ${t.album.toLowerCase()}`;
      map.set(t.id, norm);
    }
    return map;
  }, [rawTracks]);

  // Dynamic tags computed from current profile tracks
  const tags = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < rawTracks.length; i++) {
      const trackTags = rawTracks[i].tags;
      if (trackTags) {
        for (let j = 0; j < trackTags.length; j++) {
          set.add(trackTags[j]);
        }
      }
    }
    const arr = Array.from(set);
    return arr.sort((a, b) => {
      if (a === '#all') return -1;
      if (b === '#all') return 1;
      if (a === '#favorites') return -1;
      if (b === '#favorites') return 1;
      return a.localeCompare(b);
    });
  }, [rawTracks]);

  // Base tracks for the active list tab (before time-tree & text search, used for year/month counts)
  const baseTracksForTimeTree = useMemo(() => {
    if (activeNavTab === 'favorites') {
      return rawTracks.filter((t) => t.isFavorite);
    }
    if (activeNavTab === 'tracks' && selectedTag && selectedTag !== '#all') {
      return rawTracks.filter((t) => t.tags && t.tags.includes(selectedTag));
    }
    return rawTracks;
  }, [rawTracks, activeNavTab, selectedTag]);

  // Filtered tracks based on search query, active tag, time-tree, favorites tab, or spotify order tab
  const filteredTracks = useMemo(() => {
    let result = rawTracks;

    if (activeNavTab === 'spotify_order') {
      result = rawTracks
        .filter((t) => t.spotifyOrder !== undefined || t.isFavorite)
        .slice()
        .sort((a, b) => {
          const orderA = a.spotifyOrder ?? 999999;
          const orderB = b.spotifyOrder ?? 999999;
          const diff = orderA - orderB;
          return spotifyOrderSortDesc ? -diff : diff;
        });
    } else if (activeNavTab === 'favorites') {
      result = result
        .filter((t) => t.isFavorite)
        .slice()
        .sort((a, b) => {
          const orderA = a.spotifyOrder ?? 999999;
          const orderB = b.spotifyOrder ?? 999999;
          return orderA - orderB;
        });
      result = filterTracksByTimeTree(result, memoryMap, timeTreeFilter);
    } else if (activeNavTab === 'tracks') {
      if (selectedTag && selectedTag !== '#all') {
        result = result.filter((t) => t.tags && t.tags.includes(selectedTag));
      }
      result = filterTracksByTimeTree(result, memoryMap, timeTreeFilter);
    }

    const q = deferredSearchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter((t) => {
        const norm = searchIndex.get(t.id);
        return norm !== undefined && norm.includes(q);
      });
    }

    return result;
  }, [
    rawTracks,
    activeNavTab,
    selectedTag,
    deferredSearchQuery,
    searchIndex,
    spotifyOrderSortDesc,
    memoryMap,
    timeTreeFilter,
  ]);

  // Reset pagination when filter or search changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedTag, deferredSearchQuery, activeNavTab, spotifyOrderSortDesc, timeTreeFilter]);

  // Infinite scrolling observer
  const observerRef = useRef<IntersectionObserver | null>(null);
  const sentinelRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (observerRef.current) observerRef.current.disconnect();
      if (!node) return;

      observerRef.current = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting) {
            setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredTracks.length));
          }
        },
        { rootMargin: '400px' }
      );

      observerRef.current.observe(node);
    },
    [filteredTracks.length]
  );

  const visibleTracks = useMemo(() => {
    return filteredTracks.slice(0, visibleCount);
  }, [filteredTracks, visibleCount]);

  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const filteredTracksRef = useRef(filteredTracks);
  filteredTracksRef.current = filteredTracks;
  const queueRef = useRef(queue);
  queueRef.current = queue;

  const handlePlayTrack = useCallback(
    (track: TrackCell, newQueue?: TrackCell[], startIndex?: number) => {
      const targetQueue = newQueue || filteredTracksRef.current;
      const isSameTrack = currentTrackRef.current?.id === track.id;

      if (isSameTrack) {
        if (newQueue) {
          const isSameQueue =
            queueRef.current.length === newQueue.length &&
            (queueRef.current === newQueue ||
              newQueue.every(
                (t, i) =>
                  queueRef.current[i]?.id === t.id ||
                  queueRef.current.some((q) => q.id === t.id)
              ));
          if (isSameQueue) {
            togglePlayPause();
            return;
          }
        } else {
          togglePlayPause();
          return;
        }
      }

      playTrack(track, targetQueue, startIndex);
    },
    [playTrack, togglePlayPause]
  );

  const handleOpenPicker = useCallback((t: TrackCell) => {
    setInspectingTrack(t);
  }, []);

  const handleToggleFavorite = useCallback((id: string) => {
    toggleFavoriteTrack(id);
  }, []);

  // Share Track Action
  const handleShareTrack = useCallback(
    async (track: TrackCell) => {
      const currentSlug = profileId === 'profile_default' ? 'beta' : profileId;
      const shareUrl = `${window.location.origin}/p/${currentSlug}?track=${encodeURIComponent(track.id)}`;

      if (navigator.share) {
        try {
          await navigator.share({
            title: `${track.artist} - ${track.title}`,
            text: `Послушай трек «${track.title}» (${track.artist}) на SpotDrop`,
            url: shareUrl,
          });
          showToast('Ссылка отправлена!', 'info');
          return;
        } catch (err: any) {
          if (err.name === 'AbortError') return;
        }
      }

      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast(`Ссылка на «${track.title}» скопирована!`, 'info');
      } catch {
        showToast('Не удалось скопировать ссылку', 'error');
      }
    },
    [profileId, showToast]
  );

  // Share Playlist Action
  const handleSharePlaylist = useCallback(
    async (playlist: Playlist) => {
      const currentSlug = profileId === 'profile_default' ? 'beta' : profileId;
      const shareUrl = `${window.location.origin}/p/${currentSlug}?playlist=${encodeURIComponent(playlist.id)}`;

      if (navigator.share) {
        try {
          await navigator.share({
            title: `Плейлист ${playlist.name}`,
            text: `Послушай плейлист «${playlist.name}» на SpotDrop`,
            url: shareUrl,
          });
          showToast('Ссылка на плейлист отправлена!', 'info');
          return;
        } catch (err: any) {
          if (err.name === 'AbortError') return;
        }
      }

      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast(`Ссылка на плейлист «${playlist.name}» скопирована!`, 'info');
      } catch {
        showToast('Не удалось скопировать ссылку', 'error');
      }
    },
    [profileId, showToast]
  );

  // Play full Playlist
  const handlePlayPlaylist = useCallback(
    (playlist: Playlist, shuffle: boolean = false) => {
      const trackMap = new Map<string, TrackCell>();
      for (const t of rawTracks) {
        trackMap.set(t.id, t);
        const normKey = `${t.artist.toLowerCase().trim()}|${t.title.toLowerCase().trim()}`;
        trackMap.set(normKey, t);
      }

      const playlistTracks: TrackCell[] = [];
      const ids = Array.isArray(playlist.trackIds) ? playlist.trackIds : [];
      for (const id of ids) {
        const match = trackMap.get(id);
        if (match) playlistTracks.push(match);
      }

      if (playlistTracks.length === 0) {
        showToast('В этом плейлисте пока нет треков', 'error');
        return;
      }

      if (shuffle) {
        shuffleAndPlay(playlistTracks);
        showToast(`Перемешан плейлист «${playlist.name}»`, 'success');
      } else {
        playTrack(playlistTracks[0], playlistTracks);
        showToast(`Воспроизведение: «${playlist.name}»`, 'success');
      }
    },
    [rawTracks, playTrack, shuffleAndPlay, showToast]
  );

  // Remove track from selected playlist
  const handleRemoveFromPlaylist = useCallback(
    async (trackId: string) => {
      if (!selectedPlaylistId) return;
      await removeTrackFromPlaylist(selectedPlaylistId, trackId);
      showToast('Трек удален из плейлиста', 'info');
    },
    [selectedPlaylistId, showToast]
  );

  const handleOpenAddToPlaylistModal = useCallback((t: TrackCell) => {
    setTrackForPlaylistModal(t);
  }, []);

  const handleShareYouTubePlaylist = useCallback(
    async (playlistTitle: string, sourcePlaylistId: string | null) => {
      const currentSlug = profileId === 'profile_default' ? 'beta' : profileId;
      let shareUrl = `${window.location.origin}/p/${currentSlug}/youtube`;
      if (sourcePlaylistId && sourcePlaylistId !== 'all') {
        shareUrl += `?playlist=${encodeURIComponent(sourcePlaylistId)}`;
      }

      if (navigator.share) {
        try {
          await navigator.share({
            title: `YouTube Плейлист: ${playlistTitle}`,
            text: `Послушай плейлист «${playlistTitle}» на YouTube через SpotDrop`,
            url: shareUrl,
          });
          showToast('Ссылка на YouTube-плейлист отправлена!', 'info');
          return;
        } catch (err: any) {
          if (err.name === 'AbortError') return;
        }
      }

      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Ссылка на YouTube-плейлист скопирована!', 'success');
      } catch {
        showToast('Не удалось скопировать ссылку', 'error');
      }
    },
    [profileId, showToast]
  );

  // Loading Splash Screen
  if (isLoadingProfile && view === 'landing') {
    return (
      <div className="min-h-screen bg-[#09090B] text-[#F5F5F0] flex flex-col items-center justify-center p-6 text-center space-y-4 selection:bg-[#E8FF47]/20 selection:text-[#E8FF47]">
        <div className="w-16 h-16 rounded-full vinyl-disc flex items-center justify-center shadow-xl text-[#E8FF47] animate-vinyl-spin">
          <Headphones className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="font-display text-xl font-extrabold text-[#F5F5F0] tracking-wide">
            Подготовка SpotDrop
          </h2>
          <p className="text-xs text-zinc-400">
            Загрузка личной музыкальной библиотеки...
          </p>
        </div>
        <div className="w-6 h-6 border-2 border-[#E8FF47] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Landing / Public Import View
  if (view === 'landing') {
    return (
      <LandingScreen
        onOpenProfile={(slug) => {
          handleOpenProfileFromLanding(slug);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] studio-grain text-[#F5F5F0] flex flex-col selection:bg-[#E8FF47]/20 selection:text-[#E8FF47] pb-28">
      {/* Top Header */}
      <Header
        currentProfile={currentProfile}
        trackCount={rawTracks.length}
        isPublicMode={isPublicMode}
        onOpenProfileModal={() => setIsProfileModalOpen(true)}
        onOpenAccountModal={() => setIsAccountModalOpen(true)}
        onOpenTailscaleModal={() => setIsTailscaleModalOpen(true)}
        onOpenDesktopSettingsModal={() => setIsDesktopSettingsOpen(true)}
        onOpenLanding={handleGoToLanding}
        onCopyPermanentLink={handleCopyPermanentLink}
        onGoHome={() => navigateToTab('home')}
      />

      {/* Main Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 w-full flex-1 flex flex-col pt-4 sm:pt-6 space-y-5">
        {/* Public Mode Permanent Link Strip */}
        {isPublicMode && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#14141A] border border-[#E8FF47]/25">
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#E8FF47]/15 flex items-center justify-center text-[#E8FF47] shrink-0">
                <Link2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#F5F5F0] truncate">
                  Публичный треклист · Постоянная ссылка{' '}
                  <span className="font-mono-tabular text-[#E8FF47]">/p/{profileId}</span>
                </p>
                <p className="text-[11px] text-zinc-400">
                  Воспроизведение через YouTube без локального аудио-кэша
                </p>
              </div>
            </div>
            <button
              onClick={handleCopyPermanentLink}
              className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] text-[#09090B] font-extrabold text-xs shrink-0 transition-all cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Скопировать ссылку</span>
            </button>
          </div>
        )}

        {/* Navigation Switch Tabs */}
        <div className="flex items-center space-x-2 border-b border-white/[0.07] pb-3.5 overflow-x-auto scrollbar-none no-scrollbar">
          <button
            onClick={() => navigateToTab('home')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeNavTab === 'home'
                ? 'bg-[#E8FF47] text-[#09090B] shadow-lg shadow-[#E8FF47]/20'
                : 'bg-[#111115] hover:bg-[#191921] text-zinc-400 hover:text-white border border-white/[0.08]'
            }`}
          >
            <Disc3 className="w-4 h-4" />
            <span>Главная</span>
          </button>

          <button
            onClick={() => navigateToTab('calendar')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeNavTab === 'calendar'
                ? 'bg-[#00E5FF] text-[#09090B] shadow-lg shadow-[#00E5FF]/20'
                : 'bg-[#111115] hover:bg-[#191921] text-zinc-300 hover:text-[#00E5FF] border border-white/[0.08]'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Календарь</span>
          </button>

          <button
            onClick={() => navigateToTab('tracks')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeNavTab === 'tracks'
                ? 'bg-[#E8FF47] text-[#09090B] shadow-lg shadow-[#E8FF47]/20'
                : 'bg-[#111115] hover:bg-[#191921] text-zinc-400 hover:text-white border border-white/[0.08]'
            }`}
          >
            <Music className="w-4 h-4" />
            <span>Все треки</span>
            <span className="font-mono-tabular text-[11px] opacity-75">({rawTracks.length})</span>
          </button>

          <button
            onClick={() => navigateToTab('playlists')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeNavTab === 'playlists' || activeNavTab === 'playlist_detail'
                ? 'bg-[#E8FF47] text-[#09090B] shadow-lg shadow-[#E8FF47]/20'
                : 'bg-[#111115] hover:bg-[#191921] text-zinc-400 hover:text-white border border-white/[0.08]'
            }`}
          >
            <ListMusic className="w-4 h-4" />
            <span>Плейлисты</span>
            <span className="font-mono-tabular text-[11px] opacity-75">({playlists.length})</span>
          </button>

          <button
            onClick={() => navigateToTab('favorites')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeNavTab === 'favorites'
                ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/20'
                : 'bg-[#111115] hover:bg-[#191921] text-zinc-400 hover:text-white border border-white/[0.08]'
            }`}
          >
            <Heart className="w-4 h-4 fill-current/30" />
            <span>Избранное</span>
            <span className="font-mono-tabular text-[11px] opacity-75">({favoritesCount})</span>
          </button>

          {!isPublicMode && (
            <button
              onClick={() => navigateToTab('downloaded')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeNavTab === 'downloaded'
                  ? 'bg-emerald-400 text-[#09090B] shadow-lg shadow-emerald-400/20'
                  : 'bg-[#111115] hover:bg-[#191921] text-zinc-400 hover:text-emerald-300 border border-white/[0.08]'
              }`}
            >
              <DownloadCloud className="w-4 h-4" />
              <span>Оффлайн</span>
              <span className="font-mono-tabular text-[11px] opacity-75">({cachedTracks.length})</span>
            </button>
          )}

          <button
            onClick={() => navigateToTab('youtube_playlist')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeNavTab === 'youtube_playlist'
                ? 'bg-red-600 text-white shadow-lg shadow-red-600/25'
                : 'bg-[#111115] hover:bg-[#191921] text-zinc-400 hover:text-white border border-white/[0.08]'
            }`}
          >
            <YouTubeIcon className="w-4 h-4" />
            <span>YouTube</span>
            <span className="font-mono-tabular text-[11px] opacity-75">
              ({youtubePinnedCount})
            </span>
          </button>

          {spotifyOrderCount > 0 && (
            <button
              onClick={() => navigateToTab('spotify_order')}
              className={`flex items-center space-x-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeNavTab === 'spotify_order'
                  ? 'bg-[#1ED760] text-[#09090B] shadow-lg shadow-[#1ED760]/20'
                  : 'bg-[#111115] hover:bg-[#191921] text-zinc-400 hover:text-[#1ED760] border border-white/[0.08]'
              }`}
            >
              <SpotifyIcon className="w-4 h-4" />
              <span>Порядок</span>
              <span className="font-mono-tabular text-[11px] opacity-75">({spotifyOrderCount})</span>
            </button>
          )}
        </div>

        {/* View Content Branching */}
        {activeNavTab === 'artist' && selectedArtistName ? (
          <ArtistProfileView
            artistName={selectedArtistName}
            libraryTracks={rawTracks}
            cachedTrackIdSet={cachedTrackIdSet}
            cachingTrackIds={cachingTrackIds}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            isPublicMode={isPublicMode}
            onBack={() => navigateToTab(prevTabBeforeArtist === 'artist' ? 'home' : prevTabBeforeArtist)}
            onSelectArtist={handleSelectArtist}
            onPlayLibraryTrack={handlePlayTrack}
            onPlayExternalTrack={handlePlayChartTrack}
            onShuffleTracks={shuffleAndPlay}
            onAddExternalTrackToLibrary={handleAddChartTrackToLibrary}
            onOpenPicker={handleOpenPicker}
            onToggleFavorite={handleToggleFavorite}
            onAddToPlaylist={handleOpenAddToPlaylistModal}
            onDownloadToCache={isPublicMode ? undefined : handleDownloadTrackToCache}
          />
        ) : activeNavTab === 'calendar' ? (
          <CalendarTreeView
            profileId={profileId}
            libraryTracks={rawTracks}
            memoryEntries={memoryEntries}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onPlayCalendarTrack={handlePlayChartTrack}
            onSelectArtist={handleSelectArtist}
            onOpenAccountModal={() => setIsAccountModalOpen(true)}
            onToast={showToast}
          />
        ) : activeNavTab === 'home' ? (
          <HomeShowcaseView
            profileId={profileId}
            profileName={currentProfile?.name || 'Личная музыкальная библиотека'}
            tracks={rawTracks}
            playlists={playlists}
            cachedTracks={cachedTracks}
            currentTrack={currentTrack}
            activeThumbnail={activeCandidate?.thumbnailUrl}
            isPlaying={isPlaying}
            isPublicMode={isPublicMode}
            onPlayTrack={handlePlayTrack}
            onShuffleLibrary={shuffleAndPlay}
            onSelectPlaylist={(plId) => navigateToTab('playlist_detail', { playlistId: plId })}
            onPlayPlaylist={handlePlayPlaylist}
            onAddChartTrackToLibrary={handleAddChartTrackToLibrary}
            onPlayChartTrack={handlePlayChartTrack}
            onSelectArtist={handleSelectArtist}
            onNavigateTab={(tab) => navigateToTab(tab)}
          />
        ) : activeNavTab === 'downloaded' && !isPublicMode ? (
          <DownloadedTracksView
            cachedEntries={cachedTracks}
            allTracks={rawTracks}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            cachingCount={cachingTrackIds.size}
            onPlayTrack={handlePlayTrack}
            onShuffleAndPlay={shuffleAndPlay}
            onGoToAllTracks={() => navigateToTab('tracks')}
            onToast={showToast}
          />
        ) : activeNavTab === 'youtube_playlist' ? (
          <YouTubePlaylistView
            tracks={rawTracks}
            playlists={playlists}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            profileSlug={profileId === 'profile_default' ? 'bandita' : profileId}
            selectedPlaylistId={youtubeSourcePlaylistId}
            onSelectPlaylistId={(newSource) => {
              setYoutubeSourcePlaylistId(newSource);
              navigateToTab('youtube_playlist', {
                youtubeSourcePlaylistId: newSource,
                replace: true,
              });
            }}
            onPlayTrack={handlePlayTrack}
            onShuffleAndPlay={shuffleAndPlay}
            onOpenPicker={handleOpenPicker}
            onToggleFavorite={handleToggleFavorite}
            onAddToPlaylist={handleOpenAddToPlaylistModal}
            onShareTrack={handleShareTrack}
            onShareYouTubePlaylist={handleShareYouTubePlaylist}
            onToast={showToast}
          />
        ) : activeNavTab === 'playlists' ? (
          <PlaylistsView
            profileId={profileId}
            onSelectPlaylist={(plId) => {
              navigateToTab('playlist_detail', { playlistId: plId });
            }}
            onPlayPlaylist={handlePlayPlaylist}
            onSharePlaylist={handleSharePlaylist}
            onToast={showToast}
            onOpenAsYouTubePlaylist={(pl) => {
              navigateToTab('youtube_playlist', { youtubeSourcePlaylistId: pl.id });
            }}
          />
        ) : activeNavTab === 'playlist_detail' && selectedPlaylist ? (
          <PlaylistDetailView
            playlist={selectedPlaylist}
            tracks={rawTracks}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onBack={() => {
              navigateToTab('playlists');
            }}
            onPlayTrack={handlePlayTrack}
            onPlayAll={(shuffle) => handlePlayPlaylist(selectedPlaylist, shuffle)}
            onOpenPicker={handleOpenPicker}
            onToggleFavorite={handleToggleFavorite}
            onAddToPlaylist={handleOpenAddToPlaylistModal}
            onShareTrack={handleShareTrack}
            onSharePlaylist={handleSharePlaylist}
            onRemoveFromPlaylist={handleRemoveFromPlaylist}
            onOpenAsYouTubePlaylist={(pl) => {
              navigateToTab('youtube_playlist', { youtubeSourcePlaylistId: pl.id });
            }}
            onSelectArtist={handleSelectArtist}
          />
        ) : (
          /* Tracks / Favorites View */
          <>
            {/* Search Bar */}
            <SearchBar value={searchQuery} onChange={setSearchQuery} />

            {/* Tags Bar (Only in Tracks view) */}
            {activeNavTab === 'tracks' && (
              <TagsBar
                selectedTag={selectedTag}
                onSelectTag={setSelectedTag}
                availableTags={tags}
              />
            )}

            {/* Year & Month Time-Tree Filter (Favorites & All Tracks) */}
            {(activeNavTab === 'favorites' || activeNavTab === 'tracks') && (
              <TimeTreeFilterBar
                tracks={baseTracksForTimeTree}
                memoryMap={memoryMap}
                filter={timeTreeFilter}
                onChange={setTimeTreeFilter}
              />
            )}

            {/* Action Header / Counts */}
            <div className="flex items-center justify-between pt-1">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#F3F4F6]">
                  {searchQuery.trim()
                    ? `Результаты по запросу «${searchQuery}»`
                    : activeNavTab === 'spotify_order'
                    ? 'Любимые треки (Порядок Spotify)'
                    : activeNavTab === 'favorites'
                    ? 'Любимые треки'
                    : `${selectedTag} треки`}
                </h2>
                <p className="text-xs text-[#8E95A5]">
                  {activeNavTab === 'spotify_order' && !searchQuery.trim()
                    ? `${filteredTracks.length.toLocaleString()} треков в оригинальном порядке из Spotify`
                    : `${filteredTracks.length.toLocaleString()} трек${
                        filteredTracks.length === 1 ? '' : filteredTracks.length > 4 ? 'ов' : 'а'
                      } доступно`}
                  {visibleCount < filteredTracks.length && ` (показано ${visibleTracks.length})`}
                </p>
              </div>

              <div className="flex items-center space-x-2">
                {activeNavTab === 'spotify_order' && (
                  <button
                    onClick={() => setSpotifyOrderSortDesc(!spotifyOrderSortDesc)}
                    className="flex items-center space-x-1.5 px-3 py-2 rounded-full bg-[#161822] hover:bg-[#212433] border border-[#2B2F42] hover:border-[#1ED760]/50 text-[#B2B9C8] hover:text-[#1ED760] font-semibold text-xs transition-all cursor-pointer"
                    title={
                      spotifyOrderSortDesc
                        ? 'Порядок: с конца к началу (N → 1). Нажмите для переключения (1 → N)'
                        : 'Порядок: с начала к концу (1 → N). Нажмите для переключения (N → 1)'
                    }
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span className="font-mono">{spotifyOrderSortDesc ? 'N → 1' : '1 → N'}</span>
                  </button>
                )}

                {queue.length > 0 && (
                  <button
                    onClick={() => setIsQueueView(!isQueueView)}
                    className={`hidden sm:flex items-center space-x-1.5 px-3 py-2 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                      isQueueView
                        ? 'bg-[#00E5FF]/20 border-[#00E5FF]/60 text-[#00E5FF] shadow-sm shadow-[#00E5FF]/20'
                        : 'bg-[#161822] hover:bg-[#212433] border-[#2B2F42] hover:border-[#00E5FF]/40 text-[#B2B9C8] hover:text-[#00E5FF]'
                    }`}
                    title={isQueueView ? 'Свернуть очередь' : 'Показать очередь'}
                  >
                    <ListMusic className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Очередь</span>
                    <span className="text-[#00E5FF] font-mono font-bold">({queue.length})</span>
                  </button>
                )}

                <button
                  onClick={() => shuffleAndPlay(filteredTracks)}
                  disabled={filteredTracks.length === 0}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-full bg-[#E8FF47] hover:bg-[#dcfa2a] disabled:opacity-50 text-[#09090B] font-extrabold text-xs shadow-md shadow-[#E8FF47]/15 transition-all active:scale-95 cursor-pointer"
                  title="Перемешать и воспроизвести"
                >
                  <Shuffle className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Микс</span>
                </button>
              </div>
            </div>

            {/* Tracks List */}
            <div className="flex-1">
              {isLoadingProfile ? (
                <div className="py-20 text-center flex flex-col items-center justify-center">
                  <div className="w-10 h-10 border-2 border-[#00E5FF] border-t-transparent rounded-full animate-spin mb-4" />
                  <p className="text-sm font-semibold text-[#B2B9C8]">Загрузка библиотеки...</p>
                </div>
              ) : rawTracks.length === 0 ? (
                <div className="py-20 text-center flex flex-col items-center justify-center">
                  <div className="w-16 h-16 rounded-2xl bg-[#161822] border border-[#2B2F42] flex items-center justify-center mb-4 text-[#00E5FF]">
                    <Sparkles className="w-8 h-8" />
                  </div>
                  <h3 className="text-lg font-bold text-white mb-2">Фонотека пуста</h3>
                  <p className="text-xs text-[#B2B9C8] max-w-sm mb-6">
                    В этом профиле пока нет треков. Загрузите файлы экспорта Spotify или перейдите к мастер-библиотеке.
                  </p>
                  <div className="flex items-center space-x-3">
                    <button
                      onClick={handleGoToLanding}
                      className="px-4 py-2 rounded-xl bg-[#00E5FF] text-[#0D0E15] font-bold text-xs cursor-pointer shadow-lg shadow-[#00E5FF]/20"
                    >
                      Загрузить экспорт
                    </button>
                    <button
                      onClick={() => handleOpenProfileFromLanding('bandita')}
                      className="px-4 py-2 rounded-xl bg-[#161822] border border-[#2B2F42] hover:border-[#00E5FF]/50 text-[#F3F4F6] text-xs font-semibold cursor-pointer"
                    >
                      Слушать демо
                    </button>
                  </div>
                </div>
              ) : filteredTracks.length === 0 ? (
                <div className="py-16 text-center text-[#B2B9C8]">
                  <p className="text-sm">Ничего не найдено по запросу «{searchQuery}»</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {visibleTracks.map((track, idx) => {
                    const isCurrent = currentTrack?.id === track.id;
                    const trackNum =
                      activeNavTab === 'spotify_order'
                        ? track.spotifyOrder !== undefined
                          ? track.spotifyOrder + 1
                          : idx + 1
                        : undefined;

                    return (
                      <TrackCellCard
                        key={track.id}
                        track={track}
                        trackNumber={trackNum}
                        isCurrent={isCurrent}
                        isPlaying={isCurrent && isPlaying}
                        isCached={cachedTrackIdSet.has(track.id)}
                        isCaching={cachingTrackIds.has(track.id)}
                        hideCacheAction={isPublicMode}
                        onPlay={handlePlayTrack}
                        onOpenPicker={handleOpenPicker}
                        onToggleFavorite={handleToggleFavorite}
                        onAddToPlaylist={(t) => setTrackForPlaylistModal(t)}
                        onDownloadToCache={isPublicMode ? undefined : handleDownloadTrackToCache}
                        onSelectArtist={handleSelectArtist}
                      />
                    );
                  })}
                </div>
              )}

              {/* Sentinel for infinite scroll */}
              {visibleCount < filteredTracks.length && (
                <div ref={sentinelRef} className="py-8 flex justify-center">
                  <div className="w-6 h-6 border-2 border-[#00E5FF] border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Version Picker Modal */}
      <CellVersionPickerModal
        isOpen={Boolean(inspectingTrack)}
        track={inspectingTrack}
        onClose={() => setInspectingTrack(null)}
        onUpdated={() => setInspectingTrack(null)}
      />

      {/* Add To Playlist Modal */}
      <AddToPlaylistModal
        isOpen={Boolean(trackForPlaylistModal)}
        track={trackForPlaylistModal}
        profileId={profileId}
        onClose={() => setTrackForPlaylistModal(null)}
        onToast={showToast}
      />

      {/* Profiles Modal */}
      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        profiles={profiles}
        currentProfile={currentProfile}
        onProfilesChanged={() => {}}
      />

      {/* Local Account & Sync Modal */}
      <AccountModal
        isOpen={isAccountModalOpen}
        onClose={() => setIsAccountModalOpen(false)}
        profileId={profileId}
        memoryCount={memoryEntries.length}
        onToast={showToast}
      />

      {/* Tailscale / Network Info Modal */}
      <TailscaleInfoModal
        isOpen={isTailscaleModalOpen}
        onClose={() => setIsTailscaleModalOpen(false)}
        onServerChanged={handleServerChanged}
      />

      {/* Desktop Cache & Gateway Settings Modal */}
      <DesktopSettingsModal
        isOpen={isDesktopSettingsOpen}
        onClose={() => setIsDesktopSettingsOpen(false)}
        onToast={showToast}
      />

      {/* Playlist & Queue Drawer */}
      <PlaylistDrawer
        isOpen={isQueueView}
        onClose={() => setIsQueueView(false)}
        onOpenPicker={(t) => setInspectingTrack(t)}
        onToggleFavorite={(id) => toggleFavoriteTrack(id)}
        onAddToPlaylist={(t) => setTrackForPlaylistModal(t)}
      />

      {/* Persistent Bottom Player Bar */}
      <BottomPlayerBar
        onAddToPlaylist={(t) => setTrackForPlaylistModal(t)}
        onToggleFavorite={handleToggleFavorite}
        onSelectArtist={handleSelectArtist}
        isPublicMode={isPublicMode}
      />

      {/* Toast Notifier */}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

export default App;
