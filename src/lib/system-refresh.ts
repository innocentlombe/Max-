import { clearDashboardCache } from './cache.ts';

export type ServiceWorkerStateLabel =
  | 'waiting'
  | 'installing'
  | 'active'
  | 'unsupported'
  | 'unregistered';

export interface BrowserUpdateCheckResult {
  swState: ServiceWorkerStateLabel;
  hasWaitingWorker: boolean;
}

export async function inspectAndCheckServiceWorkerUpdate(): Promise<BrowserUpdateCheckResult> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return { swState: 'unsupported', hasWaitingWorker: false };
  }

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    if (registrations.length === 0) {
      return { swState: 'unregistered', hasWaitingWorker: false };
    }

    for (const reg of registrations) {
      try {
        await reg.update();
      } catch {
        // Offline or transient update error
      }
      if (reg.waiting) {
        return { swState: 'waiting', hasWaitingWorker: true };
      }
      if (reg.installing) {
        return { swState: 'installing', hasWaitingWorker: false };
      }
    }

    return { swState: 'active', hasWaitingWorker: false };
  } catch {
    return { swState: 'unregistered', hasWaitingWorker: false };
  }
}

export async function applySystemUpdateAndReload(clearAppCaches = true): Promise<void> {
  try {
    clearDashboardCache();
  } catch {
    // Ignore storage issues
  }

  if (clearAppCaches && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    } catch {
      // Ignore cache deletion failures
    }
  }

  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        try {
          await reg.update();
        } catch {
          // Ignore update failure
        }
      }
    } catch {
      // Ignore service worker failures
    }
  }

  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}
