import https from 'node:https';
import http from 'node:http';
import {
  createProxyAgent,
  DEFAULT_HTTP_PROXY,
  DEFAULT_SOCKS_PROXY,
  DEFAULT_BACKUP_PROXY,
  PRIMARY_HTTP_PROXY,
  resolveProxyUrl,
} from './youtubeProxy.mjs';

const THUMB_CACHE_MAX = 400;
const THUMB_CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const thumbCache = new Map();

function buildProxyCandidates(proxyUrl = DEFAULT_HTTP_PROXY) {
  return [
    resolveProxyUrl(PRIMARY_HTTP_PROXY),
    resolveProxyUrl(DEFAULT_SOCKS_PROXY),
    resolveProxyUrl(proxyUrl),
    resolveProxyUrl(DEFAULT_BACKUP_PROXY),
    null, // direct fallback if proxy is unavailable
  ].filter((p, idx, arr) => arr.indexOf(p) === idx);
}

function fetchBinary(targetUrl, proxyUrl, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch (err) {
      return reject(err);
    }

    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;
    const agent = proxyUrl ? createProxyAgent(proxyUrl) : undefined;

    const req = transport.request(
      parsed,
      {
        method: 'GET',
        agent,
        timeout: timeoutMs,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'image/webp,image/apng,image/*,*/*;q=0.8',
        },
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          fetchBinary(nextUrl, proxyUrl, timeoutMs).then(resolve).catch(reject);
          return;
        }

        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode || 0}`));
        }

        const chunks = [];
        let totalLen = 0;
        res.on('data', (chunk) => {
          totalLen += chunk.length;
          if (totalLen > 5 * 1024 * 1024) {
            req.destroy(new Error('Image too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          const contentType = res.headers['content-type'] || 'image/jpeg';
          if (buffer.length < 256) {
            return reject(new Error('Empty image payload'));
          }
          resolve({ buffer, contentType });
        });
        res.on('error', reject);
      }
    );

    req.on('timeout', () => req.destroy(new Error('Thumbnail fetch timeout')));
    req.on('error', reject);
    req.end();
  });
}

function cacheSet(key, entry) {
  if (thumbCache.size >= THUMB_CACHE_MAX) {
    const oldestKey = thumbCache.keys().next().value;
    if (oldestKey) thumbCache.delete(oldestKey);
  }
  thumbCache.set(key, entry);
}

/**
 * Serves YouTube thumbnails (/api/thumb?videoId=...&q=hq|mq) through the server's
 * configured proxy with in-memory caching so mobile clients in restricted networks
 * (and Android Capacitor WebView over Tailscale) always receive cover art.
 */
export async function proxyYouTubeThumbnail(req, res, videoId, quality = 'hq', proxyUrl = DEFAULT_HTTP_PROXY) {
  const cleanId = String(videoId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) {
    res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    return res.end(JSON.stringify({ error: 'Invalid videoId' }));
  }

  const fileName = quality === 'mq' ? 'mqdefault.jpg' : 'hqdefault.jpg';
  const cacheKey = `${cleanId}:${fileName}`;
  const cached = thumbCache.get(cacheKey);

  if (cached && cached.expires > Date.now()) {
    res.writeHead(200, {
      'Content-Type': cached.contentType,
      'Content-Length': cached.buffer.length,
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
    });
    return res.end(cached.buffer);
  }

  const urlsToTry = [
    `https://i.ytimg.com/vi/${cleanId}/${fileName}`,
    `https://i.ytimg.com/vi/${cleanId}/mqdefault.jpg`,
    `https://i.ytimg.com/vi/${cleanId}/default.jpg`,
  ].filter((u, idx, arr) => arr.indexOf(u) === idx);

  const proxies = buildProxyCandidates(proxyUrl);

  for (const targetUrl of urlsToTry) {
    for (const activeProxy of proxies) {
      try {
        const { buffer, contentType } = await fetchBinary(targetUrl, activeProxy, 4500);
        cacheSet(cacheKey, {
          buffer,
          contentType,
          expires: Date.now() + THUMB_CACHE_TTL_MS,
        });
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': buffer.length,
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*',
        });
        return res.end(buffer);
      } catch {
        // try next proxy or fallback quality
      }
    }
  }

  res.writeHead(404, {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=300',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify({ error: 'Thumbnail unavailable' }));
}
