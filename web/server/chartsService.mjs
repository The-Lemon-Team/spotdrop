const CHARTS_CACHE_TTL_MS = 30 * 60 * 1000;
const chartsMemoryCache = new Map();

export const FALLBACK_CHARTS = {
  global: [
    { id: 'chart-g-1', rank: 1, title: 'Die With A Smile', artist: 'Lady Gaga & Bruno Mars', album: 'Top Global Chart', genre: 'Pop', source: 'Lemon Curated' },
    { id: 'chart-g-2', rank: 2, title: 'BIRDS OF A FEATHER', artist: 'Billie Eilish', album: 'HIT ME HARD AND SOFT', genre: 'Alt-Pop', source: 'Lemon Curated' },
    { id: 'chart-g-3', rank: 3, title: 'APT.', artist: 'ROSÉ & Bruno Mars', album: 'rosie', genre: 'Pop', source: 'Lemon Curated' },
    { id: 'chart-g-4', rank: 4, title: 'Timeless', artist: 'The Weeknd & Playboi Carti', album: 'Hurry Up Tomorrow', genre: 'R&B / Hip-Hop', source: 'Lemon Curated' },
    { id: 'chart-g-5', rank: 5, title: 'luther', artist: 'Kendrick Lamar & SZA', album: 'GNX', genre: 'Hip-Hop', source: 'Lemon Curated' },
    { id: 'chart-g-6', rank: 6, title: 'Espresso', artist: 'Sabrina Carpenter', album: "Short n' Sweet", genre: 'Pop', source: 'Lemon Curated' },
    { id: 'chart-g-7', rank: 7, title: 'Not Like Us', artist: 'Kendrick Lamar', album: 'Single', genre: 'Hip-Hop', source: 'Lemon Curated' },
    { id: 'chart-g-8', rank: 8, title: 'DtMF', artist: 'Bad Bunny', album: 'DeBÍ TiRAR MáS FOToS', genre: 'Latin', source: 'Lemon Curated' },
    { id: 'chart-g-9', rank: 9, title: 'Messy', artist: 'Lola Young', album: "This Wasn't Meant For You Anyway", genre: 'Indie', source: 'Lemon Curated' },
    { id: 'chart-g-10', rank: 10, title: 'Sailor Song', artist: 'Gigi Perez', album: 'Single', genre: 'Indie Folk', source: 'Lemon Curated' },
  ],
  trance: [
    { id: 'chart-tr-1', rank: 1, title: 'In and Out of Love (feat. Sharon den Adel)', artist: 'Armin van Buuren', album: 'Imagine', genre: 'Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-2', rank: 2, title: "Quicksand (Don't Go)", artist: 'Above & Beyond & Zoë Johnston', album: 'Ride At Dawn', genre: 'Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-3', rank: 3, title: 'Concrete Angel (feat. Christina Novelli)', artist: 'Gareth Emery', album: 'Drive', genre: 'Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-4', rank: 4, title: 'Adagio For Strings', artist: 'Tiësto', album: 'Just Be', genre: 'Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-5', rank: 5, title: 'For an Angel', artist: 'Paul van Dyk', album: '45 RPM', genre: 'Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-6', rank: 6, title: 'Exploration of Space', artist: 'Cosmic Gate', album: 'Rhythm & Drums', genre: 'Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-7', rank: 7, title: 'We Control the Sunlight (feat. Jwaydan)', artist: 'Aly & Fila', album: 'Rising Sun', genre: 'Uplifting Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-8', rank: 8, title: 'Sun & Moon (feat. Richard Bedford)', artist: 'Above & Beyond', album: 'Group Therapy', genre: 'Progressive Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-9', rank: 9, title: 'Anahera', artist: 'Ferry Corsten presents Gouryella', album: 'Anahera', genre: 'Trance', source: 'Lemon Trance Pulse' },
    { id: 'chart-tr-10', rank: 10, title: 'Blah Blah Blah', artist: 'Armin van Buuren', album: 'Blah Blah Blah', genre: 'Trance', source: 'Lemon Trance Pulse' },
  ],
  house: [
    { id: 'chart-hs-1', rank: 1, title: 'Losing It', artist: 'FISHER', album: 'Losing It - Single', genre: 'Tech House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-2', rank: 2, title: '(It Goes Like) Nanana', artist: 'Peggy Gou', album: 'I Hear You', genre: 'House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-3', rank: 3, title: 'Rhyme Dust', artist: 'MK & Dom Dolla', album: 'Single', genre: 'House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-4', rank: 4, title: 'Where You Are (feat. Hayla)', artist: 'John Summit & Hayla', album: 'Comfort in Chaos', genre: 'Melodic House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-5', rank: 5, title: 'Drugs From Amsterdam', artist: 'Mau P', album: 'Single', genre: 'Tech House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-6', rank: 6, title: 'Cola', artist: 'CamelPhat & Elderbrook', album: 'Dark Matter', genre: 'Deep House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-7', rank: 7, title: 'Latch (feat. Sam Smith)', artist: 'Disclosure', album: 'Settle', genre: 'UK House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-8', rank: 8, title: 'Piece Of Your Heart (feat. GOODBOYS)', artist: 'MEDUZA', album: 'Single', genre: 'House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-9', rank: 9, title: 'Asking (feat. Clementine Douglas)', artist: 'Sonny Fodera & MK', album: 'Single', genre: 'House', source: 'Lemon House Pulse' },
    { id: 'chart-hs-10', rank: 10, title: 'Saving Up', artist: 'Dom Dolla', album: 'Single', genre: 'House', source: 'Lemon House Pulse' },
  ],
  electronic: [
    { id: 'chart-e-1', rank: 1, title: 'Baddadan', artist: 'Chase & Status, Bou', album: '2 RUFF, Vol. 1', genre: 'Electronic', source: 'Lemon Curated' },
    { id: 'chart-e-2', rank: 2, title: 'Rumble', artist: 'Skrillex, Fred again.. & Flowdan', album: 'Quest For Fire', genre: 'Electronic', source: 'Lemon Curated' },
    { id: 'chart-e-3', rank: 3, title: 'places to be', artist: 'Fred again.., Anderson .Paak & CHIKA', album: 'ten days', genre: 'Electronic', source: 'Lemon Curated' },
    { id: 'chart-e-4', rank: 4, title: 'Neverender', artist: 'Justice & Tame Impala', album: 'Hyperdrama', genre: 'Nu-Disco', source: 'Lemon Curated' },
    { id: 'chart-e-5', rank: 5, title: 'Losing It', artist: 'FISHER', album: 'Single', genre: 'House', source: 'Lemon Curated' },
    { id: 'chart-e-6', rank: 6, title: 'Miracle', artist: 'Calvin Harris & Ellie Goulding', album: 'Single', genre: 'Trance', source: 'Lemon Curated' },
  ],
};

