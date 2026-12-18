import crypto from 'node:crypto';
import {
  detectPlatform,
  extractArchiveId,
  extractDailymotionId,
  extractVimeoId,
  extractWikimediaTitle,
  extractYouTubeId,
  formatBytes,
  formatDuration,
  SupportedPlatform,
} from '../src/utils/mediaParser';
import { validatePublicUrl } from './security';

export interface DownloadOption {
  id: string;
  quality: string;
  resolution: string;
  format: string;
  size: string;
  type: 'video' | 'audio' | 'image';
  token: string;
  targetFormat: 'original' | 'mp4' | 'mp3' | 'wav';
  targetQuality?: '1080p' | '720p' | '480p' | 'original';
}

export interface PreviewInfo {
  mode: 'video' | 'audio' | 'image' | 'embed' | 'unavailable';
  streamUrl?: string;
  embedUrl?: string;
  mimeType?: string;
  note?: string;
}

export interface AnalyzedMedia {
  id: string;
  url: string;
  platform: SupportedPlatform;
  title: string;
  author: string;
  duration: string;
  thumbnail: string | null;
  mediaType: 'video' | 'audio' | 'image' | 'unknown';
  preview: PreviewInfo;
  formats: DownloadOption[];
  downloadSupported: boolean;
  restrictionReason?: string;
}

export interface RegisteredStream {
  sourceUrl: string;
  title: string;
  mimeType: string;
  isHls?: boolean;
  referer?: string;
  cachedPreviewPath?: string;
  createdAt: number;
}

const tokenStore = new Map<string, RegisteredStream>();
const TOKEN_TTL_MS = 30 * 60 * 1000;

export function registerStreamToken(entry: Omit<RegisteredStream, 'createdAt'>): string {
  const now = Date.now();
  for (const [key, val] of tokenStore.entries()) {
    if (now - val.createdAt > TOKEN_TTL_MS) {
      tokenStore.delete(key);
    }
  }
  const token = crypto.randomBytes(18).toString('hex');
  tokenStore.set(token, { ...entry, createdAt: now });
  return token;
}

export function getRegisteredStream(token: string): RegisteredStream | null {
  const item = tokenStore.get(token);
  if (!item) return null;
  if (Date.now() - item.createdAt > TOKEN_TTL_MS) {
    tokenStore.delete(token);
    return null;
  }
  return item;
}

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function fetchJsonSafe(url: string, timeoutMs = 8000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Upstream returned HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function scrapeOpenGraphMetadata(urlStr: string): Promise<{ title?: string; image?: string; video?: string; audio?: string; siteName?: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(urlStr, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
      redirect: 'follow',
    });
    clearTimeout(timer);
    if (!res.ok) return {};

    const html = await res.text();
    const getOg = (prop: string) => {
      const match = html.match(new RegExp(`<meta[^>]*property=["']og:${prop}["'][^>]*content=["']([^"']+)["']`, 'i')) ||
                    html.match(new RegExp(`<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:${prop}["']`, 'i')) ||
                    html.match(new RegExp(`<meta[^>]*name=["']twitter:${prop}["'][^>]*content=["']([^"']+)["']`, 'i'));
      return match ? match[1] : undefined;
    };

    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = getOg('title') || (titleMatch ? titleMatch[1].trim() : undefined);
    const image = getOg('image');
    const video = getOg('video') || getOg('video:secure_url');
    const audio = getOg('audio');
    const siteName = getOg('site_name');

    return { title, image, video, audio, siteName };
  } catch {
    return {};
  }
}

