import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const CALENDAR_DIR = path.join(DATA_DIR, 'genre-calendar');
const RADAR_FILE = path.join(CALENDAR_DIR, 'radar.json');
const META_FILE = path.join(CALENDAR_DIR, 'meta.json');
const ARTIST_ID_CACHE_FILE = path.join(CALENDAR_DIR, 'artist-ids-cache.json');

export const CALENDAR_START_MONTH = '2026-06';
const WEEKLY_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

export const GENRE_META = {
  trance: {
    id: 'trance',
    label: 'Trance',
    accent: '#00E5FF',
    itunesGenreId: 1051,
    description: 'Uplifting, Progressive & Melodic Trance',
  },
  techno: {
    id: 'techno',
    label: 'Techno',
    accent: '#E8FF47',
    itunesGenreId: 1050,
    description: 'High-Tech Minimal, Peak-Time & Melodic Techno',
  },
  deep_house: {
    id: 'deep_house',
    label: 'Deep House',
    accent: '#FF7A59',
    itunesGenreId: 1048,
    description: 'Deep, Organic & Melodic House',
  },
};

export const DEFAULT_RADAR = {
  trance: [
    'Armin van Buuren',
    'Above & Beyond',
    'Paul van Dyk',
    'Ferry Corsten',
    'Aly & Fila',
    'Giuseppe Ottaviani',
    'Gareth Emery',
    'Cosmic Gate',
    'Solarstone',
    'Ilan Bluestone',
    'Factor B',
    'Craig Connelly',
    'Cold Blue',
    'John O\'Callaghan',
    'Bryan Kearney',
    'Ben Gold',
    'Andrew Bayer',
    'Andrew Rayel',
    'Markus Schulz',
    'Richard Durand',
    'Ciaran McAuley',
    'Billy Gillies',
    'Sneijder',
    'Sean Tyas',
    'Will Atkinson',
    'Super8 & Tab',
    'Kyau & Albert',
    'Sunny Lax',
    'Genix',
    'Jason Ross',
    'Ahmed Romel',
    'Darren Porter',
    'ReOrder',
    'Alexander Popov',
    'Roman Messer',
    'Ruben de Ronde',
    'MaRLo',
    'Nifra',
    'XiJaro & Pitch',
    'Maddix',
  ],
  techno: [
    'Boris Brejcha',
    'Adam Beyer',
    'Charlotte de Witte',
    'Amelie Lens',
    'Anyma',
    'Tale Of Us',
    'Stephan Bodzin',
    'Enrico Sangiuliano',
    'Reinier Zonneveld',
    'ANNA',
    'Space 92',
    'HI-LO',
    'Lilly Palmer',
    'Chris Avantgarde',
    'Layton Giordani',
    'Bart Skils',
    'Wehbba',
    'Victor Ruiz',
    'Thomas Schumacher',
    'Eli Brown',
    'Indira Paganotto',
    'Deborah De Luca',
    'Sara Landry',
    'I Hate Models',
    '999999999',
    'Klangkuenstler',
    'Nico Moreno',
    'Dax J',
    'Rødhåd',
    'Richie Hawtin',
    'Maceo Plex',
    'Mind Against',
    'Kevin de Vries',
    'Argy',
    'Massano',
    'Innellea',
    'Miss Monique',
    'KOROLOVA',
    'Artbat',
    'CamelPhat',
  ],
  deep_house: [
    'Claptone',
    'Ben Böhmer',
    'Tinlicker',
    'Marsh',
    'Lane 8',
    'Nora En Pure',
    'Yotto',
    'Black Coffee',
    'Keinemusik',
    '&ME',
    'Rampa',
    'Adam Port',
    'Jan Blomqvist',
    'Bedouin',
    'Adriatique',
    'Massane',
    'Sultan + Shepard',
    'Cristoph',
    'RÜFÜS DU SOL',
    'Disclosure',
    'Gorgon City',
    'Sonny Fodera',
    'MK',
    'Solomun',
    'Dixon',
    'Âme',
    'WhoMadeWho',
    'Monolink',
    'Kölsch',
    'HOSH',
    'Rodriguez Jr.',
    'Sébastien Léger',
    'Lee Burridge',
    'Roy Rosenfeld',
    'Guy J',
    'Hernan Cattaneo',
    'Eelke Kleijn',
    'Simon Doty',
    'Jody Wisternoff',
    'James Grant',
  ],
};