const ITUNES_GENRE_CHARTS = {
  trance: { genreId: 1051, label: 'Live Trance Top 25', defaultGenre: 'Trance', fallbackKey: 'trance' },
  house: { genreId: 1048, label: 'Live House Top 25', defaultGenre: 'House', fallbackKey: 'house' },
  electronic: { genreId: 17, label: 'Live Dance & Electronic Top 25', defaultGenre: 'Electronic', fallbackKey: 'electronic' },
};

async function fetchItunesGenreChart(key, config) {
  const feedUrl = `https://itunes.apple.com/us/rss/topsongs/limit=25/genre=${config.genreId}/json`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(feedUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (resp.ok) {
      const json = await resp.json();
      const rawEntries = json?.feed?.entry;
      const entries = Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [];
      if (entries.length > 0) {
        const items = entries.map((entry, idx) => {
          const images = Array.isArray(entry['im:image']) ? entry['im:image'] : [];
          const bestImg = images.length > 0 ? images[images.length - 1]?.label : undefined;
          const artworkUrl =
            typeof bestImg === 'string'
              ? bestImg.replace(/\d+x\d+bb\.(png|jpg|webp)/i, '400x400bb.$1')
              : undefined;

          return {
            id: `chart-${key}-${entry.id?.attributes?.['im:id'] || idx + 1}`,
            rank: idx + 1,
            title: entry['im:name']?.label || 'Untitled',
            artist: entry['im:artist']?.label || 'Unknown Artist',
            album: entry['im:collection']?.['im:name']?.label || config.label,
            artworkUrl,
            genre: entry.category?.attributes?.label || config.defaultGenre,
            releaseDate: entry['im:releaseDate']?.label,
            source: config.label,
          };
        });

        const payload = {
          region: key,
          source: config.label,
          updatedAt: json?.feed?.updated?.label || new Date().toISOString(),
          tracks: items,
        };
        chartsMemoryCache.set(key, { fetchedAt: Date.now(), payload });
        return payload;
      }
    }
  } catch (err) {
    console.warn(`[Charts] Live genre chart fetch failed (${key}), using fallback:`, err?.message || err);
  }

  const fallbackPayload = {
    region: key,
    source: `Lemon Music · ${config.defaultGenre}`,
    updatedAt: new Date().toISOString(),
    tracks: FALLBACK_CHARTS[config.fallbackKey] || FALLBACK_CHARTS.electronic,
  };
  chartsMemoryCache.set(key, {
    fetchedAt: Date.now() - CHARTS_CACHE_TTL_MS / 2,
    payload: fallbackPayload,
  });
  return fallbackPayload;
}

