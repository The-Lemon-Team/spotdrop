import { Preferences } from '@capacitor/preferences';
import { apiFetch, isCapacitorEnvironment } from './authManager';
import { db, mergeRemoteTrackMemory, subscribeMemoryMutations } from '../db/banditaDb';
import type {
  GenreCalendarKey,
  RadarPreferences,
  SpotDropAccount,
  TrackMemoryEntry,
} from '../types';

const ACCOUNT_TOKEN_KEY = 'spotdrop_account_token_v1';
const ACCOUNT_RADAR_PREFS_KEY = 'spotdrop_radar_prefs_v1';

export interface AccountHint {
  username: string;
  displayName: string;
  avatarEmoji: string;
}

export interface AccountSnapshot {
  account: SpotDropAccount | null;
  token: string | null;
  isHydrating: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  lastSyncError: string | null;
  radarPrefs: RadarPreferences;
}

function emptyRadarPrefs(): RadarPreferences {
  return {
    favoriteArtists: { trance: [], techno: [], deep_house: [] },
    mutedArtists: { trance: [], techno: [], deep_house: [] },
    customArtists: { trance: [], techno: [], deep_house: [] },
  };
}

function loadLocalRadarPrefs(): RadarPreferences {
  if (typeof window === 'undefined') return emptyRadarPrefs();
  try {
    const raw = window.localStorage.getItem(ACCOUNT_RADAR_PREFS_KEY);
    if (!raw) return emptyRadarPrefs();
    const parsed = JSON.parse(raw);
    const base = emptyRadarPrefs();
    for (const bucket of ['favoriteArtists', 'mutedArtists', 'customArtists'] as const) {
      if (parsed?.[bucket]) {
        for (const g of ['trance', 'techno', 'deep_house'] as const) {
          if (Array.isArray(parsed[bucket][g])) {
            base[bucket][g] = parsed[bucket][g];
          }
        }
      }
    }
    return base;
  } catch {
    return emptyRadarPrefs();
  }
}

function saveLocalRadarPrefs(prefs: RadarPreferences) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACCOUNT_RADAR_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

let state: AccountSnapshot = {
  account: null,
  token: typeof window !== 'undefined' ? window.localStorage.getItem(ACCOUNT_TOKEN_KEY) : null,
  isHydrating: false,
  isSyncing: false,
  lastSyncedAt: null,
  lastSyncError: null,
  radarPrefs: loadLocalRadarPrefs(),
};

const listeners = new Set<() => void>();
let syncDebounceTimer: number | null = null;

function emit() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
}

export function getAccountSnapshot(): AccountSnapshot {
  return state;
}

export function subscribeAccount(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function persistToken(token: string | null) {
  if (typeof window !== 'undefined') {
    if (token) window.localStorage.setItem(ACCOUNT_TOKEN_KEY, token);
    else window.localStorage.removeItem(ACCOUNT_TOKEN_KEY);
  }
  if (isCapacitorEnvironment()) {
    try {
      if (token) {
        await Preferences.set({ key: ACCOUNT_TOKEN_KEY, value: token });
      } else {
        await Preferences.remove({ key: ACCOUNT_TOKEN_KEY });
      }
    } catch {
      // ignore
    }
  }
}

async function accountFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers || {});
  if (state.token) {
    headers.set('Authorization', `Bearer ${state.token}`);
  }
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return apiFetch(path, { ...init, headers });
}

