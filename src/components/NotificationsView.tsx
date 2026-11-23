import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  ExternalLink,
  Megaphone,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type {
  AuditLog,
  BusinessSettings,
  DepartmentId,
  PushNotificationItem,
  PushSubscriptionSummary,
} from '../types.ts';
import { fetchAuditLogs } from '../lib/api.ts';

interface NotificationsViewProps {
  isOwner: boolean;
  canManage: boolean;
  isOnline: boolean;
  settings: BusinessSettings;
  fallbackLogs: AuditLog[];
  push: {
    supported: boolean;
    inIframe: boolean;
    permission: NotificationPermission | 'unsupported';
    isCurrentDeviceSubscribed: boolean;
    subscriptions: PushSubscriptionSummary[];
    notifications: PushNotificationItem[];
    unreadCount: number;
    loading: boolean;
    subscribing: boolean;
    sendingTest: boolean;
    error: string | null;
    notice: string | null;
    enablePushNotifications: (deviceLabel?: string) => Promise<boolean>;
    disableCurrentDevicePush: () => Promise<void>;
    removeDeviceSubscription: (id: number) => Promise<void>;
    updateDevicePreferences: (
      id: number,
      prefs: {
        notifySales?: boolean;
        notifyLowStock?: boolean;
        notifySecurity?: boolean;
        notifyCustom?: boolean;
      }
    ) => Promise<void>;
    sendTestPush: () => Promise<void>;
    broadcastAlert: (payload: {
      title: string;
      body: string;
      severity: 'info' | 'success' | 'warning' | 'critical';
      targetAudience: 'all' | 'management' | 'owner';
      targetDepartment: string;
    }) => Promise<PushNotificationItem>;
    markRead: (id: number) => Promise<void>;
    markAllRead: () => Promise<void>;
  };
  onNavigate: (dept: DepartmentId) => void;
}

const SEVERITY_STYLES: Record<
  PushNotificationItem['severity'],
  { border: string; label: string; text: string }