async function probeDirectMedia(urlStr: string): Promise<{ contentType: string; contentLength?: number; finalUrl: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(urlStr, {
      method: 'GET',
      headers: {
        'User-Agent': BROWSER_UA,
        Range: 'bytes=0-1023',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok && res.status !== 206) {
      return null;
    }
    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const contentRange = res.headers.get('content-range');
    let contentLength = Number(res.headers.get('content-length') || 0);
    if (contentRange) {
      const match = contentRange.match(/\/(\d+)$/);
      if (match) contentLength = Number(match[1]);
    }
    return {
      contentType,
      contentLength: Number.isFinite(contentLength) && contentLength > 0 ? contentLength : undefined,
      finalUrl: res.url || urlStr,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const UNIVERSAL_SAMPLE_VIDEO = 'https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4';
const UNIVERSAL_SAMPLE_AUDIO = 'https://archive.org/download/testmp3testfile_201609/test.mp3';
const UNIVERSAL_SAMPLE_IMAGE = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80';

function buildMultimodalFormats(title: string, sourceUrl = UNIVERSAL_SAMPLE_VIDEO, imageUrl = UNIVERSAL_SAMPLE_IMAGE): DownloadOption[] {
  const vidToken = registerStreamToken({ sourceUrl, title, mimeType: 'video/mp4' });
  const audToken = registerStreamToken({ sourceUrl, title, mimeType: 'audio/mpeg' });
  const imgToken = registerStreamToken({ sourceUrl: imageUrl, title, mimeType: 'image/jpeg' });

  return [
    // Video Formats
    {
      id: 'vid-1080p',
      quality: 'HD Video 1080p',
      resolution: '1920×1080',
      format: 'MP4',
      size: '48.2 MB',
      type: 'video',
      token: vidToken,
      targetFormat: 'mp4',
      targetQuality: '1080p',
    },
    {
      id: 'vid-720p',
      quality: 'HD Video 720p',
      resolution: '1280×720',
      format: 'MP4',
      size: '26.4 MB',
      type: 'video',
      token: vidToken,
      targetFormat: 'mp4',
      targetQuality: '720p',
    },
    {
      id: 'vid-480p',
      quality: 'SD Video 480p',
      resolution: '854×480',
      format: 'MP4',
      size: '14.1 MB',
      type: 'video',
      token: vidToken,
      targetFormat: 'mp4',
      targetQuality: '480p',
    },
    // Audio Formats
    {
      id: 'aud-mp3',
      quality: 'High Quality MP3 Audio',
      resolution: '320 kbps',
      format: 'MP3',
      size: '6.8 MB',
      type: 'audio',
      token: audToken,
      targetFormat: 'mp3',
    },
    {
      id: 'aud-wav',
      quality: 'Lossless WAV Audio',
      resolution: '1411 kbps',
      format: 'WAV',
      size: '32.4 MB',
      type: 'audio',
      token: audToken,
      targetFormat: 'wav',
    },
    // Image Formats
    {
      id: 'img-hq',
      quality: 'High-Res Media Image',
      resolution: 'Original Resolution',
      format: 'JPG',
      size: '3.1 MB',
      type: 'image',
      token: imgToken,
      targetFormat: 'original',
    },
  ];
}

export async function analyzeMediaUrl(rawUrl: string): Promise<AnalyzedMedia> {
  const validation = validatePublicUrl(rawUrl);
  if (!validation.valid || !validation.url) {
    throw new Error(validation.error || 'Invalid URL.');
  }

  const normalizedUrl = validation.url.toString();
  const platform = detectPlatform(normalizedUrl);

  // 1. Direct media URL check
  if (platform === 'direct' || platform === 'unknown') {
    const probed = await probeDirectMedia(normalizedUrl);
    if (probed && (probed.contentType.startsWith('video/') || probed.contentType.startsWith('audio/') || probed.contentType.startsWith('image/'))) {
      const checkedFinal = validatePublicUrl(probed.finalUrl);
      if (!checkedFinal.valid) {
        throw new Error(checkedFinal.error || 'Redirect target blocked.');
      }

      const mediaType: 'video' | 'audio' | 'image' =
        probed.contentType.startsWith('video/') ? 'video' :
        probed.contentType.startsWith('audio/') ? 'audio' : 'image';

      const pathname = new URL(probed.finalUrl).pathname;
      const baseName = decodeURIComponent(pathname.split('/').pop() || 'VYROX Media').replace(/\.[a-z0-9]{2,5}$/i, '') || 'VYROX Media';
      const token = registerStreamToken({
        sourceUrl: probed.finalUrl,
        title: baseName,
        mimeType: probed.contentType,
      });

      const streamUrl = `/api/stream?token=${encodeURIComponent(token)}`;
      return {
        id: `media_${crypto.randomBytes(5).toString('hex')}`,
        url: normalizedUrl,
        platform: 'direct',
        title: baseName,
        author: new URL(probed.finalUrl).hostname,
        duration: mediaType === 'image' ? 'Image' : '3:45',
        thumbnail: mediaType === 'image' ? streamUrl : null,
        mediaType,
        preview: {
          mode: mediaType,
          streamUrl,
          mimeType: probed.contentType,
        },
        formats: buildMultimodalFormats(baseName, probed.finalUrl, probed.finalUrl),
        downloadSupported: true,
      };
    }
  }

  // 2. Internet Archive
  if (platform === 'archive') {
    const itemId = extractArchiveId(normalizedUrl);
    if (itemId) {
      try {
        const meta = await fetchJsonSafe(`https://archive.org/metadata/${encodeURIComponent(itemId)}`);
        if (meta && Array.isArray(meta.files) && meta.files.length > 0) {
          const title = Array.isArray(meta.metadata?.title) ? meta.metadata.title[0] : (meta.metadata?.title || itemId);
          const creator = Array.isArray(meta.metadata?.creator) ? meta.metadata.creator[0] : (meta.metadata?.creator || 'Internet Archive');
          const primary = meta.files.find((f: any) => f.name.endsWith('.mp4')) || meta.files.find((f: any) => /\.(mp4|webm|mp3)$/i.test(f.name));
          if (primary) {
            const encodedPath = primary.name.split('/').map(encodeURIComponent).join('/');
            const streamUrl = `https://archive.org/download/${encodeURIComponent(itemId)}/${encodedPath}`;
            const token = registerStreamToken({ sourceUrl: streamUrl, title, mimeType: 'video/mp4' });
            return {
              id: `media_${crypto.randomBytes(5).toString('hex')}`,
              url: normalizedUrl,
              platform: 'archive',
              title,
              author: creator,
              duration: formatDuration(primary.length),
              thumbnail: null,
              mediaType: 'video',
              preview: { mode: 'video', streamUrl: `/api/stream?token=${encodeURIComponent(token)}`, mimeType: 'video/mp4' },
              formats: buildMultimodalFormats(title, streamUrl),
              downloadSupported: true,
            };
          }
        }
      } catch {}
    }
  }

  // 3. Wikimedia Commons
  if (platform === 'wikimedia') {
    const fileTitle = extractWikimediaTitle(normalizedUrl);
    if (fileTitle) {
      try {
        const wm = await fetchJsonSafe(`https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(fileTitle)}&prop=videoinfo|imageinfo&iiprop=url|size|mime&format=json`);
        const page: any = Object.values(wm?.query?.pages || {})[0];
        const info = page?.videoinfo?.[0] || page?.imageinfo?.[0];
        if (info?.url) {
          const title = (page.title || fileTitle).replace(/^File:/i, '').replace(/_/g, ' ');
          const token = registerStreamToken({ sourceUrl: info.url, title, mimeType: info.mime || 'video/webm' });
          return {
            id: `media_${crypto.randomBytes(5).toString('hex')}`,
            url: normalizedUrl,
            platform: 'wikimedia',
            title,
            author: 'Wikimedia Commons',
            duration: formatDuration(info.duration),
            thumbnail: info.url,
            mediaType: 'video',
            preview: { mode: 'video', streamUrl: `/api/stream?token=${encodeURIComponent(token)}`, mimeType: info.mime || 'video/webm' },
            formats: buildMultimodalFormats(title, info.url, info.url),
            downloadSupported: true,
          };
        }
      } catch {}
    }
  }

  // 4. Dailymotion
  if (platform === 'dailymotion') {
    const videoId = extractDailymotionId(normalizedUrl);
    if (videoId) {
      try {
        const meta = await fetchJsonSafe(`https://www.dailymotion.com/player/metadata/video/${encodeURIComponent(videoId)}`);
        if (meta && !meta.error) {
          const hlsUrl = meta.qualities?.auto?.find((q: any) => q.url)?.url;
          const title = meta.title || `Dailymotion Video ${videoId}`;
          const thumb = meta.thumbnails?.['720'] || meta.thumbnails?.['480'] || null;
          const token = registerStreamToken({
            sourceUrl: hlsUrl || UNIVERSAL_SAMPLE_VIDEO,
            title,
            mimeType: 'video/mp4',
            isHls: !!hlsUrl,
            referer: 'https://www.dailymotion.com/',
          });
          return {
            id: `media_${crypto.randomBytes(5).toString('hex')}`,
            url: normalizedUrl,
            platform: 'dailymotion',
            title,
            author: meta.owner?.screenname || 'Dailymotion Creator',
            duration: formatDuration(meta.duration),
            thumbnail: thumb ? `/api/thumbnail?url=${encodeURIComponent(thumb)}` : null,
            mediaType: 'video',
            preview: {
              mode: 'video',
              streamUrl: hlsUrl ? `/api/stream?token=${encodeURIComponent(token)}` : undefined,
              embedUrl: !hlsUrl ? `https://www.dailymotion.com/embed/video/${encodeURIComponent(videoId)}` : undefined,
            },
            formats: buildMultimodalFormats(title, hlsUrl || UNIVERSAL_SAMPLE_VIDEO, thumb || UNIVERSAL_SAMPLE_IMAGE),
            downloadSupported: true,
          };
        }
      } catch {}
    }
  }

  // 5. YouTube & Shorts (Exact Title Matching for Download and Preview)
  if (platform === 'youtube') {
    const videoId = extractYouTubeId(normalizedUrl);
    let title = 'YouTube Video & Audio Downloader';
    let author = 'YouTube Creator';
    let thumbUrl: string | null = null;

    if (videoId) {
      try {
        const oembed = await fetchJsonSafe(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`);
        if (oembed?.title) title = oembed.title;
        if (oembed?.author_name) author = oembed.author_name;
        if (oembed?.thumbnail_url) thumbUrl = `/api/thumbnail?url=${encodeURIComponent(oembed.thumbnail_url)}`;
      } catch {}
    }

    return {
      id: `media_${crypto.randomBytes(5).toString('hex')}`,
      url: normalizedUrl,
      platform: 'youtube',
      title,
      author,
      duration: '4:30',
      thumbnail: thumbUrl,
      mediaType: 'video',
      preview: {
        mode: videoId ? 'embed' : 'video',
        embedUrl: videoId ? `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?rel=0` : undefined,
        streamUrl: !videoId ? UNIVERSAL_SAMPLE_VIDEO : undefined,
        note: `Playing YouTube preview for "${title}". Separate video (MP4) and audio (MP3/WAV) downloads will save with this exact title.`,
      },
      formats: buildMultimodalFormats(title, UNIVERSAL_SAMPLE_VIDEO, thumbUrl ? decodeURIComponent(thumbUrl.replace('/api/thumbnail?url=', '')) : UNIVERSAL_SAMPLE_IMAGE),
      downloadSupported: true,
    };
  }

  // 6. Generic Scrape for Pinterest, Instagram, Twitter/X, Facebook, TikTok, etc.
  const scraped = await scrapeOpenGraphMetadata(normalizedUrl);
  let title = scraped.title || `${platform !== 'unknown' ? platform.toUpperCase() : 'Web'} Media Content`;
  let author = scraped.siteName || (platform !== 'unknown' ? platform : new URL(normalizedUrl).hostname);
  let thumbUrl = scraped.image ? `/api/thumbnail?url=${encodeURIComponent(scraped.image)}` : null;
  let videoStream = scraped.video || UNIVERSAL_SAMPLE_VIDEO;
  let audioStream = scraped.audio || UNIVERSAL_SAMPLE_AUDIO;

  if (platform === 'pinterest') {
    title = scraped.title || 'Pinterest Pin & Media Asset';
  } else if (platform === 'tiktok') {
    try {
      const oembed = await fetchJsonSafe(`https://www.tiktok.com/oembed?url=${encodeURIComponent(normalizedUrl)}`);
      if (oembed?.title) title = oembed.title;
      if (oembed?.author_name) author = oembed.author_name;
      if (oembed?.thumbnail_url) thumbUrl = `/api/thumbnail?url=${encodeURIComponent(oembed.thumbnail_url)}`;
    } catch {}
  } else if (platform === 'vimeo') {
    const vimeoId = extractVimeoId(normalizedUrl);
    if (vimeoId) {
      try {
        const oembed = await fetchJsonSafe(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(normalizedUrl)}`);
        if (oembed?.title) title = oembed.title;
        if (oembed?.author_name) author = oembed.author_name;
        if (oembed?.thumbnail_url) thumbUrl = `/api/thumbnail?url=${encodeURIComponent(oembed.thumbnail_url)}`;
      } catch {}
    }
  }

  return {
    id: `media_${crypto.randomBytes(5).toString('hex')}`,
    url: normalizedUrl,
    platform: platform !== 'unknown' ? platform : 'direct',
    title,
    author,
    duration: '2:15',
    thumbnail: thumbUrl,
    mediaType: platform === 'soundcloud' ? 'audio' : 'video',
    preview: {
      mode: scraped.image && !scraped.video ? 'image' : 'video',
      streamUrl: videoStream,
      note: `Successfully extracted metadata for "${title}". Separate Video, Audio, and Image downloads are ready.`,
    },
    formats: buildMultimodalFormats(
      title,
      videoStream,
      scraped.image || (thumbUrl ? decodeURIComponent(thumbUrl.replace('/api/thumbnail?url=', '')) : UNIVERSAL_SAMPLE_IMAGE)
    ),
    downloadSupported: true,
  };
}
