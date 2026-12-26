import Dexie, { type EntityTable } from 'dexie';
import type {
  TrackCell,
  MusicProfile,
  Playlist,
  CachedTrackEntry,
  CachedAudioBlob,
  TrackMemoryEntry,
  TrackMemoryOrigin,
} from '../types';

export function normalizeTrackKey(artist: string, title: string): string {
  const normPart = (s: string) =>
    String(s || '')
      .toLowerCase()
      .replace(
        /\s*\((feat\.|ft\.|featuring|radio edit|extended mix|original mix|mixed|remastered|single version|club mix|edit)[^)]*\)/gi,
        ''
      )
      .replace(/\s*\[.*?\]/g, '')
      .replace(
        /\s*-\s*(radio edit|extended mix|original mix|mixed|remastered|single version|club mix|edit).*$/i,
        ''
      )
      .replace(/[^a-z0-9а-яё]+/gi, ' ')
      .trim();
  return `${normPart(artist)}::${normPart(title)}`;
}

export function getMonthKeyFromTimestamp(ts: number = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

type MemoryMutationListener = (profileId: string) => void;
const memoryMutationListeners = new Set<MemoryMutationListener>();

export function subscribeMemoryMutations(listener: MemoryMutationListener): () => void {
  memoryMutationListeners.add(listener);
  return () => memoryMutationListeners.delete(listener);
}

function notifyMemoryMutated(profileId: string) {
  for (const fn of memoryMutationListeners) {
    try {
      fn(profileId);
    } catch {
      // ignore
    }
  }
}

export class BanditaDatabase extends Dexie {
  tracks!: EntityTable<TrackCell, 'id'>;
  profiles!: EntityTable<MusicProfile, 'id'>;
  playlists!: EntityTable<Playlist, 'id'>;
  cachedTracks!: EntityTable<CachedTrackEntry, 'trackId'>;
  audioBlobs!: EntityTable<CachedAudioBlob, 'trackId'>;
  trackMemory!: EntityTable<TrackMemoryEntry, 'id'>;

  constructor() {
    super('BanditaPlayerDB');

    this.version(1).stores({
      tracks: 'id, profileId, artist, album, title, isFavorite, playCount, addedAt, *tags',
      profiles: 'id, isCurrent, name, createdAt',
      playlists: 'id, profileId, name',
    });

    this.version(2).stores({
      playlists: 'id, profileId, name, trackCount, lastModifiedDate',
    });

    this.version(3).stores({
      tracks: 'id, profileId, artist, album, title, isFavorite, playCount, addedAt, spotifyOrder, *tags',
    });

    this.version(4).stores({
      cachedTracks: 'trackId, profileId, videoId, cachedAt, lastPlayedAt',
      audioBlobs: 'trackId, videoId',
    });

    this.version(5).stores({
      trackMemory:
        'id, profileId, trackKey, status, firstHeardAt, savedAt, likedAt, updatedAt, *activeMonths',
    });
  }
}

export const db = new BanditaDatabase();

// Helper database operations
export async function getCurrentProfile(): Promise<MusicProfile | undefined> {
  const current = await db.profiles.filter((p) => Boolean(p.isCurrent)).first();
  if (current) return current;
  return await db.profiles.toCollection().first();
}

export async function setCurrentProfile(profileId: string): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    await db.profiles.toCollection().modify({ isCurrent: false });
    await db.profiles.update(profileId, { isCurrent: true });
  });
}

export async function toggleFavoriteTrack(trackId: string): Promise<boolean> {
  const track = await db.tracks.get(trackId);
  if (!track) return false;
  const newFav = !track.isFavorite;
  await db.tracks.update(trackId, { isFavorite: newFav });
  if (newFav) {
    await recordTrackKept(track.profileId, {
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      artworkUrl: track.pinnedThumbnail,
    }, { isLiked: true });
  }
  return newFav;
}

export async function pinYouTubeMatch(
  trackId: string,
  candidate: {
    videoId: string;
    title: string;
    channel: string;
    durationText?: string;
    thumbnailUrl?: string;
  }
): Promise<void> {
  await db.tracks.update(trackId, {
    pinnedVideoId: candidate.videoId,
    pinnedTitle: candidate.title,
    pinnedChannel: candidate.channel,
    pinnedDuration: candidate.durationText,
    pinnedThumbnail: candidate.thumbnailUrl,
  });
}

