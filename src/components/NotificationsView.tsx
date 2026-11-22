import React, { useEffect, useState } from 'react';
import { Bell, Lock, ShieldCheck } from 'lucide-react';
import type { AuditLog, BusinessSettings } from '../types.ts';
import { fetchAuditLogs } from '../lib/api.ts';

interface NotificationsViewProps {
  isOwner: boolean;
  isOnline: boolean;
  settings: BusinessSettings;
  fallbackLogs: AuditLog[];
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  isOwner,
  isOnline,
  settings,
  fallbackLogs,
}) => {
  const [logs, setLogs] = useState<AuditLog[]>(fallbackLogs);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLogs(fallbackLogs);
  }, [fallbackLogs]);

  useEffect(() => {
    if (!isOwner || !isOnline) return;
    let cancelled = false;
    setLoading(true);
    fetchAuditLogs()
      .then((res) => {
        if (!cancelled) setLogs(res.auditLogs);
      })
      .catch(() => {
        // Keep fallbackLogs from dashboard payload
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOwner, isOnline]);

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="border-b border-zinc-800 pb-5">
        <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-medium mb-1">
          <Bell className="h-3.5 w-3.5" />
          <span>Notifications · Important alerts</span>
        </div>
        <h1 className="font-display text-2xl font-semibold text-zinc-50">
          Important Alerts & Security Notifications
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Live authentication, role permission, and business configuration alerts for{' '}
          {settings.businessName}. Low-stock and payment alerts activate in Stage 3–6.
        </p>
      </div>

      {/* Planned Operational Alert Channels */}
      <section className="grid grid-cols-1 sm:grid-cols-3 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-5">
          <p className="text-xs text-zinc-400">Security & Access Alerts</p>
          <p className="mt-1.5 text-sm font-semibold text-emerald-400">Active · Stage 2</p>
          <p className="mt-1 text-xs text-zinc-500">
            CEO sign-ins, staff authorizations, and ZMW setting updates.
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Low-Stock Alerts</p>
          <p className="mt-1.5 text-sm font-semibold text-zinc-300">Scheduled · Stage 3</p>
          <p className="mt-1 text-xs text-zinc-500">
            Automatic reorder warnings by garment size and colour.
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Payment & Settlement Alerts</p>
          <p className="mt-1.5 text-sm font-semibold text-zinc-300">Scheduled · Stage 6</p>
          <p className="mt-1 text-xs text-zinc-500">
            Failed mobile money callbacks and daily ZMW close notices.
          </p>
        </div>
      </section>

      {/* Live Alerts Feed */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Recent Executive Alerts
          </h2>
          {isOwner && (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
              PostgreSQL Verified Feed
            </span>
          )}
        </div>

        {!isOwner ? (
          <div className="border border-zinc-800 bg-[#111114] p-6 flex items-center gap-3 text-xs text-zinc-400">
            <Lock className="h-4 w-4 text-[#D4AF37] shrink-0" />
            <span>
              Security and executive system alerts are restricted to the InnoWear CEO / Owner.
            </span>
          </div>
        ) : (
          <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
            {loading && logs.length === 0 ? (
              <div className="p-6 text-xs text-zinc-500">Loading alerts...</div>
            ) : logs.length === 0 ? (
              <div className="p-6 text-xs text-zinc-500">
                No security or configuration alerts recorded yet.
              </div>
            ) : (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-[#F3E5AB]">{log.action}</span>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className="text-zinc-400 truncate">{log.actorEmail}</span>
                    </div>
                    <p className="text-sm text-zinc-200">{log.details}</p>
                  </div>
                  <span className="font-mono-tabular text-xs text-zinc-500 shrink-0">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
};
