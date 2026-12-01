import type { NotificationPlatform } from '../types.ts';

interface CapacitorPushPlugin {
  checkPermissions?: () => Promise<{ receive: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' }>;
  requestPermissions?: () => Promise<{ receive: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' }>;
  register?: () => Promise<void>;
  addListener?: (
    event: string,
    cb: (payload: any) => void
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
}

interface CapacitorLocalNotificationsPlugin {
  schedule?: (options: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      extra?: Record<string, unknown>;
    }>;
  }) => Promise<void>;
}

interface InnoWearAndroidBridge {
  isAndroidApp?: boolean;
  getFcmToken?: () => Promise<string | null> | string | null;
  requestNotificationPermission?: () => Promise<boolean> | boolean;
  showNotification?: (payload: { title: string; body: string; orderRef?: string }) => void;
}

function getCapacitorGlobal(): {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    PushNotifications?: CapacitorPushPlugin;
    LocalNotifications?: CapacitorLocalNotificationsPlugin;
  };
} | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { Capacitor?: any }).Capacitor || null;
}

function getAndroidBridge(): InnoWearAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { InnoWearAndroid?: InnoWearAndroidBridge }).InnoWearAndroid || null;
}

const CUSTOMER_KEY_STORAGE = 'innowear_customer_notification_key_v1';

export function getOrCreateCustomerNotificationKey(): string {
  if (typeof window === 'undefined') return 'cust-server-fallback';
  try {
    const existing = window.localStorage.getItem(CUSTOMER_KEY_STORAGE);
    if (existing && existing.length >= 12) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `cust-${crypto.randomUUID()}`
        : `cust-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(CUSTOMER_KEY_STORAGE, generated);
    return generated;
  } catch {
    return `cust-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function isCapacitorAndroidApp(): boolean {
  const cap = getCapacitorGlobal();
  const androidBridge = getAndroidBridge();
  if (androidBridge?.isAndroidApp) return true;
  if (!cap) return false;
  try {
    const platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : '';
    const isNative = typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : false;
    return isNative && platform === 'android';
  } catch {
    return false;
  }
}

export function detectNotificationPlatform(): NotificationPlatform {
  if (isCapacitorAndroidApp()) {
    return 'android_app';
  }
  if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
    const isAndroid = /Android/i.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);
    if (isAndroid && isStandalone) {
      return 'android_pwa';
    }
    if (isAndroid && /wv\)/i.test(navigator.userAgent)) {
      return 'android_app';
    }
  }
  return 'website';
}

export function isAndroidBrowserOrApp(): boolean {
  if (isCapacitorAndroidApp()) return true;
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export function detectNotificationDeviceLabel(): string {
  const platform = detectNotificationPlatform();
  if (platform === 'android_app') {
    return 'InnoWear Android App';
  }
  if (typeof navigator === 'undefined') return 'Customer Device';
  const ua = navigator.userAgent;
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = 'Desktop';
  if (/Android/i.test(ua)) os = platform === 'android_pwa' ? 'Android PWA' : 'Android Browser';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} · ${os}`;
}

export async function verifyWorkingInternetConnection(): Promise<{
  online: boolean;
  latencyMs?: number;
  reason?: string;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      online: false,
      reason: 'Internet connection is offline. Connect to Wi-Fi or mobile data to use notifications.',
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4500);
  const started = performance.now();

  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        online: false,
        reason: `Notification server returned status ${res.status}. Check your internet connection.`,
      };
    }
    return {
      online: true,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
    };
  } catch {
    return {
      online: false,
      reason: 'Unable to reach InnoWear cloud notification servers. A working internet connection is required.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function requestCustomerNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  const androidBridge = getAndroidBridge();
  if (androidBridge?.requestNotificationPermission) {
    const granted = await Promise.resolve(androidBridge.requestNotificationPermission());
    return granted ? 'granted' : 'denied';
  }

  const capPush = getCapacitorGlobal()?.Plugins?.PushNotifications;
  if (isCapacitorAndroidApp() && capPush?.requestPermissions) {
    const status = await capPush.requestPermissions();
    if (status?.receive === 'granted') return 'granted';
    if (status?.receive === 'denied') return 'denied';
    return 'default';
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    return Notification.requestPermission();
  }

  return 'unsupported';
}

export async function getCapacitorNativeAndroidToken(
  customerKey: string
): Promise<string | null> {
  const androidBridge = getAndroidBridge();
  if (androidBridge?.getFcmToken) {
    try {
      const token = await Promise.resolve(androidBridge.getFcmToken());
      if (token && token.trim()) return token.trim();
    } catch {
      // Continue to Capacitor plugin check
    }
  }

  const capPush = getCapacitorGlobal()?.Plugins?.PushNotifications;
  if (!isCapacitorAndroidApp() || !capPush?.register) {
    return null;
  }

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(`capacitor-local-${customerKey}`);
      }
    }, 3500);

    try {
      capPush.addListener?.('registration', (tokenEvent: { value?: string }) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          resolve(tokenEvent?.value || `capacitor-local-${customerKey}`);
        }
      });
      capPush.addListener?.('registrationError', () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          resolve(`capacitor-local-${customerKey}`);
        }
      });
      void capPush.register?.();
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeout);
        resolve(`capacitor-local-${customerKey}`);
      }
    }
  });
}

export async function showNativeAndroidOrBrowserNotification(payload: {
  id: number;
  title: string;
  body: string;
  orderRef?: string;
  url?: string;
}): Promise<void> {
  const androidBridge = getAndroidBridge();
  if (androidBridge?.showNotification) {
    try {
      androidBridge.showNotification({
        title: payload.title,
        body: payload.body,
        orderRef: payload.orderRef,
      });
      return;
    } catch {
      // Fall through to Capacitor / Browser Notification
    }
  }

  const localNotifs = getCapacitorGlobal()?.Plugins?.LocalNotifications;
  if (isCapacitorAndroidApp() && localNotifs?.schedule) {
    try {
      await localNotifs.schedule({
        notifications: [
          {
            id: payload.id || Date.now(),
            title: payload.title,
            body: payload.body,
            extra: {
              url: payload.url || '/store',
              orderRef: payload.orderRef || '',
            },
          },
        ],
      });
      return;
    } catch {
      // Fall through
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const options: NotificationOptions = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `innowear-customer-${payload.id}`,
    data: {
      url: payload.url || '/store',
      orderRef: payload.orderRef || '',
      audience: 'customers',
    },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(payload.title, options);
        return;
      }
    }
    const native = new Notification(payload.title, options);
    native.onclick = () => {
      window.focus();
      native.close();
    };
  } catch {
    // Ignore iframe Notification restrictions
  }
}
