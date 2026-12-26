import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  PORT,
  HOST,
  getTailscaleIp,
  getLanIp,
} from './authConfig.mjs';
import {
  searchYouTube,
  proxyAudioStream,
  resolveStreamUrl,
  DEFAULT_HTTP_PROXY,
  DEFAULT_SOCKS_PROXY,
} from './youtubeProxy.mjs';
import { proxyYouTubeThumbnail } from './artworkProxy.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const DEFAULTS_DIR = path.resolve(__dirname, '../../defaults');
const DATA_DIR = path.resolve(__dirname, '../../data');
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');

// Ensure profiles directory exists
if (!fs.existsSync(PROFILES_DIR)) {
  fs.mkdirSync(PROFILES_DIR, { recursive: true });
}

export const FUNNEL_HOST = process.env.TAILSCALE_FUNNEL_HOST || 'alovingpc.tail0f092f.ts.net';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.webm': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function sendJson(res, statusCode, data, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

import {
  getLocalAudioFile,
  serveLocalAudioStream,
  getOfflineCacheStatus,
} from './offlineAudio.mjs';
import { fetchLiveCharts } from './chartsService.mjs';
import { fetchArtistProfile, fetchAlbumTracks } from './artistService.mjs';
import {
  getAccountByToken,
  sanitizeAccount,
  registerAccount,
  loginAccount,
  revokeSession,
  listPublicAccountHints,
  getAccountMemory,
  syncAccountMemory,
} from './accountService.mjs';
import {
  getCalendarTreeSummary,
  readCalendarMonth,
  getRadarConfig,
  updateRadarConfig,
  refreshGenreCalendar,
  getCalendarRefreshStatus,
  startCalendarScheduler,
  CALENDAR_START_MONTH,
} from './genreCalendarService.mjs';

function readJsonBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const hostHeader = req.headers.host || 'localhost';
  const url = new URL(req.url || '/', `http://${hostHeader}`);

  // CORS headers for all API calls
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range, Authorization, X-Access-Token');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    return res.end();
  }

  // 1. Auth Endpoint: /api/auth/verify (Always returns valid since token auth is removed)
  if (url.pathname === '/api/auth/verify') {
    return sendJson(res, 200, {
      valid: true,
      authRequired: false,
      tailscaleIp: getTailscaleIp(),
      port: PORT,
    });
  }

  // 2. Network & Tailscale Info Endpoint
  if (url.pathname === '/api/network-info') {
    return sendJson(res, 200, {
      tailscaleIp: getTailscaleIp(),
      lanIp: getLanIp(),
      port: PORT,
      host: HOST,
      hostname: os.hostname(),
      funnelHost: FUNNEL_HOST,
      funnelUrl: `https://${FUNNEL_HOST}`,
      authRequired: false,
    });
  }

  // 3. YouTube Search API (Open)
  if (url.pathname === '/api/search') {
    const query = url.searchParams.get('q');
    const proxy = url.searchParams.get('proxy') || DEFAULT_HTTP_PROXY;

    if (!query) {
      return sendJson(res, 400, { error: 'Missing query parameter q' });
    }

    try {
      const candidates = await searchYouTube(query, proxy);
      return sendJson(res, 200, { candidates });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Search failed' });
    }
  }

  // 4. Audio Stream API
  if (url.pathname === '/api/stream') {
    const videoId = url.searchParams.get('videoId');
    const proxy = url.searchParams.get('proxy') || DEFAULT_HTTP_PROXY;

    if (!videoId) {
      return sendJson(res, 400, { error: 'Missing videoId parameter' });
    }

    // Check offline audio cache on host first (zero latency)
    const localFile = getLocalAudioFile(videoId);
    if (localFile) {
      return serveLocalAudioStream(req, res, localFile);
    }

    // Direct streaming from YouTube (Fallback & Guest profiles)
    await proxyAudioStream(req, res, videoId, proxy);
    return;
  }

  // 4.1. Pre-warm YouTube Stream URL in Server Cache (zero-lag track switching!)
  if (url.pathname === '/api/prewarm') {
    const videoId = url.searchParams.get('videoId');
    const proxy = url.searchParams.get('proxy') || DEFAULT_HTTP_PROXY;

    if (!videoId) {
      return sendJson(res, 400, { error: 'Missing videoId parameter' });
    }

    const localFile = getLocalAudioFile(videoId);
    if (localFile) {
      return sendJson(res, 200, { ready: true, source: 'local' });
    }

    try {
      await resolveStreamUrl(videoId, proxy);
      return sendJson(res, 200, { ready: true, source: 'stream' });
    } catch (err) {
      return sendJson(res, 200, { ready: false, error: err.message });
    }
  }

  // 4.2. Proxied YouTube Thumbnail API (/api/thumb?videoId=...&q=hq|mq)
  if (url.pathname === '/api/thumb' && req.method === 'GET') {
    const videoId = url.searchParams.get('videoId');
    const quality = url.searchParams.get('q') || 'hq';
    const proxy = url.searchParams.get('proxy') || DEFAULT_HTTP_PROXY;
    await proxyYouTubeThumbnail(req, res, videoId, quality, proxy);
    return;
  }

  // 5. Offline Status API
  if (url.pathname === '/api/offline-status') {
    return sendJson(res, 200, getOfflineCacheStatus());
  }

  // 5.5. Live Music Charts API (/api/charts?region=us|ru|gb|electronic)
  if (url.pathname === '/api/charts' && req.method === 'GET') {
    const region = url.searchParams.get('region') || 'us';
    try {
      const data = await fetchLiveCharts(region);
      return sendJson(res, 200, data);
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Charts unavailable' });
    }
  }

  // 5.6. Artist Profile API (/api/artist?name=...)
  if (url.pathname === '/api/artist' && req.method === 'GET') {
    const name = url.searchParams.get('name');
    if (!name || !name.trim()) {
      return sendJson(res, 400, { error: 'Missing query parameter name' });
    }
    try {
      const data = await fetchArtistProfile(name);
      return sendJson(res, 200, data);
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Artist profile unavailable' });
    }
  }

  // 5.7. Artist Album Tracklist API (/api/artist/album?id=...&provider=deezer|itunes)
  if (url.pathname === '/api/artist/album' && req.method === 'GET') {
    const albumId = url.searchParams.get('id');
    const provider = url.searchParams.get('provider') || 'deezer';
    if (!albumId) {
      return sendJson(res, 400, { error: 'Missing query parameter id' });
    }
    try {
      const data = await fetchAlbumTracks(albumId, provider);
      return sendJson(res, 200, data);
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Album tracks unavailable' });
    }
  }

  // 5.8. Local Accounts & Personal Memory Sync API
  if (url.pathname === '/api/accounts/hints' && req.method === 'GET') {
    return sendJson(res, 200, { accounts: listPublicAccountHints() });
  }

  if (url.pathname === '/api/accounts/me' && req.method === 'GET') {
    const authHeader = req.headers.authorization || '';
    const acc = getAccountByToken(authHeader);
    if (!acc) {
      return sendJson(res, 401, { authenticated: false, account: null });
    }
    return sendJson(res, 200, { authenticated: true, account: sanitizeAccount(acc) });
  }

  if (url.pathname === '/api/accounts/register' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 1024 * 1024);
      const result = registerAccount(body);
      if (result.error) {
        return sendJson(res, 400, { error: result.error });
      }
      return sendJson(res, 201, result);
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Registration failed' });
    }
  }

  if (url.pathname === '/api/accounts/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 1024 * 1024);
      const result = loginAccount(body);
      if (result.error) {
        return sendJson(res, 401, { error: result.error });
      }
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Login failed' });
    }
  }

  if (url.pathname === '/api/accounts/logout' && req.method === 'POST') {
    const authHeader = req.headers.authorization || '';
    revokeSession(authHeader);
    return sendJson(res, 200, { success: true });
  }

  if (url.pathname === '/api/accounts/memory' && req.method === 'GET') {
    const authHeader = req.headers.authorization || '';
    const acc = getAccountByToken(authHeader);
    if (!acc) {
      return sendJson(res, 401, { error: 'Требуется вход в аккаунт' });
    }
    return sendJson(res, 200, getAccountMemory(acc.id));
  }

  if (url.pathname === '/api/accounts/memory/sync' && req.method === 'POST') {
    const authHeader = req.headers.authorization || '';
    const acc = getAccountByToken(authHeader);
    if (!acc) {
      return sendJson(res, 401, { error: 'Требуется вход в аккаунт' });
    }
    try {
      const body = await readJsonBody(req, 15 * 1024 * 1024);
      const merged = syncAccountMemory(acc.id, body);
      return sendJson(res, 200, merged);
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Sync failed' });
    }
  }

  // 5.9. Genre Release Calendar & Time-Tree API (Trance, Techno, Deep House)
  if (url.pathname === '/api/calendar/tree' && req.method === 'GET') {
    try {
      return sendJson(res, 200, getCalendarTreeSummary());
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Calendar tree unavailable' });
    }
  }

  if (url.pathname === '/api/calendar/month' && req.method === 'GET') {
    const year = url.searchParams.get('year') || String(new Date().getFullYear());
    const month = url.searchParams.get('month') || String(new Date().getMonth() + 1).padStart(2, '0');
    try {
      return sendJson(res, 200, readCalendarMonth(year, month));
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Calendar month unavailable' });
    }
  }

  if (url.pathname === '/api/calendar/radar' && req.method === 'GET') {
    return sendJson(res, 200, getRadarConfig());
  }

  if (url.pathname === '/api/calendar/radar' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 2 * 1024 * 1024);
      const updated = updateRadarConfig(body);
      return sendJson(res, 200, updated);
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Invalid radar payload' });
    }
  }

  if (url.pathname === '/api/calendar/status' && req.method === 'GET') {
    return sendJson(res, 200, getCalendarRefreshStatus());
  }

  if (url.pathname === '/api/calendar/refresh' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 1024 * 1024);
      const fromMonth = body.fromMonth || CALENDAR_START_MONTH;
      const extraArtistsByGenre = body.extraArtistsByGenre || null;

      // Start asynchronously if requested or if already running
      if (body.async !== false) {
        refreshGenreCalendar({ fromMonth, extraArtistsByGenre }).catch((err) => {
          console.warn('[Calendar] Async refresh error:', err?.message || err);
        });
        return sendJson(res, 202, {
          started: true,
          status: getCalendarRefreshStatus(),
        });
      }

      const result = await refreshGenreCalendar({ fromMonth, extraArtistsByGenre });
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Calendar refresh failed' });
    }
  }

  // 6. Profiles API
  // 6.1. GET /api/profiles - List available demo & public profiles
  if (url.pathname === '/api/profiles' && req.method === 'GET') {
    const list = [
      {
        id: 'beta',
        name: 'SpotDrop Beta',
        avatarEmoji: '⚡',
        description: 'Тестовая Beta-версия плейлиста (1,600+ треков и аудио-кэш)',
        isMaster: true,
        cacheAudio: true,
        url: '/p/beta',
      },
    ];

    if (fs.existsSync(PROFILES_DIR)) {
      const dirs = fs.readdirSync(PROFILES_DIR);
      for (const d of dirs) {
        const metaPath = path.join(PROFILES_DIR, d, 'profile.json');
        if (fs.existsSync(metaPath)) {
          try {
            const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
            list.push({
              id: meta.id || d,
              name: meta.name || 'Spotify Library',
              avatarEmoji: meta.avatarEmoji || '🎵',
              description: meta.description || 'Импортированная библиотека Spotify',
              isMaster: false,
              cacheAudio: false,
              url: `/p/${meta.id || d}`,
            });
          } catch {
            // ignore malformed profiles
          }
        }
      }
    }

    return sendJson(res, 200, { profiles: list });
  }

  // 6.2. POST /api/profiles/upload - Create a new independent SpotDrop profile (supports multiple Playlist files)
  if (url.pathname === '/api/profiles/upload' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 50 * 1024 * 1024) {
        // 50MB limit
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Payload too large (max 50MB)' }));
        req.destroy();
      }
    });

    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const rawName = (parsed.name || '').trim();
        const rawEmoji = (parsed.avatarEmoji || '⚡').trim();
        const libraryJson = parsed.libraryJson || null;

        // Collect all playlists provided (single string, array of strings, or array of file objects)
        const rawPlaylistsList = [];
        if (Array.isArray(parsed.playlistFiles)) {
          for (const pf of parsed.playlistFiles) {
            if (pf && typeof pf.content === 'string' && pf.content.trim()) {
              rawPlaylistsList.push({ name: pf.name || '', content: pf.content });
            }
          }
        }
        if (Array.isArray(parsed.playlistsJsons)) {
          for (const item of parsed.playlistsJsons) {
            if (typeof item === 'string' && item.trim()) {
              rawPlaylistsList.push({ name: '', content: item });
            }
          }
        }
        if (Array.isArray(parsed.playlistsJson)) {
          for (const item of parsed.playlistsJson) {
            if (typeof item === 'string' && item.trim()) {
              rawPlaylistsList.push({ name: '', content: item });
            }
          }
        } else if (typeof parsed.playlistsJson === 'string' && parsed.playlistsJson.trim()) {
          rawPlaylistsList.push({ name: '', content: parsed.playlistsJson });
        }

        if (!libraryJson && rawPlaylistsList.length === 0) {
          return sendJson(res, 400, {
            error: 'Необходимо предоставить хотя бы один файл: YourLibrary.json или файлы Playlist.json',
          });
        }

        // Generate unique profile id: spot_xxxxxxxx
        const uniqueSuffix = crypto.randomBytes(4).toString('hex');
        const profileId = `spot_${uniqueSuffix}`;
        const profileDir = path.join(PROFILES_DIR, profileId);

        fs.mkdirSync(profileDir, { recursive: true });

        const profileMeta = {
          id: profileId,
          name: rawName || `Spotify Import #${uniqueSuffix}`,
          avatarEmoji: rawEmoji,
          createdAt: Date.now(),
          isMaster: false,
          cacheAudio: false,
          hasLibrary: Boolean(libraryJson),
          hasPlaylists: rawPlaylistsList.length > 0,
          playlistFileCount: rawPlaylistsList.length,
        };

        fs.writeFileSync(
          path.join(profileDir, 'profile.json'),
          JSON.stringify(profileMeta, null, 2),
          'utf-8'
        );

        if (libraryJson) {
          fs.writeFileSync(path.join(profileDir, 'YourLibrary.json'), libraryJson, 'utf-8');
        }

        // Save each playlist file (Playlist1.json, Playlist2.json, ...)
        if (rawPlaylistsList.length === 1) {
          fs.writeFileSync(path.join(profileDir, 'Playlist1.json'), rawPlaylistsList[0].content, 'utf-8');
        } else if (rawPlaylistsList.length > 1) {
          for (let i = 0; i < rawPlaylistsList.length; i++) {
            const item = rawPlaylistsList[i];
            const cleanCustomName = item.name && /^[a-z0-9_-]+\.json$/i.test(item.name) ? item.name : `Playlist${i + 1}.json`;
            fs.writeFileSync(path.join(profileDir, cleanCustomName), item.content, 'utf-8');
          }
        }

        return sendJson(res, 201, {
          success: true,
          profileId,
          url: `/p/${profileId}`,
          meta: profileMeta,
        });
      } catch (err) {
        return sendJson(res, 400, { error: 'Invalid JSON payload', details: err.message });
      }
    });
    return;
  }

  // 6.3. Profile Details & Data: /api/profiles/:id, /api/profiles/:id/library, /api/profiles/:id/playlists
  const profileMatch = url.pathname.match(/^\/api\/profiles\/([^/]+)(?:\/(library|playlists))?$/);
  if (profileMatch && req.method === 'GET') {
    const pId = decodeURIComponent(profileMatch[1]).toLowerCase();
    const subResource = profileMatch[2]; // 'library' | 'playlists' | undefined

    const isMaster = pId === 'beta' || pId === 'bandita' || pId === 'default' || pId === 'profile_default';

    if (isMaster) {
      if (!subResource) {
        return sendJson(res, 200, {
          id: 'beta',
          name: 'SpotDrop Beta',
          avatarEmoji: '⚡',
          description: 'Тестовая Beta-версия плейлиста (1,600+ треков и аудио-кэш)',
          isMaster: true,
          cacheAudio: true,
          hasLibrary: true,
          hasPlaylists: true,
        });
      }
      if (subResource === 'library') {
        const fPath = path.resolve(DEFAULTS_DIR, 'default/YourLibrary.json');
        if (fs.existsSync(fPath)) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return fs.createReadStream(fPath).pipe(res);
        }
        return sendJson(res, 404, { error: 'Master library not found' });
      }
      if (subResource === 'playlists') {
        const defaultDir = path.resolve(DEFAULTS_DIR, 'default');
        const files = fs.existsSync(defaultDir)
          ? fs.readdirSync(defaultDir).filter((f) => /^playlist\d*\.json$/i.test(f)).sort()
          : [];

        if (files.length > 1) {
          const mergedPlaylists = [];
          for (const file of files) {
            try {
              const content = JSON.parse(fs.readFileSync(path.join(defaultDir, file), 'utf-8'));
              if (Array.isArray(content.playlists)) {
                mergedPlaylists.push(...content.playlists);
              } else if (Array.isArray(content)) {
                mergedPlaylists.push(...content);
              }
            } catch (e) {
              console.warn(`[Profiles] Error reading master playlist file ${file}:`, e);
            }
          }
          return sendJson(res, 200, { playlists: mergedPlaylists });
        }

        const fPath = path.resolve(DEFAULTS_DIR, 'default/Playlist1.json');
        if (fs.existsSync(fPath)) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return fs.createReadStream(fPath).pipe(res);
        }
        return sendJson(res, 404, { error: 'Master playlists not found' });
      }
    } else {
      const pDir = path.join(PROFILES_DIR, pId);
      if (!fs.existsSync(pDir)) {
        return sendJson(res, 404, { error: `Профиль ${pId} не найден` });
      }

      if (!subResource) {
        const metaPath = path.join(pDir, 'profile.json');
        if (fs.existsSync(metaPath)) {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
          return sendJson(res, 200, meta);
        }
        return sendJson(res, 200, { id: pId, name: pId, isMaster: false, cacheAudio: false });
      }

      if (subResource === 'library') {
        const fPath = path.join(pDir, 'YourLibrary.json');
        if (fs.existsSync(fPath)) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return fs.createReadStream(fPath).pipe(res);
        }
        return sendJson(res, 404, { error: 'Library not uploaded for this profile' });
      }

      if (subResource === 'playlists') {
        const files = fs.readdirSync(pDir).filter((f) => /^playlist\d*\.json$/i.test(f)).sort();
        if (files.length === 0) {
          return sendJson(res, 404, { error: 'Playlists not uploaded for this profile' });
        }
        if (files.length === 1) {
          const fPath = path.join(pDir, files[0]);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return fs.createReadStream(fPath).pipe(res);
        }

        // Multiple playlist files: merge their "playlists" arrays
        const mergedPlaylists = [];
        for (const file of files) {
          try {
            const content = JSON.parse(fs.readFileSync(path.join(pDir, file), 'utf-8'));
            if (Array.isArray(content.playlists)) {
              mergedPlaylists.push(...content.playlists);
            } else if (Array.isArray(content)) {
              mergedPlaylists.push(...content);
            }
          } catch (e) {
            console.warn(`[Profiles] Error reading playlist file ${file}:`, e);
          }
        }
        return sendJson(res, 200, { playlists: mergedPlaylists });
      }
    }
  }

  // Save updated playlists to disk
  if (profileMatch && (req.method === 'POST' || req.method === 'PUT') && profileMatch[2] === 'playlists') {
    const pId = decodeURIComponent(profileMatch[1]).toLowerCase();
    const isMaster = pId === 'beta' || pId === 'bandita' || pId === 'default' || pId === 'profile_default';
    const targetFile = isMaster
      ? path.resolve(DEFAULTS_DIR, 'default/Playlist1.json')
      : path.join(PROFILES_DIR, pId, 'Playlist1.json');

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 50 * 1024 * 1024) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Payload too large' }));
        req.destroy();
      }
    });

    req.on('end', () => {
      try {
        fs.mkdirSync(path.dirname(targetFile), { recursive: true });
        fs.writeFileSync(targetFile, body, 'utf-8');
        return sendJson(res, 200, { success: true, message: 'Playlists saved successfully' });
      } catch (err) {
        return sendJson(res, 500, { error: 'Failed to save playlists', details: err.message });
      }
    });
    return;
  }

  // 7. Config API
  if (url.pathname === '/api/config') {
    return sendJson(res, 200, {
      httpProxy: DEFAULT_HTTP_PROXY,
      socksProxy: DEFAULT_SOCKS_PROXY,
      status: 'ready',
      tailscaleIp: getTailscaleIp(),
      port: PORT,
    });
  }

  // 8. Defaults folder static serving
  if (url.pathname.startsWith('/defaults/')) {
    const relPath = decodeURIComponent(url.pathname.replace(/^\/defaults\//, ''));
    const filePath = path.resolve(DEFAULTS_DIR, relPath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': mime,
        'Access-Control-Allow-Origin': '*',
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    } else {
      return sendJson(res, 404, { error: 'File not found in defaults' });
    }
  }

  // 9. Static File Serving (from web/dist) & SPA Fallback
  if (req.method === 'GET' || req.method === 'HEAD') {
    const safePath = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    const requestedFile = path.join(DIST_DIR, safePath);

    // If exact asset file exists in dist (e.g. /assets/index-xxx.js)
    if (fs.existsSync(requestedFile) && fs.statSync(requestedFile).isFile()) {
      const ext = path.extname(requestedFile).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const isAsset = safePath.startsWith(path.sep + 'assets') || safePath.startsWith('/assets');

      res.writeHead(200, {
        'Content-Type': mime,
        'Cache-Control': isAsset
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
      });

      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(requestedFile).pipe(res);
      return;
    }

    // SPA Fallback: Serve dist/index.html for any route (including / and /p/:profileId)
    const indexHtml = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexHtml)) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(indexHtml).pipe(res);
      return;
    }

    // If dist doesn't exist yet
    res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`
      <!doctype html>
      <html>
        <head><title>SpotDrop - Build Required</title><meta charset="utf-8"></head>
        <body style="background:#0D0E15;color:#F3F4F6;font-family:sans-serif;padding:40px;text-align:center;">
          <h1 style="color:#00E5FF;">🎵 SpotDrop</h1>
          <p>Production frontend не собран. Запустите сборку в консоли:</p>
          <pre style="background:#161822;padding:15px;border-radius:8px;display:inline-block;color:#00E5FF;">cd web && npm run build</pre>
        </body>
      </html>
    `);
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.on('error', (err) => {
  console.error('[server error]', err.message);
});

