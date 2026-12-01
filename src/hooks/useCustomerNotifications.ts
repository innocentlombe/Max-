import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CustomerNotificationPreferences,
  NotificationPlatform,
  PushNotificationItem,
} from '../types.ts';
import {
  fetchCustomerNotificationConfig,
  fetchCustomerNotificationsFeed,
  markAllCustomerNotificationsRead,
  markCustomerNotificationRead,
  subscribeCustomerNotifications,
  unsubscribeCustomerNotifications,
  updateCustomerNotificationPreferences,
} from '../lib/api.ts';
import {
  detectNotificationDeviceLabel,
  detectNotificationPlatform,
  getCapacitorNativeAndroidToken,
  getOrCreateCustomerNotificationKey,
  isCapacitorAndroidApp,
  requestCustomerNotificationPermission,
  showNativeAndroidOrBrowserNotification,
  verifyWorkingInternetConnection,
} from '../lib/android-push-bridge.ts';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function useCustomerNotifications(options: {
  customerName?: string;
  onOpenOrder?: (orderRef: string) => void;
}) {
  const { customerName, onOpenOrder } = options;

  const [customerKey] = useState<string>(() => getOrCreateCustomerNotificationKey());
  const [platform] = useState<NotificationPlatform>(() => detectNotificationPlatform());
  const [deviceLabel] = useState<string>(() => detectNotificationDeviceLabel());

  const browserSupported =
    typeof window !== 'undefined' &&
    (('Notification' in window) || isCapacitorAndroidApp());

  const [internetConnected, setInternetConnected] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [internetLatencyMs, setInternetLatencyMs] = useState<number | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (isCapacitorAndroidApp()) return 'default';
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });

  const [subscribed, setSubscribed] = useState(false);
  const [preferences, setPreferences] = useState<CustomerNotificationPreferences>({
    notifyOrders: true,
    notifyPromotions: true,
    notifyNewArrivals: true,
  });
  const [notifications, setNotifications] = useState<PushNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveBanner, setLiveBanner] = useState<PushNotificationItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const seenIdsRef = useRef<Set<number>>(new Set());
  const bannerTimerRef = useRef<number | null>(null);

  const checkConnectivity = useCallback(async () => {
    const check = await verifyWorkingInternetConnection();
    setInternetConnected(check.online);
    setInternetLatencyMs(check.latencyMs ?? null);
    return check;
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      void checkConnectivity();
    };
    const handleOffline = () => {
      setInternetConnected(false);
      setInternetLatencyMs(null);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void checkConnectivity();
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [checkConnectivity]);

  const showIncomingAlert = useCallback(
    (item: PushNotificationItem) => {
      if (seenIdsRef.current.has(item.id)) return;
      seenIdsRef.current.add(item.id);
      setLiveBanner(item);
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setLiveBanner(null);
      }, 9000);

      void showNativeAndroidOrBrowserNotification({
        id: item.id,
        title: item.title,
        body: item.body,
        orderRef: item.orderRef,
        url: item.orderRef ? `/store?order=${encodeURIComponent(item.orderRef)}` : '/store',
      });
    },
    []
  );

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  // Load current opt-in state and feed ONLY when online
  const syncState = useCallback(async () => {
    if (!internetConnected) return;
    try {
      const cfg = await fetchCustomerNotificationConfig(customerKey);
      const granted =
        isCapacitorAndroidApp()
          ? Boolean(cfg.subscribed)
          : typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted';

      if (typeof window !== 'undefined' && 'Notification' in window && !isCapacitorAndroidApp()) {
        setPermission(Notification.permission);
      } else if (cfg.subscribed && isCapacitorAndroidApp()) {
        setPermission('granted');
      }

      if (cfg.subscribed && cfg.subscription && granted) {
        setSubscribed(true);
        setPreferences({
          notifyOrders: cfg.subscription.notifyOrders ?? true,
          notifyPromotions: cfg.subscription.notifyPromotions ?? true,
          notifyNewArrivals: cfg.subscription.notifyNewArrivals ?? true,
        });
        const feed = await fetchCustomerNotificationsFeed(customerKey, platform);
        setNotifications(feed.notifications);
        setUnreadCount(feed.unreadCount);
        for (const item of feed.notifications) {
          seenIdsRef.current.add(item.id);
        }
      } else {
        setSubscribed(false);
        setNotifications([]);
        setUnreadCount(0);
      }
    } catch {
      // Offline or unreachable
    }
  }, [customerKey, internetConnected, platform]);

  useEffect(() => {
    void syncState();
  }, [syncState]);

  // Listen to Service Worker click messages for order deep links
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !onOpenOrder) {
      return;
    }
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'INNOWEAR_NOTIFICATION_CLICK' && event.data?.orderRef) {
        onOpenOrder(String(event.data.orderRef));
      }
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage);
  }, [onOpenOrder]);

  // Real-time customer SSE stream — STRICTLY requires permission granted + working internet
  useEffect(() => {
    if (!internetConnected || !subscribed || permission !== 'granted') {
      return;
    }

    let cancelled = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      const url = `/api/storefront/notifications/stream?customerKey=${encodeURIComponent(
        customerKey
      )}&platform=${encodeURIComponent(platform)}`;
      source = new EventSource(url);

      source.addEventListener('notification', (event: MessageEvent) => {
        try {
          const incoming = JSON.parse(event.data) as PushNotificationItem;
          let added = false;
          setNotifications((prev) => {
            if (prev.some((n) => n.id === incoming.id)) return prev;
            added = true;
            return [incoming, ...prev].slice(0, 40);
          });
          if (added) {
            setUnreadCount((c) => c + 1);
            showIncomingAlert(incoming);
          }
        } catch {
          // Ignore malformed event
        }
      });

      source.onerror = () => {
        source?.close();
        source = null;
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 6000);
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      source?.close();
    };
  }, [customerKey, internetConnected, permission, platform, showIncomingAlert, subscribed]);

  const enableNotifications = async (): Promise<boolean> => {
    setError(null);
    setNotice(null);

    if (!browserSupported) {
      setError('Notifications are not supported on this device browser.');
      return false;
    }

    setBusy(true);
    try {
      const netCheck = await checkConnectivity();
      if (!netCheck.online) {
        setError(
          netCheck.reason ||
            'A working internet connection is required before allowing notifications.'
        );
        return false;
      }

      const perm = await requestCustomerNotificationPermission();
      setPermission(perm);

      if (perm !== 'granted') {
        setError(
          'Customer permission is required. Please tap "Allow" when prompted or enable notifications in your browser/Android settings.'
        );
        return false;
      }

      let nativeToken: string | undefined;
      let webPushSub: PushSubscriptionJSON | null = null;

      if (isCapacitorAndroidApp()) {
        nativeToken = (await getCapacitorNativeAndroidToken(customerKey)) || undefined;
      } else if ('serviceWorker' in navigator && 'PushManager' in window) {
        try {
          const cfg = await fetchCustomerNotificationConfig(customerKey);
          const reg = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise<never>((_, reject) =>
              window.setTimeout(() => reject(new Error('SW timeout')), 4500)
            ),
          ]);
          const applicationServerKey = urlBase64ToUint8Array(cfg.vapidPublicKey);
          let existing = await reg.pushManager.getSubscription();
          if (!existing) {
            existing = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey,
            });
          }
          webPushSub = existing.toJSON();
        } catch {
          // Allow live connected SSE + browser popup alerts if PushManager is restricted in preview frame
          webPushSub = null;
        }
      }

      const res = await subscribeCustomerNotifications({
        customerKey,
        permissionStatus: 'granted',
        platform,
        customerName: customerName?.trim() || undefined,
        deviceLabel,
        nativeToken,
        subscription: webPushSub,
        notifyOrders: preferences.notifyOrders,
        notifyPromotions: preferences.notifyPromotions,
        notifyNewArrivals: preferences.notifyNewArrivals,
      });

      setSubscribed(res.subscribed);
      setNotice(
        platform === 'android_app'
          ? 'Connected to InnoWear Android App notifications.'
          : platform === 'android_pwa'
            ? 'Connected to InnoWear Android notifications.'
            : 'Connected to InnoWear website notifications.'
      );
      await syncState();
      return true;
    } catch (err: any) {
      setError(err?.message || 'Unable to enable notifications.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const disableNotifications = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        await sub?.unsubscribe().catch(() => {});
      }
      if (internetConnected) {
        await unsubscribeCustomerNotifications(customerKey).catch(() => {});
      }
      setSubscribed(false);
      setNotifications([]);
      setUnreadCount(0);
      setNotice('Notifications paused for this device.');
    } catch (err: any) {
      setError(err?.message || 'Unable to disable notifications.');
    } finally {
      setBusy(false);
    }
  };

  const updateTopicPreferences = async (next: Partial<CustomerNotificationPreferences>) => {
    setError(null);
    const netCheck = await checkConnectivity();
    if (!netCheck.online) {
      setError('A working internet connection is required to update notification preferences.');
      return;
    }
    const merged = { ...preferences, ...next };
    setPreferences(merged);
    if (!subscribed) return;

    try {
      await updateCustomerNotificationPreferences(customerKey, {
        ...merged,
        customerName: customerName?.trim() || undefined,
      });
      setNotice('Notification preferences updated.');
    } catch (err: any) {
      setError(err?.message || 'Unable to update preferences.');
    }
  };

  const markRead = async (notificationId: number) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    if (!internetConnected) return;
    await markCustomerNotificationRead(notificationId, customerKey).catch(() => {});
  };

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    if (!internetConnected) return;
    await markAllCustomerNotificationsRead(customerKey, platform).catch(() => {});
  };

  return {
    customerKey,
    platform,
    deviceLabel,
    browserSupported,
    internetConnected,
    internetLatencyMs,
    permission,
    subscribed,
    preferences,
    notifications,
    unreadCount,
    liveBanner,
    busy,
    error,
    notice,
    dismissBanner: () => setLiveBanner(null),
    checkConnectivity,
    enableNotifications,
    disableNotifications,
    updateTopicPreferences,
    markRead,
    markAllRead,
    activeOrderNotificationKey:
      subscribed && permission === 'granted' && internetConnected ? customerKey : '',
  };
}
