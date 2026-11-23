import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DepartmentId,
  PushNotificationItem,
  PushSubscriptionSummary,
} from '../types.ts';
import {
  deletePushDevice,
  fetchNotificationsFeed,
  fetchPushConfig,
  getAuthTokenForStream,
  markAllNotificationsRead,
  markNotificationRead,
  savePushSubscription,
  sendPushBroadcast,
  sendTestPushNotification,
  unsubscribePushEndpoint,
  updatePushPreferences,
} from '../lib/api.ts';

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

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser Device';
  const ua = navigator.userAgent;
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = 'Device';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} on ${os}`;
}

export function usePushNotifications(
  isOnline: boolean,
  onNavigateDepartment?: (dept: DepartmentId) => void
) {
  const supported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const inIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    supported ? Notification.permission : 'unsupported'
  );
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionSummary[]>([]);
  const [notifications, setNotifications] = useState<PushNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveToast, setLiveToast] = useState<PushNotificationItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((item: PushNotificationItem) => {
    setLiveToast(item);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setLiveToast(null);
    }, 6500);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!isOnline) return;
    setLoading(true);
    try {
      const [configRes, feedRes] = await Promise.all([
        fetchPushConfig(),
        fetchNotificationsFeed(50),
      ]);
      setSubscriptions(configRes.subscriptions);
      setNotifications(feedRes.notifications);
      setUnreadCount(feedRes.unreadCount);

      if (supported) {
        setPermission(Notification.permission);
        const reg = await navigator.serviceWorker.getRegistration();
        const existingSub = await reg?.pushManager.getSubscription();
        setCurrentEndpoint(existingSub?.endpoint || null);
      }
    } catch {
      // Keep last known notifications state if offline or syncing
    } finally {
      setLoading(false);
    }
  }, [isOnline, supported]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Listen for Service Worker notification click messages so tapping a push alert jumps to that module
  useEffect(() => {
    if (!supported || !onNavigateDepartment) return;
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'INNOWEAR_NOTIFICATION_CLICK') {
        const dept = String(event.data?.department || 'notifications') as DepartmentId;
        onNavigateDepartment(dept);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage);
    };
  }, [supported, onNavigateDepartment]);

  // Authenticated SSE real-time stream (via fetch so Bearer header is never exposed in URLs)
  useEffect(() => {
    if (!isOnline) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let activeController: AbortController | null = null;
    let attempt = 0;

    const connect = async () => {
      if (cancelled) return;
      activeController = new AbortController();

      try {
        const token = await getAuthTokenForStream();
        const res = await fetch('/api/notifications/stream', {
          headers: { Authorization: `Bearer ${token}` },
          signal: activeController.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`Stream HTTP ${res.status}`);
        }

        attempt = 0;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            let dataRaw = '';
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataRaw += line.slice(5).trim();
              }
            }

            if (eventName === 'notification' && dataRaw) {
              try {
                const incoming = JSON.parse(dataRaw) as PushNotificationItem;
                setNotifications((prev) => {
                  if (prev.some((n) => n.id === incoming.id)) return prev;
                  return [incoming, ...prev].slice(0, 60);
                });
                setUnreadCount((prev) => prev + 1);
                showToast(incoming);
              } catch {
                // Ignore malformed SSE payload
              }
            }
          }
        }
      } catch {
        // Reconnect cleanly below unless unmounted
      }

      if (!cancelled) {
        const delayMs = Math.min(3000 * Math.pow(2, attempt), 20000);
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delayMs);
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      activeController?.abort();
    };
  }, [isOnline, showToast]);

  const enablePushNotifications = async (customDeviceLabel?: string) => {
    setError(null);
    setNotice(null);

    if (!supported) {
      setError('This browser does not support Web Push notifications.');
      return false;
    }

    setSubscribing(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== 'granted') {
        if (inIframe) {
          setError(
            'Your browser blocked the notification prompt inside this embedded preview frame. Open InnoWear IEMS in a dedicated browser tab or installed PWA to enable device push notifications.'
          );
        } else {
          setError(
            'Notification permission was not granted. Allow notifications in your browser site settings and try again.'
          );
        }
        return false;
      }

      const registration = await navigator.serviceWorker.ready;
      const configRes = await fetchPushConfig();
      const applicationServerKey = urlBase64ToUint8Array(configRes.vapidPublicKey);

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      }

      const subJson = subscription.toJSON();
      const label = (customDeviceLabel || detectDeviceLabel()).trim();
      const saved = await savePushSubscription(subJson, label);

      setCurrentEndpoint(subscription.endpoint);
      setSubscriptions((prev) => {
        const others = prev.filter((s) => s.id !== saved.subscription.id);
        return [saved.subscription, ...others];
      });
      setNotice(`Push notifications enabled on ${saved.subscription.deviceLabel}.`);
      return true;
    } catch (err: any) {
      const msg = String(err?.message || 'Unable to enable push notifications.');
      if (inIframe && /denied|permission|push service|abort/i.test(msg)) {
        setError(
          'Device push registration is restricted inside this embedded preview frame. Open the app in a new tab or install it to receive OS push notifications.'
        );
      } else {
        setError(msg);
      }
      return false;
    } finally {
      setSubscribing(false);
    }
  };

  const disableCurrentDevicePush = async () => {
    setError(null);
    setNotice(null);
    setSubscribing(true);
    try {
      if (supported) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          const endpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => {});
          await unsubscribePushEndpoint(endpoint);
          setSubscriptions((prev) => prev.filter((s) => s.endpoint !== endpoint));
        }
      }
      setCurrentEndpoint(null);
      setNotice('Push notifications disabled on this device.');
    } catch (err: any) {
      setError(err?.message || 'Unable to disable push notifications.');
    } finally {
      setSubscribing(false);
    }
  };

  const removeDeviceSubscription = async (subscriptionId: number) => {
    setError(null);
    setNotice(null);
    try {
      const target = subscriptions.find((s) => s.id === subscriptionId);
      await deletePushDevice(subscriptionId);
      if (target && target.endpoint === currentEndpoint && supported) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub && sub.endpoint === currentEndpoint) {
          await sub.unsubscribe().catch(() => {});
        }
        setCurrentEndpoint(null);
      }
      setSubscriptions((prev) => prev.filter((s) => s.id !== subscriptionId));
      setNotice('Device removed from push notifications.');
    } catch (err: any) {
      setError(err?.message || 'Unable to remove device.');
    }
  };

  const updateDevicePreferences = async (
    subscriptionId: number,
    prefs: {
      notifySales?: boolean;
      notifyLowStock?: boolean;
      notifySecurity?: boolean;
      notifyCustom?: boolean;
    }
  ) => {
    setError(null);
    try {
      const res = await updatePushPreferences(subscriptionId, prefs);
      setSubscriptions((prev) =>
        prev.map((s) => (s.id === subscriptionId ? res.subscription : s))
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to update alert category preference.');
    }
  };

  const sendTestPush = async () => {
    setError(null);
    setNotice(null);
    setSendingTest(true);
    try {
      const res = await sendTestPushNotification();
      setNotifications((prev) => {
        if (prev.some((n) => n.id === res.notification.id)) return prev;
        return [res.notification, ...prev].slice(0, 60);
      });

      if (res.pushDelivered > 0) {
        setNotice(
          `Test push dispatched to ${res.pushDelivered} subscribed device${res.pushDelivered === 1 ? '' : 's'}.`
        );
      } else if (supported && Notification.permission === 'granted') {
        const reg = await navigator.serviceWorker.ready.catch(() => null);
        if (reg) {
          await reg.showNotification(res.notification.title, {
            body: res.notification.body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: `innowear-test-${res.notification.id}`,
          });
        }
        setNotice('Test notification shown locally and delivered in-app.');
      } else {
        setNotice(
          'Live in-app alert sent. Enable browser push permission above for background device popups.'
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to send test push notification.');
    } finally {
      setSendingTest(false);
    }
  };

  const broadcastAlert = async (payload: {
    title: string;
    body: string;
    severity: 'info' | 'success' | 'warning' | 'critical';
    targetAudience: 'all' | 'management' | 'owner';
    targetDepartment: string;
  }) => {
    setError(null);
    setNotice(null);
    const res = await sendPushBroadcast(payload);
    setNotifications((prev) => {
      if (prev.some((n) => n.id === res.notification.id)) return prev;
      return [res.notification, ...prev].slice(0, 60);
    });
    setNotice(`Push broadcast sent ("${res.notification.title}").`);
    return res.notification;
  };

  const markRead = async (notificationId: number) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await markNotificationRead(notificationId);
    } catch {
      // Ignore transient network errors
    }
  };

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch {
      // Ignore transient network errors
    }
  };

  const isCurrentDeviceSubscribed = Boolean(
    currentEndpoint && subscriptions.some((s) => s.endpoint === currentEndpoint)
  );

  return {
    supported,
    inIframe,
    permission,
    isCurrentDeviceSubscribed,
    subscriptions,
    notifications,
    unreadCount,
    liveToast,
    loading,
    subscribing,
    sendingTest,
    error,
    notice,
    dismissToast: () => setLiveToast(null),
    refreshAll,
    enablePushNotifications,
    disableCurrentDevicePush,
    removeDeviceSubscription,
    updateDevicePreferences,
    sendTestPush,
    broadcastAlert,
    markRead,
    markAllRead,
  };
}
