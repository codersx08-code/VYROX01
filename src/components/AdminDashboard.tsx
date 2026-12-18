import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { AdminSettings, AdminStatsResponse } from '../types/media';
import { formatDuration } from '../utils/mediaParser';

interface AdminDashboardProps {
  data: AdminStatsResponse | null;
  loading: boolean;
  onRefresh: () => void;
  onSaveSettings: (next: AdminSettings) => Promise<void>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  data,
  loading,
  onRefresh,
  onSaveSettings,
}) => {
  const [draft, setDraft] = useState<AdminSettings | null>(data?.settings || null);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (data?.settings) {
      setDraft(data.settings);
    }
  }, [data?.settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    try {
      await onSaveSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  const stats = data?.stats;
  const maxPlatformCount = stats
    ? Math.max(1, ...Object.values(stats.platformCounts))
    : 1;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <ShieldCheck className="w-7 h-7 text-emerald-500" />
            Admin Operations Console
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Live extraction telemetry, transcoding health, and server rate-limit policies.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Telemetry
        </button>
      </div>

      {stats && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>URLs Analyzed</span>
                <Database className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-2xl font-bold font-mono-tabular mt-2">
                {stats.totalAnalyzed.toLocaleString()}
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Completed Downloads</span>
                <Activity className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-bold font-mono-tabular mt-2">
                {stats.totalDownloads.toLocaleString()}
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Success Rate</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-bold font-mono-tabular mt-2 text-emerald-500">
                {stats.successRate}%
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Transcoder &amp; Uptime</span>
                <Server className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-sm font-semibold mt-2.5 flex items-center justify-between font-mono-tabular">
                <span className={stats.ffmpegAvailable ? 'text-emerald-500' : 'text-amber-500'}>
                  {stats.ffmpegAvailable ? 'FFmpeg Ready' : 'FFmpeg Offline'}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {formatDuration(stats.uptimeSeconds)}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Platform usage */}
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-4">
              <h3 className="font-semibold text-base">Platform Requests</h3>
              <div className="space-y-3">
                {Object.entries(stats.platformCounts).map(([plat, count]) => (
                  <div key={plat} className="space-y-1">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="capitalize text-slate-700 dark:text-slate-300">{plat}</span>
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400">{count}</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-indigo-500 rounded-full"
                        style={{ width: `${Math.round((count / maxPlatformCount) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Settings form */}
            <form
              onSubmit={handleSave}
              className="lg:col-span-2 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-5"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-base flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-indigo-500" />
                  Runtime Policy Configuration
                </h3>
                <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                  Temp cache files: {stats.tempCacheFiles}
                </span>
              </div>

              {draft && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Rate Limit (requests / min / IP)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={draft.rateLimitPerMinute}
                      onChange={(e) =>
                        setDraft({ ...draft, rateLimitPerMinute: Number(e.target.value) })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono-tabular"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Max Download Size (MB)
                    </span>
                    <input
                      type="number"
                      min={10}
                      max={4096}
                      value={draft.maxFileSizeMb}
                      onChange={(e) =>
                        setDraft({ ...draft, maxFileSizeMb: Number(e.target.value) })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm font-mono-tabular"
                    />
                  </label>

                  <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.enableAudioExtraction}
                      onChange={(e) =>
                        setDraft({ ...draft, enableAudioExtraction: e.target.checked })
                      }
                      className="accent-indigo-600 w-4 h-4"
                    />
                    <span className="text-sm font-medium">Enable MP3 / WAV Audio Extraction</span>
                  </label>

                  <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.maintenanceMode}
                      onChange={(e) =>
                        setDraft({ ...draft, maintenanceMode: e.target.checked })
                      }
                      className="accent-indigo-600 w-4 h-4"
                    />
                    <span className="text-sm font-medium">Maintenance Mode</span>
                  </label>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </form>
          </div>

          {/* Recent Logs Table */}
          <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-4">
            <h3 className="font-semibold text-base">Recent Processing Activity</h3>
            {stats.recentLogs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No URLs analyzed in this server session yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="pb-2.5 font-medium">Time</th>
                      <th className="pb-2.5 font-medium">Platform</th>
                      <th className="pb-2.5 font-medium">Title / Details</th>
                      <th className="pb-2.5 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                    {stats.recentLogs.slice(0, 10).map((log) => (
                      <tr key={log.id} className="h-10">
                        <td className="py-2 font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap pr-4">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </td>
                        <td className="py-2 font-medium capitalize pr-4">{log.platform}</td>
                        <td className="py-2 truncate max-w-md pr-4">
                          {log.title}
                          {log.note ? ` — ${log.note}` : ''}
                        </td>
                        <td className="py-2 text-right font-medium">
                          <span className={log.status === 'success' ? 'text-emerald-500' : 'text-red-500'}>
                            {log.status === 'success' ? 'Success' : 'Failed'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