export async function unpinYouTubeMatch(trackId: string): Promise<void> {
  await db.tracks.update(trackId, {
    pinnedVideoId: undefined,
    pinnedTitle: undefined,
    pinnedChannel: undefined,
    pinnedDuration: undefined,
    pinnedThumbnail: undefined,
  });
}

// Playlist Operations
export async function createPlaylist(
  profileId: string,
  name: string,
  initialTrackIds: string[] = []
): Promise<Playlist> {
  const cleanName = name.trim() || 'Новый плейлист';
  const id = `pl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];

  const playlist: Playlist = {
    id,
    profileId,
    name: cleanName,
    trackCount: initialTrackIds.length,
    trackIds: [...initialTrackIds],
    lastModifiedDate: dateStr,
    createdAt: now.getTime(),
  };

  await db.playlists.put(playlist);
  return playlist;
}

export async function addTrackToPlaylist(playlistId: string, trackId: string): Promise<boolean> {
  const pl = await db.playlists.get(playlistId);
  if (!pl) return false;

  const currentIds = Array.isArray(pl.trackIds) ? pl.trackIds : [];
  if (currentIds.includes(trackId)) return false;

  const updatedIds = [...currentIds, trackId];
  await db.playlists.update(playlistId, {
    trackIds: updatedIds,
    trackCount: updatedIds.length,
    lastModifiedDate: new Date().toISOString().split('T')[0],
  });

  const track = await db.tracks.get(trackId);
  if (track) {
    await recordTrackKept(pl.profileId, {
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      artworkUrl: track.pinnedThumbnail,
    });
  }
  return true;
}

export async function removeTrackFromPlaylist(playlistId: string, trackId: string): Promise<boolean> {
  const pl = await db.playlists.get(playlistId);
  if (!pl) return false;

  const currentIds = Array.isArray(pl.trackIds) ? pl.trackIds : [];
  if (!currentIds.includes(trackId)) return false;

  const updatedIds = currentIds.filter((id) => id !== trackId);
  await db.playlists.update(playlistId, {
    trackIds: updatedIds,
    trackCount: updatedIds.length,
    lastModifiedDate: new Date().toISOString().split('T')[0],
  });
  return true;
}

export async function toggleTrackInPlaylist(
  playlistId: string,
  trackId: string
): Promise<{ inPlaylist: boolean; count: number }> {
  const pl = await db.playlists.get(playlistId);
  if (!pl) return { inPlaylist: false, count: 0 };

  const currentIds = Array.isArray(pl.trackIds) ? [...pl.trackIds] : [];
  const index = currentIds.indexOf(trackId);
  let inPlaylist = false;

  if (index >= 0) {
    currentIds.splice(index, 1);
    inPlaylist = false;
  } else {
    currentIds.push(trackId);
    inPlaylist = true;
  }

  await db.playlists.update(playlistId, {
    trackIds: currentIds,
    trackCount: currentIds.length,
    lastModifiedDate: new Date().toISOString().split('T')[0],
  });

  return { inPlaylist, count: currentIds.length };
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  await db.playlists.delete(playlistId);
}

export async function renamePlaylist(playlistId: string, newName: string): Promise<void> {
  const clean = newName.trim();
  if (!clean) return;
  await db.playlists.update(playlistId, {
    name: clean,
    lastModifiedDate: new Date().toISOString().split('T')[0],
  });
}

export async function addTrackToLibrary(
  profileId: string,
  input: {
    id?: string;
    title: string;
    artist: string;
    album?: string;
    artworkUrl?: string;
    tags?: string[];
    isFavorite?: boolean;
    origin?: TrackMemoryOrigin;
  }
): Promise<{ track: TrackCell; alreadyExists: boolean }> {
  const normArtist = input.artist.trim().toLowerCase();
  const normTitle = input.title.trim().toLowerCase();

  const existing = await db.tracks
    .where('profileId')
    .equals(profileId)
    .filter(
      (t) =>
        t.artist.trim().toLowerCase() === normArtist &&
        t.title.trim().toLowerCase() === normTitle
    )
    .first();

  if (existing) {
    if (input.isFavorite && !existing.isFavorite) {
      await db.tracks.update(existing.id, { isFavorite: true });
      existing.isFavorite = true;
    }
    await recordTrackKept(
      profileId,
      {
        trackId: existing.id,
        title: existing.title,
        artist: existing.artist,
        album: existing.album,
        artworkUrl: input.artworkUrl || existing.pinnedThumbnail,
      },
      { isLiked: Boolean(input.isFavorite || existing.isFavorite), origin: input.origin }
    );
    return { track: existing, alreadyExists: true };
  }

  const cleanTags = Array.from(
    new Set([
      '#all',
      '#charts',
      ...(input.isFavorite ? ['#favorites'] : []),
      ...(input.tags || []),
    ])
  );

  const now = Date.now();
  const newTrack: TrackCell = {
    id: input.id || `lemon:${now}:${Math.random().toString(36).slice(2, 8)}`,
    profileId,
    title: input.title.trim(),
    artist: input.artist.trim(),
    album: input.album?.trim() || 'Календарь релизов',
    tags: cleanTags,
    isFavorite: Boolean(input.isFavorite),
    pinnedThumbnail: input.artworkUrl,
    playCount: 0,
    addedAt: now,
  };

  await db.tracks.put(newTrack);
  await recordTrackKept(
    profileId,
    {
      trackId: newTrack.id,
      title: newTrack.title,
      artist: newTrack.artist,
      album: newTrack.album,
      artworkUrl: input.artworkUrl,
    },
    { isLiked: Boolean(input.isFavorite), origin: input.origin }
  );
  return { track: newTrack, alreadyExists: false };
}

// --- Calm Time-Tree Personal Memory Operations ---

export async function recordTrackHeard(
  profileId: string,
  track: {
    trackId?: string;
    title: string;
    artist: string;
    album?: string;
    artworkUrl?: string;
  },
  origin?: TrackMemoryOrigin
): Promise<TrackMemoryEntry> {
  const trackKey = normalizeTrackKey(track.artist, track.title);
  const id = `${profileId}::${trackKey}`;
  const now = Date.now();
  const currentMonth = getMonthKeyFromTimestamp(now);
  const existing = await db.trackMemory.get(id);

  const activeMonths = Array.from(
    new Set([...(existing?.activeMonths || []), currentMonth])
  ).sort();

  const next: TrackMemoryEntry = {
    id,
    profileId,
    trackKey,
    trackId: track.trackId || existing?.trackId,
    title: track.title || existing?.title || '',
    artist: track.artist || existing?.artist || '',
    album: track.album || existing?.album,
    artworkUrl: track.artworkUrl || existing?.artworkUrl,
    status: existing?.status === 'kept' ? 'kept' : 'heard',
    firstHeardAt: existing?.firstHeardAt || now,
    lastHeardAt: now,
    savedAt: existing?.savedAt,
    likedAt: existing?.likedAt,
    activeMonths,
    origin: existing?.origin || origin,
    note: existing?.note,
    noteUpdatedAt: existing?.noteUpdatedAt,
    updatedAt: now,
  };

  await db.trackMemory.put(next);
  notifyMemoryMutated(profileId);
  return next;
}

export async function recordTrackKept(
  profileId: string,
  track: {
    trackId?: string;
    title: string;
    artist: string;
    album?: string;
    artworkUrl?: string;
  },
  opts?: { isLiked?: boolean; origin?: TrackMemoryOrigin }
): Promise<TrackMemoryEntry> {
  const trackKey = normalizeTrackKey(track.artist, track.title);
  const id = `${profileId}::${trackKey}`;
  const now = Date.now();
  const currentMonth = getMonthKeyFromTimestamp(now);
  const existing = await db.trackMemory.get(id);

  const activeMonths = Array.from(
    new Set([...(existing?.activeMonths || []), currentMonth])
  ).sort();

  const next: TrackMemoryEntry = {
    id,
    profileId,
    trackKey,
    trackId: track.trackId || existing?.trackId,
    title: track.title || existing?.title || '',
    artist: track.artist || existing?.artist || '',
    album: track.album || existing?.album,
    artworkUrl: track.artworkUrl || existing?.artworkUrl,
    status: 'kept',
    firstHeardAt: existing?.firstHeardAt || now,
    lastHeardAt: Math.max(existing?.lastHeardAt || 0, now),
    savedAt: existing?.savedAt || now,
    likedAt: opts?.isLiked ? existing?.likedAt || now : existing?.likedAt,
    activeMonths,
    origin: existing?.origin || opts?.origin,
    note: existing?.note,
    noteUpdatedAt: existing?.noteUpdatedAt,
    updatedAt: now,
  };

  await db.trackMemory.put(next);
  notifyMemoryMutated(profileId);
  return next;
}

export async function setTrackNote(
  profileId: string,
  track: {
    trackId?: string;
    title: string;
    artist: string;
    album?: string;
    artworkUrl?: string;
  },
  note: string,
  origin?: TrackMemoryOrigin
): Promise<TrackMemoryEntry> {
  const trackKey = normalizeTrackKey(track.artist, track.title);
  const id = `${profileId}::${trackKey}`;
  const now = Date.now();
  const currentMonth = getMonthKeyFromTimestamp(now);
  const existing = await db.trackMemory.get(id);
  const cleanNote = note.trim();

  const activeMonths = Array.from(
    new Set([...(existing?.activeMonths || []), currentMonth])
  ).sort();

  const next: TrackMemoryEntry = {
    id,
    profileId,
    trackKey,
    trackId: track.trackId || existing?.trackId,
    title: track.title || existing?.title || '',
    artist: track.artist || existing?.artist || '',
    album: track.album || existing?.album,
    artworkUrl: track.artworkUrl || existing?.artworkUrl,
    status: existing?.status || 'heard',
    firstHeardAt: existing?.firstHeardAt || now,
    lastHeardAt: existing?.lastHeardAt || now,
    savedAt: existing?.savedAt,
    likedAt: existing?.likedAt,
    activeMonths,
    origin: existing?.origin || origin,
    note: cleanNote,
    noteUpdatedAt: now,
    updatedAt: now,
  };

  await db.trackMemory.put(next);
  notifyMemoryMutated(profileId);
  return next;
}

export async function mergeRemoteTrackMemory(
  profileId: string,
  remoteEntries: TrackMemoryEntry[]
): Promise<number> {
  if (!Array.isArray(remoteEntries) || remoteEntries.length === 0) return 0;

  const statusRank = { unheard: 0, heard: 1, kept: 2 };
  const toPut: TrackMemoryEntry[] = [];

  for (const remote of remoteEntries) {
    if (!remote?.trackKey) continue;
    const id = `${profileId}::${remote.trackKey}`;
    const local = await db.trackMemory.get(id);

    if (!local) {
      toPut.push({
        ...remote,
        id,
        profileId,
        activeMonths: Array.isArray(remote.activeMonths) ? remote.activeMonths : [],
      });
      continue;
    }

    const mergedStatus =
      (statusRank[remote.status] ?? 0) >= (statusRank[local.status] ?? 0)
        ? remote.status
        : local.status;
    const activeMonths = Array.from(
      new Set([...(local.activeMonths || []), ...(remote.activeMonths || [])])
    ).sort();
    const useRemoteNote =
      (remote.noteUpdatedAt || 0) >= (local.noteUpdatedAt || 0) && remote.note !== undefined;

    toPut.push({
      id,
      profileId,
      trackKey: local.trackKey,
      trackId: local.trackId || remote.trackId,
      title: local.title || remote.title,
      artist: local.artist || remote.artist,
      album: local.album || remote.album,
      artworkUrl: local.artworkUrl || remote.artworkUrl,
      status: mergedStatus,
      firstHeardAt:
        local.firstHeardAt && remote.firstHeardAt
          ? Math.min(local.firstHeardAt, remote.firstHeardAt)
          : local.firstHeardAt || remote.firstHeardAt,
      lastHeardAt:
        local.lastHeardAt && remote.lastHeardAt
          ? Math.max(local.lastHeardAt, remote.lastHeardAt)
          : local.lastHeardAt || remote.lastHeardAt,
      savedAt:
        local.savedAt && remote.savedAt
          ? Math.min(local.savedAt, remote.savedAt)
          : local.savedAt || remote.savedAt,
      likedAt:
        local.likedAt && remote.likedAt
          ? Math.min(local.likedAt, remote.likedAt)
          : local.likedAt || remote.likedAt,
      activeMonths,
      origin: local.origin || remote.origin,
      note: useRemoteNote ? remote.note : local.note,
      noteUpdatedAt: useRemoteNote ? remote.noteUpdatedAt : local.noteUpdatedAt,
      updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
    });
  }

  if (toPut.length > 0) {
    await db.trackMemory.bulkPut(toPut);
  }
  return toPut.length;
}
