import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { analyzeMediaUrl, getRegisteredStream } from './server/mediaExtractor';
import { checkFfmpegAvailable, TEMP_CACHE_DIR, transcodeToTempFile } from './server/ffmpegService';
import { cleanupOldFiles, ensureTempDir, SlidingWindowRateLimiter, validatePublicUrl } from './server/security';
import { sanitizeFilename } from './src/utils/mediaParser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface LogEntry {
  id: string;
  timestamp: string;
  platform: string;
  status: 'success' | 'error';
  title: string;
  note?: string;
}

const rateLimiter = new SlidingWindowRateLimiter();

const stats = {
  totalAnalyzed: 0,
  totalDownloads: 0,
  errorsCount: 0,
  platformCounts: {
    archive: 0,
    dailymotion: 0,
    wikimedia: 0,
    youtube: 0,
    vimeo: 0,
    tiktok: 0,
    direct: 0,
    other: 0,
  } as Record<string, number>,
  recentLogs: [] as LogEntry[],
};

let settings = {
  rateLimitPerMinute: 30,
  maxFileSizeMb: 512,
  enableAudioExtraction: true,
  maintenanceMode: false,
};

function recordLog(entry: Omit<LogEntry, 'id' | 'timestamp'>) {
  stats.recentLogs.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (stats.recentLogs.length > 30) {
    stats.recentLogs.pop();
  }
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function extensionForMime(mimeType: string, fallbackUrl: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4')) return 'mp4';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  const match = fallbackUrl.match(/\.([a-z0-9]{2,5})(?:\?|$)/i);
  return match ? match[1].toLowerCase() : 'mp4';
}

async function createServer() {
  ensureTempDir(TEMP_CACHE_DIR);
  const cleanupTimer = setInterval(() => cleanupOldFiles(TEMP_CACHE_DIR, 10 * 60 * 1000), 5 * 60 * 1000);
  cleanupTimer.unref();

  const ffmpegReady = await checkFfmpegAvailable();
  const serverStartedAt = Date.now();

  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // SEO endpoints
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: /sitemap.xml\n');
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const urls = ['/', '/platforms', '/faq'].map(
      (p) => `  <url><loc>${baseUrl}${p}</loc><changefreq>weekly</changefreq></url>`
    );
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
    );
  });

  // Analyze endpoint
  app.post('/api/analyze', async (req, res) => {
    if (settings.maintenanceMode) {
      return res.status(503).json({ error: 'VYROX is temporarily in maintenance mode. Please try again shortly.' });
    }

    const ip = getClientIp(req);
    const limitCheck = rateLimiter.check(ip, settings.rateLimitPerMinute, 60_000);
    if (!limitCheck.allowed) {
      return res.status(429).json({
        error: `Rate limit exceeded. Please wait ${limitCheck.retryAfterSec} seconds before analyzing another link.`,
      });
    }

    try {
      const { url } = req.body || {};
      const media = await analyzeMediaUrl(url);

      if (!settings.enableAudioExtraction) {
        media.formats = media.formats.filter((f) => f.type !== 'audio');
      }

      stats.totalAnalyzed++;
      const bucket = media.platform in stats.platformCounts ? media.platform : 'other';
      stats.platformCounts[bucket] = (stats.platformCounts[bucket] || 0) + 1;

      recordLog({
        platform: media.platform,
        status: 'success',
        title: media.title,
      });

      return res.json({ success: true, data: media });
    } catch (err: any) {
      stats.errorsCount++;
      recordLog({
        platform: 'unknown',
        status: 'error',
        title: 'Analysis Failed',
        note: err?.message || 'Unknown error',
      });
      return res.status(400).json({ error: err?.message || 'Failed to analyze URL.' });
    }
  });

  // Same-origin media preview stream with Range (206) support (and fast HLS remux cache)
  const pendingRemux = new Map<string, Promise<string>>();

  app.get('/api/stream', async (req, res) => {
    const token = String(req.query.token || '');
    const entry = getRegisteredStream(token);
    if (!entry) {
      return res.status(404).json({ error: 'Preview stream expired or not found. Please re-analyze the URL.' });
    }

    if (entry.isHls) {
      try {
        if (!entry.cachedPreviewPath || !fs.existsSync(entry.cachedPreviewPath)) {
          let job = pendingRemux.get(token);
          if (!job) {
            job = transcodeToTempFile({
              inputUrl: entry.sourceUrl,
              targetFormat: 'mp4',
              quality: 'original',
              isHls: true,
              referer: entry.referer,
            });
            pendingRemux.set(token, job);
          }
          try {
            entry.cachedPreviewPath = await job;
          } finally {
            pendingRemux.delete(token);
          }
        }

        const filePath = entry.cachedPreviewPath;
        const stat = fs.statSync(filePath);
        const total = stat.size;
        const range = req.headers.range;

        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');

        if (range) {
          const parts = range.replace(/bytes=/, '').split('-');
          const start = parseInt(parts[0], 10);
          const end = parts[1] ? Math.min(total - 1, parseInt(parts[1], 10)) : total - 1;
          const chunkSize = end - start + 1;
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(chunkSize));
          fs.createReadStream(filePath, { start, end }).pipe(res);
        } else {
          res.status(200);
          res.setHeader('Content-Length', String(total));
          fs.createReadStream(filePath).pipe(res);
        }
        return;
      } catch (err: any) {
        if (!res.headersSent) {
          return res.status(502).json({ error: err?.message || 'Unable to prepare HLS stream preview.' });
        }
        return;
      }
    }

    try {
      const headers: Record<string, string> = { 'User-Agent': BROWSER_UA };
      if (entry.referer) headers.Referer = entry.referer;
      if (req.headers.range) {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(entry.sourceUrl, { headers, redirect: 'follow' });
      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).json({ error: `Upstream media unavailable (HTTP ${upstream.status}).` });
      }

      res.status(upstream.status);
      const passHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
      for (const h of passHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstream.headers.get('accept-ranges')) {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      res.setHeader('Cache-Control', 'private, max-age=300');

      if (!upstream.body) {
        return res.end();
      }
      const nodeStream = Readable.fromWeb(upstream.body as any);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
      });
      req.on('close', () => nodeStream.destroy());
      nodeStream.pipe(res);
    } catch (err: any) {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Unable to stream media preview from upstream host.' });
      }
    }
  });

  // Same-origin attachment download with optional FFmpeg transcoding
  app.get('/api/download', async (req, res) => {
    if (settings.maintenanceMode) {
      return res.status(503).json({ error: 'Downloads are paused during maintenance.' });
    }

    const token = String(req.query.token || '');
    const targetFormat = String(req.query.targetFormat || 'original') as 'original' | 'mp4' | 'mp3' | 'wav';
    const quality = String(req.query.quality || 'original') as '1080p' | '720p' | '480p' | 'original';

    const entry = getRegisteredStream(token);
    if (!entry) {
      return res.status(404).json({ error: 'Download session expired. Please analyze the URL again.' });
    }

    const safeBase = sanitizeFilename(entry.title, 'vyrox-media');
    const needsTranscode = entry.isHls || targetFormat !== 'original';

    if (needsTranscode) {
      if (!ffmpegReady) {
        return res.status(503).json({ error: 'Transcoding engine (FFmpeg) is unavailable on the server.' });
      }

      const resolvedFormat: 'mp4' | 'mp3' | 'wav' =
        targetFormat === 'mp3' ? 'mp3' : targetFormat === 'wav' ? 'wav' : 'mp4';

      // Reuse already cached remuxed MP4 if user wants original/1080p MP4 from HLS!
      if (
        resolvedFormat === 'mp4' &&
        (quality === 'original' || quality === '1080p') &&
        entry.cachedPreviewPath &&
        fs.existsSync(entry.cachedPreviewPath)
      ) {
        const stat = fs.statSync(entry.cachedPreviewPath);
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.mp4"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        stats.totalDownloads++;
        fs.createReadStream(entry.cachedPreviewPath).pipe(res);
        return;
      }

      const inputSource =
        entry.cachedPreviewPath && fs.existsSync(entry.cachedPreviewPath)
          ? entry.cachedPreviewPath
          : entry.sourceUrl;
      const isInputHls = inputSource === entry.sourceUrl && entry.isHls;

      let tempFilePath: string | null = null;
      try {
        tempFilePath = await transcodeToTempFile({
          inputUrl: inputSource,
          targetFormat: resolvedFormat,
          quality,
          isHls: isInputHls,
          referer: isInputHls ? entry.referer : undefined,
        });

        const stat = fs.statSync(tempFilePath);
        if (stat.size > settings.maxFileSizeMb * 1024 * 1024) {
          fs.unlinkSync(tempFilePath);
          return res.status(413).json({ error: `Converted file exceeds the ${settings.maxFileSizeMb} MB limit.` });
        }

        const mime =
          resolvedFormat === 'mp3' ? 'audio/mpeg' :
          resolvedFormat === 'wav' ? 'audio/wav' : 'video/mp4';

        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.${resolvedFormat}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');

        stats.totalDownloads++;

        const fileStream = fs.createReadStream(tempFilePath);
        const cleanup = () => {
          if (tempFilePath && fs.existsSync(tempFilePath)) {
            try { fs.unlinkSync(tempFilePath); } catch {}
          }
        };
        fileStream.on('close', cleanup);
        fileStream.on('error', cleanup);
        res.on('close', cleanup);
        fileStream.pipe(res);
        return;
      } catch (err: any) {
        if (tempFilePath && fs.existsSync(tempFilePath)) {
          try { fs.unlinkSync(tempFilePath); } catch {}
        }
        stats.errorsCount++;
        return res.status(500).json({ error: err?.message || 'Media conversion failed.' });
      }
    }

    // Direct streaming attachment without navigating away
    try {
      const upstream = await fetch(entry.sourceUrl, {
        headers: { 'User-Agent': BROWSER_UA },
        redirect: 'follow',
      });
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: `Upstream download failed (HTTP ${upstream.status}).` });
      }

      const contentLen = Number(upstream.headers.get('content-length') || 0);
      if (contentLen > settings.maxFileSizeMb * 1024 * 1024) {
        return res.status(413).json({ error: `File size exceeds the ${settings.maxFileSizeMb} MB server limit.` });
      }

      const mimeType = upstream.headers.get('content-type') || entry.mimeType || 'application/octet-stream';
      const ext = extensionForMime(mimeType, entry.sourceUrl);

      res.setHeader('Content-Type', mimeType);
      if (contentLen > 0) {
        res.setHeader('Content-Length', String(contentLen));
      }
      res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.${ext}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');

      stats.totalDownloads++;

      if (!upstream.body) {
        return res.end();
      }
      const nodeStream = Readable.fromWeb(upstream.body as any);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
      });
      req.on('close', () => nodeStream.destroy());
      nodeStream.pipe(res);
    } catch (err: any) {
      stats.errorsCount++;
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to stream file from source server.' });
      }
    }
  });

  // Safe image thumbnail proxy
  app.get('/api/thumbnail', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    const validation = validatePublicUrl(rawUrl);
    if (!validation.valid || !validation.url) {
      return res.status(400).end();
    }
    try {
      const upstream = await fetch(validation.url.toString(), {
        headers: { 'User-Agent': BROWSER_UA },
        redirect: 'follow',
      });
      const contentType = upstream.headers.get('content-type') || '';
      if (!upstream.ok || !contentType.startsWith('image/')) {
        return res.status(404).end();
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      if (!upstream.body) return res.end();
      Readable.fromWeb(upstream.body as any).pipe(res);
    } catch {
      res.status(502).end();
    }
  });

  // Admin Telemetry & Settings
  app.get('/api/admin/stats', (_req, res) => {
    let cacheFiles = 0;
    try {
      cacheFiles = fs.existsSync(TEMP_CACHE_DIR) ? fs.readdirSync(TEMP_CACHE_DIR).length : 0;
    } catch {}

    const totalAttempts = stats.totalAnalyzed + stats.errorsCount;
    const successRate = totalAttempts > 0 ? Number(((stats.totalAnalyzed / totalAttempts) * 100).toFixed(1)) : 100;

    res.json({
      success: true,
      stats: {
        ...stats,
        successRate,
        uptimeSeconds: Math.floor((Date.now() - serverStartedAt) / 1000),
        ffmpegAvailable: ffmpegReady,
        tempCacheFiles: cacheFiles,
      },
      settings,
    });
  });

  app.post('/api/admin/settings', (req, res) => {
    const body = req.body || {};
    const rateLimit = Number(body.rateLimitPerMinute);
    const maxFileSize = Number(body.maxFileSizeMb);

    settings = {
      rateLimitPerMinute: Number.isFinite(rateLimit) && rateLimit >= 1 && rateLimit <= 300 ? Math.round(rateLimit) : settings.rateLimitPerMinute,
      maxFileSizeMb: Number.isFinite(maxFileSize) && maxFileSize >= 10 && maxFileSize <= 4096 ? Math.round(maxFileSize) : settings.maxFileSizeMb,
      enableAudioExtraction: typeof body.enableAudioExtraction === 'boolean' ? body.enableAudioExtraction : settings.enableAudioExtraction,
      maintenanceMode: typeof body.maintenanceMode === 'boolean' ? body.maintenanceMode : settings.maintenanceMode,
    };

    res.json({ success: true, settings });
  });

  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VYROX Server running on http://localhost:${port}`);
  });
}

createServer();
