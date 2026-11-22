import type { DashboardPayload } from '../types.ts';

const CACHE_KEY = 'innowear_iems_dashboard_cache_v1';

// Caches non-sensitive read-only dashboard configuration for offline viewing.
// Authentication tokens are strictly kept in memory and never stored here.
export function saveDashboardCache(uid: string, payload: DashboardPayload): void {
  try {
    const entry = {
      uid,
      cachedAt: new Date().toISOString(),
      payload: {
        ...payload,
        cachedAt: new Date().toISOString(),
      },
    };
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDashboardCache(uid: string): DashboardPayload | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: string; payload?: DashboardPayload };
    if (parsed.uid !== uid || !parsed.payload) return null;
    return parsed.payload;
  } catch {
    return null;
  }
}

export function clearDashboardCache(): void {
  try {
    window.localStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore
  }
}