> = {
  info: {
    border: 'border-l-[#D4AF37]',
    label: 'Info',
    text: 'text-[#F3E5AB]',
  },
  success: {
    border: 'border-l-emerald-500',
    label: 'Completed',
    text: 'text-emerald-300',
  },
  warning: {
    border: 'border-l-amber-500',
    label: 'Attention',
    text: 'text-amber-300',
  },
  critical: {
    border: 'border-l-red-500',
    label: 'Critical',
    text: 'text-red-300',
  },
};

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  isOwner,
  canManage,
  isOnline,
  settings,
  fallbackLogs,
  push,
  onNavigate,
}) => {
  const [logs, setLogs] = useState<AuditLog[]>(fallbackLogs);
  const [deviceLabel, setDeviceLabel] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastSeverity, setBroadcastSeverity] = useState<
    'info' | 'success' | 'warning' | 'critical'
  >('info');
  const [broadcastAudience, setBroadcastAudience] = useState<
    'all' | 'management' | 'owner'
  >('all');
  const [broadcastDepartment, setBroadcastDepartment] = useState('notifications');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  useEffect(() => {
    setLogs(fallbackLogs);
  }, [fallbackLogs]);

  useEffect(() => {
    if (!isOwner || !isOnline) return;
    let cancelled = false;
    fetchAuditLogs()
      .then((res) => {
        if (!cancelled) setLogs(res.auditLogs);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOwner, isOnline]);

  const handleEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await push.enablePushNotifications(deviceLabel.trim() || undefined);
    if (ok) {
      setDeviceLabel('');
    }
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBroadcastError(null);
    const title = broadcastTitle.trim();
    const body = broadcastBody.trim();
    if (!title || !body) {
      setBroadcastError('Enter both a notification title and message.');
      return;
    }

    setSendingBroadcast(true);
    try {
      await push.broadcastAlert({
        title,
        body,
        severity: broadcastSeverity,
        targetAudience: broadcastAudience,
        targetDepartment: broadcastDepartment,
      });
      setBroadcastTitle('');
      setBroadcastBody('');
    } catch (err: any) {
      setBroadcastError(err?.message || 'Unable to send push notification.');
    } finally {
      setSendingBroadcast(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="border-b border-zinc-800 pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-medium mb-1">
            <Bell className="h-3.5 w-3.5" />
            <span>Push Notifications · Real-Time Alerts</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            Push Notifications & Operational Alerts
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Instant browser & mobile push notifications for {settings.businessName} POS sales,
            low-stock reorder warnings, security events, and team broadcasts.
          </p>
        </div>

        <button
          type="button"
          onClick={push.sendTestPush}
          disabled={!isOnline || push.sendingTest}
          className="min-h-[40px] inline-flex items-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          <BellRing className="h-3.5 w-3.5" />
          <span>{push.sendingTest ? 'Sending Test...' : 'Send Test Push'}</span>
        </button>
      </div>

      {push.error && (
        <div className="border border-red-500/40 bg-red-950/20 px-4 py-3 text-xs text-red-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <span>{push.error}</span>
          </div>
          {push.inIframe && typeof window !== 'undefined' && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#F3E5AB] underline whitespace-nowrap shrink-0"
            >
              <span>Open Tab</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {push.notice && (
        <div className="border border-emerald-500/40 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-200">
          {push.notice}
        </div>
      )}

      {/* Device Push Subscription Card */}
      <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-zinc-100 flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#D4AF37]" />
              <span>This Device Push Registration</span>
            </h2>
            <p className="text-xs text-zinc-400">
              {!push.supported
                ? 'This browser does not support Web Push API. Live in-app alerts remain active.'
                : push.isCurrentDeviceSubscribed
                  ? 'Active — background Web Push notifications are enabled for this browser.'
                  : push.permission === 'denied'
                    ? 'Blocked in browser site settings. Re-enable notifications in browser permissions or open in a dedicated tab.'
                    : 'Subscribe this browser or installed PWA to receive instant push notifications even when the tab is minimized.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {push.isCurrentDeviceSubscribed ? (
              <button
                type="button"
                onClick={push.disableCurrentDevicePush}
                disabled={!isOnline || push.subscribing}
                className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-red-500/50 hover:text-red-200 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <BellOff className="h-3.5 w-3.5" />
                <span>{push.subscribing ? 'Updating...' : 'Disable on Device'}</span>
              </button>
            ) : (
              <form onSubmit={handleEnable} className="flex items-center gap-2">
                <input
                  type="text"
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  placeholder="Device label (optional)"
                  maxLength={60}
                  className="hidden sm:block h-[40px] w-44 border border-zinc-800 bg-[#09090B] px-3 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!isOnline || !push.supported || push.subscribing}
                  className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>{push.subscribing ? 'Enabling...' : 'Enable Push Notifications'}</span>
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Subscribed Devices & Alert Categories */}
        {push.subscriptions.length > 0 && (
          <div className="border-t border-zinc-800 pt-4 space-y-3">
            <p className="text-xs font-medium text-zinc-300">
              Subscribed Devices ({push.subscriptions.length})
            </p>
            <div className="divide-y divide-zinc-800/80 border border-zinc-800 bg-[#09090B]">
              {push.subscriptions.map((sub) => (
                <div
                  key={sub.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-100 truncate">
                      {sub.deviceLabel}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Updated {new Date(sub.updatedAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sub.notifySales}
                        onChange={(e) =>
                          push.updateDevicePreferences(sub.id, {
                            notifySales: e.target.checked,
                          })
                        }
                        className="accent-[#D4AF37]"
                      />
                      <span>POS Sales</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sub.notifyLowStock}
                        onChange={(e) =>
                          push.updateDevicePreferences(sub.id, {
                            notifyLowStock: e.target.checked,
                          })
                        }
                        className="accent-[#D4AF37]"
                      />
                      <span>Low Stock</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sub.notifySecurity}
                        onChange={(e) =>
                          push.updateDevicePreferences(sub.id, {
                            notifySecurity: e.target.checked,
                          })
                        }
                        className="accent-[#D4AF37]"
                      />
                      <span>Security</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sub.notifyCustom}
                        onChange={(e) =>
                          push.updateDevicePreferences(sub.id, {
                            notifyCustom: e.target.checked,
                          })
                        }
                        className="accent-[#D4AF37]"
                      />
                      <span>Broadcasts</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => push.removeDeviceSubscription(sub.id)}
                      aria-label={`Remove ${sub.deviceLabel}`}
                      className="p-1.5 text-zinc-500 hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Automated Alert Triggers Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-5">
          <p className="text-xs text-zinc-400">POS Sales & Void Alerts</p>
          <p className="mt-1.5 text-sm font-semibold text-emerald-400">Active · Live</p>
          <p className="mt-1 text-xs text-zinc-500">
            Instant ZMW sale alerts and voided receipt notices sent to management.
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Low-Stock Reorder Push</p>
          <p className="mt-1.5 text-sm font-semibold text-emerald-400">Active · Live</p>
          <p className="mt-1 text-xs text-zinc-500">
            Automatic alerts whenever any garment size/colour hits its reorder level.
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Security & Access Alerts</p>
          <p className="mt-1.5 text-sm font-semibold text-emerald-400">Active · Live</p>
          <p className="mt-1 text-xs text-zinc-500">
            Failed unlock attempts, password reset requests, and staff role changes.
          </p>
        </div>
      </section>

      {/* Compose Team Push Broadcast (Owner / Manager) */}
      {canManage && (
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[#D4AF37]" />
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Send Push Broadcast
            </h2>
          </div>

          {broadcastError && (
            <div className="border border-red-500/40 bg-red-950/20 px-3 py-2 text-xs text-red-200">
              {broadcastError}
            </div>
          )}

          <form onSubmit={handleBroadcastSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Notification Title
                </label>
                <input
                  type="text"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  maxLength={90}
                  placeholder="e.g. Evening Stock Count Reminder"
                  className="w-full h-10 border border-zinc-800 bg-[#09090B] px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Audience
                </label>
                <select
                  value={broadcastAudience}
                  onChange={(e) =>
                    setBroadcastAudience(
                      e.target.value as 'all' | 'management' | 'owner'
                    )
                  }
                  className="w-full h-10 border border-zinc-800 bg-[#09090B] px-3 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="all">All Active Staff</option>
                  <option value="management">Managers & CEO</option>
                  {isOwner && <option value="owner">CEO / Owner Only</option>}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Message
                </label>
                <input
                  type="text"
                  value={broadcastBody}
                  onChange={(e) => setBroadcastBody(e.target.value)}
                  maxLength={240}
                  placeholder="Short operational message pushed to subscribed devices..."
                  className="w-full h-10 border border-zinc-800 bg-[#09090B] px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Priority & Module
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={broadcastSeverity}
                    onChange={(e) =>
                      setBroadcastSeverity(
                        e.target.value as 'info' | 'success' | 'warning' | 'critical'
                      )
                    }
                    className="h-10 border border-zinc-800 bg-[#09090B] px-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="info">Info</option>
                    <option value="success">Success</option>
                    <option value="warning">Warning</option>
                    <option value="critical">Urgent</option>
                  </select>
                  <select
                    value={broadcastDepartment}
                    onChange={(e) => setBroadcastDepartment(e.target.value)}
                    className="h-10 border border-zinc-800 bg-[#09090B] px-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="notifications">Alerts</option>
                    <option value="pos">POS</option>
                    <option value="inventory">Inventory</option>
                    <option value="overview">Overview</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!isOnline || sendingBroadcast}
                className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sendingBroadcast ? 'Sending...' : 'Send Push Broadcast'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Live Push Notification History */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Notification Feed ({push.unreadCount} unread)
          </h2>
          {push.unreadCount > 0 && (
            <button
              type="button"
              onClick={push.markAllRead}
              className="inline-flex items-center gap-1.5 text-xs text-[#F3E5AB] hover:underline cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
          {push.loading && push.notifications.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">Loading notifications...</div>
          ) : push.notifications.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">
              No notifications yet. Complete a POS sale, adjust stock, or tap Send Test Push above.
            </div>
          ) : (
            push.notifications.map((item) => {
              const style = SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.info;
              return (
                <div
                  key={item.id}
                  className={`px-5 py-4 border-l-2 ${style.border} flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    item.isRead ? 'opacity-75' : 'bg-[#D4AF37]/[0.03]'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`font-semibold ${style.text}`}>{item.title}</span>
                      {!item.isRead && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                          · Unread
                        </span>
                      )}
                      <span className="text-zinc-600">·</span>
                      <span className="text-zinc-500 capitalize">{item.category.replace('_', ' ')}</span>
                    </div>
                    <p className="text-sm text-zinc-200">{item.body}</p>
                    <p className="text-[11px] text-zinc-500">
                      {new Date(item.createdAt).toLocaleString()} · {item.actorEmail}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!item.isRead && (
                      <button
                        type="button"
                        onClick={() => push.markRead(item.id)}
                        className="border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 text-[11px] text-zinc-300 hover:border-[#D4AF37]/60 cursor-pointer"
                      >
                        Mark Read
                      </button>
                    )}
                    {item.targetDepartment && item.targetDepartment !== 'notifications' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.targetDepartment as DepartmentId)}
                        className="border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-1.5 text-[11px] text-[#F3E5AB] hover:bg-[#D4AF37]/20 cursor-pointer"
                      >
                        Open
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Owner Security Audit Feed */}
      {isOwner && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-semibold text-zinc-100 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#D4AF37]" />
              <span>Recent Security & Admin Events</span>
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
              PostgreSQL Verified
            </span>
          </div>

          <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
            {logs.length === 0 ? (
              <div className="p-6 text-xs text-zinc-500">
                No security or configuration alerts recorded yet.
              </div>
            ) : (
              logs.slice(0, 10).map((log) => (
                <div
                  key={log.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-[#F3E5AB]">{log.action}</span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-zinc-400 truncate">{log.actorEmail}</span>
                    </div>
                    <p className="text-xs text-zinc-300">{log.details}</p>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-zinc-500 shrink-0">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
};