export async function hydrateAccountSession(profileId: string): Promise<SpotDropAccount | null> {
  let token = state.token;
  if (!token && isCapacitorEnvironment()) {
    try {
      const res = await Preferences.get({ key: ACCOUNT_TOKEN_KEY });
      if (res.value) token = res.value;
    } catch {
      // ignore
    }
  }

  if (!token) {
    state = { ...state, account: null, token: null, isHydrating: false };
    emit();
    return null;
  }

  state = { ...state, token, isHydrating: true };
  emit();

  try {
    const res = await accountFetch('/api/accounts/me');
    if (res.ok) {
      const data = await res.json();
      if (data?.authenticated && data?.account) {
        state = { ...state, account: data.account, isHydrating: false };
        emit();
        await syncAccountMemoryNow(profileId);
        return data.account;
      }
    }
    // Invalid or expired session
    if (res.status === 401) {
      await persistToken(null);
      state = { ...state, account: null, token: null, isHydrating: false };
      emit();
      return null;
    }
  } catch {
    // Offline: keep cached token for later sync
  }

  state = { ...state, isHydrating: false };
  emit();
  return state.account;
}

export async function fetchAccountHints(): Promise<AccountHint[]> {
  try {
    const res = await apiFetch('/api/accounts/hints');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.accounts) ? data.accounts : [];
  } catch {
    return [];
  }
}

export async function registerLocalAccount(params: {
  username: string;
  password: string;
  displayName?: string;
  avatarEmoji?: string;
  linkedProfileId: string;
}): Promise<{ ok: boolean; error?: string; account?: SpotDropAccount }> {
  try {
    const res = await apiFetch('/api/accounts/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token || !data?.account) {
      return { ok: false, error: data?.error || 'Не удалось создать аккаунт' };
    }
    await persistToken(data.token);
    state = {
      ...state,
      account: data.account,
      token: data.token,
      lastSyncError: null,
    };
    emit();
    await syncAccountMemoryNow(params.linkedProfileId);
    return { ok: true, account: data.account };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Сервер недоступен' };
  }
}

export async function loginLocalAccount(params: {
  username: string;
  password: string;
  profileId: string;
}): Promise<{ ok: boolean; error?: string; account?: SpotDropAccount }> {
  try {
    const res = await apiFetch('/api/accounts/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: params.username, password: params.password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token || !data?.account) {
      return { ok: false, error: data?.error || 'Неверный логин или пароль' };
    }
    await persistToken(data.token);
    state = {
      ...state,
      account: data.account,
      token: data.token,
      lastSyncError: null,
    };
    emit();
    await syncAccountMemoryNow(params.profileId);
    return { ok: true, account: data.account };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Сервер недоступен' };
  }
}

export async function logoutLocalAccount(): Promise<void> {
  try {
    if (state.token) {
      await accountFetch('/api/accounts/logout', { method: 'POST' });
    }
  } catch {
    // ignore network errors on logout
  }
  await persistToken(null);
  state = {
    ...state,
    account: null,
    token: null,
    lastSyncedAt: null,
    lastSyncError: null,
  };
  emit();
}

