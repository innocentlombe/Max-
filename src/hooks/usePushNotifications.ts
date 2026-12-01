import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DepartmentId,
  NotificationAudienceType,
  NotificationCategoryType,
  NotificationDashboardOverview,
  NotificationTargetPlatform,
  PushNotificationItem,
  PushSubscriptionSummary,
} from '../types.ts';
import {
  deleteNotificationSubscriber,
  deletePushDevice,
  fetchNotificationDashboardOverview,
  fetchNotificationsFeed,
  fetchPushConfig,
  getAuthTokenForStream,
  markAllNotificationsRead,
  markNotificationRead,
  savePushSubscription,
  sendCustomerTestNotification,
  sendPushBroadcast,
  sendTestPushNotification,
  unsubscribePushEndpoint,
  updatePushPreferences,
} from '../lib/api.ts';
import {
  detectNotificationDeviceLabel,
  detectNotificationPlatform,
  getCapacitorNativeAndroidToken,
  isCapacitorAndroidApp,
  requestCustomerNotificationPermission,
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

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function waitForServiceWorkerReady(timeoutMs = 6000): Promise<ServiceWorkerRegistration> {
  const timeoutPromise = new Promise<never>((_, reject) => {
    window.setTimeout(
      () => reject(new Error('Service worker activation timed out. Refresh the page and try again.')),
      timeoutMs
    );
  });
  return Promise.race([navigator.serviceWorker.ready, timeoutPromise]);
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

function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.05, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playNote(880, 0, 0.14);
    playNote(1174.66, 0.09, 0.18);
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore autoplay/audio restrictions
  }
}