let activeRefreshPromise = null;
let refreshStatus = {
  running: false,
  startedAt: null,
  finishedAt: null,
  progress: 0,
  total: 0,
  currentGenre: null,
  lastError: null,
};

function ensureCalendarDir() {
  if (!fs.existsSync(CALENDAR_DIR)) {
    fs.mkdirSync(CALENDAR_DIR, { recursive: true });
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
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

export function normalizeTrackKey(artist, title) {
  const normPart = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/\s*\((feat\.|ft\.|featuring|radio edit|extended mix|original mix|mixed|remastered|single version|club mix|edit)[^)]*\)/gi, '')
      .replace(/\s*\[.*?\]/g, '')
      .replace(/\s*-\s*(radio edit|extended mix|original mix|mixed|remastered|single version|club mix|edit).*$/i, '')
      .replace(/[^a-z0-9а-яё]+/gi, ' ')
      .trim();

  return `${normPart(artist)}::${normPart(title)}`;
}

export function getRadarConfig() {
  ensureCalendarDir();
  const existing = readJsonFile(RADAR_FILE, null);
  if (existing && typeof existing === 'object') {
    const merged = {
      trance: Array.isArray(existing.trance) ? existing.trance : [...DEFAULT_RADAR.trance],
      techno: Array.isArray(existing.techno) ? existing.techno : [...DEFAULT_RADAR.techno],
      deep_house: Array.isArray(existing.deep_house) ? existing.deep_house : [...DEFAULT_RADAR.deep_house],
      updatedAt: existing.updatedAt || Date.now(),
    };
    return merged;
  }
  const initial = {
    ...DEFAULT_RADAR,
    updatedAt: Date.now(),
  };
  writeJsonAtomic(RADAR_FILE, initial);
  return initial;
}

export function updateRadarConfig(patch = {}) {
  const current = getRadarConfig();
  for (const g of ['trance', 'techno', 'deep_house']) {
    if (Array.isArray(patch[g])) {
      current[g] = Array.from(
        new Set(
          patch[g]
            .map((a) => String(a || '').trim())
            .filter(Boolean)
        )
      );
    }
  }
  current.updatedAt = Date.now();
  writeJsonAtomic(RADAR_FILE, current);
  return current;
}

export function getCalendarMeta() {
  ensureCalendarDir();
  return readJsonFile(META_FILE, {
    startMonth: CALENDAR_START_MONTH,
    lastFullRefreshAt: null,
    lastWeeklyRefreshAt: null,
    months: {},
  });
}

function saveCalendarMeta(meta) {
  writeJsonAtomic(META_FILE, meta);
}

function getMonthFilePath(year, month) {
  const m = String(month).padStart(2, '0');
  return path.join(CALENDAR_DIR, String(year), `${m}.json`);
}

export function readCalendarMonth(year, month) {
  const y = String(year);
  const m = String(month).padStart(2, '0');
  const filePath = getMonthFilePath(y, m);
  const data = readJsonFile(filePath, null);
  if (data) return data;
  return {
    year: Number(y),
    month: Number(m),
    monthKey: `${y}-${m}`,
    updatedAt: null,
    genres: {
      trance: [],
      techno: [],
      deep_house: [],
    },
  };
}

function writeCalendarMonth(year, month, payload) {
  const filePath = getMonthFilePath(year, month);
  writeJsonAtomic(filePath, payload);
}

function listAvailableMonthKeys(startMonth = CALENDAR_START_MONTH) {
  const now = new Date();
  const endY = now.getFullYear();
  const endM = now.getMonth() + 1;

  const [startY, startM] = startMonth.split('-').map((n) => parseInt(n, 10));
  const keys = [];
  let y = startY;
  let m = startM;

  while (y < endY || (y === endY && m <= endM)) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return keys;
}

function getSeasonForMonth(monthNum) {
  if (monthNum >= 6 && monthNum <= 8) return { id: 'summer', label: 'Лето', emoji: '☀️' };
  if (monthNum >= 9 && monthNum <= 11) return { id: 'autumn', label: 'Осень', emoji: '🍂' };
  if (monthNum === 12 || monthNum <= 2) return { id: 'winter', label: 'Зима', emoji: '❄️' };
  return { id: 'spring', label: 'Весна', emoji: '🌱' };
}

