import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

/**
 * SpotDrop Network & API Client
 * Priority: Tailscale VPN on Capacitor Android, with Funnel HTTPS, Home LAN, and Custom URL presets.
 * Also preserves relative API for Web and local embedded server for Tauri Desktop.
 */

export interface NetworkInfo {
  tailscaleIp: string | null;
  lanIp: string | null;
  port: number;
  hostname: string;
  funnelHost?: string;
  funnelUrl?: string;
}

export type ServerPresetId = 'tailscale' | 'funnel' | 'lan' | 'custom' | 'relative';

export interface ServerPreset {
  id: ServerPresetId;
  label: string;
  shortLabel: string;
  description: string;
  url: string;
}

export type ConnectionState = 'online' | 'offline' | 'checking';

export interface ServerProbeResult {
  id: ServerPresetId;
  url: string;
  ok: boolean;
  latencyMs: number | null;
  info?: NetworkInfo | null;
  error?: string;
}

export const DEFAULT_TAILSCALE_SERVER = 'http://100.82.53.11:3005';
export const DEFAULT_FUNNEL_SERVER = 'https://alovingpc.tail0f092f.ts.net';
export const DEFAULT_LAN_SERVER = 'http://192.168.1.102:3005';
export const DEFAULT_DESKTOP_SERVER = 'http://127.0.0.1:3003';

const STORAGE_MODE_KEY = 'spotdrop_server_mode_v1';
const STORAGE_CUSTOM_URL_KEY = 'spotdrop_custom_server_url_v1';

export function isCapacitorEnvironment(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `http://${normalized}`;
  }
  return normalized.replace(/\/+$/, '');
}

export function getServerPresets(): ServerPreset[] {
  const customUrl = getCustomServerUrl();
  return [
    {
      id: 'tailscale',
      label: 'Tailscale VPN (Приоритет)',
      shortLabel: 'Tailscale',
      description: 'Прямое шифрованное соединение по Tailnet IP',
      url: DEFAULT_TAILSCALE_SERVER,
    },
    {
      id: 'funnel',
      label: 'Tailscale Funnel (HTTPS)',
      shortLabel: 'Funnel',
      description: 'Резервный доступ через HTTPS-туннель из любой сети',
      url: DEFAULT_FUNNEL_SERVER,
    },
    {
      id: 'lan',
      label: 'Домашний Wi-Fi (LAN)',
      shortLabel: 'Wi-Fi LAN',
      description: 'Локальная сеть дома без VPN',
      url: DEFAULT_LAN_SERVER,
    },
    {
      id: 'custom',
      label: 'Свой сервер (Custom)',
      shortLabel: 'Custom',
      description: 'Произвольный Tailscale / LAN / доменный адрес',
      url: customUrl || DEFAULT_TAILSCALE_SERVER,
    },
  ];
}

// Runtime state
let activeMode: ServerPresetId = isCapacitorEnvironment() ? 'tailscale' : 'relative';
let activeFallbackUrl: string | null = null;
let activeFallbackMode: ServerPresetId | null = null;
let customServerUrl: string = DEFAULT_TAILSCALE_SERVER;
let connectionState: ConnectionState = 'checking';
let lastLatencyMs: number | null = null;
let lastNetworkInfo: NetworkInfo | null = null;

type ConfigListener = () => void;
const listeners = new Set<ConfigListener>();

function emitChange() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore
    }
  }
}

