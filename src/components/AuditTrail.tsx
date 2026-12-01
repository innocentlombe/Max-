import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  KeyRound,
  LogIn,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Users,
} from 'lucide-react';
import type { AuditLog } from '../types.ts';

export type AuditTrailCategory = 'all' | 'auth' | 'config' | 'security';

interface AuditTrailProps {
  logs: AuditLog[];
  maxItems?: number;
  title?: string;
  subtitle?: string;
  onViewFullLog?: () => void;
}

interface EventMeta {
  label: string;
  categoryLabel: string;
  filterGroup: Exclude<AuditTrailCategory, 'all'>;
  toneClass: string;
  Icon: React.FC<{ className?: string }>;
}

export function classifyAuditEvent(action: string): EventMeta {
  switch (action) {
    case 'SESSION_SIGN_IN':
      return {
        label: 'User Sign-In',
        categoryLabel: 'Login',
        filterGroup: 'auth',
        toneClass: 'text-emerald-400',
        Icon: LogIn,
      };
    case 'OWNER_PROFILE_INITIALIZED':
    case 'PROFILE_CREATED':
      return {
        label:
          action === 'OWNER_PROFILE_INITIALIZED'
            ? 'Owner Profile Provisioned'
            : 'User Profile Created',
        categoryLabel: 'Login',
        filterGroup: 'auth',
        toneClass: 'text-[#D4AF37]',
        Icon: LogIn,
      };
    case 'BUSINESS_SETTINGS_UPDATED':
      return {
        label: 'Configuration Updated',
        categoryLabel: 'Config',
        filterGroup: 'config',
        toneClass: 'text-[#F3E5AB]',
        Icon: Settings2,
      };
    case 'CEO_PICTURE_UPDATED':
    case 'CEO_PICTURE_RESET':
      return {
        label: action === 'CEO_PICTURE_RESET' ? 'CEO Photo Reset' : 'CEO Photo Updated',
        categoryLabel: 'Config',
        filterGroup: 'config',
        toneClass: 'text-[#F3E5AB]',
        Icon: Settings2,
      };
    case 'DASHBOARD_LOCK_CONFIGURED':
    case 'DASHBOARD_LOCK_UPDATED':
    case 'DASHBOARD_LOCK_RESET_BY_ADMIN':
      return {
        label:
          action === 'DASHBOARD_LOCK_CONFIGURED'
            ? 'Passcode Created'
            : action === 'DASHBOARD_LOCK_RESET_BY_ADMIN'
              ? 'Passcode Reset'
              : 'Passcode Changed',
        categoryLabel: 'Security',
        filterGroup: 'security',
        toneClass: 'text-[#D4AF37]',
        Icon: KeyRound,
      };
    case 'DASHBOARD_UNLOCKED':
    case 'DASHBOARD_UNLOCKED_FINGERPRINT':
    case 'DASHBOARD_UNLOCK_FAILED':
    case 'DASHBOARD_LOCK_RESET_REQUESTED':
    case 'FINGERPRINT_REGISTERED':
    case 'FINGERPRINT_REMOVED':
      return {
        label:
          action === 'DASHBOARD_UNLOCK_FAILED'
            ? 'Failed Unlock Attempt'
            : action === 'FINGERPRINT_REGISTERED'
              ? 'Fingerprint Added'
              : action === 'FINGERPRINT_REMOVED'
                ? 'Fingerprint Removed'
                : action === 'DASHBOARD_LOCK_RESET_REQUESTED'
                  ? 'Passcode Reset Request'
                  : 'Dashboard Unlocked',
        categoryLabel: 'Security',
        filterGroup: 'security',
        toneClass: action === 'DASHBOARD_UNLOCK_FAILED' ? 'text-red-400' : 'text-emerald-400',
        Icon: ShieldCheck,
      };
    case 'STAFF_EMAIL_AUTHORIZED':
    case 'STAFF_ACCESS_UPDATED':
    case 'STAFF_AUTHORIZATION_REMOVED':
      return {
        label:
          action === 'STAFF_EMAIL_AUTHORIZED'
            ? 'Staff Authorized'
            : action === 'STAFF_ACCESS_UPDATED'
              ? 'Staff Role Updated'
              : 'Staff Access Removed',
        categoryLabel: 'Team',
        filterGroup: 'security',
        toneClass: 'text-zinc-200',
        Icon: Users,
      };
    case 'WHATSAPP_ONLINE_ORDER':
      return {
        label: 'Online Order Created',
        categoryLabel: 'Storefront',
        filterGroup: 'config',
        toneClass: 'text-[#D4AF37]',
        Icon: ShoppingBag,
      };
    case 'ONLINE_PAYMENT_CONFIRMED':
      return {
        label: 'Online Payment Confirmed',
        categoryLabel: 'Payments',
        filterGroup: 'config',
        toneClass: 'text-emerald-400',
        Icon: ShoppingBag,
      };
    default:
      return {
        label: action
          .toLowerCase()
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase()),
        categoryLabel: 'System',
        filterGroup: 'config',
        toneClass: 'text-zinc-200',
        Icon: Activity,
      };
  }
}

function formatEventTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AuditTrail: React.FC<AuditTrailProps> = ({
  logs,
  maxItems = 8,
  title = 'Audit Trail',
  subtitle = 'Chronological record of recent logins, configuration changes, and security events.',
  onViewFullLog,
}) => {
  const [filter, setFilter] = useState<AuditTrailCategory>('all');

  const chronologicalLogs = useMemo(() => {
    const sorted = [...logs].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || b.id - a.id
    );
    if (filter === 'all') return sorted;
    return sorted.filter((log) => classifyAuditEvent(log.action).filterGroup === filter);
  }, [logs, filter]);

  const visibleLogs = chronologicalLogs.slice(0, maxItems);

  return (
    <section aria-label="System Audit Trail" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-100">{title}</h2>
          <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>
        </div>
        {onViewFullLog && (
          <button
            type="button"
            onClick={onViewFullLog}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#D4AF37] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Full Log</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Simple Category Filter */}
      <div
        role="tablist"
        aria-label="Filter audit trail events"
        className="flex flex-wrap items-center gap-1 border border-zinc-800 bg-[#111114] p-1"
      >
        {(
          [
            { id: 'all', label: 'All Events' },
            { id: 'auth', label: 'Logins' },
            { id: 'config', label: 'Config' },
            { id: 'security', label: 'Security' },
          ] as Array<{ id: AuditTrailCategory; label: string }>
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#D4AF37] text-[#09090B]'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Chronological Timeline List */}
      <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
        {visibleLogs.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">
            No {filter === 'all' ? 'system' : filter} events recorded yet.
          </div>
        ) : (
          visibleLogs.map((log) => {
            const meta = classifyAuditEvent(log.action);
            const Icon = meta.Icon;
            return (
              <div key={log.id} className="p-4 flex items-start gap-3">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center border border-zinc-800 bg-[#09090B]">
                  <Icon className={`h-3.5 w-3.5 ${meta.toneClass}`} />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`font-medium truncate ${meta.toneClass}`}>
                        {meta.label}
                      </span>
                      <span className="border border-zinc-800 bg-[#09090B] px-1.5 py-0.5 text-[10px] text-zinc-400 shrink-0">
                        {meta.categoryLabel}
                      </span>
                    </div>
                    <time
                      dateTime={log.createdAt}
                      className="font-mono-tabular text-[11px] text-zinc-500 shrink-0"
                    >
                      {formatEventTime(log.createdAt)}
                    </time>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed break-words">
                    {log.details}
                  </p>

                  <p className="text-[11px] text-zinc-500 truncate">
                    {log.actorEmail}
                    {log.target ? ` · ${log.target}` : ''}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