process.on('uncaughtException', (err) => {
  console.warn('[uncaughtException]', err.message);
});

process.on('unhandledRejection', (reason) => {
  console.warn('[unhandledRejection]', reason instanceof Error ? reason.message : reason);
});

server.listen(PORT, HOST, () => {
  const tsIp = getTailscaleIp();
  const lanIp = getLanIp();
  const sep = '='.repeat(70);

  console.log(`\n${sep}`);
  console.log(`🎵 SpotDrop - Production Web Server`);
  console.log(`${sep}`);
  console.log(`\n📱 Ссылки для доступа:`);
  console.log(`   • 🌐 Публичный HTTPS (Funnel): https://${FUNNEL_HOST}`);
  console.log(`   • ⚡ Beta библиотека (SpotDrop Beta): https://${FUNNEL_HOST}/p/beta`);
  if (tsIp) {
    console.log(`   • Tailscale IP (VPN):        http://${tsIp}:${PORT}`);
    console.log(`   • Tailnet Host:              http://${os.hostname()}:${PORT}`);
  }
  if (lanIp) {
    console.log(`   • Wi-Fi / LAN:               http://${lanIp}:${PORT}`);
  }
  console.log(`   • Localhost:                 http://localhost:${PORT}`);

  console.log(`\n⚙️  Параметры прокси:`);
  console.log(`   • HTTP Proxy:    ${DEFAULT_HTTP_PROXY}`);
  console.log(`   • SOCKS5 Proxy:  ${DEFAULT_SOCKS_PROXY}`);
  console.log(`${sep}\n`);

  // Start calm weekly Genre Calendar scheduler (Trance, Techno, Deep House)
  startCalendarScheduler();
});