export function usePushNotifications(
  isOnline: boolean,
  onNavigateDepartment?: (dept: DepartmentId) => void,
  enabled = true
) {
  const supported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const browserNotificationsSupported =
    typeof window !== 'undefined' && 'Notification' in window;

  const inIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    browserNotificationsSupported ? Notification.permission : 'unsupported'
  );
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionSummary[]>([]);
  const [overview, setOverview] = useState<NotificationDashboardOverview | null>(null);
  const [notifications, setNotifications] = useState<PushNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveToasts, setLiveToasts] = useState<PushNotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [sendingCustomerTest, setSendingCustomerTest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const toastTimersRef = useRef<Map<number, number>>(new Map());
  const seenPopupIdsRef = useRef<Set<number>>(new Set());
  const seenBrowserPopupIdsRef = useRef<Set<number>>(new Set());
  const hasHydratedRef = useRef(false);
  const sseConnectedRef = useRef(false);

  const dismissToast = useCallback((id?: number) => {
    if (typeof id === 'number') {
      const existingTimer = toastTimersRef.current.get(id);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        toastTimersRef.current.delete(id);
      }
      setLiveToasts((prev) => prev.filter((item) => item.id !== id));
      return;
    }

    toastTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    toastTimersRef.current.clear();
    setLiveToasts([]);
  }, []);

  const dismissAllToasts = useCallback(() => {
    dismissToast();
  }, [dismissToast]);

  const showBrowserPopup = useCallback(
    async (item: PushNotificationItem) => {
      if (!browserNotificationsSupported || Notification.permission !== 'granted') {
        return;
      }
      if (seenBrowserPopupIdsRef.current.has(item.id)) {
        return;
      }
      seenBrowserPopupIdsRef.current.add(item.id);

      const tag = `innowear-${item.category}-${item.id}`;
      const options: NotificationOptions = {
        body: item.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        data: {
          url: '/',
          department: item.targetDepartment || 'notifications',
        },
      };

      try {
        if (supported) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) {
            await reg.showNotification(item.title, options);
            return;
          }
        }
        const nativePopup = new Notification(item.title, options);
        nativePopup.onclick = () => {
          window.focus();
          if (onNavigateDepartment && item.targetDepartment) {
            onNavigateDepartment(item.targetDepartment as DepartmentId);
          }
          nativePopup.close();
        };
      } catch {
        // Ignore browser notification restrictions inside nested frames
      }
    },
    [browserNotificationsSupported, onNavigateDepartment, supported]
  );

  const showPopup = useCallback(
    (item: PushNotificationItem, options?: { triggerBrowserPopup?: boolean }) => {
      if (seenPopupIdsRef.current.has(item.id)) {
        return;
      }
      seenPopupIdsRef.current.add(item.id);

      setLiveToasts((prev) => [item, ...prev.filter((t) => t.id !== item.id)].slice(0, 4));
      playNotificationChime();

      const existingTimer = toastTimersRef.current.get(item.id);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
      }

      const durationMs =
        item.severity === 'critical' || item.severity === 'warning' ? 14_000 : 9_000;
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(item.id);
        setLiveToasts((prev) => prev.filter((t) => t.id !== item.id));
      }, durationMs);
      toastTimersRef.current.set(item.id, timerId);

      if (options?.triggerBrowserPopup !== false) {
        void showBrowserPopup(item);
      }
    },
    [showBrowserPopup]
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const refreshAll = useCallback(async () => {
    if (!isOnline || !enabled) return;
    setLoading(true);
    try {
      const [configRes, feedRes, overviewRes] = await Promise.all([
        fetchPushConfig(),
        fetchNotificationsFeed(60),
        fetchNotificationDashboardOverview().catch(() => null),
      ]);
      setSubscriptions(configRes.subscriptions);
      setNotifications(feedRes.notifications);
      setUnreadCount(feedRes.unreadCount);
      if (overviewRes) {
        setOverview(overviewRes);
      }

      if (!hasHydratedRef.current) {
        hasHydratedRef.current = true;
        const recentCutoff = Date.now() - 30_000;
        for (const item of feedRes.notifications) {
          const createdMs = new Date(item.createdAt).getTime();
          if (!item.isRead && Number.isFinite(createdMs) && createdMs >= recentCutoff) {
            showPopup(item, { triggerBrowserPopup: false });
          } else {
            seenPopupIdsRef.current.add(item.id);
          }
        }
      } else {
        const newlyArrived = feedRes.notifications.filter(
          (item) => !item.isRead && !seenPopupIdsRef.current.has(item.id)
        );
        for (const item of newlyArrived.slice(0, 3).reverse()) {
          showPopup(item, { triggerBrowserPopup: true });
        }
      }

      if (browserNotificationsSupported) {
        setPermission(Notification.permission);
      }
      if (supported) {
        const reg = await navigator.serviceWorker.getRegistration();
        const existingSub = await reg?.pushManager.getSubscription();
        setCurrentEndpoint(existingSub?.endpoint || null);
      }
    } catch {
      // Keep last known notifications state if offline or syncing
    } finally {
      setLoading(false);
    }
  }, [browserNotificationsSupported, enabled, isOnline, showPopup, supported]);

  useEffect(() => {
    if (!enabled) return;
    refreshAll();
  }, [enabled, refreshAll]);

  // Listen for Service Worker notification click messages so tapping a push alert jumps to that module
  useEffect(() => {
    if (!enabled || !supported || !onNavigateDepartment) return;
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
  }, [enabled, supported, onNavigateDepartment]);

  // Authenticated SSE real-time stream (via fetch so Bearer header is never exposed in URLs)
  useEffect(() => {
    if (!isOnline || !enabled) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let activeController: AbortController | null = null;
    let attempt = 0;

    const fallbackPollTimer = window.setInterval(() => {
      if (!sseConnectedRef.current && !cancelled) {
        void refreshAll();
      }
    }, 15_000);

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

        sseConnectedRef.current = true;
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
                let isNew = false;
                setNotifications((prev) => {
                  if (prev.some((n) => n.id === incoming.id)) return prev;
                  isNew = true;
                  return [incoming, ...prev].slice(0, 60);
                });
                if (isNew || !seenPopupIdsRef.current.has(incoming.id)) {
                  setUnreadCount((prev) => prev + (isNew ? 1 : 0));
                  showPopup(incoming, { triggerBrowserPopup: true });
                }
              } catch {
                // Ignore malformed SSE payload
              }
            }
          }
        }
      } catch {
        // Reconnect cleanly below unless unmounted
      } finally {
        sseConnectedRef.current = false;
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
      sseConnectedRef.current = false;
      window.clearInterval(fallbackPollTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      activeController?.abort();
    };
  }, [enabled, isOnline, refreshAll, showPopup]);

  const enablePushNotifications = async (customDeviceLabel?: string) => {
    setError(null);
    setNotice(null);

    const netCheck = await verifyWorkingInternetConnection();
    if (!netCheck.online) {
      setError(
        netCheck.reason ||
          'A working internet connection is required to enable push notifications.'
      );
      return false;
    }

    const platform = detectNotificationPlatform();
    const isAndroidNative = isCapacitorAndroidApp();

    if (!browserNotificationsSupported && !isAndroidNative) {
      setError('This browser does not support desktop or push notifications.');
      return false;
    }

    setSubscribing(true);
    try {
      const perm = isAndroidNative
        ? await requestCustomerNotificationPermission()
        : await Notification.requestPermission();
      setPermission(perm);

      if (perm !== 'granted') {
        if (inIframe) {
          setError(
            'Your browser blocked the notification prompt inside this embedded preview frame. Open InnoWear IEMS in a dedicated browser tab or installed PWA to enable device push notifications.'
          );
        } else {
          setError(
            'Notification permission was not granted. Allow notifications in your browser or Android settings and try again.'
          );
        }
        return false;
      }

      const label = (customDeviceLabel || detectNotificationDeviceLabel() || detectDeviceLabel()).trim();

      if (isAndroidNative) {
        const nativeToken = await getCapacitorNativeAndroidToken('staff-device');
        const saved = await savePushSubscription(null, label, {
          platform: 'android_app',
          nativeToken: nativeToken || undefined,
          permissionStatus: 'granted',
        });
        setCurrentEndpoint(saved.subscription.endpoint);
        setSubscriptions((prev) => {
          const others = prev.filter((s) => s.id !== saved.subscription.id);
          return [saved.subscription, ...others];
        });
        void fetchNotificationDashboardOverview().then(setOverview).catch(() => {});
        setNotice(`Android App notifications enabled on ${saved.subscription.deviceLabel}.`);
        return true;
      }

      if (!supported) {
        setNotice('Browser popup notifications enabled for open sessions.');
        return true;
      }

      const registration = await waitForServiceWorkerReady();
      const configRes = await fetchPushConfig();
      const applicationServerKey = urlBase64ToUint8Array(configRes.vapidPublicKey);

      let subscription = await registration.pushManager.getSubscription();
      if (subscription && subscription.options?.applicationServerKey) {
        const existingKey = new Uint8Array(subscription.options.applicationServerKey);
        if (!uint8ArraysEqual(existingKey, applicationServerKey)) {
          await subscription.unsubscribe().catch(() => {});
          subscription = null;
        }
      }

      if (!subscription) {
        try {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey,
          });
        } catch (subErr: any) {
          if (subErr?.name === 'InvalidStateError') {
            const stale = await registration.pushManager.getSubscription();
            await stale?.unsubscribe().catch(() => {});
            subscription = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey,
            });
          } else {
            throw subErr;
          }
        }
      }

      const subJson = subscription.toJSON();
      const saved = await savePushSubscription(subJson, label, {
        platform,
        permissionStatus: 'granted',
      });

      setCurrentEndpoint(subscription.endpoint);
      setSubscriptions((prev) => {
        const others = prev.filter((s) => s.id !== saved.subscription.id);
        return [saved.subscription, ...others];
      });
      void fetchNotificationDashboardOverview().then(setOverview).catch(() => {});
      setNotice(`Push notifications enabled on ${saved.subscription.deviceLabel}.`);
      return true;
    } catch (err: any) {
      const msg = String(err?.message || 'Unable to enable push notifications.');
      if (browserNotificationsSupported && Notification.permission === 'granted') {
        setNotice(
          'Screen popup notifications enabled. Background Web Push registration requires a dedicated browser tab.'
        );
        return true;
      }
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
      const item: PushNotificationItem = {
        ...res.notification,
        isRead: false,
      };
      setNotifications((prev) => {
        if (prev.some((n) => n.id === item.id)) return prev;
        return [item, ...prev].slice(0, 60);
      });

      showPopup(item, { triggerBrowserPopup: res.pushDelivered === 0 });

      if (res.pushDelivered > 0) {
        setNotice(
          `Test push dispatched to ${res.pushDelivered} subscribed device${res.pushDelivered === 1 ? '' : 's'}.`
        );
      } else if (browserNotificationsSupported && Notification.permission === 'granted') {
        setNotice('Test notification popped up on screen.');
      } else {
        setNotice('Live pop-up alert shown on screen.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to send test push notification.');
    } finally {
      setSendingTest(false);
    }
  };

  const sendCustomerTest = async (targetPlatform: NotificationTargetPlatform = 'all') => {
    setError(null);
    setNotice(null);
    const netCheck = await verifyWorkingInternetConnection();
    if (!netCheck.online) {
      setError(
        netCheck.reason || 'A working internet connection is required to send customer notifications.'
      );
      return;
    }
    setSendingCustomerTest(true);
    try {
      const res = await sendCustomerTestNotification(targetPlatform);
      const item: PushNotificationItem = {
        ...res.notification,
        isRead: false,
      };
      setNotifications((prev) => {
        if (prev.some((n) => n.id === item.id)) return prev;
        return [item, ...prev].slice(0, 60);
      });
      void fetchNotificationDashboardOverview().then(setOverview).catch(() => {});
      setNotice(
        `Customer alert dispatched to ${res.customerDeviceCount} permitted customer device${
          res.customerDeviceCount === 1 ? '' : 's'
        } (${res.sseDelivered} live open session${res.sseDelivered === 1 ? '' : 's'}).`
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to send customer test notification.');
    } finally {
      setSendingCustomerTest(false);
    }
  };

  const removeAnySubscriber = async (subscriberId: number) => {
    setError(null);
    setNotice(null);
    try {
      const res = await deleteNotificationSubscriber(subscriberId);
      setSubscriptions((prev) => prev.filter((s) => s.id !== subscriberId));
      const nextOverview = await fetchNotificationDashboardOverview().catch(() => null);
      if (nextOverview) setOverview(nextOverview);
      setNotice(`Removed "${res.deviceLabel}" from notification registry.`);
    } catch (err: any) {
      setError(err?.message || 'Unable to remove subscriber.');
    }
  };

  const broadcastAlert = async (payload: {
    title: string;
    body: string;
    severity: 'info' | 'success' | 'warning' | 'critical';
    targetAudience: NotificationAudienceType;
    targetPlatform?: NotificationTargetPlatform;
    category?: NotificationCategoryType;
    targetDepartment: string;
  }) => {
    setError(null);
    setNotice(null);
    const netCheck = await verifyWorkingInternetConnection();
    if (!netCheck.online) {
      throw new Error(
        netCheck.reason || 'An active internet connection is required to broadcast notifications.'
      );
    }
    const res = await sendPushBroadcast(payload);
    const item: PushNotificationItem = {
      ...res.notification,
      isRead: false,
    };
    setNotifications((prev) => {
      if (prev.some((n) => n.id === item.id)) return prev;
      return [item, ...prev].slice(0, 60);
    });
    void fetchNotificationDashboardOverview().then(setOverview).catch(() => {});
    showPopup(item, { triggerBrowserPopup: true });
    setNotice(
      `Broadcast sent ("${res.notification.title}") · ${res.eligibleDevices ?? 0} permitted device${
        (res.eligibleDevices ?? 0) === 1 ? '' : 's'
      } targeted.`
    );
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
    overview,
    notifications,
    unreadCount,
    liveToast: liveToasts[0] || null,
    liveToasts,
    loading,
    subscribing,
    sendingTest,
    sendingCustomerTest,
    error,
    notice,
    dismissToast,
    dismissAllToasts,
    refreshAll,
    enablePushNotifications,
    disableCurrentDevicePush,
    removeDeviceSubscription,
    removeAnySubscriber,
    updateDevicePreferences,
    sendTestPush,
    sendCustomerTest,
    broadcastAlert,
    markRead,
    markAllRead,
  };
}