export async function fetchLiveCharts(region = 'us') {
  const key = String(region || 'us').toLowerCase();
  const cached = chartsMemoryCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CHARTS_CACHE_TTL_MS) {
    return cached.payload;
  }

  // Genre-specific live charts (Trance, House, Electronic/Dance)
  if (ITUNES_GENRE_CHARTS[key]) {
    return await fetchItunesGenreChart(key, ITUNES_GENRE_CHARTS[key]);
  }

  const storefront = key === 'ru' ? 'ru' : key === 'gb' ? 'gb' : 'us';
  const feedUrl = `https://rss.marketingtools.apple.com/api/v2/${storefront}/music/most-played/25/songs.json`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(feedUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (resp.ok) {
      const json = await resp.json();
      const results = Array.isArray(json?.feed?.results) ? json.feed.results : [];
      if (results.length > 0) {
        const items = results.map((item, idx) => ({
          id: `chart-${storefront}-${item.id || idx + 1}`,
          rank: idx + 1,
          title: item.name || 'Untitled',
          artist: item.artistName || 'Unknown Artist',
          album: item.collectionName || 'Top Charts',
          artworkUrl:
            typeof item.artworkUrl100 === 'string'
              ? item.artworkUrl100.replace('100x100bb', '400x400bb')
              : undefined,
          genre:
            Array.isArray(item.genres) && item.genres[0]?.name
              ? item.genres[0].name
              : 'Music',
          releaseDate: item.releaseDate,
          source: `Apple Music ${storefront.toUpperCase()} Top 25`,
        }));
        const payload = {
          region: storefront,
          source: `Live Charts (${storefront.toUpperCase()})`,
          updatedAt: json?.feed?.updated || new Date().toISOString(),
          tracks: items,
        };
        chartsMemoryCache.set(key, { fetchedAt: Date.now(), payload });
        return payload;
      }
    }
  } catch (err) {
    console.warn(`[Charts] Live chart fetch failed (${storefront}), using fallback:`, err?.message || err);
  }

  const fallbackPayload = {
    region: storefront,
    source: 'Lemon Music Curated Charts',
    updatedAt: new Date().toISOString(),
    tracks: FALLBACK_CHARTS.global,
  };
  chartsMemoryCache.set(key, {
    fetchedAt: Date.now() - CHARTS_CACHE_TTL_MS / 2,
    payload: fallbackPayload,
  });
  return fallbackPayload;
}