export function subscribeServerConfig(listener: ConfigListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Load initial settings synchronously from localStorage
function loadInitialSync() {
  if (typeof window === 'undefined') return;
  try {
    const savedMode = window.localStorage.getItem(STORAGE_MODE_KEY) as ServerPresetId | null;
    const savedCustom = window.localStorage.getItem(STORAGE_CUSTOM_URL_KEY);
    if (savedCustom) {
      customServerUrl = normalizeBaseUrl(savedCustom) || DEFAULT_TAILSCALE_SERVER;
    }
    if (savedMode && ['tailscale', 'funnel', 'lan', 'custom', 'relative'].includes(savedMode)) {
      if (isCapacitorEnvironment() && savedMode === 'relative') {
        activeMode = 'tailscale';
      } else {
        activeMode = savedMode;
      }
    } else if (isCapacitorEnvironment()) {
      activeMode = 'tailscale';
    }
  } catch {
    // ignore storage failures
  }
}

loadInitialSync();

export async function hydrateServerConfigFromNative(): Promise<void> {
  if (!isCapacitorEnvironment()) return;
  try {
    const [modeRes, customRes] = await Promise.all([
      Preferences.get({ key: STORAGE_MODE_KEY }),
      Preferences.get({ key: STORAGE_CUSTOM_URL_KEY }),
    ]);
    let changed = false;
    if (customRes.value) {
      const normalized = normalizeBaseUrl(customRes.value);
      if (normalized && normalized !== customServerUrl) {
        customServerUrl = normalized;
        changed = true;
      }
    }
    if (
      modeRes.value &&
      ['tailscale', 'funnel', 'lan', 'custom'].includes(modeRes.value) &&
      modeRes.value !== activeMode
    ) {
      activeMode = modeRes.value as ServerPresetId;
      changed = true;
    }
    if (changed) emitChange();
  } catch {
    // ignore
  }
}

export function getServerMode(): ServerPresetId {
  return activeMode;
}

export function getEffectiveServerMode(): ServerPresetId {
  return activeFallbackMode || activeMode;
}

export function getCustomServerUrl(): string {
  return customServerUrl;
}

export function getConnectionSnapshot() {
  return {
    mode: activeMode,
    effectiveMode: getEffectiveServerMode(),
    baseUrl: getApiBaseUrl(),
    isFallback: Boolean(activeFallbackUrl),
    state: connectionState,
    latencyMs: lastLatencyMs,
    networkInfo: lastNetworkInfo,
    isNative: isCapacitorEnvironment(),
  };
}

export function setServerMode(mode: ServerPresetId, customUrl?: string): void {
  activeMode = isCapacitorEnvironment() && mode === 'relative' ? 'tailscale' : mode;
  activeFallbackUrl = null;
  activeFallbackMode = null;

  if (customUrl !== undefined) {
    const normalized = normalizeBaseUrl(customUrl);
    if (normalized) {
      customServerUrl = normalized;
    }
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, activeMode);
      window.localStorage.setItem(STORAGE_CUSTOM_URL_KEY, customServerUrl);
    } catch {
      // ignore
    }
  }

  if (isCapacitorEnvironment()) {
    Preferences.set({ key: STORAGE_MODE_KEY, value: activeMode }).catch(() => {});
    Preferences.set({ key: STORAGE_CUSTOM_URL_KEY, value: customServerUrl }).catch(() => {});
  }

  emitChange();
}

export function getPresetUrl(mode: ServerPresetId): string {
  switch (mode) {
    case 'tailscale':
      return DEFAULT_TAILSCALE_SERVER;
    case 'funnel':
      return DEFAULT_FUNNEL_SERVER;
    case 'lan':
      return DEFAULT_LAN_SERVER;
    case 'custom':
      return customServerUrl || DEFAULT_TAILSCALE_SERVER;
    case 'relative':
    default:
      return '';
  }
}

export function getApiBaseUrl(): string {
  if (activeFallbackUrl) {
    return activeFallbackUrl;
  }
  if (isCapacitorEnvironment()) {
    return getPresetUrl(activeMode === 'relative' ? 'tailscale' : activeMode);
  }
  if (isTauriEnvironment()) {
    if (activeMode !== 'relative') {
      return getPresetUrl(activeMode);
    }
    return DEFAULT_DESKTOP_SERVER;
  }
  if (activeMode !== 'relative') {
    return getPresetUrl(activeMode);
  }
  return '';
}

export function resolveApiUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

/**
 * Standard API fetch wrapper
 */
export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const url = resolveApiUrl(input);
  return await fetch(url, init);
}

/**
 * Constructs direct audio stream URL for HTML5 Audio element and native downloader
 */
export function getAudioStreamUrl(videoId: string, profileId?: string): string {
  let base = `${getApiBaseUrl()}/api/stream?videoId=${encodeURIComponent(videoId)}`;
  if (profileId) {
    base += `&profileId=${encodeURIComponent(profileId)}`;
  }
  return base;
}

