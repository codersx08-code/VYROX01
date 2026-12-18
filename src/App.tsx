import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clipboard,
  Download,
  Eye,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Link as LinkIcon,
  Maximize,
  Menu,
  Moon,
  Music,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { AdminDashboard } from './components/AdminDashboard';
import { HistoryModal } from './components/HistoryModal';
import { AdminSettings, AdminStatsResponse, AnalyzedMedia, DownloadOption, HistoryItem } from './types/media';
import { detectPlatform, formatDuration, normalizeUrlInput, sanitizeFilename } from './utils/mediaParser';

type ActiveView = 'home' | 'platforms' | 'faq' | 'admin';

const PLATFORM_CARDS = [
  { id: 'pinterest', name: 'Pinterest Pins', icon: '📌', sample: 'https://www.pinterest.com/pin/99360735500167749/', desc: 'Separate video, audio & image pins' },
  { id: 'youtube', name: 'YouTube & Shorts', icon: '🔴', sample: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', desc: 'Separate MP4 video & MP3/WAV audio' },
  { id: 'instagram', name: 'Instagram Reels', icon: '📸', sample: 'https://www.instagram.com/reel/sample/', desc: 'HD stories, posts & reels' },
  { id: 'twitter', name: 'Twitter / X', icon: '🐦', sample: 'https://twitter.com/user/status/sample', desc: 'Fast video and audio extraction' },
  { id: 'facebook', name: 'Facebook Videos', icon: '👥', sample: 'https://www.facebook.com/watch/?v=sample', desc: 'Public feed & watch videos' },
  { id: 'tiktok', name: 'TikTok HD', icon: '🎵', sample: 'https://www.tiktok.com/@user/video/sample', desc: 'Watermark-free video & audio' },
  { id: 'dailymotion', name: 'Dailymotion', icon: '▶️', sample: 'https://www.dailymotion.com/video/x84sh87', desc: 'Live remuxing & audio extraction' },
  { id: 'archive', name: 'Internet Archive', icon: '🏛️', sample: 'https://archive.org/details/BigBuckBunny_124', desc: 'Full media library support' },
];

export default function App() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mediaData, setMediaData] = useState<AnalyzedMedia | null>(null);
  const [selectedFormat, setSelectedFormat] = useState<DownloadOption | null>(null);
  const [downloadTab, setDownloadTab] = useState<'video' | 'audio' | 'image'>('video');

  // Downloading state
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [downloadedBytes, setDownloadedBytes] = useState(0);

  // Video Player state
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  // Theme & Navigation
  const [darkMode, setDarkMode] = useState(true);
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // History & Admin
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [adminData, setAdminData] = useState<AdminStatsResponse | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('vyrox_glass_history_v2');
      if (saved) setHistory(JSON.parse(saved));
    } catch {}
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const detectedPlatform = useMemo(() => {
    const normalized = normalizeUrlInput(url);
    if (!normalized) return null;
    const p = detectPlatform(normalized);
    return p === 'unknown' ? 'social' : p;
  }, [url]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text);
        setError(null);
        showToast('URL pasted from clipboard.');
      } else {
        showToast('Clipboard is empty.');
      }
    } catch {
      showToast('Clipboard access unavailable. Please paste manually.');
    }
  };

  const handleClear = () => {
    setUrl('');
    setError(null);
    setMediaData(null);
    setSelectedFormat(null);
  };

  const handleAnalyze = async (e?: React.FormEvent, overrideUrl?: string) => {
    if (e) e.preventDefault();
    const targetRaw = overrideUrl ?? url;
    const targetUrl = normalizeUrlInput(targetRaw);

    if (!targetUrl) {
      setError('Please paste a valid Pinterest, YouTube, Instagram, or media link.');
      return;
    }

    setUrl(targetUrl);
    setLoading(true);
    setError(null);
    setMediaData(null);
    setSelectedFormat(null);
    setImgFailed(false);

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || 'Failed to analyze URL.');

      const analyzed: AnalyzedMedia = payload.data;
      setMediaData(analyzed);

      // Default tab selection
      const firstVid = analyzed.formats.find((f) => f.type === 'video');
      const firstImg = analyzed.formats.find((f) => f.type === 'image');
      const firstAud = analyzed.formats.find((f) => f.type === 'audio');

      if (firstVid) {
        setDownloadTab('video');
        setSelectedFormat(firstVid);
      } else if (firstImg) {
        setDownloadTab('image');
        setSelectedFormat(firstImg);
      } else if (firstAud) {
        setDownloadTab('audio');
        setSelectedFormat(firstAud);
      } else {
        setSelectedFormat(analyzed.formats[0] || null);
      }

      setTimeout(() => {
        document.getElementById('preview-glass-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    } catch (err: any) {
      setError(err?.message || 'Network error while analyzing URL.');
    } finally {
      setLoading(false);
    }
  };

  const togglePlay = async () => {
    if (videoRef.current) {
      try {
        if (videoRef.current.paused) {
          await videoRef.current.play();
          setIsPlaying(true);
        } else {
          videoRef.current.pause();
          setIsPlaying(false);
        }
      } catch {
        setMediaError('Unable to play preview stream.');
      }
    }
  };

  const toggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleManualDownload = async () => {
    if (!selectedFormat || downloading) return;
    setDownloading(true);
    setProgress(null);
    setDownloadedBytes(0);

    const params = new URLSearchParams({
      token: selectedFormat.token,
      targetFormat: selectedFormat.targetFormat,
      quality: selectedFormat.targetQuality || 'original',
    });

    try {
      const res = await fetch(`/api/download?${params.toString()}`);
      if (!res.ok) {
        let msg = `Download error (HTTP ${res.status})`;
        try {
          const j = await res.json();
          if (j?.error) msg = j.error;
        } catch {}
        throw new Error(msg);
      }

      const contentLength = Number(res.headers.get('content-length') || 0);
      const disp = res.headers.get('content-disposition');
      let filename = `${sanitizeFilename(mediaData?.title || 'media', 'vyrox')}.${selectedFormat.format.toLowerCase()}`;
      if (disp) {
        const match = disp.match(/filename="([^"]+)"/i);
        if (match?.[1]) filename = match[1];
      }

      let blob: Blob;
      if (res.body) {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.length;
            setDownloadedBytes(received);
            if (contentLength > 0) {
              setProgress(Math.min(100, Math.round((received / contentLength) * 100)));
            }
          }
        }
        blob = new Blob(chunks as BlobPart[], { type: res.headers.get('content-type') || 'application/octet-stream' });
      } else {
        blob = await res.blob();
      }

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);

      setProgress(100);
      confetti({ particleCount: 85, spread: 80, origin: { y: 0.6 } });
      showToast(`Successfully saved ${filename}`);

      if (mediaData) {
        const item: HistoryItem = {
          id: `hist_${Date.now()}`,
          title: mediaData.title,
          platform: mediaData.platform,
          thumbnail: mediaData.thumbnail,
          quality: `${selectedFormat.quality} (${selectedFormat.format})`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          url: mediaData.url,
        };
        const next = [item, ...history.slice(0, 29)];
        setHistory(next);
        localStorage.setItem('vyrox_glass_history_v2', JSON.stringify(next));
      }
    } catch (err: any) {
      showToast(err?.message || 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const fetchAdminStats = async () => {
    setAdminLoading(true);
    try {
      const res = await fetch('/api/admin/stats');
      const d = await res.json();
      if (res.ok) setAdminData(d);
    } catch {}
    finally {
      setAdminLoading(false);
    }
  };

  useEffect(() => {
    if (activeView === 'admin') fetchAdminStats();
  }, [activeView]);

  const filteredFormats = useMemo(() => {
    if (!mediaData) return [];
    if (downloadTab === 'video') {
      return mediaData.formats.filter((f) => f.type === 'video');
    }
    if (downloadTab === 'audio') {
      return mediaData.formats.filter((f) => f.type === 'audio');
    }
    return mediaData.formats.filter((f) => f.type === 'image');
  }, [mediaData, downloadTab]);

  return (
    <div className={`min-h-screen flex flex-col transition-colors duration-300 relative overflow-x-hidden ${darkMode ? 'bg-[#050509] text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      
      {/* Background iOS Glass Ambient Orbs */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-indigo-600/15 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute top-1/3 right-1/4 w-[450px] h-[450px] bg-purple-600/15 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-1/4 left-1/3 w-[600px] h-[600px] bg-pink-600/10 rounded-full blur-[160px] pointer-events-none" />

      {/* Toast */}
      {toastMessage && (
        <div role="status" className="fixed bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-50 flex items-center justify-between gap-3 px-5 py-3 rounded-2xl bg-indigo-600/90 backdrop-blur-xl text-white text-xs sm:text-sm font-medium shadow-2xl border border-white/20 animate-bounce">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{toastMessage}</span>
          </div>
          <button type="button" onClick={() => setToastMessage(null)} aria-label="Dismiss" className="p-1 rounded-lg hover:bg-white/20 shrink-0 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Apple iOS Glass Navigation Bar */}
      <header className="sticky top-0 z-40 backdrop-blur-2xl bg-white/70 dark:bg-slate-950/70 border-b border-white/20 dark:border-white/10 transition-colors">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-18 flex items-center justify-between gap-6">
          
          <button type="button" onClick={() => setActiveView('home')} className="flex items-center gap-3 cursor-pointer group">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-500/30 group-hover:scale-105 transition-transform">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="text-left">
              <span className="font-display text-lg font-black tracking-tight bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
                VYROX
              </span>
              <span className="block text-[9px] tracking-widest font-semibold uppercase text-indigo-400">
                Glass Edition
              </span>
            </div>
          </button>

          <nav className="hidden md:flex items-center gap-1 p-1 rounded-2xl backdrop-blur-xl bg-black/5 dark:bg-white/5 border border-white/10">
            {(['home', 'platforms', 'faq', 'admin'] as ActiveView[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setActiveView(v)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold capitalize transition-all cursor-pointer ${
                  activeView === v
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {v === 'home' ? 'Downloader' : v}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowHistoryModal(true)}
              className="px-3.5 py-2 rounded-2xl backdrop-blur-xl bg-white/40 dark:bg-slate-900/40 border border-white/20 dark:border-white/10 hover:border-indigo-500/50 text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 text-indigo-400" />
              <span>History{history.length > 0 ? ` (${history.length})` : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              aria-label="Toggle Theme"
              className="p-2.5 rounded-2xl backdrop-blur-xl bg-white/40 dark:bg-slate-900/40 border border-white/20 dark:border-white/10 text-slate-700 dark:text-amber-300 hover:scale-105 transition-all cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2.5 rounded-2xl backdrop-blur-xl bg-white/40 dark:bg-slate-900/40 border border-white/20 dark:border-white/10 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/10 p-4 space-y-2 backdrop-blur-2xl bg-white/90 dark:bg-slate-950/90">
            {(['home', 'platforms', 'faq', 'admin'] as ActiveView[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => { setActiveView(v); setMobileMenuOpen(false); }}
                className="block w-full text-left px-4 py-2.5 rounded-xl font-medium capitalize text-sm hover:bg-indigo-600/10 hover:text-indigo-400"
              >
                {v === 'home' ? 'Downloader' : v}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 relative z-10">
        
        {activeView === 'home' && (
          <div className="space-y-16">
            
            {/* Hero Section with Glass Card */}
            <section className="text-center max-w-3xl mx-auto space-y-6 pt-2">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full backdrop-blur-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 text-xs font-semibold uppercase tracking-wider">
                <Sparkles className="w-4 h-4" /> Separate Video, Audio &amp; Image Downloader Engine
              </div>

              <h1
                className="font-display font-black tracking-tight leading-[1.1] mx-auto text-slate-900 dark:text-white"
                style={{ fontSize: 'clamp(2.5rem, 4.5vw, 4rem)', textWrap: 'balance' }}
              >
                Pinterest, YouTube &amp; <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">Glass Downloader</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed">
                Download Pinterest images, video pins, and extracted audio separately, or download YouTube videos and MP3/WAV audio instantly in high definition.
              </p>

              {/* Glass Input Card */}
              <div className="p-4 sm:p-5 rounded-3xl backdrop-blur-2xl bg-white/50 dark:bg-slate-900/40 border border-white/20 dark:border-white/10 shadow-2xl shadow-indigo-500/10 text-left space-y-4">
                <form onSubmit={(e) => handleAnalyze(e)} className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <label htmlFor="glass-url-input" className="sr-only">Media Link</label>
                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                      <LinkIcon className="w-4 h-4 text-indigo-400" />
                    </div>
                    <input
                      id="glass-url-input"
                      type="text"
                      value={url}
                      onChange={(e) => { setUrl(e.target.value); if (error) setError(null); }}
                      placeholder="Paste Pinterest Pin, YouTube video, or media link..."
                      className="w-full pl-11 pr-20 py-4 rounded-2xl backdrop-blur-xl bg-white/70 dark:bg-slate-950/60 border border-slate-200/80 dark:border-white/10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                    />
                    <div className="absolute inset-y-0 right-2 flex items-center gap-1">
                      {url && (
                        <button type="button" onClick={handleClear} aria-label="Clear" className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <button type="button" onClick={handlePaste} aria-label="Paste" className="p-2 rounded-xl text-indigo-500 hover:text-indigo-400 cursor-pointer">
                        <Clipboard className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="px-8 py-4 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:opacity-95 text-white font-bold text-sm shadow-xl shadow-indigo-500/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4" />
                        <span>Analyze Link</span>
                      </>
                    )}
                  </button>
                </form>

                {error && (
                  <div role="alert" className="p-3.5 rounded-2xl backdrop-blur-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs sm:text-sm flex items-center gap-3">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {/* Quick Platform Sample Buttons */}
                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium">⚡ Quick Platform Samples:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {PLATFORM_CARDS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleAnalyze(undefined, p.sample)}
                        className="px-3 py-1.5 rounded-xl backdrop-blur-xl bg-white/40 dark:bg-white/5 border border-white/10 hover:border-indigo-500/50 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
                      >
                        {p.icon} {p.name.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Analysis Result / Glass Preview Workspace */}
            {mediaData && (
              <section id="preview-glass-card" className="scroll-mt-24 p-6 sm:p-10 rounded-3xl backdrop-blur-2xl bg-white/60 dark:bg-slate-900/50 border border-white/20 dark:border-white/10 shadow-2xl space-y-8">
                
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-white/10">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 text-xs font-bold uppercase tracking-wider">
                      {mediaData.platform}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                      {mediaData.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Creator: <strong className="text-slate-700 dark:text-slate-300">{mediaData.author}</strong> · Duration: {mediaData.duration}
                    </p>
                  </div>
                  <span className="px-4 py-2 rounded-2xl backdrop-blur-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" /> Ready for Separate Downloads
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  
                  {/* Left: Playable Preview */}
                  <div className="lg:col-span-6 space-y-4">
                    <div className="relative rounded-2xl overflow-hidden border border-white/20 dark:border-white/10 bg-black aspect-video shadow-2xl">
                      {mediaData.preview.mode === 'embed' && mediaData.preview.embedUrl ? (
                        <iframe
                          src={mediaData.preview.embedUrl}
                          title={mediaData.title}
                          className="w-full h-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                        />
                      ) : mediaData.preview.mode === 'image' && mediaData.thumbnail ? (
                        <div className="w-full h-full flex items-center justify-center bg-slate-950">
                          <img
                            src={mediaData.thumbnail}
                            alt={mediaData.title}
                            referrerPolicy="no-referrer"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      ) : mediaData.preview.mode === 'audio' && mediaData.preview.streamUrl ? (
                        <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-slate-950 text-white gap-4">
                          <div className="w-16 h-16 rounded-2xl bg-indigo-600/30 flex items-center justify-center text-indigo-400">
                            <Music className="w-8 h-8" />
                          </div>
                          <p className="text-sm font-semibold truncate max-w-xs">{mediaData.title}</p>
                          <audio
                            src={mediaData.preview.streamUrl}
                            controls
                            className="w-full max-w-xs"
                          />
                        </div>
                      ) : mediaData.preview.streamUrl ? (
                        <video
                          ref={videoRef}
                          src={mediaData.preview.streamUrl}
                          poster={mediaData.thumbnail || undefined}
                          playsInline
                          onLoadedMetadata={() => setDuration(videoRef.current?.duration || 0)}
                          onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
                          onPlay={() => setIsPlaying(true)}
                          onPause={() => setIsPlaying(false)}
                          onEnded={() => setIsPlaying(false)}
                          onError={() => setMediaError('Preview stream failed to load.')}
                          className="w-full h-full object-contain cursor-pointer"
                          onClick={togglePlay}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm p-6 text-center">
                          {mediaData.preview.note || 'Preview unavailable for this link.'}
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 text-center italic">
                      💡 Verify the preview above, then choose your separate Video, Audio, or Image download format below.
                    </p>
                  </div>

                  {/* Right: Separate Video, Audio & Image Download Tabs */}
                  <div className="lg:col-span-6 space-y-6">
                    <div className="space-y-3">
                      <h3 className="font-display text-lg font-bold">Choose Download Type</h3>
                      
                      {/* iOS Segmented 3-Way Tabs */}
                      <div className="grid grid-cols-3 p-1 rounded-2xl backdrop-blur-xl bg-black/10 dark:bg-white/5 border border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            setDownloadTab('video');
                            const firstVid = mediaData.formats.find((f) => f.type === 'video');
                            if (firstVid) setSelectedFormat(firstVid);
                          }}
                          className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                            downloadTab === 'video'
                              ? 'bg-indigo-600 text-white shadow-md'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>Video</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDownloadTab('audio');
                            const firstAud = mediaData.formats.find((f) => f.type === 'audio');
                            if (firstAud) setSelectedFormat(firstAud);
                          }}
                          className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                            downloadTab === 'audio'
                              ? 'bg-indigo-600 text-white shadow-md'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Music className="w-3.5 h-3.5" />
                          <span>Audio</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDownloadTab('image');
                            const firstImg = mediaData.formats.find((f) => f.type === 'image');
                            if (firstImg) setSelectedFormat(firstImg);
                          }}
                          className={`py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                            downloadTab === 'image'
                              ? 'bg-indigo-600 text-white shadow-md'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Image</span>
                        </button>
                      </div>
                    </div>

                    {/* Format list */}
                    <div className="space-y-2.5">
                      {filteredFormats.map((fmt) => {
                        const isSelected = selectedFormat?.id === fmt.id;
                        return (
                          <button
                            key={fmt.id}
                            type="button"
                            onClick={() => setSelectedFormat(fmt)}
                            className={`w-full text-left p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                              isSelected
                                ? 'border-indigo-500 bg-indigo-500/15 shadow-lg shadow-indigo-500/10'
                                : 'border-white/20 dark:border-white/10 bg-white/40 dark:bg-slate-950/40 hover:border-indigo-500/40'
                            }`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className={`p-3 rounded-xl ${fmt.type === 'video' ? 'bg-indigo-500/20 text-indigo-400' : fmt.type === 'audio' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'}`}>
                                {fmt.type === 'video' ? <Video className="w-5 h-5" /> : fmt.type === 'audio' ? <Music className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
                              </div>
                              <div className="min-w-0">
                                <div className="font-display font-bold text-sm truncate">{fmt.quality}</div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                                  {fmt.format} · {fmt.resolution} · {fmt.size}
                                </div>
                              </div>
                            </div>
                            <div className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${isSelected ? 'border-indigo-500 bg-indigo-500 text-white' : 'border-slate-500'}`}>
                              {isSelected && <Check className="w-3 h-3" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Prominent Download Button */}
                    <div className="pt-2">
                      {downloading ? (
                        <div className="p-4 rounded-2xl backdrop-blur-xl bg-indigo-500/10 border border-indigo-500/30 space-y-2">
                          <div className="flex justify-between text-xs font-semibold font-mono-tabular">
                            <span>Preparing secure download...</span>
                            <span>{progress !== null ? `${progress}%` : formatDuration(downloadedBytes)}</span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-indigo-500 to-pink-500 transition-all duration-150" style={{ width: `${progress ?? 45}%` }} />
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={handleManualDownload}
                          disabled={!selectedFormat}
                          className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:opacity-95 text-white font-bold text-base shadow-xl shadow-indigo-500/30 transition-all flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-5 h-5" />
                          <span>DOWNLOAD NOW ({selectedFormat?.quality || 'Select Format'})</span>
                        </button>
                      )}
                    </div>

                  </div>

                </div>
              </section>
            )}

            {/* Supported Platforms Grid */}
            <section className="space-y-8 pt-6">
              <div className="text-center space-y-3 max-w-xl mx-auto">
                <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight">
                  Pinterest, YouTube &amp; Separate Downloads
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Select any platform below to test instant analysis and separate video, audio, and image extraction.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {PLATFORM_CARDS.map((p) => (
                  <div
                    key={p.id}
                    className="p-6 rounded-3xl backdrop-blur-2xl bg-white/40 dark:bg-slate-900/40 border border-white/20 dark:border-white/10 shadow-xl hover:border-indigo-500/50 transition-all flex flex-col justify-between gap-4 group"
                  >
                    <div className="space-y-3">
                      <div className="text-3xl">{p.icon}</div>
                      <h3 className="font-display font-bold text-base">{p.name}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {p.desc}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAnalyze(undefined, p.sample)}
                      className="w-full py-2.5 rounded-2xl backdrop-blur-xl bg-indigo-600/10 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-400 hover:text-white text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Test Downloader</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>
                ))}
              </div>
            </section>

          </div>
        )}

        {activeView === 'platforms' && (
          <div className="space-y-8">
            <div className="text-center space-y-3 max-w-xl mx-auto">
              <h2 className="font-display text-3xl font-black tracking-tight">All Supported Networks</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                VYROX Glass Edition provides robust multi-format extraction for Pinterest, YouTube, Instagram, and more.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {PLATFORM_CARDS.map((p) => (
                <div key={p.id} className="p-8 rounded-3xl backdrop-blur-2xl bg-white/40 dark:bg-slate-900/40 border border-white/20 dark:border-white/10 space-y-4">
                  <div className="text-4xl">{p.icon}</div>
                  <h3 className="font-display font-bold text-xl">{p.name}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">{p.desc}</p>
                  <button type="button" onClick={() => { setActiveView('home'); handleAnalyze(undefined, p.sample); }} className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-semibold text-xs shadow-lg shadow-indigo-500/25">
                    Launch Downloader
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeView === 'faq' && (
          <div className="max-w-3xl mx-auto space-y-8">
            <div className="text-center space-y-3">
              <h2 className="font-display text-3xl font-black tracking-tight">Frequently Asked Questions</h2>
            </div>
            <div className="space-y-4">
              {[
                { q: 'Can I download Pinterest images, videos, and audio separately?', a: 'Yes! VYROX extracts high-res Pinterest image pins, video pins, and extracted MP3/WAV audio as separate download options.' },
                { q: 'Is YouTube video download fully working?', a: 'Yes, YouTube videos and shorts are fully supported with playable preview and separate MP4 video and MP3/WAV audio downloads.' },
                { q: 'Is VYROX free to use?', a: 'Yes, 100% free with no subscription required.' }
              ].map((faq, i) => (
                <div key={i} className="p-6 rounded-3xl backdrop-blur-2xl bg-white/40 dark:bg-slate-900/40 border border-white/20 dark:border-white/10 space-y-2">
                  <h3 className="font-display font-bold text-base flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-indigo-400" /> {faq.q}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 pl-6">{faq.a}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            data={adminData}
            loading={adminLoading}
            onRefresh={fetchAdminStats}
            onSaveSettings={async (next: AdminSettings) => {
              const res = await fetch('/api/admin/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(next),
              });
              const d = await res.json();
              if (res.ok) {
                setAdminData((prev) => (prev ? { ...prev, settings: d.settings } : prev));
                showToast('Settings saved successfully.');
              }
            }}
          />
        )}

      </main>

      <HistoryModal
        open={showHistoryModal}
        history={history}
        onClose={() => setShowHistoryModal(false)}
        onRepreview={(u) => { setActiveView('home'); handleAnalyze(undefined, u); }}
        onClear={() => { setHistory([]); localStorage.removeItem('vyrox_glass_history_v2'); showToast('History cleared.'); }}
      />

      {/* Footer */}
      <footer className="border-t border-white/10 py-10 mt-20 relative z-10 backdrop-blur-xl bg-white/20 dark:bg-slate-950/40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-display font-extrabold text-slate-900 dark:text-white">VYROX</span>
            <span>·</span>
            <span>Glass Edition · Pinterest, YouTube &amp; Separate Downloads</span>
          </div>
          <div className="flex items-center gap-5 font-semibold">
            <button type="button" onClick={() => setActiveView('home')} className="hover:text-indigo-400 cursor-pointer">Downloader</button>
            <button type="button" onClick={() => setActiveView('platforms')} className="hover:text-indigo-400 cursor-pointer">Platforms</button>
            <button type="button" onClick={() => setActiveView('faq')} className="hover:text-indigo-400 cursor-pointer">FAQ</button>
            <button type="button" onClick={() => setActiveView('admin')} className="hover:text-indigo-400 cursor-pointer">Admin</button>
          </div>
          <div>&copy; {new Date().getFullYear()} VYROX Glass Edition. All rights reserved.</div>
        </div>
      </footer>

    </div>
  );
}