const MONTH_NAMES_RU = [
  '',
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

export function getCalendarTreeSummary() {
  ensureCalendarDir();
  const radar = getRadarConfig();
  const meta = getCalendarMeta();
  const monthKeys = listAvailableMonthKeys(CALENDAR_START_MONTH);

  const yearsMap = new Map();

  for (const mk of monthKeys) {
    const [yStr, mStr] = mk.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const monthData = readCalendarMonth(year, month);

    const tranceCount = Array.isArray(monthData.genres?.trance) ? monthData.genres.trance.length : 0;
    const technoCount = Array.isArray(monthData.genres?.techno) ? monthData.genres.techno.length : 0;
    const deepHouseCount = Array.isArray(monthData.genres?.deep_house) ? monthData.genres.deep_house.length : 0;

    if (!yearsMap.has(year)) {
      yearsMap.set(year, {
        year,
        totalTracks: 0,
        counts: { trance: 0, techno: 0, deep_house: 0 },
        months: [],
      });
    }

    const yNode = yearsMap.get(year);
    const season = getSeasonForMonth(month);
    const total = tranceCount + technoCount + deepHouseCount;

    yNode.totalTracks += total;
    yNode.counts.trance += tranceCount;
    yNode.counts.techno += technoCount;
    yNode.counts.deep_house += deepHouseCount;

    // Collect up to 4 cover previews for the month card
    const sampleCovers = [];
    for (const g of ['trance', 'techno', 'deep_house']) {
      const list = monthData.genres?.[g] || [];
      for (const item of list) {
        if (item.artworkUrl && !sampleCovers.includes(item.artworkUrl)) {
          sampleCovers.push(item.artworkUrl);
          break;
        }
      }
    }

    yNode.months.push({
      monthKey: mk,
      year,
      month,
      label: MONTH_NAMES_RU[month] || mk,
      season,
      totalTracks: total,
      counts: {
        trance: tranceCount,
        techno: technoCount,
        deep_house: deepHouseCount,
      },
      sampleCovers,
      updatedAt: monthData.updatedAt,
    });
  }

  const years = Array.from(yearsMap.values()).sort((a, b) => b.year - a.year);

  return {
    startMonth: CALENDAR_START_MONTH,
    genres: GENRE_META,
    radarCounts: {
      trance: radar.trance.length,
      techno: radar.techno.length,
      deep_house: radar.deep_house.length,
    },
    lastFullRefreshAt: meta.lastFullRefreshAt,
    lastWeeklyRefreshAt: meta.lastWeeklyRefreshAt,
    refreshStatus,
    years,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchDeezerJson(url, retries = 3) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);
      if (!res.ok) {
        if (attempt < retries) {
          await sleep(500 * (attempt + 1));
          continue;
        }
        return null;
      }
      const json = await res.json();
      // Deezer quota limit error code 4
      if (json?.error?.code === 4 && attempt < retries) {
        await sleep(900 * (attempt + 1));
        continue;
      }
      return json;
    } catch {
      clearTimeout(timer);
      if (attempt < retries) {
        await sleep(450 * (attempt + 1));
        continue;
      }
      return null;
    }
  }
  return null;
}