/**
 * Probes a specific server base URL for health and latency
 */
export async function probeServerEndpoint(
  id: ServerPresetId,
  baseUrl: string,
  timeoutMs = 3500
): Promise<ServerProbeResult> {
  const target = `${normalizeBaseUrl(baseUrl)}/api/network-info`;
  const started = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(target, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - started);
    if (!res.ok) {
      return { id, url: baseUrl, ok: false, latencyMs, error: `HTTP ${res.status}` };
    }
    const info = (await res.json()) as NetworkInfo;
    return { id, url: baseUrl, ok: true, latencyMs, info };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Нет ответа';
    return { id, url: baseUrl, ok: false, latencyMs: null, error: message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks active server (Tailscale first on Capacitor) and falls back cleanly if unreachable
 */
export async function checkAndEnsureConnection(allowFallback = true): Promise<{
  connected: boolean;
  mode: ServerPresetId;
  baseUrl: string;
  latencyMs: number | null;
}> {
  connectionState = 'checking';
  emitChange();

  const primaryMode = isCapacitorEnvironment() && activeMode === 'relative' ? 'tailscale' : activeMode;
  const primaryUrl = getPresetUrl(primaryMode);

  // Relative web mode
  if (!primaryUrl && !isCapacitorEnvironment()) {
    try {
      const started = performance.now();
      const res = await fetch('/api/network-info', { cache: 'no-store' });
      const latencyMs = Math.round(performance.now() - started);
      if (res.ok) {
        lastNetworkInfo = await res.json();
        lastLatencyMs = latencyMs;
        connectionState = 'online';
        activeFallbackUrl = null;
        activeFallbackMode = null;
        emitChange();
        return { connected: true, mode: 'relative', baseUrl: '', latencyMs };
      }
    } catch {
      // offline
    }
    connectionState = 'offline';
    lastLatencyMs = null;
    emitChange();
    return { connected: false, mode: 'relative', baseUrl: '', latencyMs: null };
  }

  // Probe primary (Tailscale first!)
  const primaryRes = await probeServerEndpoint(primaryMode, primaryUrl, 3500);
  if (primaryRes.ok) {
    activeFallbackUrl = null;
    activeFallbackMode = null;
    connectionState = 'online';
    lastLatencyMs = primaryRes.latencyMs;
    lastNetworkInfo = primaryRes.info || null;
    emitChange();
    return {
      connected: true,
      mode: primaryMode,
      baseUrl: primaryUrl,
      latencyMs: primaryRes.latencyMs,
    };
  }

  // Optional smart fallback when on Capacitor and Tailscale VPN is momentarily down
  if (allowFallback && isCapacitorEnvironment() && primaryMode !== 'custom') {
    const fallbackOrder: ServerPresetId[] =
      primaryMode === 'tailscale'
        ? ['funnel', 'lan']
        : primaryMode === 'funnel'
        ? ['tailscale', 'lan']
        : ['tailscale', 'funnel'];

    for (const candidateMode of fallbackOrder) {
      const candidateUrl = getPresetUrl(candidateMode);
      const probe = await probeServerEndpoint(candidateMode, candidateUrl, 3500);
      if (probe.ok) {
        activeFallbackUrl = candidateUrl;
        activeFallbackMode = candidateMode;
        connectionState = 'online';
        lastLatencyMs = probe.latencyMs;
        lastNetworkInfo = probe.info || null;
        emitChange();
        return {
          connected: true,
          mode: candidateMode,
          baseUrl: candidateUrl,
          latencyMs: probe.latencyMs,
        };
      }
    }
  }

  connectionState = 'offline';
  lastLatencyMs = null;
  emitChange();
  return {
    connected: false,
    mode: primaryMode,
    baseUrl: primaryUrl,
    latencyMs: null,
  };
}

/**
 * Fetches server Tailscale and network connection info
 */
export async function getNetworkInfo(): Promise<NetworkInfo | null> {
  try {
    const res = await apiFetch('/api/network-info');
    if (!res.ok) return null;
    const info = await res.json();
    lastNetworkInfo = info;
    return info;
  } catch {
    return null;
  }
}
