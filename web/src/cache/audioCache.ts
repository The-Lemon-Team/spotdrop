import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { db } from '../db/banditaDb';
import { isCapacitorEnvironment } from '../auth/authManager';
import type { CachedTrackEntry, TrackCell, YouTubeCandidate } from '../types';

const AUTO_CACHE_KEY = 'spotdrop_auto_cache_enabled_v1';
const NATIVE_CACHE_DIR = 'audio-cache';

const inFlightTrackIds = new Set<string>();
const inFlightPromises = new Map<string, Promise<CachedTrackEntry | null>>();
const blobUrlRegistry = new Map<string, string>();
const stateListeners = new Set<() => void>();

function notifyCachingListeners() {
  for (const listener of stateListeners) {
    try {
      listener();
    } catch {
      // ignore
    }
  }
}

export function subscribeCachingState(listener: () => void): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function isTrackCaching(trackId: string): boolean {
  return inFlightTrackIds.has(trackId);
}

export function getCachingTrackIds(): Set<string> {
  return new Set(inFlightTrackIds);
}

export function isAutoCacheEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(AUTO_CACHE_KEY);
    if (raw === null) return true; // Enabled by default
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setAutoCacheEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_CACHE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
  notifyCachingListeners();
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${bytes} Б`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} КБ`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} МБ`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} ГБ`;
}

function extensionFromMime(mimeType: string): string {
  const m = (mimeType || '').toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3')) return '.mp3';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return '.m4a';
  if (m.includes('ogg')) return '.ogg';
  if (m.includes('opus')) return '.opus';
  return '.webm';
}

function sanitizeFileSegment(raw: string): string {
  return (raw || 'track').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

async function detectAudioMime(streamUrl: string): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(streamUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      signal: controller.signal,
    });
    const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    // Drain/cancel body to keep sockets clean
    try {
      await res.body?.cancel();
    } catch {
      // ignore
    }
    if (ct && (ct.startsWith('audio/') || ct.startsWith('video/'))) {
      return ct;
    }
  } catch {
    // ignore probe error, default to audio/webm
  } finally {
    clearTimeout(timer);
  }
  return 'audio/webm';
}

async function ensureNativeCacheDir(): Promise<void> {
  try {
    await Filesystem.mkdir({
      path: NATIVE_CACHE_DIR,
      directory: Directory.Data,
      recursive: true,
    });
  } catch {
    // Directory likely already exists
  }
}

export async function getCachedEntry(trackId: string): Promise<CachedTrackEntry | undefined> {
  try {
    return await db.cachedTracks.get(trackId);
  } catch {
    return undefined;
  }
}

export async function touchCachedTrackPlayed(trackId: string): Promise<void> {
  try {
    await db.cachedTracks.update(trackId, { lastPlayedAt: Date.now() });
  } catch {
    // ignore
  }
}

/**
 * Resolves a playable local URL for a cached track (Capacitor native file or IndexedDB Blob).
 * Returns null if track is not cached or its underlying file was removed.
 */
export async function resolveCachedAudioPlaybackUrl(
  trackId: string,
  expectedVideoId?: string
): Promise<{ url: string; entry: CachedTrackEntry } | null> {
  const entry = await getCachedEntry(trackId);
  if (!entry) return null;

  if (expectedVideoId && entry.videoId && entry.videoId !== expectedVideoId) {
    return null;
  }

  // 1. Native Android Capacitor Filesystem playback (zero-copy local HTTP server with Range support)
  if (entry.storageKind === 'filesystem' && entry.filePath && isCapacitorEnvironment()) {
    try {
      const stat = await Filesystem.stat({
        path: entry.filePath,
        directory: Directory.Data,
      });
      if (!stat || stat.size < 1024) {
        await removeCachedTrack(trackId);
        return null;
      }
      const uriRes = await Filesystem.getUri({
        path: entry.filePath,
        directory: Directory.Data,
      });
      const playableUrl = Capacitor.convertFileSrc(uriRes.uri);
      return { url: playableUrl, entry };
    } catch {
      // Underlying file vanished — clean stale DB entry
      await db.cachedTracks.delete(trackId).catch(() => {});
      return null;
    }
  }

  // 2. Web / IndexedDB Blob playback
  try {
    const existingUrl = blobUrlRegistry.get(trackId);
    if (existingUrl) {
      return { url: existingUrl, entry };
    }

    const blobRow = await db.audioBlobs.get(trackId);
    if (!blobRow || !blobRow.blob || blobRow.blob.size < 1024) {
      await db.cachedTracks.delete(trackId).catch(() => {});
      await db.audioBlobs.delete(trackId).catch(() => {});
      return null;
    }

    const objectUrl = URL.createObjectURL(blobRow.blob);
    blobUrlRegistry.set(trackId, objectUrl);
    return { url: objectUrl, entry };
  } catch {
    return null;
  }
}

/**
 * Downloads and caches a track's audio file locally in the app.
 * Deduplicated per trackId; safe to call in background while streaming.
 */
