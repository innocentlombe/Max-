import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  ExternalLink,
  Globe,
  Megaphone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  AuditLog,
  BusinessSettings,
  DepartmentId,
  NotificationAudienceType,
  NotificationCategoryType,
  NotificationDashboardOverview,
  NotificationTargetPlatform,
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
    overview?: NotificationDashboardOverview | null;
    notifications: PushNotificationItem[];
    unreadCount: number;
    loading: boolean;
    subscribing: boolean;
    sendingTest: boolean;
    sendingCustomerTest?: boolean;
    error: string | null;
    notice: string | null;
    refreshAll?: () => Promise<void>;
    enablePushNotifications: (deviceLabel?: string) => Promise<boolean>;
    disableCurrentDevicePush: () => Promise<void>;
    removeDeviceSubscription: (id: number) => Promise<void>;
    removeAnySubscriber?: (id: number) => Promise<void>;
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
    sendCustomerTest?: (targetPlatform?: NotificationTargetPlatform) => Promise<void>;
    broadcastAlert: (payload: {
      title: string;
      body: string;
      severity: 'info' | 'success' | 'warning' | 'critical';
      targetAudience: NotificationAudienceType;
      targetPlatform?: NotificationTargetPlatform;
      category?: NotificationCategoryType;
      targetDepartment: string;
    }) => Promise<PushNotificationItem>;
    markRead: (id: number) => Promise<void>;
    markAllRead: () => Promise<void>;
  };
  onNavigate: (dept: DepartmentId) => void;
}

type DashboardTab = 'campaigns' | 'devices' | 'integrations' | 'feed';
type DeviceFilter = 'all' | 'website' | 'android' | 'staff';
type FeedFilter = 'all' | 'unread' | 'customers' | 'staff';

const SEVERITY_STYLES: Record<
  PushNotificationItem['severity'],
  { label: string; text: string }
> = {
  info: { label: 'Info', text: 'text-[#F3E5AB]' },
  success: { label: 'Completed', text: 'text-emerald-400' },
  warning: { label: 'Attention', text: 'text-amber-300' },
  critical: { label: 'Critical', text: 'text-red-400' },
};

const QUICK_TEMPLATES: Array<{
  label: string;
  title: string;
  body: string;
  category: NotificationCategoryType;
  audience: NotificationAudienceType;
  severity: 'info' | 'success' | 'warning' | 'critical';
}> = [
  {
    label: 'New Arrivals Drop',
    title: 'New Arrivals Just Landed',
    body: 'Fresh fashion, shoes, and handbags are now live on the InnoWear store. Shop before sizes sell out.',
    category: 'new_arrivals',
    audience: 'customers',
    severity: 'info',
  },
  {
    label: 'Weekend Sale',
    title: 'Weekend Collection Offer',
    body: 'Enjoy special ZMW savings across selected outfits, footwear, and curtains on website and Android store.',
    category: 'promotion',
    audience: 'customers',
    severity: 'success',
  },
  {
    label: 'Order Dispatch Notice',
    title: 'Same-Day Lusaka Dispatch Open',
    body: 'Orders confirmed before 16:00 qualify for same-day Lusaka delivery. Track your order anytime in My Orders.',
    category: 'order_update',
    audience: 'customers',
    severity: 'info',
  },
  {
    label: 'Staff Stock Audit',
    title: 'Evening Stock Count Reminder',
    body: 'All floor and stock staff: verify size/colour counts in Inventory before store closing.',
    category: 'announcement',
    audience: 'all',
    severity: 'warning',
  },
];

function formatPlatformLabel(platform?: string): string {
  if (platform === 'android_app') return 'Android App';
  if (platform === 'android_pwa') return 'Android PWA';
  return 'Website';
}

