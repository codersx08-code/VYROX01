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
  platform: string;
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

export interface HistoryItem {
  id: string;
  title: string;
  platform: string;
  thumbnail: string | null;
  quality: string;
  timestamp: string;
  url: string;
}

export interface AdminSettings {
  rateLimitPerMinute: number;
  maxFileSizeMb: number;
  enableAudioExtraction: boolean;
  maintenanceMode: boolean;
}

export interface AdminStatsResponse {
  success: boolean;
  stats: {
    totalAnalyzed: number;
    totalDownloads: number;
    errorsCount: number;
    successRate: number;
    uptimeSeconds: number;
    ffmpegAvailable: boolean;
    tempCacheFiles: number;
    platformCounts: Record<string, number>;
    recentLogs: Array<{
      id: string;
      timestamp: string;
      platform: string;
      status: 'success' | 'error';
      title: string;
      note?: string;
    }>;
  };
  settings: AdminSettings;
}
