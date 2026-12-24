const ARTIST_CACHE_TTL_MS = 30 * 60 * 1000;
const artistCache = new Map();
const albumTracksCache = new Map();

function cleanArtistQuery(rawName) {
  if (!rawName || typeof rawName !== 'string') return '';
  return rawName
    .replace(/\s*\((feat\.|ft\.|featuring)[^)]*\)/gi, '')
    .replace(/\s+(feat\.|ft\.|featuring)\s+.+$/gi, '')
    .replace(/\s+x\s+.+$/gi, '')
    .trim();
}

function normalizeTrackKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\s*\(.*?\)/g, '')
    .replace(/\s*\[.*?\]/g, '')
    .replace(/\s*-\s*(radio edit|extended mix|mixed|remastered|original mix|single version).*$/i, '')
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim();
}

function formatDurationSec(secs) {
  if (!secs || !Number.isFinite(secs) || secs <= 0) return '';
  const total = Math.floor(secs);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

async function fetchJsonSafe(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchArtistProfile(rawArtistName) {
  const originalName = String(rawArtistName || '').trim();
  const cleanedName = cleanArtistQuery(originalName) || originalName;
  if (!cleanedName) {
    throw new Error('Artist name is required');
  }

  const cacheKey = cleanedName.toLowerCase();
  const cached = artistCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < ARTIST_CACHE_TTL_MS) {
    return cached.payload;
  }

  // 1. Search Deezer Artist + iTunes Artist in parallel
  const [dzSearch, itSearch] = await Promise.all([
    fetchJsonSafe(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(cleanedName)}&limit=5`
    ),
    fetchJsonSafe(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanedName)}&country=US&media=music&entity=musicArtist&limit=5`
    ),
  ]);

  const dzCandidates = Array.isArray(dzSearch?.data) ? dzSearch.data : [];
  const dzExact =
    dzCandidates.find((a) => a.name?.toLowerCase() === cleanedName.toLowerCase()) ||
    dzCandidates[0] ||
    null;

  const itCandidates = Array.isArray(itSearch?.results) ? itSearch.results : [];
  const itExact =
    itCandidates.find((a) => a.artistName?.toLowerCase() === cleanedName.toLowerCase()) ||
    itCandidates[0] ||
    null;

  const displayName = dzExact?.name || itExact?.artistName || cleanedName;

  // 2. Fetch details in parallel (Deezer albums, related, search tracks, top + iTunes lookup songs/albums)
  const [dzTop, dzAlbums, dzRelated, dzTrackSearch, itTopSongs, itAlbums] = await Promise.all([
    dzExact?.id
      ? fetchJsonSafe(`https://api.deezer.com/artist/${dzExact.id}/top?limit=15`)
      : Promise.resolve(null),
    dzExact?.id
      ? fetchJsonSafe(`https://api.deezer.com/artist/${dzExact.id}/albums?limit=30`)
      : Promise.resolve(null),
    dzExact?.id
      ? fetchJsonSafe(`https://api.deezer.com/artist/${dzExact.id}/related?limit=12`)
      : Promise.resolve(null),
    fetchJsonSafe(
      `https://api.deezer.com/search/track?q=${encodeURIComponent(`artist:"${displayName}"`)}&limit=30`
    ),
    itExact?.artistId
      ? fetchJsonSafe(
          `https://itunes.apple.com/lookup?id=${itExact.artistId}&country=US&entity=song&limit=20`
        )
      : Promise.resolve(null),
    itExact?.artistId
      ? fetchJsonSafe(
          `https://itunes.apple.com/lookup?id=${itExact.artistId}&country=US&entity=album&limit=20`
        )
      : Promise.resolve(null),
  ]);

  // 3. Build deduplicated Popular Top Tracks (iTunes Lookup + Deezer /top + Deezer search)
  const topTracks = [];
  const seenTrackKeys = new Set();

  const pushTrack = (track) => {
    if (!track || !track.title) return;
    const key = normalizeTrackKey(track.title);
    if (!key || seenTrackKeys.has(key)) return;
    seenTrackKeys.add(key);
    topTracks.push({
      ...track,
      rank: topTracks.length + 1,
    });
  };

  // Deezer /top first (exact signature hits)
  for (const t of Array.isArray(dzTop?.data) ? dzTop.data : []) {
    pushTrack({
      id: `artist-dz-${t.id}`,
      title: t.title || 'Untitled',
      artist: t.artist?.name || displayName,
      album: t.album?.title || '',
      artworkUrl: t.album?.cover_big || t.album?.cover_medium || dzExact?.picture_big,
      durationText: formatDurationSec(t.duration),
      source: 'Deezer',
    });
  }

  // iTunes Lookup Top Songs (rich canonical popular tracks)
  const itSongResults = Array.isArray(itTopSongs?.results)
    ? itTopSongs.results.filter((r) => r.wrapperType === 'track' && r.trackName)
    : [];
  for (const s of itSongResults) {
    const artwork =
      typeof s.artworkUrl100 === 'string'
        ? s.artworkUrl100.replace('100x100bb', '400x400bb')
        : undefined;
    pushTrack({
      id: `artist-it-${s.trackId}`,
      title: s.trackName,
      artist: s.artistName || displayName,
      album: s.collectionName || '',
      artworkUrl: artwork,
      durationText: s.trackTimeMillis ? formatDurationSec(s.trackTimeMillis / 1000) : '',
      source: 'Apple Music',
    });
  }

  // Deezer Search tracks fallback to fill up to 12 diverse tracks
  for (const t of Array.isArray(dzTrackSearch?.data) ? dzTrackSearch.data : []) {
    if (topTracks.length >= 12) break;
    // Skip "(Mixed)" duplicates if we already have plenty or prefer clean versions
    pushTrack({
      id: `artist-dzs-${t.id}`,
      title: t.title || 'Untitled',
      artist: t.artist?.name || displayName,
      album: t.album?.title || '',
      artworkUrl: t.album?.cover_big || t.album?.cover_medium || dzExact?.picture_big,
      durationText: formatDurationSec(t.duration),
      source: 'Deezer',
    });
  }

  // 4. Build Latest Releases (Deezer albums sorted newest-first, fallback to iTunes albums)
  const releases = [];
  const seenReleaseKeys = new Set();

  const rawDzAlbums = Array.isArray(dzAlbums?.data) ? dzAlbums.data : [];
  for (const al of rawDzAlbums) {
    const normTitle = String(al.title || '').toLowerCase().trim();
    if (!normTitle || seenReleaseKeys.has(normTitle)) continue;
    seenReleaseKeys.add(normTitle);

    const recType = String(al.record_type || 'album').toLowerCase();
    releases.push({
      id: `dz-album-${al.id}`,
      externalAlbumId: String(al.id),
      provider: 'deezer',
      title: al.title,
      releaseDate: al.release_date || '',
      year: al.release_date ? al.release_date.slice(0, 4) : '',
      recordType: recType === 'single' ? 'single' : recType === 'ep' ? 'ep' : 'album',
      artworkUrl: al.cover_big || al.cover_xl || al.cover_medium || undefined,
      fans: al.fans || 0,
    });
  }

  if (releases.length === 0) {
    const rawItAlbums = Array.isArray(itAlbums?.results)
      ? itAlbums.results.filter((r) => r.wrapperType === 'collection' && r.collectionName)
      : [];
    for (const al of rawItAlbums) {
      const normTitle = String(al.collectionName || '').toLowerCase().trim();
      if (!normTitle || seenReleaseKeys.has(normTitle)) continue;
      seenReleaseKeys.add(normTitle);
      const isSingle =
        /\b(single|ep)\b/i.test(al.collectionName) || (al.trackCount && al.trackCount <= 3);
      releases.push({
        id: `it-album-${al.collectionId}`,
        externalAlbumId: String(al.collectionId),
        provider: 'itunes',
        title: al.collectionName,
        releaseDate: al.releaseDate ? al.releaseDate.slice(0, 10) : '',
        year: al.releaseDate ? al.releaseDate.slice(0, 4) : '',
        recordType: isSingle ? 'single' : 'album',
        artworkUrl:
          typeof al.artworkUrl100 === 'string'
            ? al.artworkUrl100.replace('100x100bb', '400x400bb')
            : undefined,
        trackCount: al.trackCount,
      });
    }
  }

  releases.sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));

  // 5. Related Artists ("Похожие артисты")
  const relatedArtists = (Array.isArray(dzRelated?.data) ? dzRelated.data : [])
    .slice(0, 10)
    .map((r) => ({
      id: String(r.id),
      name: r.name,
      pictureUrl: r.picture_medium || r.picture_big || r.picture,
      fans: r.nb_fan || 0,
    }));

  const payload = {
    name: displayName,
    query: originalName,
    pictureUrl:
      dzExact?.picture_xl ||
      dzExact?.picture_big ||
      dzExact?.picture_medium ||
      releases[0]?.artworkUrl ||
      topTracks[0]?.artworkUrl ||
      null,
    fans: dzExact?.nb_fan || 0,
    albumCount: dzExact?.nb_album || releases.length,
    genre: itExact?.primaryGenreName || null,
    topTracks: topTracks.slice(0, 12),
    releases: releases.slice(0, 24),
    relatedArtists,
    updatedAt: new Date().toISOString(),
  };

  artistCache.set(cacheKey, { fetchedAt: Date.now(), payload });
  return payload;
}

