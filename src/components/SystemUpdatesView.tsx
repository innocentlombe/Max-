import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Database,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  SystemUpdateRecord,
  SystemUpdatesStatusPayload,
} from '../types.ts';
import {
  fetchSystemUpdates,
  publishSystemUpdateRecord,
} from '../lib/api.ts';
import {
  applySystemUpdateAndReload,
  inspectAndCheckServiceWorkerUpdate,
  type ServiceWorkerStateLabel,
} from '../lib/system-refresh.ts';

interface SystemUpdatesViewProps {
  isOwner: boolean;
  isOnline: boolean;
  onUpdatePublished?: (release: SystemUpdateRecord) => void;
  onRefreshDashboard?: () => void;
}

function suggestNextVersionTag(currentTag: string): string {
  const trimmed = currentTag.trim();
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (match) {
    const nextNum = Number.parseInt(match[2], 10) + 1;
    return `${match[1]}${nextNum}`;
  }
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `v${yyyy}.${mm}.${dd}.1`;
}

function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0m';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-ZM', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function describeSwState(state: ServiceWorkerStateLabel): string {
  switch (state) {
    case 'waiting':
      return 'New Build Ready';
    case 'installing':
      return 'Downloading Update';
    case 'active':
      return 'Synced & Active';
    case 'unsupported':
      return 'Browser Mode';
    default:
      return 'Live Network';
  }
}

