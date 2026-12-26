import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const ACCOUNTS_DIR = path.join(DATA_DIR, 'accounts');
const ACCOUNTS_INDEX_FILE = path.join(ACCOUNTS_DIR, 'accounts.json');
const SESSIONS_FILE = path.join(ACCOUNTS_DIR, 'sessions.json');

function ensureAccountsDir() {
  if (!fs.existsSync(ACCOUNTS_DIR)) {
    fs.mkdirSync(ACCOUNTS_DIR, { recursive: true });
  }
}

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureAccountsDir();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), s, 64).toString('hex');
  return { salt: s, hash: derived };
}

function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function loadAccounts() {
  const data = readJsonFile(ACCOUNTS_INDEX_FILE, { accounts: [] });
  return Array.isArray(data.accounts) ? data.accounts : [];
}

function saveAccounts(accounts) {
  writeJsonAtomic(ACCOUNTS_INDEX_FILE, { accounts });
}

function loadSessions() {
  const data = readJsonFile(SESSIONS_FILE, { sessions: {} });
  return data && typeof data.sessions === 'object' ? data.sessions : {};
}

function saveSessions(sessions) {
  writeJsonAtomic(SESSIONS_FILE, { sessions });
}

export function sanitizeAccount(acc) {
  if (!acc) return null;
  return {
    id: acc.id,
    username: acc.username,
    displayName: acc.displayName || acc.username,
    avatarEmoji: acc.avatarEmoji || '🎧',
    linkedProfileId: acc.linkedProfileId || 'beta',
    createdAt: acc.createdAt,
  };
}

export function createSession(accountId) {
  const sessions = loadSessions();
  const token = crypto.randomBytes(32).toString('hex');
  sessions[token] = {
    accountId,
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
  };
  saveSessions(sessions);
  return token;
}

export function getAccountByToken(token) {
  if (!token || typeof token !== 'string') return null;
  const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
  if (!cleanToken) return null;

  const sessions = loadSessions();
  const sess = sessions[cleanToken];
  if (!sess) return null;

  const accounts = loadAccounts();
  const acc = accounts.find((a) => a.id === sess.accountId);
  if (!acc) return null;

  return acc;
}

export function revokeSession(token) {
  if (!token) return;
  const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
  const sessions = loadSessions();
  if (sessions[cleanToken]) {
    delete sessions[cleanToken];
    saveSessions(sessions);
  }
}

export function registerAccount({ username, password, displayName, avatarEmoji, linkedProfileId }) {
  const cleanUsername = String(username || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '');

  if (cleanUsername.length < 2 || cleanUsername.length > 32) {
    return { error: 'Логин должен быть от 2 до 32 символов (латиница, цифры, _ . -)' };
  }
  const cleanPass = String(password || '');
  if (cleanPass.length < 4) {
    return { error: 'Пароль должен содержать минимум 4 символа' };
  }

  const accounts = loadAccounts();
  if (accounts.some((a) => a.username === cleanUsername)) {
    return { error: `Аккаунт «${cleanUsername}» уже существует` };
  }

  const { salt, hash } = hashPassword(cleanPass);
  const id = `acc_${crypto.randomBytes(6).toString('hex')}`;
  const newAcc = {
    id,
    username: cleanUsername,
    displayName: String(displayName || username || cleanUsername).trim().slice(0, 48),
    avatarEmoji: String(avatarEmoji || '🎧').trim().slice(0, 8),
    linkedProfileId: String(linkedProfileId || 'beta').trim(),
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: Date.now(),
  };

  accounts.push(newAcc);
  saveAccounts(accounts);

  // Initialize empty personal memory file
  const initialMemory = getAccountMemory(id);
  saveAccountMemory(id, initialMemory);

  const token = createSession(id);
  return { account: sanitizeAccount(newAcc), token };
}

export function loginAccount({ username, password }) {
  const cleanUsername = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  const accounts = loadAccounts();
  const acc = accounts.find((a) => a.username === cleanUsername);
  if (!acc || !verifyPassword(cleanPass, acc.passwordSalt, acc.passwordHash)) {
    return { error: 'Неверный логин или пароль' };
  }
  const token = createSession(acc.id);
  return { account: sanitizeAccount(acc), token };
}

export function listPublicAccountHints() {
  const accounts = loadAccounts();
  return accounts.map((a) => ({
    username: a.username,
    displayName: a.displayName,
    avatarEmoji: a.avatarEmoji,
  }));
}

function getMemoryFilePath(accountId) {
  return path.join(ACCOUNTS_DIR, accountId, 'memory.json');
}

