import React from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Globe,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  CustomerNotificationPreferences,
  NotificationPlatform,
  PushNotificationItem,
} from '../types.ts';

interface CustomerNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessName: string;
  platform: NotificationPlatform;
  deviceLabel: string;
  internetConnected: boolean;
  internetLatencyMs: number | null;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  preferences: CustomerNotificationPreferences;
  notifications: PushNotificationItem[];
  unreadCount: number;
  busy: boolean;
  error: string | null;
  notice: string | null;
  onCheckConnectivity: () => Promise<unknown>;
  onEnable: () => Promise<boolean>;
  onDisable: () => Promise<void>;
  onUpdatePreferences: (next: Partial<CustomerNotificationPreferences>) => Promise<void>;
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenOrder?: (orderRef: string) => void;
}

export const CustomerNotificationModal: React.FC<CustomerNotificationModalProps> = ({
  isOpen,
  onClose,
  businessName,
  platform,
  deviceLabel,
  internetConnected,
  internetLatencyMs,
  permission,
  subscribed,
  preferences,
  notifications,
  unreadCount,
  busy,
  error,
  notice,
  onCheckConnectivity,
  onEnable,
  onDisable,
  onUpdatePreferences,
  onMarkRead,
  onMarkAllRead,
  onOpenOrder,
}) => {
  if (!isOpen) return null;

  const isAndroid = platform === 'android_app' || platform === 'android_pwa';
  const isReady = internetConnected && permission === 'granted' && subscribed;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Customer Notification Settings and Alerts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-lg border border-zinc-800 bg-[#111114] shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 text-[#D4AF37]" />
            <div>
              <h2 className="font-display text-base font-semibold text-zinc-50">
                {businessName} Alerts &amp; Updates
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isAndroid ? 'Android App & PWA Sync' : 'Website Push Alerts'} · Permission &amp;
                Internet Required
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications modal"
            className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/80">
          {/* Requirement Gate Status: Internet + Customer Permission */}
          <div className="p-5 space-y-4 bg-[#09090B]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="border border-zinc-800 bg-[#111114] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-400 flex items-center gap-1.5">
                    {internetConnected ? (
                      <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <WifiOff className="h-3.5 w-3.5 text-red-400" />
                    )}
                    <span>Internet Connection</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void onCheckConnectivity()}
                    className="text-[11px] text-[#D4AF37] hover:underline cursor-pointer"
                  >
                    Verify
                  </button>
                </div>
                <p
                  className={`text-xs font-semibold font-mono-tabular ${
                    internetConnected ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {internetConnected
                    ? `Connected${internetLatencyMs ? ` · ${internetLatencyMs}ms` : ''}`
                    : 'Offline · Required'}
                </p>
              </div>

              <div className="border border-zinc-800 bg-[#111114] p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>Customer Permission</span>
                </div>
                <p
                  className={`text-xs font-semibold ${
                    permission === 'granted'
                      ? 'text-emerald-400'
                      : permission === 'denied'
                        ? 'text-red-400'
                        : 'text-amber-300'
                  }`}
                >
                  {permission === 'granted'
                    ? 'Permission Granted'
                    : permission === 'denied'
                      ? 'Blocked in Settings'
                      : permission === 'unsupported'
                        ? 'Not Supported'
                        : 'Awaiting Permission'}
                </p>
              </div>
            </div>

            <div className="border border-zinc-800 bg-[#111114] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-medium text-zinc-100 flex items-center gap-1.5">
                  {isAndroid ? (
                    <Smartphone className="h-3.5 w-3.5 text-[#D4AF37]" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 text-[#D4AF37]" />
                  )}
                  <span className="truncate">{deviceLabel}</span>
                </p>
                <p className="text-[11px] text-zinc-400">
                  {!internetConnected
                    ? 'Reconnect to the internet to allow or receive live notifications.'
                    : isReady
                      ? 'Receiving live order confirmations, restocks, and new arrivals.'
                      : 'Allow notifications to receive live order status & new collection alerts.'}
                </p>
              </div>

              {isReady ? (
                <button
                  type="button"
                  onClick={() => void onDisable()}
                  disabled={busy}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-red-500/50 hover:text-red-200 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <BellOff className="h-3.5 w-3.5" />
                  <span>{busy ? 'Updating...' : 'Pause Alerts'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onEnable()}
                  disabled={busy || !internetConnected || permission === 'unsupported'}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 bg-[#D4AF37] px-4 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>{busy ? 'Connecting...' : 'Allow Notifications'}</span>
                </button>
              )}
            </div>

            {error && (
              <div className="border border-red-500/40 bg-red-950/25 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="border border-emerald-500/40 bg-emerald-950/25 px-3.5 py-2.5 text-xs text-emerald-200">
                {notice}
              </div>
            )}
          </div>

          {/* Topic Preferences */}
          <div className="p-5 space-y-3">
            <p className="text-xs font-semibold text-zinc-200">
              Notification Topics
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="border border-zinc-800 bg-[#09090B] p-3 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferences.notifyOrders}
                  disabled={!internetConnected}
                  onChange={(e) =>
                    void onUpdatePreferences({ notifyOrders: e.target.checked })
                  }
                  className="accent-[#D4AF37] mt-0.5"
                />
                <div>
                  <p className="text-xs font-medium text-zinc-100">Orders &amp; Payments</p>
                  <p className="text-[11px] text-zinc-500">Order &amp; receipt updates</p>
                </div>
              </label>

              <label className="border border-zinc-800 bg-[#09090B] p-3 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferences.notifyNewArrivals}
                  disabled={!internetConnected}
                  onChange={(e) =>
                    void onUpdatePreferences({ notifyNewArrivals: e.target.checked })
                  }
                  className="accent-[#D4AF37] mt-0.5"
                />
                <div>
                  <p className="text-xs font-medium text-zinc-100">New Arrivals</p>
                  <p className="text-[11px] text-zinc-500">Latest stock drops</p>
                </div>
              </label>

              <label className="border border-zinc-800 bg-[#09090B] p-3 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferences.notifyPromotions}
                  disabled={!internetConnected}
                  onChange={(e) =>
                    void onUpdatePreferences({ notifyPromotions: e.target.checked })
                  }
                  className="accent-[#D4AF37] mt-0.5"
                />
                <div>
                  <p className="text-xs font-medium text-zinc-100">Offers &amp; Sales</p>
                  <p className="text-[11px] text-zinc-500">Store promotions</p>
                </div>
              </label>
            </div>
          </div>

          {/* Customer Feed */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-200">
                Recent Updates{' '}
                <span className="font-mono-tabular text-zinc-400">({unreadCount} unread)</span>
              </p>
              {unreadCount > 0 && internetConnected && (
                <button
                  type="button"
                  onClick={() => void onMarkAllRead()}
                  className="inline-flex items-center gap-1 text-[11px] text-[#F3E5AB] hover:underline cursor-pointer"
                >
                  <CheckCheck className="h-3 w-3" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>

            {!isReady ? (
              <div className="border border-zinc-800 bg-[#09090B] p-4 text-xs text-zinc-500">
                {!internetConnected
                  ? 'Connect to the internet to load your storefront & Android notifications.'
                  : 'Tap "Allow Notifications" above to start receiving order updates and store drops.'}
              </div>
            ) : notifications.length === 0 ? (
              <div className="border border-zinc-800 bg-[#09090B] p-4 text-xs text-zinc-500">
                No customer notifications yet. Order confirmations and store announcements will
                appear here.
              </div>
            ) : (
              <div className="border border-zinc-800 bg-[#09090B] divide-y divide-zinc-800/80">
                {notifications.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3.5 space-y-1.5 ${
                      item.isRead ? 'opacity-70' : 'bg-[#D4AF37]/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#F3E5AB]">
                        {item.title}
                        {!item.isRead && (
                          <span className="ml-2 text-[10px] uppercase tracking-wider text-[#D4AF37]">
                            · New
                          </span>
                        )}
                      </p>
                      <span className="font-mono-tabular text-[10px] text-zinc-500 shrink-0">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">{item.body}</p>
                    <div className="flex items-center gap-3 pt-0.5">
                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={() => void onMarkRead(item.id)}
                          className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                      {item.orderRef && onOpenOrder && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenOrder(item.orderRef!);
                            onClose();
                          }}
                          className="text-[11px] font-medium text-[#D4AF37] hover:underline cursor-pointer"
                        >
                          Track Order {item.orderRef}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