function formatAudienceLabel(audience: string, platform?: string): string {
  const plat =
    platform && platform !== 'all'
      ? ` · ${platform === 'android' ? 'Android Only' : 'Website Only'}`
      : '';
  if (audience === 'customers') return `Customers${plat}`;
  if (audience === 'everyone') return `Customers & Staff${plat}`;
  if (audience === 'owner') return 'CEO / Owner';
  if (audience === 'management') return 'Management';
  return 'All Staff';
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  isOwner,
  canManage,
  isOnline,
  settings,
  fallbackLogs,
  push,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<DashboardTab>('campaigns');
  const [logs, setLogs] = useState<AuditLog[]>(fallbackLogs);
  const [deviceLabel, setDeviceLabel] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<DeviceFilter>('all');
  const [deviceSearch, setDeviceSearch] = useState('');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');

  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastSeverity, setBroadcastSeverity] = useState<
    'info' | 'success' | 'warning' | 'critical'
  >('info');
  const [broadcastAudience, setBroadcastAudience] = useState<NotificationAudienceType>('customers');
  const [broadcastPlatform, setBroadcastPlatform] = useState<NotificationTargetPlatform>('all');
  const [broadcastCategory, setBroadcastCategory] =
    useState<NotificationCategoryType>('promotion');
  const [broadcastDepartment, setBroadcastDepartment] = useState('store');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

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

  const stats = push.overview?.stats;
  const gateway = push.overview?.gateway;
  const allSubscribers = useMemo(() => {
    if (push.overview?.subscribers) return push.overview.subscribers;
    return push.subscriptions;
  }, [push.overview?.subscribers, push.subscriptions]);

  const filteredSubscribers = useMemo(() => {
    const q = deviceSearch.trim().toLowerCase();
    return allSubscribers.filter((sub) => {
      const isCustomer = sub.subscriberType === 'customer';
      const isAndroid = sub.platform === 'android_app' || sub.platform === 'android_pwa';

      if (deviceFilter === 'website' && (!isCustomer || sub.platform !== 'website')) {
        return false;
      }
      if (deviceFilter === 'android' && !isAndroid) {
        return false;
      }
      if (deviceFilter === 'staff' && isCustomer) {
        return false;
      }
      if (q) {
        const hay = `${sub.deviceLabel} ${sub.customerName || ''} ${sub.userEmail || ''} ${
          sub.platform || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allSubscribers, deviceFilter, deviceSearch]);

  const filteredNotifications = useMemo(() => {
    return push.notifications.filter((item) => {
      if (feedFilter === 'unread' && item.isRead) return false;
      if (
        feedFilter === 'customers' &&
        item.targetAudience !== 'customers' &&
        item.targetAudience !== 'everyone'
      ) {
        return false;
      }
      if (
        feedFilter === 'staff' &&
        (item.targetAudience === 'customers')
      ) {
        return false;
      }
      return true;
    });
  }, [feedFilter, push.notifications]);

  const handleRefreshDashboard = async () => {
    if (!isOnline || !push.refreshAll) return;
    setRefreshing(true);
    try {
      await push.refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const handleEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await push.enablePushNotifications(deviceLabel.trim() || undefined);
    if (ok) {
      setDeviceLabel('');
    }
  };

  const applyTemplate = (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    setBroadcastTitle(tpl.title);
    setBroadcastBody(tpl.body);
    setBroadcastCategory(tpl.category);
    setBroadcastAudience(tpl.audience);
    setBroadcastSeverity(tpl.severity);
    setBroadcastPlatform('all');
    setBroadcastDepartment(tpl.audience === 'customers' ? 'store' : 'notifications');
    setBroadcastError(null);
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBroadcastError(null);

    if (!isOnline) {
      setBroadcastError(
        'An active internet connection is required before sending customer or staff notifications.'
      );
      return;
    }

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
        targetPlatform:
          broadcastAudience === 'customers' || broadcastAudience === 'everyone'
            ? broadcastPlatform
            : 'all',
        category: broadcastCategory,
        targetDepartment:
          broadcastAudience === 'customers' ? 'store' : broadcastDepartment,
      });
      setBroadcastTitle('');
      setBroadcastBody('');
    } catch (err: any) {
      setBroadcastError(err?.message || 'Unable to send push notification.');
    } finally {
      setSendingBroadcast(false);
    }
  };

  const totalOptedIn = stats?.totalActiveSubscribers ?? allSubscribers.length;
  const websiteCustomerCount = stats?.websiteCustomers ?? 0;
  const androidCount = stats?.totalAndroidDevices ?? 0;
  const staffCount = stats?.staffSubscribers ?? push.subscriptions.length;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="border-b border-zinc-800 pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-medium mb-1">
            <Bell className="h-3.5 w-3.5" />
            <span>Notification Management Dashboard · Website &amp; Android App</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            Notification Center &amp; Customer Broadcasts
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Manage {settings.businessName} notifications across the Website storefront, Android
            app, and staff terminals. Customer delivery strictly enforces explicit permission and a
            working internet connection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefreshDashboard}
            disabled={!isOnline || refreshing}
            className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {canManage && push.sendCustomerTest && (
            <button
              type="button"
              onClick={() => void push.sendCustomerTest?.('all')}
              disabled={!isOnline || push.sendingCustomerTest}
              className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#111114] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] disabled:opacity-50 cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>
                {push.sendingCustomerTest ? 'Testing Customers...' : 'Test Website & Android'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={push.sendTestPush}
            disabled={!isOnline || push.sendingTest}
            className="min-h-[38px] inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3.5 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <BellRing className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>{push.sendingTest ? 'Sending Test...' : 'Test My Device'}</span>
          </button>
        </div>
      </div>

      {/* Internet & Permission Guardrail Strip */}
      <div
        className={`border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
          isOnline
            ? 'border-zinc-800 bg-[#111114] text-zinc-300'
            : 'border-red-500/40 bg-red-950/20 text-red-200'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {isOnline ? (
            <Wifi className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <WifiOff className="h-4 w-4 text-red-400 shrink-0" />
          )}
          <span>
            {isOnline
              ? 'Internet Connection Active · Cloud push dispatch ready for permitted Website & Android customers.'
              : 'Offline Mode — Notification sending and device registration are paused until a working internet connection is restored.'}
          </span>
        </div>
        <span className="font-mono-tabular text-[11px] text-zinc-400 shrink-0">
          Permission Gate: Strict · VAPID {gateway?.vapidConfigured ? 'Active' : 'Ready'}
        </span>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y lg:divide-y-0 divide-x divide-zinc-800">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-zinc-400">Permitted Devices</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-zinc-50">
            {totalOptedIn}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Explicit permission granted
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs text-zinc-400">Website Customers</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-[#F3E5AB]">
            {websiteCustomerCount}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Online Storefront Web Push
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs text-zinc-400">Android App &amp; PWA</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-emerald-400">
            {androidCount}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500 font-mono-tabular">
            {stats?.androidAppSubscribers ?? 0} App · {stats?.androidPwaSubscribers ?? 0} PWA
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs text-zinc-400">Staff &amp; Unread Feed</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-zinc-50">
            {staffCount}
            <span className="ml-2 text-xs font-normal text-zinc-400">
              · {push.unreadCount} unread
            </span>
          </p>
          <p className="mt-1 text-[11px] text-zinc-500 font-mono-tabular">
            {stats?.customerBroadcastsSent ?? 0} customer alerts sent
          </p>
        </div>
      </section>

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

      {/* Navigation Tabs */}
      <div className="border-b border-zinc-800 flex flex-wrap gap-1">
        {(
          [
            { id: 'campaigns', label: 'Broadcast & Campaigns' },
            { id: 'devices', label: `Connected Devices (${allSubscribers.length})` },
            { id: 'integrations', label: 'Android & Website Setup' },
            { id: 'feed', label: `Feed & Audit (${push.notifications.length})` },
          ] as Array<{ id: DashboardTab; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#D4AF37] text-[#F3E5AB]'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Broadcast & Campaigns */}
      {activeTab === 'campaigns' && (
        <div className="space-y-6">
          {canManage ? (
            <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-[#D4AF37]" />
                  <div>
                    <h2 className="font-display text-base font-semibold text-zinc-100">
                      Send Notification to Website, Android App &amp; Staff
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Delivered only to customers and staff with active permission and internet
                      connectivity.
                    </p>
                  </div>
                </div>
              </div>

              {/* Quick Templates */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-zinc-500 mr-1">Quick Templates:</span>
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-[11px] text-zinc-300 hover:border-[#D4AF37]/60 hover:text-[#F3E5AB] transition-colors cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              {broadcastError && (
                <div className="border border-red-500/40 bg-red-950/20 px-3 py-2 text-xs text-red-200">
                  {broadcastError}
                </div>
              )}

              <form onSubmit={handleBroadcastSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-zinc-300">
                        Notification Title
                      </label>
                      <span className="font-mono-tabular text-[11px] text-zinc-500">
                        {broadcastTitle.length}/90
                      </span>
                    </div>
                    <input
                      type="text"
                      value={broadcastTitle}
                      onChange={(e) => setBroadcastTitle(e.target.value)}
                      maxLength={90}
                      placeholder="e.g. Weekend New Arrivals — Lusaka & Online"
                      className="w-full h-10 border border-zinc-800 bg-[#09090B] px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Target Audience
                    </label>
                    <select
                      value={broadcastAudience}
                      onChange={(e) => {
                        const next = e.target.value as NotificationAudienceType;
                        setBroadcastAudience(next);
                        if (next === 'customers') {
                          setBroadcastCategory('promotion');
                          setBroadcastDepartment('store');
                        } else if (next === 'all' || next === 'management' || next === 'owner') {
                          setBroadcastCategory('announcement');
                          setBroadcastDepartment('notifications');
                        }
                      }}
                      className="w-full h-10 border border-zinc-800 bg-[#09090B] px-3 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    >
                      <option value="customers">Website &amp; Android Customers</option>
                      <option value="everyone">Everyone (Customers + Staff)</option>
                      <option value="all">All Active Staff</option>
                      <option value="management">Managers &amp; CEO</option>
                      {isOwner && <option value="owner">CEO / Owner Only</option>}
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-zinc-300">
                      Message Body
                    </label>
                    <span className="font-mono-tabular text-[11px] text-zinc-500">
                      {broadcastBody.length}/240
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={broadcastBody}
                    onChange={(e) => setBroadcastBody(e.target.value)}
                    maxLength={240}
                    placeholder="Write the message customers or staff will see on their Website browser or Android phone..."
                    className="w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Category / Topic
                    </label>
                    <select
                      value={broadcastCategory}
                      onChange={(e) =>
                        setBroadcastCategory(e.target.value as NotificationCategoryType)
                      }
                      className="w-full h-10 border border-zinc-800 bg-[#09090B] px-3 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    >
                      <option value="promotion">Promotion &amp; Deals</option>
                      <option value="new_arrivals">New Arrivals Drop</option>
                      <option value="order_update">Order &amp; Delivery Notice</option>
                      <option value="announcement">General Announcement</option>
                      <option value="low_stock">Low Stock Alert</option>
                      <option value="sale">Sales Alert</option>
                      <option value="security">Security Alert</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Delivery Channel
                    </label>
                    <select
                      value={broadcastPlatform}
                      disabled={
                        broadcastAudience !== 'customers' && broadcastAudience !== 'everyone'
                      }
                      onChange={(e) =>
                        setBroadcastPlatform(e.target.value as NotificationTargetPlatform)
                      }
                      className="w-full h-10 border border-zinc-800 bg-[#09090B] px-3 text-xs text-zinc-100 disabled:opacity-50 focus:border-[#D4AF37] focus:outline-none"
                    >
                      <option value="all">Website + Android App</option>
                      <option value="android">Android App &amp; PWA Only</option>
                      <option value="website">Website Browsers Only</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Priority
                      </label>
                      <select
                        value={broadcastSeverity}
                        onChange={(e) =>
                          setBroadcastSeverity(
                            e.target.value as 'info' | 'success' | 'warning' | 'critical'
                          )
                        }
                        className="w-full h-10 border border-zinc-800 bg-[#09090B] px-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                      >
                        <option value="info">Info</option>
                        <option value="success">Success</option>
                        <option value="warning">Warning</option>
                        <option value="critical">Urgent</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Link Module
                      </label>
                      <select
                        value={
                          broadcastAudience === 'customers' ? 'store' : broadcastDepartment
                        }
                        disabled={broadcastAudience === 'customers'}
                        onChange={(e) => setBroadcastDepartment(e.target.value)}
                        className="w-full h-10 border border-zinc-800 bg-[#09090B] px-2 text-xs text-zinc-100 disabled:opacity-50 focus:border-[#D4AF37] focus:outline-none"
                      >
                        <option value="store">Online Store</option>
                        <option value="orders">Orders &amp; Delivery</option>
                        <option value="notifications">Alerts</option>
                        <option value="payments">Payments</option>
                        <option value="pos">POS</option>
                        <option value="inventory">Inventory</option>
                        <option value="overview">Overview</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-800/80">
                  <p className="text-[11px] text-zinc-400">
                    {isOnline
                      ? 'Only customers and staff who granted notification permission will receive this push.'
                      : 'Internet connection offline — reconnect before sending notifications.'}
                  </p>
                  <button
                    type="submit"
                    disabled={!isOnline || sendingBroadcast}
                    className="min-h-[40px] inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{sendingBroadcast ? 'Sending...' : 'Send Notification'}</span>
                  </button>
                </div>
              </form>
            </section>
          ) : (
            <div className="border border-zinc-800 bg-[#111114] p-6 text-xs text-zinc-400">
              Manager or CEO permissions are required to send customer or team broadcasts. Switch
              to the Connected Devices or Feed tabs to view alerts.
            </div>
          )}

          {/* Automated Trigger Matrix */}
          <section className="grid grid-cols-1 md:grid-cols-3 border border-zinc-800 bg-[#111114] divide-y md:divide-y-0 md:divide-x divide-zinc-800">
            <div className="p-5">
              <p className="text-xs text-zinc-400">Customer Order &amp; Payment Alerts</p>
              <p className="mt-1.5 text-sm font-semibold text-emerald-400">
                Active · Permission-Gated
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Automatically notifies opted-in Website &amp; Android customers when their order is
                placed and payment is confirmed.
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-zinc-400">POS Sales &amp; Low-Stock Triggers</p>
              <p className="mt-1.5 text-sm font-semibold text-emerald-400">Active · Live</p>
              <p className="mt-1 text-xs text-zinc-500">
                Real-time alerts to staff devices whenever ZMW sales complete or stock reaches its
                reorder threshold.
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-zinc-400">Security &amp; Access Controls</p>
              <p className="mt-1.5 text-sm font-semibold text-emerald-400">Active · Live</p>
              <p className="mt-1 text-xs text-zinc-500">
                Blocked login attempts, failed Admin passwords, and staff role modifications.
              </p>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Connected Devices & Permissions */}
      {activeTab === 'devices' && (
        <section className="border border-zinc-800 bg-[#111114]">
          <div className="p-5 border-b border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Devices' },
                  { id: 'website', label: 'Website Customers' },
                  { id: 'android', label: 'Android App & PWA' },
                  { id: 'staff', label: 'Staff Terminals' },
                ] as Array<{ id: DeviceFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDeviceFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                    deviceFilter === f.id
                      ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#F3E5AB]'
                      : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={deviceSearch}
                onChange={(e) => setDeviceSearch(e.target.value)}
                placeholder="Search customer or device..."
                className="w-full h-9 border border-zinc-800 bg-[#09090B] pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          {filteredSubscribers.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Users className="h-6 w-6 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">No matching devices found</p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Devices appear here after a customer clicks &ldquo;Allow Notifications&rdquo; on the
                Website or Android App, or when a staff member subscribes their device.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80">
              {filteredSubscribers.map((sub) => {
                const isCustomer = sub.subscriberType === 'customer';
                const isAndroid =
                  sub.platform === 'android_app' || sub.platform === 'android_pwa';
                return (
                  <div
                    key={sub.id}
                    className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-zinc-900/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isAndroid ? (
                          <Smartphone className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
                        ) : (
                          <Globe className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
                        )}
                        <span className="font-semibold text-zinc-100">
                          {sub.deviceLabel}
                        </span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-[#F3E5AB]">
                          {isCustomer ? 'Customer' : 'Staff'}
                        </span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-zinc-400">
                          {formatPlatformLabel(sub.platform)}
                        </span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-emerald-400">
                          Permission: {sub.permissionStatus || 'granted'}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 font-mono-tabular">
                        {sub.customerName || sub.userEmail || 'Guest Customer'} · Last connected{' '}
                        {new Date(sub.lastConnectedAt || sub.updatedAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                      {isCustomer ? (
                        <span className="text-[11px] text-zinc-400">
                          Topics:{' '}
                          {[
                            sub.notifyOrders ? 'Orders' : null,
                            sub.notifyNewArrivals ? 'New Arrivals' : null,
                            sub.notifyPromotions ? 'Promotions' : null,
                          ]
                            .filter(Boolean)
                            .join(', ') || 'None'}
                        </span>
                      ) : (
                        <span className="text-[11px] text-zinc-400">
                          Alerts:{' '}
                          {[
                            sub.notifySales ? 'Sales' : null,
                            sub.notifyLowStock ? 'Low Stock' : null,
                            sub.notifySecurity ? 'Security' : null,
                            sub.notifyCustom ? 'Broadcasts' : null,
                          ]
                            .filter(Boolean)
                            .join(', ') || 'None'}
                        </span>
                      )}

                      {canManage && push.removeAnySubscriber && (
                        <button
                          type="button"
                          onClick={() => void push.removeAnySubscriber?.(sub.id)}
                          aria-label={`Remove ${sub.deviceLabel}`}
                          className="border border-zinc-800 bg-[#09090B] p-1.5 text-zinc-400 hover:border-red-500/50 hover:text-red-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Android & Website Setup */}
      {activeTab === 'integrations' && (
        <div className="space-y-6">
          {/* This Staff Device Registration */}
          <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-zinc-100 flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#D4AF37]" />
                  <span>This Management Device Push Registration</span>
                </h2>
                <p className="text-xs text-zinc-400">
                  {!push.supported
                    ? 'Browser PushManager unavailable in this view. Live in-app alerts remain active while online.'
                    : push.isCurrentDeviceSubscribed
                      ? 'Active — background Web Push notifications are enabled for this browser/Android device.'
                      : push.permission === 'denied'
                        ? 'Blocked in browser site settings. Re-enable notifications in browser permissions or open in a dedicated tab.'
                        : 'Subscribe this browser, Android PWA, or Android app to receive instant management alerts.'}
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
                      <span>
                        {push.subscribing ? 'Enabling...' : 'Enable Push Notifications'}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            </div>

            {push.subscriptions.length > 0 && (
              <div className="border-t border-zinc-800 pt-4 space-y-3">
                <p className="text-xs font-medium text-zinc-300">
                  Your Subscribed Staff Devices ({push.subscriptions.length})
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
                        <p className="text-[11px] text-zinc-500 font-mono-tabular">
                          {formatPlatformLabel(sub.platform)} · Updated{' '}
                          {new Date(sub.updatedAt).toLocaleString()}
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

          {/* Website & Android App Connection Architecture */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-zinc-800 bg-[#111114] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Globe className="h-4 w-4 text-[#D4AF37]" />
                  <span>Website Storefront Integration</span>
                </div>
                <span className="text-xs font-medium text-emerald-400">Connected</span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Customers visiting <span className="text-zinc-200">/store</span> can open the
                header <strong className="text-zinc-200">Alerts</strong> bell, verify their internet
                connection, and explicitly tap <strong className="text-zinc-200">Allow Notifications</strong>{' '}
                to subscribe via Web Push (VAPID) and live storefront streams.
              </p>
              <div className="border border-zinc-800 bg-[#09090B] p-3 text-[11px] font-mono-tabular text-zinc-400 space-y-1">
                <div>Endpoint: {gateway?.websiteEndpoint || '/api/storefront/notifications/subscribe'}</div>
                <div>Service Worker: /sw-push.js · Deep links to /store?order=REF</div>
              </div>
            </div>

            <div className="border border-zinc-800 bg-[#111114] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Smartphone className="h-4 w-4 text-[#D4AF37]" />
                  <span>Android App &amp; PWA Bridge</span>
                </div>
                <span className="text-xs font-medium text-emerald-400">Ready</span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Supports Android Capacitor native push (<code className="text-zinc-200">PushNotifications</code>{' '}
                / <code className="text-zinc-200">LocalNotifications</code>), Android WebView JS bridge (
                <code className="text-zinc-200">window.InnoWearAndroid</code>), and Android Chrome
                installed PWAs—enforcing Android runtime notification permission and internet health.
              </p>
              <div className="border border-zinc-800 bg-[#09090B] p-3 text-[11px] font-mono-tabular text-zinc-400 space-y-1">
                <div>Endpoint: {gateway?.androidEndpoint || '/api/android/notifications/register'}</div>
                <div>
                  Native FCM Relay:{' '}
                  {gateway?.fcmConfigured
                    ? 'Active (FCM Service Account)'
                    : 'Web Push + Capacitor Local / SSE Active'}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: Notification Feed & Security Audit */}
      {activeTab === 'feed' && (
        <div className="space-y-6">
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-semibold text-zinc-100 mr-2">
                  Notification History ({push.unreadCount} unread)
                </h2>
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unread', label: 'Unread' },
                    { id: 'customers', label: 'Customers' },
                    { id: 'staff', label: 'Staff' },
                  ] as Array<{ id: FeedFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFeedFilter(f.id)}
                    className={`px-2.5 py-1 text-[11px] border cursor-pointer ${
                      feedFilter === f.id
                        ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#F3E5AB]'
                        : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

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
              ) : filteredNotifications.length === 0 ? (
                <div className="p-6 text-xs text-zinc-500">
                  No notifications in this filter yet.
                </div>
              ) : (
                filteredNotifications.map((item) => {
                  const style = SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.info;
                  return (
                    <div
                      key={item.id}
                      className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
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
                          <span className="text-zinc-400 capitalize">
                            {item.category.replace('_', ' ')}
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-zinc-500">
                            {formatAudienceLabel(item.targetAudience, item.targetPlatform)}
                          </span>
                        </div>
                        <p className="text-sm text-zinc-200">{item.body}</p>
                        <p className="text-[11px] text-zinc-500 font-mono-tabular">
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

          {isOwner && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-base font-semibold text-zinc-100 flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#D4AF37]" />
                  <span>Recent Security &amp; Notification Audit Events</span>
                </h2>
                <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
                  PostgreSQL Verified
                </span>
              </div>

              <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
                {logs.length === 0 ? (
                  <div className="p-6 text-xs text-zinc-500">
                    No security or notification audit logs recorded yet.
                  </div>
                ) : (
                  logs.slice(0, 12).map((log) => (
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
      )}
    </div>
  );
};