export async function syncAccountMemoryNow(profileId: string): Promise<boolean> {
  if (!state.token || !state.account) return false;
  if (state.isSyncing) return false;

  state = { ...state, isSyncing: true, lastSyncError: null };
  emit();

  try {
    const localEntries = await db.trackMemory.where('profileId').equals(profileId).toArray();
    const res = await accountFetch('/api/accounts/memory/sync', {
      method: 'POST',
      body: JSON.stringify({
        tracks: localEntries,
        radarPrefs: state.radarPrefs,
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      state = {
        ...state,
        isSyncing: false,
        lastSyncError: errData?.error || `HTTP ${res.status}`,
      };
      emit();
      return false;
    }

    const merged = await res.json();
    const remoteTracks: TrackMemoryEntry[] = merged?.tracks
      ? Object.values(merged.tracks)
      : [];
    if (remoteTracks.length > 0) {
      await mergeRemoteTrackMemory(profileId, remoteTracks);
    }

    if (merged?.radarPrefs) {
      const nextPrefs: RadarPreferences = {
        favoriteArtists: {
          trance: merged.radarPrefs.favoriteArtists?.trance || [],
          techno: merged.radarPrefs.favoriteArtists?.techno || [],
          deep_house: merged.radarPrefs.favoriteArtists?.deep_house || [],
        },
        mutedArtists: {
          trance: merged.radarPrefs.mutedArtists?.trance || [],
          techno: merged.radarPrefs.mutedArtists?.techno || [],
          deep_house: merged.radarPrefs.mutedArtists?.deep_house || [],
        },
        customArtists: {
          trance: merged.radarPrefs.customArtists?.trance || [],
          techno: merged.radarPrefs.customArtists?.techno || [],
          deep_house: merged.radarPrefs.customArtists?.deep_house || [],
        },
      };
      saveLocalRadarPrefs(nextPrefs);
      state = { ...state, radarPrefs: nextPrefs };
    }

    state = {
      ...state,
      isSyncing: false,
      lastSyncedAt: Date.now(),
      lastSyncError: null,
    };
    emit();
    return true;
  } catch (err: any) {
    state = {
      ...state,
      isSyncing: false,
      lastSyncError: err?.message || 'Ошибка сети при синхронизации',
    };
    emit();
    return false;
  }
}

export function scheduleAccountMemorySync(profileId: string, delayMs = 2000) {
  if (!state.token || !state.account) return;
  if (syncDebounceTimer) {
    window.clearTimeout(syncDebounceTimer);
  }
  syncDebounceTimer = window.setTimeout(() => {
    syncDebounceTimer = null;
    syncAccountMemoryNow(profileId).catch(() => {});
  }, delayMs);
}

// Automatically debounce-sync whenever local trackMemory mutates while logged in
subscribeMemoryMutations((profileId) => {
  scheduleAccountMemorySync(profileId, 2500);
});

export function updateRadarPreferences(
  profileId: string,
  updater: (prev: RadarPreferences) => RadarPreferences
): RadarPreferences {
  const next = updater(state.radarPrefs);
  saveLocalRadarPrefs(next);
  state = { ...state, radarPrefs: next };
  emit();
  scheduleAccountMemorySync(profileId, 800);
  return next;
}

export function toggleFavoriteRadarArtist(
  profileId: string,
  genre: GenreCalendarKey,
  artistName: string
): boolean {
  const clean = artistName.trim();
  let nowFav = false;
  updateRadarPreferences(profileId, (prev) => {
    const list = prev.favoriteArtists[genre] || [];
    const exists = list.some((a) => a.toLowerCase() === clean.toLowerCase());
    nowFav = !exists;
    const nextFavs = exists
      ? list.filter((a) => a.toLowerCase() !== clean.toLowerCase())
      : [...list, clean];
    // Unmute if favorited
    const nextMuted = nowFav
      ? (prev.mutedArtists[genre] || []).filter((a) => a.toLowerCase() !== clean.toLowerCase())
      : prev.mutedArtists[genre] || [];

    return {
      ...prev,
      favoriteArtists: { ...prev.favoriteArtists, [genre]: nextFavs },
      mutedArtists: { ...prev.mutedArtists, [genre]: nextMuted },
    };
  });
  return nowFav;
}

export function toggleMutedRadarArtist(
  profileId: string,
  genre: GenreCalendarKey,
  artistName: string
): boolean {
  const clean = artistName.trim();
  let nowMuted = false;
  updateRadarPreferences(profileId, (prev) => {
    const list = prev.mutedArtists[genre] || [];
    const exists = list.some((a) => a.toLowerCase() === clean.toLowerCase());
    nowMuted = !exists;
    const nextMuted = exists
      ? list.filter((a) => a.toLowerCase() !== clean.toLowerCase())
      : [...list, clean];
    const nextFavs = nowMuted
      ? (prev.favoriteArtists[genre] || []).filter((a) => a.toLowerCase() !== clean.toLowerCase())
      : prev.favoriteArtists[genre] || [];

    return {
      ...prev,
      favoriteArtists: { ...prev.favoriteArtists, [genre]: nextFavs },
      mutedArtists: { ...prev.mutedArtists, [genre]: nextMuted },
    };
  });
  return nowMuted;
}