export const SystemUpdatesView: React.FC<SystemUpdatesViewProps> = ({
  isOwner,
  isOnline,
  onUpdatePublished,
  onRefreshDashboard,
}) => {
  const [statusData, setStatusData] = useState<SystemUpdatesStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [swState, setSwState] = useState<ServiceWorkerStateLabel>('active');

  const [versionTag, setVersionTag] = useState('');
  const [title, setTitle] = useState('');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [isMandatory, setIsMandatory] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const loadUpdates = useCallback(
    async (withSwCheck = false) => {
      if (!isOwner) {
        setLoading(false);
        return;
      }
      if (withSwCheck) setChecking(true);
      setErrorMsg(null);

      try {
        const [payload, swCheck] = await Promise.all([
          fetchSystemUpdates(),
          inspectAndCheckServiceWorkerUpdate(),
        ]);
        setStatusData(payload);
        setSwState(swCheck.swState);
        setVersionTag((prev) =>
          prev ? prev : suggestNextVersionTag(payload.latest.versionTag)
        );
        if (withSwCheck) {
          setNoticeMsg(
            swCheck.hasWaitingWorker
              ? `Update package ready in browser alongside release ${payload.latest.versionTag}. Click Apply & Reload to activate.`
              : `System checked — running latest release ${payload.latest.versionTag}.`
          );
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to check system update status.'
        );
      } finally {
        setLoading(false);
        setChecking(false);
      }
    },
    [isOwner]
  );

  useEffect(() => {
    void loadUpdates(false);
  }, [loadUpdates]);

  if (!isOwner) {
    return (
      <section className="border border-zinc-800 bg-[#111114] p-8 text-center space-y-3">
        <ShieldAlert className="mx-auto h-7 w-7 text-[#D4AF37]" />
        <h2 className="font-display text-lg font-semibold text-zinc-100">
          CEO / Owner Authority Required
        </h2>
        <p className="mx-auto max-w-md text-xs text-zinc-400">
          System version publishing and enterprise update broadcasts are strictly restricted to
          the Admin account.
        </p>
      </section>
    );
  }

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || publishing) return;
    setErrorMsg(null);
    setNoticeMsg(null);

    const cleanVersion = versionTag.trim();
    const cleanTitle = title.trim();
    const cleanNotes = releaseNotes.trim();
    if (cleanVersion.length < 2 || cleanTitle.length < 3 || cleanNotes.length < 4) {
      setErrorMsg('Enter a valid version tag, update title, and release notes.');
      return;
    }

    setPublishing(true);
    try {
      const result = await publishSystemUpdateRecord({
        versionTag: cleanVersion,
        title: cleanTitle,
        releaseNotes: cleanNotes,
        isMandatory,
      });
      setTitle('');
      setReleaseNotes('');
      setIsMandatory(false);
      setVersionTag(suggestNextVersionTag(result.release.versionTag));
      setNoticeMsg(
        `Published ${result.release.versionTag} and broadcast update alert to all active terminals.`
      );
      onUpdatePublished?.(result.release);
      onRefreshDashboard?.();
      await loadUpdates(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish system update.');
    } finally {
      setPublishing(false);
    }
  };

  const handleApplyReload = async (clearCaches: boolean) => {
    setReloading(true);
    setNoticeMsg('Clearing local caches and reloading InnoWear Fashion Collection...');
    await applySystemUpdateAndReload(clearCaches);
  };

  const latest = statusData?.latest;
  const runtime = statusData?.runtime;
  const history = statusData?.history || [];

  return (
    <div className="space-y-6">
      {/* Header & Top Action Bar */}
      <div className="border border-zinc-800 bg-[#111114] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="h-4 w-4 text-[#D4AF37]" />
            <h1 className="font-display text-xl font-semibold text-zinc-50">
              System Updates & Release Control
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Publish system updates, notify connected staff terminals, and manage browser/PWA
            cache refreshes across InnoWear Fashion Collection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadUpdates(true)}
            disabled={!isOnline || checking || loading}
            className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-100 hover:border-[#D4AF37]/60 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#D4AF37] ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking...' : 'Check for Updates'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleApplyReload(true)}
            disabled={reloading}
            className="min-h-[40px] inline-flex items-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-4 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/25 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{reloading ? 'Reloading...' : 'Clear Cache & Reload'}</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {errorMsg && (
        <div className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {noticeMsg && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* Runtime & Version Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-zinc-800 bg-[#111114] p-4 space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Active Release
          </p>
          <p className="font-mono-tabular text-lg font-semibold text-[#F3E5AB]">
            {loading ? 'Loading...' : latest?.versionTag || 'v2026.11.27.1'}
          </p>
          <p className="text-[11px] text-zinc-400 truncate">
            {latest ? latest.title : 'InnoWear Enterprise Build'}
          </p>
        </div>

        <div className="border border-zinc-800 bg-[#111114] p-4 space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>Server & Database</span>
          </p>
          <p className="text-lg font-semibold text-zinc-100">
            {runtime?.databaseConnected ? 'PostgreSQL Live' : loading ? 'Checking...' : 'Offline'}
          </p>
          <p className="font-mono-tabular text-[11px] text-zinc-400">
            Uptime {runtime ? formatUptime(runtime.uptimeSeconds) : '—'} ·{' '}
            {runtime?.environment || 'production'}
          </p>
        </div>

        <div className="border border-zinc-800 bg-[#111114] p-4 space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>Terminal Worker</span>
          </p>
          <p className="text-lg font-semibold text-zinc-100">
            {describeSwState(swState)}
          </p>
          <p className="text-[11px] text-zinc-400">
            {swState === 'waiting'
              ? 'New client assets queued for reload'
              : 'PWA & cache synchronization ready'}
          </p>
        </div>

        <div className="border border-zinc-800 bg-[#111114] p-4 space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>Operating Window</span>
          </p>
          <p className="text-lg font-semibold text-zinc-100">
            {runtime?.operatingScheduleLocked ? 'Closed Lock Active' : 'Open Hours'}
          </p>
          <p className="font-mono-tabular text-[11px] text-zinc-400">
            Daily lock 20:00 – 06:00 Africa/Lusaka
          </p>
        </div>
      </div>

      {/* Publish New Release Form */}
      <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Publish New System Update
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Creates a new verified release record, logs an Admin audit entry, and alerts live
              terminals.
            </p>
          </div>
          {latest && (
            <button
              type="button"
              onClick={() => setVersionTag(suggestNextVersionTag(latest.versionTag))}
              className="self-start sm:self-auto text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer"
            >
              Suggest Next Version →
            </button>
          )}
        </div>

        <form onSubmit={handlePublish} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="update-version-tag"
                className="block text-xs font-medium text-zinc-300"
              >
                Version Tag
              </label>
              <input
                id="update-version-tag"
                type="text"
                required
                minLength={2}
                maxLength={40}
                placeholder="v2026.11.27.2"
                value={versionTag}
                onChange={(e) => setVersionTag(e.target.value)}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor="update-title"
                className="block text-xs font-medium text-zinc-300"
              >
                Update Title
              </label>
              <input
                id="update-title"
                type="text"
                required
                minLength={3}
                maxLength={120}
                placeholder="e.g. Storefront Performance & POS Tax Calculation Update"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="update-release-notes"
              className="block text-xs font-medium text-zinc-300"
            >
              Release Notes & Improvements
            </label>
            <textarea
              id="update-release-notes"
              required
              minLength={4}
              maxLength={1000}
              rows={3}
              placeholder="Describe what changed in this update (POS improvements, pricing rules, security hardening, storefront upgrades)..."
              value={releaseNotes}
              onChange={(e) => setReleaseNotes(e.target.value)}
              className="w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <label className="inline-flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isMandatory}
                onChange={(e) => setIsMandatory(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#D4AF37] cursor-pointer"
              />
              <span>
                <span className="font-medium text-zinc-100 block">
                  Mandatory Terminal Refresh
                </span>
                <span className="text-[11px] text-zinc-400">
                  Prompt all open manager, viewer, and cashier terminals to refresh to this release.
                </span>
              </span>
            </label>

            <button
              type="submit"
              disabled={!isOnline || publishing}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{publishing ? 'Publishing Update...' : 'Publish System Update'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Release History Table */}
      <section className="border border-zinc-800 bg-[#111114]">
        <div className="border-b border-zinc-800/80 px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Release & Deployment History
            </h2>
            <p className="text-xs text-zinc-400">
              Verified system updates published across InnoWear Fashion Collection.
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-zinc-400">
            {history.length} {history.length === 1 ? 'release' : 'releases'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-6 py-3 font-medium">Version</th>
                <th className="px-6 py-3 font-medium">Release Details</th>
                <th className="px-6 py-3 font-medium">Rollout</th>
                <th className="px-6 py-3 font-medium">Published By</th>
                <th className="px-6 py-3 font-medium text-right">Date & Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {loading && history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-zinc-500">
                    Loading release history...
                  </td>
                </tr>
              ) : history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-zinc-500">
                    No updates published yet.
                  </td>
                </tr>
              ) : (
                history.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-[#16161B]/60 transition-colors">
                    <td className="px-6 py-4 align-top whitespace-nowrap">
                      <span className="font-mono-tabular font-semibold text-[#F3E5AB]">
                        {item.versionTag}
                      </span>
                      {idx === 0 && (
                        <span className="block text-[10px] font-medium text-emerald-400 mt-0.5">
                          Current Live
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 align-top max-w-md">
                      <p className="font-medium text-zinc-100">{item.title}</p>
                      <p className="mt-1 text-zinc-400 leading-relaxed whitespace-pre-line">
                        {item.releaseNotes}
                      </p>
                    </td>
                    <td className="px-6 py-4 align-top whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-zinc-300">
                        <span
                          className={`h-1.5 w-1.5 ${
                            item.isMandatory ? 'bg-[#D4AF37]' : 'bg-emerald-400'
                          }`}
                        />
                        <span>{item.isMandatory ? 'Mandatory' : 'Standard'}</span>
                      </span>
                    </td>
                    <td className="px-6 py-4 align-top text-zinc-400 whitespace-nowrap">
                      {item.publishedByEmail}
                    </td>
                    <td className="px-6 py-4 align-top text-right font-mono-tabular text-zinc-400 whitespace-nowrap">
                      {formatDateTime(item.publishedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