function formatDuration(sec) {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return undefined;
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function isBadTrackTitle(title) {
  const lower = String(title || '').toLowerCase();
  return (
    lower.includes('continuous mix') ||
    lower.includes('dj mix') ||
    lower.includes('full album mix') ||
    lower.includes('megamix') ||
    lower.includes('acapella') ||
    lower.includes('a cappella') ||
    /\b(intro|outro|interlude|skit)\b/.test(lower)
  );
}

function isBadAlbumTitle(title) {
  const lower = String(title || '').toLowerCase();
  return (
    lower.includes('a state of trance episode') ||
    lower.includes('asot ') ||
    lower.includes('abgt') ||
    lower.includes('radio show') ||
    lower.includes('podcast') ||
    lower.includes('continuous dj mix')
  );
}

async function resolveDeezerArtist(artistName, idCache) {
  const cacheKey = artistName.toLowerCase().trim();
  if (idCache[cacheKey] && idCache[cacheKey].id) {
    return idCache[cacheKey];
  }

  const search = await fetchDeezerJson(
    `https://api.deezer.com/search/artist?q=${encodeURIComponent(artistName)}&limit=6`
  );
  const items = Array.isArray(search?.data) ? search.data : [];
  if (items.length === 0) return null;

  const exact =
    items.find((a) => String(a.name || '').toLowerCase().trim() === cacheKey) ||
    items.find((a) => String(a.name || '').toLowerCase().includes(cacheKey)) ||
    items[0];

  if (!exact?.id) return null;

  const entry = {
    id: exact.id,
    name: exact.name || artistName,
    fans: exact.nb_fan || 0,
    pictureUrl: exact.picture_medium || exact.picture_big || undefined,
  };
  idCache[cacheKey] = entry;
  return entry;
}

async function collectArtistReleasesSince(artistName, genreId, startDateStr, endDateStr, idCache) {
  const resolved = await resolveDeezerArtist(artistName, idCache);
  if (!resolved) return [];

  await sleep(120);
  const albumsResp = await fetchDeezerJson(
    `https://api.deezer.com/artist/${resolved.id}/albums?limit=120`
  );
  const albums = Array.isArray(albumsResp?.data) ? albumsResp.data : [];

  // Filter releases strictly in [startDateStr, endDateStr]
  const qualifyingAlbums = albums
    .filter((alb) => {
      const rd = String(alb.release_date || '').slice(0, 10);
      if (!rd || rd < startDateStr || rd > endDateStr) return false;
      if (isBadAlbumTitle(alb.title)) return false;
      return true;
    })
    // Prioritize singles & recent albums (limit per artist to avoid spamming API)
    .sort((a, b) => String(b.release_date || '').localeCompare(String(a.release_date || '')))
    .slice(0, 10);

  const collected = [];

  for (const alb of qualifyingAlbums) {
    await sleep(110);
    const tracksResp = await fetchDeezerJson(
      `https://api.deezer.com/album/${alb.id}/tracks?limit=15`
    );
    const tracks = Array.isArray(tracksResp?.data) ? tracksResp.data : [];
    const usable = tracks.filter((t) => {
      if (!t?.title || isBadTrackTitle(t.title)) return false;
      if (t.duration && (t.duration < 90 || t.duration > 720)) return false;
      return true;
    });

    if (usable.length === 0) continue;

    // Deduplicate Radio Edit / Extended Mix within the same release, preferring highest rank
    const byNorm = new Map();
    for (const t of usable) {
      const tArtist = t.artist?.name || resolved.name;
      const key = normalizeTrackKey(tArtist, t.title);
      const prev = byNorm.get(key);
      if (!prev || (t.rank || 0) > (prev.rank || 0)) {
        byNorm.set(key, t);
      }
    }

    const picked = Array.from(byNorm.values())
      .sort((a, b) => (b.rank || 0) - (a.rank || 0))
      .slice(0, 2);

    const releaseDate = String(alb.release_date || '').slice(0, 10);
    const monthKey = releaseDate.slice(0, 7);
    const artworkUrl = alb.cover_big || alb.cover_medium || alb.cover_xl || resolved.pictureUrl;

    for (const t of picked) {
      const tArtist = t.artist?.name || resolved.name;
      const trackKey = normalizeTrackKey(tArtist, t.title);
      collected.push({
        id: `cal-${genreId}-${monthKey}-${t.id}`,
        trackKey,
        genre: genreId,
        monthKey,
        releaseDate,
        title: t.title,
        artist: tArtist,
        radarArtist: resolved.name,
        album: alb.title || 'Single',
        recordType: alb.record_type || 'single',
        artworkUrl,
        durationText: formatDuration(t.duration),
        score: Number(t.rank || 0),
        source: 'Deezer Radar',
      });
    }
  }

  return collected;
}

async function fetchItunesCurrentGenreEntries(genreId, itunesGenreId, monthKey) {
  try {
    const feedUrl = `https://itunes.apple.com/us/rss/topsongs/limit=25/genre=${itunesGenreId}/json`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(feedUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = await res.json();
    const rawEntries = json?.feed?.entry;
    const entries = Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [];
    const out = [];

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const title = entry['im:name']?.label || '';
      const artist = entry['im:artist']?.label || '';
      if (!title || !artist || isBadTrackTitle(title)) continue;

      const rdRaw = entry['im:releaseDate']?.label || '';
      const rd = rdRaw ? rdRaw.slice(0, 10) : `${monthKey}-01`;
      // Only blend fresh releases from the last ~60 days into the current month
      const rdMonth = rd.slice(0, 7);
      if (rdMonth < CALENDAR_START_MONTH) continue;

      const images = Array.isArray(entry['im:image']) ? entry['im:image'] : [];
      const bestImg = images.length > 0 ? images[images.length - 1]?.label : undefined;
      const artworkUrl =
        typeof bestImg === 'string'
          ? bestImg.replace(/\d+x\d+bb\.(png|jpg|webp)/i, '400x400bb.$1')
          : undefined;

      out.push({
        id: `cal-${genreId}-${rdMonth}-it-${entry.id?.attributes?.['im:id'] || i + 1}`,
        trackKey: normalizeTrackKey(artist, title),
        genre: genreId,
        monthKey: rdMonth,
        releaseDate: rd,
        title,
        artist,
        radarArtist: artist,
        album: entry['im:collection']?.['im:name']?.label || GENRE_META[genreId].label,
        recordType: 'single',
        artworkUrl,
        score: Math.max(150000, 350000 - i * 8000),
        source: `iTunes ${GENRE_META[genreId].label} RSS`,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function runPool(items, concurrency, worker) {
  let index = 0;
  const results = [];
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      const res = await worker(items[i], i);
      results.push(res);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function refreshGenreCalendar({
  fromMonth = CALENDAR_START_MONTH,
  extraArtistsByGenre = null,
  onProgress = null,
} = {}) {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    ensureCalendarDir();
    const radar = getRadarConfig();
    const idCache = readJsonFile(ARTIST_ID_CACHE_FILE, {});
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const currentMonthKey = todayStr.slice(0, 7);
    const startDateStr = `${fromMonth}-01`;

    const genresToProcess = ['trance', 'techno', 'deep_house'];
    const totalArtists = genresToProcess.reduce((sum, g) => {
      const extra = Array.isArray(extraArtistsByGenre?.[g]) ? extraArtistsByGenre[g] : [];
      const unique = new Set([...(radar[g] || []), ...extra]);
      return sum + unique.size;
    }, 0);

    refreshStatus = {
      running: true,
      startedAt: Date.now(),
      finishedAt: null,
      progress: 0,
      total: totalArtists,
      currentGenre: null,
      lastError: null,
    };

    try {
      // Bucket: monthKey -> genre -> Map<trackKey, item>
      const bucket = new Map();
      const validMonthKeys = new Set(listAvailableMonthKeys(fromMonth));

      const addItemToBucket = (item) => {
        if (!item || !item.monthKey || !validMonthKeys.has(item.monthKey)) return;
        if (!bucket.has(item.monthKey)) {
          bucket.set(item.monthKey, {
            trance: new Map(),
            techno: new Map(),
            deep_house: new Map(),
          });
        }
        const genreMap = bucket.get(item.monthKey)[item.genre];
        if (!genreMap) return;
        const prev = genreMap.get(item.trackKey);
        if (!prev || (item.score || 0) > (prev.score || 0)) {
          genreMap.set(item.trackKey, item);
        }
      };

      for (const genreId of genresToProcess) {
        refreshStatus.currentGenre = genreId;
        const extra = Array.isArray(extraArtistsByGenre?.[genreId]) ? extraArtistsByGenre[genreId] : [];
        const artistList = Array.from(new Set([...(radar[genreId] || []), ...extra]));

        await runPool(artistList, 3, async (artistName) => {
          try {
            const tracks = await collectArtistReleasesSince(
              artistName,
              genreId,
              startDateStr,
              todayStr,
              idCache
            );
            for (const t of tracks) addItemToBucket(t);
          } catch (err) {
            console.warn(`[Calendar] Error fetching ${artistName} (${genreId}):`, err?.message || err);
          } finally {
            refreshStatus.progress++;
            if (typeof onProgress === 'function') {
              onProgress({ ...refreshStatus, artistName });
            }
          }
        });

        // Also blend fresh iTunes genre RSS releases
        const itunesItems = await fetchItunesCurrentGenreEntries(
          genreId,
          GENRE_META[genreId].itunesGenreId,
          currentMonthKey
        );
        for (const t of itunesItems) addItemToBucket(t);
      }

      // Persist artist ID cache
      writeJsonAtomic(ARTIST_ID_CACHE_FILE, idCache);

      // Merge into existing monthly JSON files so curated/historical data isn't lost if an API blips
      const allTargetMonths = listAvailableMonthKeys(fromMonth);
      let totalTracksSaved = 0;

      for (const mk of allTargetMonths) {
        const [yStr, mStr] = mk.split('-');
        const year = Number(yStr);
        const month = Number(mStr);
        const existingMonth = readCalendarMonth(year, month);
        const freshBucket = bucket.get(mk);

        const nextGenres = { trance: [], techno: [], deep_house: [] };

        for (const genreId of genresToProcess) {
          const combined = new Map();
          const prevList = Array.isArray(existingMonth.genres?.[genreId])
            ? existingMonth.genres[genreId]
            : [];
          for (const item of prevList) {
            if (item?.trackKey) combined.set(item.trackKey, item);
          }
          if (freshBucket?.[genreId]) {
            for (const [k, item] of freshBucket[genreId].entries()) {
              const prev = combined.get(k);
              if (!prev || (item.score || 0) >= (prev.score || 0)) {
                combined.set(k, item);
              }
            }
          }

          // Sort by score descending, enforce artist diversity (max 2 per artist per month), cap at 36 tracks
          const sorted = Array.from(combined.values()).sort((a, b) => {
            const scoreDiff = (b.score || 0) - (a.score || 0);
            if (scoreDiff !== 0) return scoreDiff;
            return String(b.releaseDate || '').localeCompare(String(a.releaseDate || ''));
          });

          const artistCounts = new Map();
          const diverse = [];
          for (const item of sorted) {
            const aKey = String(item.radarArtist || item.artist || '').toLowerCase();
            const c = artistCounts.get(aKey) || 0;
            if (c >= 2) continue;
            artistCounts.set(aKey, c + 1);
            diverse.push({
              ...item,
              rank: diverse.length + 1,
            });
            if (diverse.length >= 36) break;
          }

          nextGenres[genreId] = diverse;
          totalTracksSaved += diverse.length;
        }

        writeCalendarMonth(year, month, {
          year,
          month,
          monthKey: mk,
          updatedAt: new Date().toISOString(),
          genres: nextGenres,
        });
      }

      const meta = getCalendarMeta();
      const nowIso = new Date().toISOString();
      if (fromMonth <= CALENDAR_START_MONTH) {
        meta.lastFullRefreshAt = nowIso;
      }
      meta.lastWeeklyRefreshAt = nowIso;
      saveCalendarMeta(meta);

      refreshStatus.finishedAt = Date.now();
      return {
        success: true,
        monthsProcessed: allTargetMonths.length,
        totalTracksSaved,
        updatedAt: nowIso,
      };
    } catch (err) {
      refreshStatus.lastError = err?.message || String(err);
      throw err;
    } finally {
      refreshStatus.running = false;
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

export function getCalendarRefreshStatus() {
  return { ...refreshStatus };
}

/**
 * Calm weekly scheduler: checks every 12h if >= 7 days elapsed since last refresh
 * and quietly refreshes the last 2 months.
 */
export function startCalendarScheduler() {
  const checkAndRefresh = async () => {
    try {
      const meta = getCalendarMeta();
      const lastTs = meta.lastWeeklyRefreshAt ? new Date(meta.lastWeeklyRefreshAt).getTime() : 0;
      const now = Date.now();
      if (!lastTs || now - lastTs >= WEEKLY_REFRESH_MS) {
        // Refresh current & previous month gently (or full backfill if never built)
        let fromMonth = CALENDAR_START_MONTH;
        if (meta.lastFullRefreshAt) {
          const d = new Date();
          d.setMonth(d.getMonth() - 1);
          fromMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        }
        console.log(`[Calendar] Calm weekly refresh starting from ${fromMonth}...`);
        const res = await refreshGenreCalendar({ fromMonth });
        console.log(`[Calendar] Refresh complete: ${res.monthsProcessed} months, ${res.totalTracksSaved} tracks.`);
      }
    } catch (err) {
      console.warn('[Calendar] Scheduled refresh failed:', err?.message || err);
    }
  };

  // Run first check 15s after server boot (non-blocking), then every 12 hours
  setTimeout(checkAndRefresh, 15000);
  setInterval(checkAndRefresh, 12 * 60 * 60 * 1000);
}
