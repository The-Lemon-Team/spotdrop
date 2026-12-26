export interface TrackCell {
  id: string; // Spotify URI (spotify:track:...) or unique hash
  profileId: string;
  title: string;
  artist: string;
  album: string;
  tags: string[]; // e.g. ["#all", "#summer", "#xx"]
  isFavorite: boolean;
  pinnedVideoId?: string;
  pinnedTitle?: string;
  pinnedChannel?: string;
  pinnedDuration?: string;
  pinnedThumbnail?: string;
  playCount: number;
  addedAt: number;
  lastPlayedAt?: number;
  spotifyOrder?: number;
}

export interface ChartTrack {
  id: string;
  rank: number;
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  genre?: string;
  releaseDate?: string;
  source?: string;
  durationText?: string;
}

export interface ArtistRelease {
  id: string;
  externalAlbumId: string;
  provider: 'deezer' | 'itunes';
  title: string;
  releaseDate: string;
  year: string;
  recordType: 'album' | 'single' | 'ep';
  artworkUrl?: string;
  fans?: number;
  trackCount?: number;
}

export interface RelatedArtist {
  id: string;
  name: string;
  pictureUrl?: string;
  fans?: number;
}

export interface ArtistProfileData {
  name: string;
  query: string;
  pictureUrl: string | null;
  fans: number;
  albumCount: number;
  genre: string | null;
  topTracks: ChartTrack[];
  releases: ArtistRelease[];
  relatedArtists: RelatedArtist[];
  updatedAt: string;
}

export interface MusicProfile {
  id: string;
  name: string;
  avatarEmoji: string;
  isCurrent: boolean;
  trackCount?: number;
  playlistCount?: number;
  createdAt: number;
  isMaster?: boolean;
  cacheAudio?: boolean;
}

export interface Playlist {
  id: string;
  profileId: string;
  name: string;
  trackCount: number;
  trackIds: string[]; // Ordered track keys/URIs
  lastModifiedDate?: string;
  createdAt?: number;
  description?: string;
  coverGradient?: string;
}

export interface YouTubeCandidate {
  videoId: string;
  title: string;
  channel: string;
  durationText: string;
  durationSeconds?: number;
  thumbnailUrl: string;
  isPinned?: boolean;
}

export interface CachedTrackEntry {
  trackId: string;
  profileId: string;
  videoId: string;
  title: string;
  artist: string;
  album: string;
  thumbnailUrl?: string;
  durationText?: string;
  mimeType: string;
  sizeBytes: number;
  storageKind: 'filesystem' | 'idb_blob';
  filePath?: string;
  cachedAt: number;
  lastPlayedAt: number;
}

export interface CachedAudioBlob {
  trackId: string;
  videoId: string;
  blob: Blob;
  mimeType: string;
  sizeBytes: number;
}

export enum PlayStrategy {
  FIRST_MATCH = 'FIRST_MATCH',
  PINNED_ONLY = 'PINNED_ONLY'
}

export type GenreCalendarKey = 'trance' | 'techno' | 'deep_house';

export interface CalendarTrackItem {
  id: string;
  trackKey: string;
  genre: GenreCalendarKey;
  monthKey: string;
  releaseDate: string;
  title: string;
  artist: string;
  radarArtist?: string;
  album: string;
  recordType?: string;
  artworkUrl?: string;
  durationText?: string;
  score?: number;
  rank?: number;
  source?: string;
}

export interface CalendarMonthData {
  year: number;
  month: number;
  monthKey: string;
  updatedAt: string | null;
  genres: Record<GenreCalendarKey, CalendarTrackItem[]>;
}

export interface CalendarMonthSummary {
  monthKey: string;
  year: number;
  month: number;
  label: string;
  season: {
    id: 'summer' | 'autumn' | 'winter' | 'spring';
    label: string;
    emoji: string;
  };
  totalTracks: number;
  counts: Record<GenreCalendarKey, number>;
  sampleCovers: string[];
  updatedAt: string | null;
}

export interface CalendarYearSummary {
  year: number;
  totalTracks: number;
  counts: Record<GenreCalendarKey, number>;
  months: CalendarMonthSummary[];
}

export interface CalendarRefreshStatus {
  running: boolean;
  startedAt: number | null;
  finishedAt: number | null;
  progress: number;
  total: number;
  currentGenre: GenreCalendarKey | null;
  lastError: string | null;
}

export interface CalendarTreeSummary {
  startMonth: string;
  genres: Record<
    GenreCalendarKey,
    {
      id: GenreCalendarKey;
      label: string;
      accent: string;
      description: string;
    }
  >;
  radarCounts: Record<GenreCalendarKey, number>;
  lastFullRefreshAt: string | null;
  lastWeeklyRefreshAt: string | null;
  refreshStatus: CalendarRefreshStatus;
  years: CalendarYearSummary[];
}

export interface RadarConfig {
  trance: string[];
  techno: string[];
  deep_house: string[];
  updatedAt: number;
}

export interface RadarPreferences {
  favoriteArtists: Record<GenreCalendarKey, string[]>;
  mutedArtists: Record<GenreCalendarKey, string[]>;
  customArtists: Record<GenreCalendarKey, string[]>;
}

export type TrackMemoryStatus = 'unheard' | 'heard' | 'kept';

export interface TrackMemoryOrigin {
  year: number;
  month: number;
  monthKey: string;
  genre: GenreCalendarKey;
}

export interface TrackMemoryEntry {
  id: string; // `${profileId}::${trackKey}`
  profileId: string;
  trackKey: string;
  trackId?: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  status: TrackMemoryStatus;
  firstHeardAt?: number;
  lastHeardAt?: number;
  savedAt?: number;
  likedAt?: number;
  activeMonths: string[];
  origin?: TrackMemoryOrigin;
  note?: string;
  noteUpdatedAt?: number;
  updatedAt: number;
}

export interface SpotDropAccount {
  id: string;
  username: string;
  displayName: string;
  avatarEmoji: string;
  linkedProfileId: string;
  createdAt: number;
}
