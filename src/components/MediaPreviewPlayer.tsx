import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Maximize,
  Music,
  Pause,
  Play,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnalyzedMedia } from '../types/media';
import { formatDuration } from '../utils/mediaParser';

interface MediaPreviewPlayerProps {
  media: AnalyzedMedia;
  onRetry: () => void;
}

export const MediaPreviewPlayer: React.FC<MediaPreviewPlayerProps> = ({ media, onRetry }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setMediaError(null);
    setImgFailed(false);
  }, [media.id, media.preview.streamUrl]);

  const activeMediaEl = (): HTMLMediaElement | null => {
    return media.preview.mode === 'audio' ? audioRef.current : videoRef.current;
  };

  const togglePlay = async () => {
    const el = activeMediaEl();
    if (!el) return;
    try {
      if (el.paused) {
        await el.play();
        setIsPlaying(true);
      } else {
        el.pause();
        setIsPlaying(false);
      }
    } catch {
      setMediaError('Browser blocked playback or the media stream could not be decoded.');
    }
  };

  const toggleMute = () => {
    const el = activeMediaEl();
    if (!el) return;
    el.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVol = Number(e.target.value);
    setVolume(nextVol);
    const el = activeMediaEl();
    if (el) {
      el.volume = nextVol;
      el.muted = nextVol === 0;
      setIsMuted(nextVol === 0);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    const el = activeMediaEl();
    if (el) {
      el.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  };

  const handleFullscreen = () => {
    if (videoRef.current?.requestFullscreen) {
      videoRef.current.requestFullscreen();
    }
  };

  const { preview } = media;

  if (preview.mode === 'unavailable') {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/70 p-6 space-y-4">
        {media.thumbnail && !imgFailed ? (
          <div className="aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800">
            <img
              src={media.thumbnail}
              alt={media.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        ) : null}
        <div className="flex items-start gap-3 text-sm text-amber-700 dark:text-amber-300">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Direct playback preview is unavailable</p>
            <p className="text-slate-600 dark:text-slate-400">
              {preview.note || 'The source platform does not allow unauthenticated direct video playback.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (preview.mode === 'embed' && preview.embedUrl) {
    return (
      <div className="space-y-3">
        <div className="aspect-video w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black">
          <iframe
            key={preview.embedUrl}
            src={preview.embedUrl}
            title={`Preview: ${media.title}`}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          />
        </div>
        {preview.note && (
          <div className="flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span>{preview.note}</span>
            <a
              href={media.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
            >
              Open source <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </div>
    );
  }

  if (preview.mode === 'image' && preview.streamUrl) {
    return (
      <div className="aspect-video w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 flex items-center justify-center">
        {!imgFailed ? (
          <img
            src={preview.streamUrl}
            alt={media.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <div className="p-6 text-center text-sm text-slate-400">
            Image preview could not be loaded.
          </div>
        )}
      </div>
    );
  }

  if (preview.mode === 'audio' && preview.streamUrl) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/80 p-6 space-y-5">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-xl bg-indigo-600/15 text-indigo-500 flex items-center justify-center shrink-0 overflow-hidden">
            {media.thumbnail && !imgFailed ? (
              <img
                src={media.thumbnail}
                alt={media.title}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Music className="w-7 h-7" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-base text-slate-900 dark:text-slate-100 truncate">{media.title}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {media.author} · {media.duration}
            </p>
          </div>
        </div>

        <audio
          key={preview.streamUrl}
          ref={audioRef}
          src={preview.streamUrl}
          preload="metadata"
          onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
          onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)}
          onEnded={() => setIsPlaying(false)}
          onError={() => setMediaError('Audio stream could not be loaded from source.')}
        />

        {mediaError ? (
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-500">
            <span>{mediaError}</span>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500 text-white text-xs font-medium shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <input
              type="range"
              aria-label="Audio playback timeline"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              className="w-full accent-indigo-500 cursor-pointer"
            />
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                  className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                  {formatDuration(currentTime)} / {formatDuration(duration)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  aria-label="Audio volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-20 accent-indigo-500 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Native HTML5 Video Player (default for video)
  return (
    <div className="space-y-3">
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black aspect-video">
        <video
          key={preview.streamUrl}
          ref={videoRef}
          src={preview.streamUrl}
          poster={!imgFailed && media.thumbnail ? media.thumbnail : undefined}
          preload="metadata"
          playsInline
          onClick={togglePlay}
          onLoadedMetadata={() => setDuration(videoRef.current?.duration || 0)}
          onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onError={() => setMediaError('Video stream failed to load or format is unsupported.')}
          className="w-full h-full object-contain cursor-pointer"
        />

        {mediaError ? (
          <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center gap-3">
            <AlertCircle className="w-8 h-8 text-red-400" />
            <p className="text-sm text-slate-200 max-w-sm">{mediaError}</p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              <RefreshCw className="w-4 h-4" /> Retry Analysis
            </button>
          </div>
        ) : (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-4 space-y-2">
            <input
              type="range"
              aria-label="Video playback timeline"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              className="w-full h-1.5 accent-indigo-500 cursor-pointer"
            />
            <div className="flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause video' : 'Play video'}
                  className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  aria-label="Video volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="hidden sm:block w-20 accent-indigo-500 cursor-pointer"
                />
                <span className="text-xs font-mono-tabular text-slate-200 ml-1">
                  {formatDuration(currentTime)} / {formatDuration(duration)}
                </span>
              </div>

              <button
                type="button"
                onClick={handleFullscreen}
                aria-label="Fullscreen video"
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
              >
                <Maximize className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Play the media preview above to verify it matches the content you want before clicking Download Now.
      </p>
    </div>
  );
};
