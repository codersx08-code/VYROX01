import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Music,
  RefreshCw,
  Video,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { AnalyzedMedia, DownloadOption } from '../types/media';
import { formatBytes, sanitizeFilename } from '../utils/mediaParser';

interface DownloadPanelProps {
  media: AnalyzedMedia;
  selectedFormat: DownloadOption | null;
  onSelectFormat: (fmt: DownloadOption) => void;
  onDownloadComplete: (fmt: DownloadOption) => void;
  onToast: (msg: string) => void;
}

export const DownloadPanel: React.FC<DownloadPanelProps> = ({
  media,
  selectedFormat,
  onSelectFormat,
  onDownloadComplete,
  onToast,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  const parseFilenameFromHeader = (headerVal: string | null, fallbackExt: string): string => {
    if (headerVal) {
      const match = headerVal.match(/filename="([^"]+)"/i);
      if (match?.[1]) return match[1];
    }
    return `${sanitizeFilename(media.title, 'vyrox-media')}.${fallbackExt.toLowerCase()}`;
  };

  const handleManualDownload = async () => {
    if (!selectedFormat || downloading) return;

    setDownloading(true);
    setProgress(null);
    setDownloadedBytes(0);
    setDownloadError(null);
    setCompleted(false);

    const params = new URLSearchParams({
      token: selectedFormat.token,
      targetFormat: selectedFormat.targetFormat,
      quality: selectedFormat.targetQuality || 'original',
    });
    const downloadEndpoint = `/api/download?${params.toString()}`;

    try {
      const res = await fetch(downloadEndpoint);
      if (!res.ok) {
        let message = `Download failed (HTTP ${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson?.error) message = errJson.error;
        } catch {}
        throw new Error(message);
      }

      const contentLength = Number(res.headers.get('content-length') || 0);
      const filename = parseFilenameFromHeader(
        res.headers.get('content-disposition'),
        selectedFormat.format
      );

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
        const mime = res.headers.get('content-type') || 'application/octet-stream';
        blob = new Blob(chunks as BlobPart[], { type: mime });
      } else {
        blob = await res.blob();
      }

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);

      setProgress(100);
      setCompleted(true);
      confetti({ particleCount: 75, spread: 70, origin: { y: 0.65 } });
      onToast(`Saved ${filename}`);
      onDownloadComplete(selectedFormat);
    } catch (err: any) {
      setDownloadError(err?.message || 'Unable to complete the file download.');
    } finally {
      setDownloading(false);
    }
  };

  if (!media.downloadSupported || media.formats.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 space-y-3">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <h4 className="font-semibold text-base text-slate-900 dark:text-slate-100">
              Direct File Download Restricted by Source Platform
            </h4>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {media.restrictionReason ||
                'This platform blocks unauthenticated raw file downloads. VYROX never fabricates download links or bypasses access controls.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Select Format &amp; Resolution
        </h4>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Downloads start only after you confirm and click Download Now.
        </p>
      </div>

      <div className="space-y-2.5" role="radiogroup" aria-label="Download quality options">
        {media.formats.map((fmt) => {
          const isSelected = selectedFormat?.id === fmt.id;
          return (
            <button
              key={fmt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => {
                onSelectFormat(fmt);
                setCompleted(false);
                setDownloadError(null);
              }}
              className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                isSelected
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`p-2 rounded-lg shrink-0 ${
                    fmt.type === 'video'
                      ? 'bg-indigo-500/15 text-indigo-500'
                      : fmt.type === 'audio'
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {fmt.type === 'video' ? (
                    <Video className="w-4 h-4" />
                  ) : fmt.type === 'audio' ? (
                    <Music className="w-4 h-4" />
                  ) : (
                    <ImageIcon className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                    {fmt.quality}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {fmt.format} · {fmt.resolution} · {fmt.size}
                  </div>
                </div>
              </div>
              <div
                className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-500 text-white'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                {isSelected && <Check className="w-3 h-3" />}
              </div>
            </button>
          );
        })}
      </div>

      {downloadError && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-3 text-xs text-red-500">
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={handleManualDownload}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500 text-white font-semibold shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {downloading ? (
        <div className="p-4 rounded-xl border border-indigo-500/30 bg-indigo-500/10 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200 font-mono-tabular">
            <span>
              {selectedFormat?.targetFormat !== 'original'
                ? `Converting & downloading ${selectedFormat?.format}...`
                : 'Downloading directly to your device...'}
            </span>
            <span>{progress !== null ? `${progress}%` : formatBytes(downloadedBytes)}</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all duration-150"
              style={{ width: `${progress ?? 50}%` }}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleManualDownload}
          disabled={!selectedFormat}
          className="w-full py-3.5 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
        >
          {completed ? <CheckCircle2 className="w-4 h-4" /> : <Download className="w-4 h-4" />}
          <span>
            {completed
              ? `Download Again (${selectedFormat?.format})`
              : `DOWNLOAD NOW (${selectedFormat?.quality || 'Select format'})`}
          </span>
        </button>
      )}
    </div>
  );
};
