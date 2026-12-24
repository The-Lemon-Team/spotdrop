import type { Playlist, TrackCell } from '../types';
import { resolveApiUrl } from '../auth/authManager';

export interface VinylPalette {
  name: string;
  primary: string;
  secondary: string;
  gradient: string;
  glow: string;
}

const VINYL_PALETTES: VinylPalette[] = [
  {
    name: 'lemon-gold',
    primary: '#E8FF47',
    secondary: '#F59E0B',
    gradient: 'from-[#E8FF47]/30 via-[#F59E0B]/20 to-[#14141A]',
    glow: 'rgba(232, 255, 71, 0.22)',
  },
  {
    name: 'warm-amber',
    primary: '#F59E0B',
    secondary: '#EA580C',
    gradient: 'from-amber-500/35 via-orange-600/20 to-[#14141A]',
    glow: 'rgba(245, 158, 11, 0.24)',
  },
  {
    name: 'velvet-rose',
    primary: '#FB7185',
    secondary: '#E11D48',
    gradient: 'from-rose-500/35 via-pink-600/20 to-[#14141A]',
    glow: 'rgba(251, 113, 133, 0.24)',
  },
  {
    name: 'emerald-vinyl',
    primary: '#34D399',
    secondary: '#059669',
    gradient: 'from-emerald-400/30 via-teal-600/20 to-[#14141A]',
    glow: 'rgba(52, 211, 153, 0.22)',
  },
  {
    name: 'cobalt-night',
    primary: '#60A5FA',
    secondary: '#4F46E5',
    gradient: 'from-blue-500/35 via-indigo-600/20 to-[#14141A]',
    glow: 'rgba(96, 165, 250, 0.22)',
  },
  {
    name: 'violet-haze',
    primary: '#C084FC',
    secondary: '#7C3AED',
    gradient: 'from-purple-500/35 via-violet-600/20 to-[#14141A]',
    glow: 'rgba(192, 132, 252, 0.24)',
  },
  {
    name: 'copper-sunset',
    primary: '#FDBA74',
    secondary: '#D97706',
    gradient: 'from-orange-400/35 via-amber-700/20 to-[#14141A]',
    glow: 'rgba(253, 186, 116, 0.22)',
  },
];

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function getVinylPalette(seed?: string | null): VinylPalette {
  if (!seed) return VINYL_PALETTES[0];
  const idx = hashString(seed.toLowerCase()) % VINYL_PALETTES.length;
  return VINYL_PALETTES[idx];
}

export function proxyThumbnailUrl(rawUrl?: string | null, quality: 'hq' | 'mq' = 'hq'): string | null {
  if (!rawUrl) return null;
  const ytMatch = rawUrl.match(/https?:\/\/(?:i\d?\.ytimg\.com|img\.youtube\.com)\/vi\/([a-zA-Z0-9_-]{6,})\/[^?#]+/i);
  if (ytMatch && ytMatch[1]) {
    return resolveApiUrl(`/api/thumb?videoId=${encodeURIComponent(ytMatch[1])}&q=${quality}`);
  }
  return rawUrl;
}

export function getVideoThumbnailUrl(videoId?: string | null, quality: 'hq' | 'mq' = 'hq'): string | null {
  if (!videoId) return null;
  return resolveApiUrl(`/api/thumb?videoId=${encodeURIComponent(videoId)}&q=${quality}`);
}

export function getTrackArtworkUrl(track?: TrackCell | null, quality: 'hq' | 'mq' = 'hq'): string | null {
  if (!track) return null;
  if (track.pinnedThumbnail) {
    return proxyThumbnailUrl(track.pinnedThumbnail, quality);
  }
  if (track.pinnedVideoId) {
    return getVideoThumbnailUrl(track.pinnedVideoId, quality);
  }
  return null;
}

export function getTrackInitials(title?: string, artist?: string): string {
  const source = (artist || title || 'LM').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function getPlaylistCovers(
  playlist: Playlist,
  trackMap: Map<string, TrackCell>,
  limit: number = 4
): string[] {
  const covers: string[] = [];
  const seen = new Set<string>();
  const ids = Array.isArray(playlist.trackIds) ? playlist.trackIds : [];

  for (let i = 0; i < ids.length && covers.length < limit; i++) {
    const t = trackMap.get(ids[i]);
    const url = getTrackArtworkUrl(t);
    if (url && !seen.has(url)) {
      seen.add(url);
      covers.push(url);
    }
  }
  return covers;
}