export async function cacheTrackAudio(
  track: TrackCell,
  candidate: YouTubeCandidate,
  streamUrl: string
): Promise<CachedTrackEntry | null> {
  if (!track?.id || !candidate?.videoId || !streamUrl) return null;

  // Already cached with same videoId?
  const existing = await getCachedEntry(track.id);
  if (existing && existing.videoId === candidate.videoId) {
    const verified = await resolveCachedAudioPlaybackUrl(track.id, candidate.videoId);
    if (verified) {
      return verified.entry;
    }
  }

  // Deduplicate concurrent download for the same track
  const pending = inFlightPromises.get(track.id);
  if (pending) return pending;

  inFlightTrackIds.add(track.id);
  notifyCachingListeners();

  const promise = (async (): Promise<CachedTrackEntry | null> => {
    try {
      if (isCapacitorEnvironment()) {
        await ensureNativeCacheDir();
        const mimeType = await detectAudioMime(streamUrl);
        const ext = extensionFromMime(mimeType);
        const fileName = `${sanitizeFileSegment(candidate.videoId)}_${sanitizeFileSegment(track.id).slice(-12)}${ext}`;
        const filePath = `${NATIVE_CACHE_DIR}/${fileName}`;

        // Delete old cached file if replacing with a new YouTube candidate
        if (existing?.storageKind === 'filesystem' && existing.filePath && existing.filePath !== filePath) {
          await Filesystem.deleteFile({
            path: existing.filePath,
            directory: Directory.Data,
          }).catch(() => {});
        }

        await Filesystem.downloadFile({
          url: streamUrl,
          path: filePath,
          directory: Directory.Data,
          recursive: true,
        });

        const stat = await Filesystem.stat({
          path: filePath,
          directory: Directory.Data,
        });

        if (!stat || stat.size < 4096) {
          // Probably an error payload or truncated response — remove it
          await Filesystem.deleteFile({
            path: filePath,
            directory: Directory.Data,
          }).catch(() => {});
          return null;
        }

        const now = Date.now();
        const entry: CachedTrackEntry = {
          trackId: track.id,
          profileId: track.profileId,
          videoId: candidate.videoId,
          title: track.title,
          artist: track.artist,
          album: track.album,
          thumbnailUrl:
            candidate.thumbnailUrl ||
            track.pinnedThumbnail ||
            `https://i.ytimg.com/vi/${candidate.videoId}/hqdefault.jpg`,
          durationText: candidate.durationText || track.pinnedDuration || '',
          mimeType,
          sizeBytes: stat.size,
          storageKind: 'filesystem',
          filePath,
          cachedAt: now,
          lastPlayedAt: now,
        };

        await db.cachedTracks.put(entry);
        return entry;
      }

      // Web / Browser / Desktop fallback: store Blob in IndexedDB
      const res = await fetch(streamUrl);
      if (!res.ok) return null;

      const contentType = (res.headers.get('content-type') || 'audio/webm').split(';')[0].trim().toLowerCase();
      if (contentType.includes('application/json') || contentType.includes('text/html')) {
        return null;
      }

      const blob = await res.blob();
      if (!blob || blob.size < 4096) {
        return null;
      }

      const oldUrl = blobUrlRegistry.get(track.id);
      if (oldUrl) {
        URL.revokeObjectURL(oldUrl);
        blobUrlRegistry.delete(track.id);
      }

      const now = Date.now();
      const entry: CachedTrackEntry = {
        trackId: track.id,
        profileId: track.profileId,
        videoId: candidate.videoId,
        title: track.title,
        artist: track.artist,
        album: track.album,
        thumbnailUrl:
          candidate.thumbnailUrl ||
          track.pinnedThumbnail ||
          `https://i.ytimg.com/vi/${candidate.videoId}/hqdefault.jpg`,
        durationText: candidate.durationText || track.pinnedDuration || '',
        mimeType: contentType || 'audio/webm',
        sizeBytes: blob.size,
        storageKind: 'idb_blob',
        cachedAt: now,
        lastPlayedAt: now,
      };

      await db.transaction('rw', [db.cachedTracks, db.audioBlobs], async () => {
        await db.audioBlobs.put({
          trackId: track.id,
          videoId: candidate.videoId,
          blob,
          mimeType: entry.mimeType,
          sizeBytes: blob.size,
        });
        await db.cachedTracks.put(entry);
      });

      return entry;
    } catch (err) {
      console.warn('[AudioCache] Failed to cache track:', track.title, err);
      return null;
    } finally {
      inFlightTrackIds.delete(track.id);
      inFlightPromises.delete(track.id);
      notifyCachingListeners();
    }
  })();

  inFlightPromises.set(track.id, promise);
  return promise;
}

/**
 * Removes a single track from local device cache
 */
export async function removeCachedTrack(trackId: string): Promise<void> {
  const entry = await getCachedEntry(trackId);
  if (entry?.storageKind === 'filesystem' && entry.filePath && isCapacitorEnvironment()) {
    await Filesystem.deleteFile({
      path: entry.filePath,
      directory: Directory.Data,
    }).catch(() => {});
  }

  const blobUrl = blobUrlRegistry.get(trackId);
  if (blobUrl) {
    URL.revokeObjectURL(blobUrl);
    blobUrlRegistry.delete(trackId);
  }

  await db.transaction('rw', [db.cachedTracks, db.audioBlobs], async () => {
    await db.cachedTracks.delete(trackId);
    await db.audioBlobs.delete(trackId);
  });
  notifyCachingListeners();
}

/**
 * Clears all locally cached audio tracks on this device
 */
export async function clearAllCachedTracks(): Promise<void> {
  const all = await db.cachedTracks.toArray();
  if (isCapacitorEnvironment()) {
    for (const entry of all) {
      if (entry.storageKind === 'filesystem' && entry.filePath) {
        await Filesystem.deleteFile({
          path: entry.filePath,
          directory: Directory.Data,
        }).catch(() => {});
      }
    }
  }

  for (const url of blobUrlRegistry.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlRegistry.clear();

  await db.transaction('rw', [db.cachedTracks, db.audioBlobs], async () => {
    await db.cachedTracks.clear();
    await db.audioBlobs.clear();
  });
  notifyCachingListeners();
}