export async function fetchAlbumTracks(albumId, provider = 'deezer') {
  const key = `${provider}:${albumId}`;
  const cached = albumTracksCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < ARTIST_CACHE_TTL_MS) {
    return cached.payload;
  }

  let tracks = [];
  if (provider === 'itunes') {
    const data = await fetchJsonSafe(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(albumId)}&country=US&entity=song&limit=50`
    );
    const items = Array.isArray(data?.results)
      ? data.results.filter((r) => r.wrapperType === 'track' && r.trackName)
      : [];
    tracks = items.map((s, idx) => ({
      id: `alb-it-${s.trackId || idx}`,
      rank: s.trackNumber || idx + 1,
      title: s.trackName,
      artist: s.artistName || '',
      album: s.collectionName || '',
      artworkUrl:
        typeof s.artworkUrl100 === 'string'
          ? s.artworkUrl100.replace('100x100bb', '400x400bb')
          : undefined,
      durationText: s.trackTimeMillis ? formatDurationSec(s.trackTimeMillis / 1000) : '',
    }));
  } else {
    const data = await fetchJsonSafe(
      `https://api.deezer.com/album/${encodeURIComponent(albumId)}`
    );
    const cover = data?.cover_big || data?.cover_medium || undefined;
    const albumTitle = data?.title || '';
    const items = Array.isArray(data?.tracks?.data) ? data.tracks.data : [];
    tracks = items.map((t, idx) => ({
      id: `alb-dz-${t.id || idx}`,
      rank: t.track_position || idx + 1,
      title: t.title || 'Untitled',
      artist: t.artist?.name || data?.artist?.name || '',
      album: albumTitle,
      artworkUrl: cover,
      durationText: formatDurationSec(t.duration),
    }));
  }

  const payload = { albumId, provider, tracks };
  albumTracksCache.set(key, { fetchedAt: Date.now(), payload });
  return payload;
}
