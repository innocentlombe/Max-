import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, signOut } from './lib/firebase.ts';
import { fetchDashboard, fetchSession, setDashboardUnlockToken } from './lib/api.ts';
import {
  clearDashboardCache,
  loadDashboardCache,
  saveDashboardCache,
} from './lib/cache.ts';
import type {
  BusinessSettings,
  DashboardPayload,
  PlanningItem,
  Profile,
} from './types.ts';
import { LoginView } from './components/LoginView.tsx';
import { PendingAccessView } from './components/PendingAccessView.tsx';
import { DashboardShell } from './components/DashboardShell.tsx';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [pendingProfile, setPendingProfile] = useState<Profile | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isCachedView, setIsCachedView] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const loadExecutiveWorkspace = useCallback(async (user: User, isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoadingData(true);
    }
    setAccessError(null);

    try {
      const sessionRes = await fetchSession();
      if (sessionRes.profile.status !== 'active') {
        setPendingProfile(sessionRes.profile);
        setDashboard(null);
        return;
      }

      const payload = await fetchDashboard();
      setPendingProfile(null);
      setDashboard(payload);
      setIsCachedView(false);
      saveDashboardCache(user.uid, payload);
    } catch (err: any) {
      if (err?.status === 403) {
        setPendingProfile(null);
        setDashboard(null);
        setAccessError(err.message);
        return;
      }

      const cached = loadDashboardCache(user.uid);
      if (cached) {
        setDashboard(cached);
        setIsCachedView(true);
      } else {
        setAccessError(err?.message || 'Unable to connect to InnoWear cloud database.');
      }
    } finally {
      setLoadingData(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setDashboardUnlockToken(null);
        setDashboard(null);
        setPendingProfile(null);
        setAccessError(null);
        setIsCachedView(false);
        return;
      }

      // Immediately hydrate cached dashboard shell if available while verifying live session
      const cached = loadDashboardCache(user.uid);
      if (cached) {
        setDashboard(cached);
        setIsCachedView(true);
      }
      loadExecutiveWorkspace(user, false);
    });

    return () => unsubscribe();
  }, [loadExecutiveWorkspace]);

  const handleSignOut = async () => {
    setDashboardUnlockToken(null);
    clearDashboardCache();
    await signOut(auth);
  };

  const handleSettingsUpdated = (next: BusinessSettings) => {
    setDashboard((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, businessSettings: next };
      if (firebaseUser) {
        saveDashboardCache(firebaseUser.uid, updated);
      }
      return updated;
    });
  };

  const handlePlanningUpdated = (items: PlanningItem[]) => {
    setDashboard((prev) => {
      if (!prev) return prev;
      const updated: DashboardPayload = {
        ...prev,
        planningItems: items,
        summary: {
          ...prev.summary,
          completedStages: items.filter((i) => i.isCompleted).length,
          totalStages: items.length,
        },
      };
      if (firebaseUser) {
        saveDashboardCache(firebaseUser.uid, updated);
      }
      return updated;
    });
  };

  if (!authReady || (firebaseUser && loadingData && !dashboard && !pendingProfile && !accessError)) {
    return (
      <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-6">
        <div className="w-full max-w-sm border border-zinc-800 bg-[#111114] p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 border border-[#D4AF37]/50 bg-[#09090B] flex items-center justify-center font-display text-sm font-semibold text-[#D4AF37]">
              IW
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-zinc-100">
                InnoWear IEMS
              </p>
              <p className="text-xs text-zinc-500">Verifying executive session...</p>
            </div>
          </div>
          <div className="h-1 w-full bg-zinc-800 overflow-hidden">
            <div className="h-full w-1/2 bg-[#D4AF37]" />
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginView />;
  }

  if (pendingProfile || accessError) {
    return (
      <PendingAccessView
        profile={pendingProfile}
        emailFallback={firebaseUser.email}
        statusMessage={accessError}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!dashboard) {
    return <LoginView />;
  }

  return (
    <DashboardShell
      data={dashboard}
      isOnline={isOnline}
      isCachedView={isCachedView}
      refreshing={refreshing}
      onRefresh={() => loadExecutiveWorkspace(firebaseUser, true)}
      onSettingsUpdated={handleSettingsUpdated}
      onPlanningUpdated={handlePlanningUpdated}
      onSignOut={handleSignOut}
    />
  );
}
