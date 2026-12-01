import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, RefreshCw, ScrollText, Search, ShieldCheck } from 'lucide-react';
import type { AuditLog, AuditLogScope, BusinessSettings } from '../types.ts';
import { fetchAuditLogs } from '../lib/api.ts';

interface AuditLogViewProps {
  isOwner: boolean;
  canViewReadOnly?: boolean;
  isOnline: boolean;
  settings: BusinessSettings;
  fallbackLogs: AuditLog[];
}

const SETTINGS_ACTIONS = new Set(['BUSINESS_SETTINGS_UPDATED']);
const PASSCODE_ACTIONS = new Set([
  'DASHBOARD_LOCK_CONFIGURED',
  'DASHBOARD_LOCK_UPDATED',
  'DASHBOARD_LOCK_RESET_BY_ADMIN',
  'FINGERPRINT_REGISTERED',
  'FINGERPRINT_REMOVED',
]);
const ADMIN_CHANGE_ACTIONS = new Set([...SETTINGS_ACTIONS, ...PASSCODE_ACTIONS]);

function formatActionLabel(action: string): {
  title: string;
  category: string;
  toneClass: string;
} {
  switch (action) {
    case 'BUSINESS_SETTINGS_UPDATED':
      return {
        title: 'Business Settings Updated',
        category: 'Business Settings',
        toneClass: 'text-[#F3E5AB]',
      };
    case 'DASHBOARD_LOCK_CONFIGURED':
      return {
        title: 'Passcode Created',
        category: 'Passcode',
        toneClass: 'text-emerald-400',
      };
    case 'DASHBOARD_LOCK_UPDATED':
      return {
        title: 'Passcode Changed',
        category: 'Passcode',
        toneClass: 'text-[#D4AF37]',
      };
    case 'DASHBOARD_LOCK_RESET_BY_ADMIN':
      return {
        title: 'Passcode Reset by Admin',
        category: 'Passcode',
        toneClass: 'text-amber-300',
      };
    case 'FINGERPRINT_REGISTERED':
      return {
        title: 'Fingerprint Registered',
        category: 'Biometrics',
        toneClass: 'text-emerald-400',
      };
    case 'FINGERPRINT_REMOVED':
      return {
        title: 'Fingerprint Removed',
        category: 'Biometrics',
        toneClass: 'text-amber-300',
      };
    case 'DASHBOARD_UNLOCKED':
      return {
        title: 'Dashboards Unlocked',
        category: 'Access Control',
        toneClass: 'text-emerald-400',
      };
    case 'DASHBOARD_UNLOCKED_FINGERPRINT':
      return {
        title: 'Unlocked via Fingerprint',
        category: 'Access Control',
        toneClass: 'text-emerald-400',
      };
    case 'DASHBOARD_UNLOCK_FAILED':
      return {
        title: 'Failed Unlock Attempt',
        category: 'Access Control',
        toneClass: 'text-red-400',
      };
    case 'DASHBOARD_LOCK_RESET_REQUESTED':
      return {
        title: 'Staff Reset Request',
        category: 'Access Control',
        toneClass: 'text-amber-300',
      };
    case 'STAFF_EMAIL_AUTHORIZED':
      return {
        title: 'Staff Email Authorized',
        category: 'Team Access',
        toneClass: 'text-zinc-200',
      };
    case 'STAFF_ACCESS_UPDATED':
      return {
        title: 'Staff Role Updated',
        category: 'Team Access',
        toneClass: 'text-zinc-200',
      };
    case 'STAFF_AUTHORIZATION_REMOVED':
      return {
        title: 'Staff Authorization Removed',
        category: 'Team Access',
        toneClass: 'text-amber-300',
      };
    case 'OWNER_PROFILE_INITIALIZED':
      return {
        title: 'Owner Profile Provisioned',
        category: 'Authentication',
        toneClass: 'text-[#D4AF37]',
      };
    case 'SESSION_SIGN_IN':
      return {
        title: 'Verified Sign-In',
        category: 'Authentication',
        toneClass: 'text-zinc-300',
      };
    case 'SECURITY_POLICY_UPDATED':
      return {
        title: 'Security Policy Updated',
        category: 'Security Policy',
        toneClass: 'text-[#F3E5AB]',
      };
    case 'ACCOUNT_LOCKED_MANUAL':
    case 'ACCOUNT_AUTO_LOCKED':
      return {
        title:
          action === 'ACCOUNT_AUTO_LOCKED'
            ? 'Account Auto-Locked'
            : 'Account Locked by CEO',
        category: 'Security Lock',
        toneClass: 'text-red-400',
      };
    case 'ACCOUNT_UNLOCKED':
      return {
        title: 'Account Unlocked',
        category: 'Security Lock',
        toneClass: 'text-emerald-400',
      };
    case 'SECURITY_INCIDENT_UPDATED':
      return {
        title: 'Security Incident Reviewed',
        category: 'Incident Response',
        toneClass: 'text-[#D4AF37]',
      };
    case 'SUSPICIOUS_ACTIVITY_BLOCKED':
      return {
        title: 'Suspicious Activity Blocked',
        category: 'Security Alert',
        toneClass: 'text-red-400',
      };
    default:
      return {
        title: action.replace(/_/g, ' '),
        category: 'System',
        toneClass: 'text-zinc-200',
      };
  }
}

