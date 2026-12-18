export type SupportedPlatform =
  | 'youtube'
  | 'instagram'
  | 'tiktok'
  | 'facebook'
  | 'pinterest'
  | 'reddit'
  | 'threads'
  | 'dailymotion'
  | 'vimeo'
  | 'archive'
  | 'wikimedia'
  | 'soundcloud'
  | 'direct'
  | 'unknown';

export function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function isDirectMediaExtension(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return /\.(mp4|webm|mov|m4v|ogv|mp3|wav|m4a|ogg|flac|aac|jpg|jpeg|png|webp|gif)$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function detectPlatform(urlStr: string): SupportedPlatform {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtu.be') {
      return 'youtube';
    }
    if (host === 'instagram.com' || host === 'instagr.am') {
      return 'instagram';
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      return 'tiktok';
    }
    if (host === 'facebook.com' || host === 'm.facebook.com' || host === 'fb.watch' || host === 'web.facebook.com') {
      return 'facebook';
    }
    if (host === 'pinterest.com' || host.endsWith('.pinterest.com') || host === 'pin.it') {
      return 'pinterest';
    }
    if (host === 'reddit.com' || host === 'old.reddit.com' || host === 'redd.it' || host === 'v.redd.it') {
      return 'reddit';
    }
    if (host === 'threads.net' || host === 'threads.com') {
      return 'threads';
    }
    if (host === 'dailymotion.com' || host === 'dai.ly' || host.endsWith('.dailymotion.com')) {
      return 'dailymotion';
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      return 'vimeo';
    }
    if (host === 'archive.org' || host.endsWith('.archive.org')) {
      return isDirectMediaExtension(urlStr) ? 'direct' : 'archive';
    }
    if (host === 'commons.wikimedia.org') {
      return parsed.pathname.startsWith('/wiki/') ? 'wikimedia' : (isDirectMediaExtension(urlStr) ? 'direct' : 'wikimedia');
    }
    if (host === 'upload.wikimedia.org') {
      return 'direct';
    }
    if (host === 'soundcloud.com' || host === 'on.soundcloud.com') {
      return 'soundcloud';
    }
    if (isDirectMediaExtension(urlStr)) {
      return 'direct';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function extractYouTubeId(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,15}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,15}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{6,15}$/.test(parts[1]) ? parts[1] : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function extractDailymotionId(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (host === 'dai.ly' && parts[0]) {
      return parts[0].split('_')[0];
    }
    const videoIdx = parts.indexOf('video');
    if (videoIdx !== -1 && parts[videoIdx + 1]) {
      return parts[videoIdx + 1].split('_')[0];
    }
    return null;
  } catch {
    return null;
  }
}

export function extractVimeoId(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const parts = parsed.pathname.split('/').filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i--) {
      if (/^\d+$/.test(parts[i])) {
        return parts[i];
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function extractArchiveId(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'details' || parts[0] === 'metadata' || parts[0] === 'download') && parts[1]) {
      return parts[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function extractWikimediaTitle(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const wikiIdx = parts.indexOf('wiki');
    if (wikiIdx !== -1 && parts[wikiIdx + 1]) {
      return decodeURIComponent(parts.slice(wikiIdx + 1).join('/'));
    }
    return null;
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number | string | undefined | null): string {
  const num = typeof bytes === 'string' ? parseInt(bytes, 10) : bytes;
  if (!num || !Number.isFinite(num) || num <= 0) return 'Variable';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = num;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatDuration(secondsInput: number | string | undefined | null): string {
  const total = typeof secondsInput === 'string' ? Math.round(parseFloat(secondsInput)) : Math.round(secondsInput || 0);
  if (!Number.isFinite(total) || total <= 0) return '0:00';
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function sanitizeFilename(name: string, fallback = 'vyrox-media'): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}