export function getAccountMemory(accountId) {
  const filePath = getMemoryFilePath(accountId);
  const raw = readJsonFile(filePath, null);
  if (raw && typeof raw === 'object') {
    return {
      updatedAt: raw.updatedAt || Date.now(),
      tracks: raw.tracks && typeof raw.tracks === 'object' ? raw.tracks : {},
      radarPrefs: {
        favoriteArtists:
          raw.radarPrefs?.favoriteArtists && typeof raw.radarPrefs.favoriteArtists === 'object'
            ? raw.radarPrefs.favoriteArtists
            : { trance: [], techno: [], deep_house: [] },
        mutedArtists:
          raw.radarPrefs?.mutedArtists && typeof raw.radarPrefs.mutedArtists === 'object'
            ? raw.radarPrefs.mutedArtists
            : { trance: [], techno: [], deep_house: [] },
        customArtists:
          raw.radarPrefs?.customArtists && typeof raw.radarPrefs.customArtists === 'object'
            ? raw.radarPrefs.customArtists
            : { trance: [], techno: [], deep_house: [] },
      },
    };
  }

  return {
    updatedAt: Date.now(),
    tracks: {},
    radarPrefs: {
      favoriteArtists: { trance: [], techno: [], deep_house: [] },
      mutedArtists: { trance: [], techno: [], deep_house: [] },
      customArtists: { trance: [], techno: [], deep_house: [] },
    },
  };
}

export function saveAccountMemory(accountId, memory) {
  const filePath = getMemoryFilePath(accountId);
  writeJsonAtomic(filePath, {
    ...memory,
    updatedAt: Date.now(),
  });
}

function mergeTrackMemoryEntry(existing, incoming) {
  if (!existing) return incoming;
  if (!incoming) return existing;

  const statusRank = { unheard: 0, heard: 1, kept: 2 };
  const existingRank = statusRank[existing.status] ?? 0;
  const incomingRank = statusRank[incoming.status] ?? 0;
  const mergedStatus = incomingRank >= existingRank ? incoming.status : existing.status;

  const monthsSet = new Set([
    ...(Array.isArray(existing.activeMonths) ? existing.activeMonths : []),
    ...(Array.isArray(incoming.activeMonths) ? incoming.activeMonths : []),
  ]);

  const firstHeardAt =
    existing.firstHeardAt && incoming.firstHeardAt
      ? Math.min(existing.firstHeardAt, incoming.firstHeardAt)
      : existing.firstHeardAt || incoming.firstHeardAt;

  const lastHeardAt =
    existing.lastHeardAt && incoming.lastHeardAt
      ? Math.max(existing.lastHeardAt, incoming.lastHeardAt)
      : existing.lastHeardAt || incoming.lastHeardAt;

  const savedAt =
    existing.savedAt && incoming.savedAt
      ? Math.min(existing.savedAt, incoming.savedAt)
      : existing.savedAt || incoming.savedAt;

  const likedAt =
    existing.likedAt && incoming.likedAt
      ? Math.min(existing.likedAt, incoming.likedAt)
      : existing.likedAt || incoming.likedAt;

  // Note conflict resolution: latest noteUpdatedAt wins
  const existingNoteTs = existing.noteUpdatedAt || 0;
  const incomingNoteTs = incoming.noteUpdatedAt || 0;
  const useIncomingNote = incomingNoteTs >= existingNoteTs && incoming.note !== undefined;

  return {
    trackKey: existing.trackKey || incoming.trackKey,
    trackId: incoming.trackId || existing.trackId,
    title: incoming.title || existing.title,
    artist: incoming.artist || existing.artist,
    album: incoming.album || existing.album,
    artworkUrl: incoming.artworkUrl || existing.artworkUrl,
    status: mergedStatus,
    firstHeardAt,
    lastHeardAt,
    savedAt,
    likedAt,
    activeMonths: Array.from(monthsSet).sort(),
    origin: existing.origin || incoming.origin,
    note: useIncomingNote ? incoming.note : existing.note,
    noteUpdatedAt: useIncomingNote ? incomingNoteTs : existingNoteTs || undefined,
    updatedAt: Math.max(existing.updatedAt || 0, incoming.updatedAt || 0, Date.now()),
  };
}

export function syncAccountMemory(accountId, payload = {}) {
  const current = getAccountMemory(accountId);
  const incomingTracks = Array.isArray(payload.tracks)
    ? payload.tracks
    : payload.tracks && typeof payload.tracks === 'object'
    ? Object.values(payload.tracks)
    : [];

  for (const entry of incomingTracks) {
    if (!entry || !entry.trackKey) continue;
    current.tracks[entry.trackKey] = mergeTrackMemoryEntry(current.tracks[entry.trackKey], entry);
  }

  if (payload.radarPrefs && typeof payload.radarPrefs === 'object') {
    const genres = ['trance', 'techno', 'deep_house'];
    for (const bucket of ['favoriteArtists', 'mutedArtists', 'customArtists']) {
      if (payload.radarPrefs[bucket] && typeof payload.radarPrefs[bucket] === 'object') {
        for (const g of genres) {
          if (Array.isArray(payload.radarPrefs[bucket][g])) {
            current.radarPrefs[bucket][g] = Array.from(
              new Set(
                payload.radarPrefs[bucket][g]
                  .map((x) => String(x || '').trim())
                  .filter(Boolean)
              )
            );
          }
        }
      }
    }
  }

  saveAccountMemory(accountId, current);
  return current;
}