export const AuditLogView: React.FC<AuditLogViewProps> = ({
  isOwner,
  canViewReadOnly = false,
  isOnline,
  settings,
  fallbackLogs,
}) => {
  const canInspect = isOwner || canViewReadOnly;
  const [logs, setLogs] = useState<AuditLog[]>(fallbackLogs);
  const [scope, setScope] = useState<AuditLogScope>('admin');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLogs(fallbackLogs);
  }, [fallbackLogs]);

  const loadAuditLogs = useCallback(async () => {
    if (!canInspect || !isOnline) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAuditLogs({ scope: 'all', limit: 200 });
      setLogs(res.auditLogs);
    } catch (err: any) {
      setError(err?.message || 'Unable to load audit log records.');
    } finally {
      setLoading(false);
    }
  }, [canInspect, isOnline]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  const counts = useMemo(() => {
    let settingsCount = 0;
    let passcodeCount = 0;
    for (const log of logs) {
      if (SETTINGS_ACTIONS.has(log.action)) settingsCount += 1;
      if (PASSCODE_ACTIONS.has(log.action)) passcodeCount += 1;
    }
    return {
      adminTotal: settingsCount + passcodeCount,
      settingsCount,
      passcodeCount,
      allCount: logs.length,
    };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (scope === 'admin' && !ADMIN_CHANGE_ACTIONS.has(log.action)) return false;
      if (scope === 'settings' && !SETTINGS_ACTIONS.has(log.action)) return false;
      if (scope === 'passcode' && !PASSCODE_ACTIONS.has(log.action)) return false;
      if (!q) return true;
      const meta = formatActionLabel(log.action);
      return (
        log.actorEmail.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        meta.title.toLowerCase().includes(q) ||
        meta.category.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [logs, scope, searchQuery]);

  if (!canInspect) {
    return (
      <div className="border border-zinc-800 bg-[#111114] p-8 max-w-2xl space-y-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[#D4AF37]">
          <Lock className="h-4 w-4" />
          <span>Owner Authority Required</span>
        </div>
        <h1 className="font-display text-xl font-semibold text-zinc-50">
          Admin Audit Log Restricted
        </h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          The read-only audit trail for business configuration and management passcode updates is
          accessible only to the InnoWear CEO / Owner account.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-800 pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <ScrollText className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span className="text-[#D4AF37] font-medium">Audit Log</span>
            <span aria-hidden="true">·</span>
            <span>Read-Only Compliance Trail</span>
            <span aria-hidden="true">·</span>
            <span>PostgreSQL Immutable Feed</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-zinc-50 [text-wrap:balance]">
            Admin Settings & Passcode Audit Log
          </h1>
          <p className="text-sm text-zinc-400 max-w-2xl">
            Permanent, read-only history tracking all Admin changes to {settings.businessName}{' '}
            business settings and management passcode updates.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAuditLogs}
          disabled={!isOnline || loading}
          className="min-h-[40px] inline-flex items-center justify-center gap-2 border border-zinc-800 bg-[#111114] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Syncing Log...' : 'Refresh Log'}</span>
        </button>
      </div>

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-5">
          <p className="text-xs text-zinc-400">Admin Config & Passcode Events</p>
          <p className="mt-2 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {counts.adminTotal}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Tracked changes by Owner</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Business Settings Updates</p>
          <p className="mt-2 font-mono-tabular text-xl font-semibold text-zinc-50">
            {counts.settingsCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Identity, ZMW & receipt changes</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Passcode Updates & Resets</p>
          <p className="mt-2 font-mono-tabular text-xl font-semibold text-zinc-50">
            {counts.passcodeCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Created, changed, or admin-reset</p>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadAuditLogs}
            className="border border-red-400/40 px-3 py-1.5 font-medium text-red-100 hover:bg-red-900/40 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      {/* Interactive Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Audit log event scope"
          className="flex flex-wrap items-center border border-zinc-800 bg-[#111114] p-1 gap-1"
        >
          {(
            [
              { id: 'admin', label: 'Settings & Passcode' },
              { id: 'settings', label: 'Business Settings' },
              { id: 'passcode', label: 'Passcode Updates' },
              { id: 'all', label: 'All Security Events' },
            ] as Array<{ id: AuditLogScope; label: string }>
          ).map((tab) => {
            const active = scope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setScope(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#D4AF37] text-[#09090B]'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            aria-label="Search audit log"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search actor, field, or event..."
            className="min-h-[42px] w-full border border-zinc-800 bg-[#111114] pl-9 pr-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      </div>

      {/* Read-Only Audit Trail Table / Mobile List */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
          <div className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>Read-Only Ledger · Entries cannot be edited or deleted</span>
          </div>
          <span className="font-mono-tabular text-zinc-500">
            Showing {filteredLogs.length} of {logs.length} recorded events
          </span>
        </div>

        <div className="border border-zinc-800 bg-[#111114]">
          {loading && logs.length === 0 ? (
            <div className="divide-y divide-zinc-800/80" aria-busy="true">
              {[1, 2, 3, 4].map((row) => (
                <div key={row} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="h-3.5 w-48 bg-zinc-800" />
                    <div className="h-3 w-3/4 bg-zinc-800/70" />
                  </div>
                  <div className="h-3.5 w-32 bg-zinc-800" />
                </div>
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-zinc-200">
                No matching audit entries recorded yet
              </p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto leading-relaxed">
                {searchQuery
                  ? 'No audit records matched your current search filter.'
                  : scope === 'admin' || scope === 'settings' || scope === 'passcode'
                    ? 'Admin changes to Business Settings and Management Passcode updates will appear here automatically once performed.'
                    : 'Security and admin audit events will appear here as activity is recorded.'}
              </p>
              {(searchQuery || scope !== 'all') && (
                <div className="pt-1 flex items-center justify-center gap-2.5">
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="min-h-[38px] border border-zinc-700 bg-[#09090B] px-4 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] whitespace-nowrap cursor-pointer"
                    >
                      Clear Search
                    </button>
                  )}
                  {scope !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setScope('all')}
                      className="min-h-[38px] bg-[#D4AF37] px-4 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] whitespace-nowrap cursor-pointer"
                    >
                      View All Security Events ({counts.allCount})
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Data Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">ID</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Timestamp</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Category</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Admin Event</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Actor</th>
                      <th className="px-4 py-3 font-medium">Change Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80">
                    {filteredLogs.map((log) => {
                      const meta = formatActionLabel(log.action);
                      return (
                        <tr key={log.id} className="hover:bg-[#16161B]/60 align-top">
                          <td className="px-4 py-3.5 font-mono-tabular text-zinc-500 whitespace-nowrap">
                            #{log.id}
                          </td>
                          <td className="px-4 py-3.5 font-mono-tabular text-zinc-400 whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-zinc-400">
                            {meta.category}
                          </td>
                          <td className={`px-4 py-3.5 font-medium whitespace-nowrap ${meta.toneClass}`}>
                            {meta.title}
                          </td>
                          <td className="px-4 py-3.5 text-zinc-300 whitespace-nowrap">
                            {log.actorEmail}
                          </td>
                          <td className="px-4 py-3.5 text-zinc-300 leading-relaxed min-w-[260px]">
                            {log.details}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Read-Only List */}
              <div className="md:hidden divide-y divide-zinc-800/80">
                {filteredLogs.map((log) => {
                  const meta = formatActionLabel(log.action);
                  return (
                    <div key={log.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`font-medium ${meta.toneClass}`}>{meta.title}</span>
                        <span className="font-mono-tabular text-zinc-500 shrink-0">
                          #{log.id}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                        <span>{meta.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{log.actorEmail}</span>
                      </div>
                      <p className="text-xs text-zinc-300 leading-relaxed">{log.details}</p>
                      <p className="font-mono-tabular text-[11px] text-zinc-500">
                        {new Date(log.createdAt).toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
};
