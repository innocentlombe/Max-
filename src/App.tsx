import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, signOut } from './lib/firebase.ts';
import {
  type AdminAuthResult,
  fetchDashboard,
  fetchSession,
  getAdminSessionToken,
  setAdminSessionToken,
  setDashboardUnlockToken,
} from './lib/api.ts';
import {
  clearDashboardCache,
  loadDashboardCache,
  saveDashboardCache,
} from './lib/cache.ts';
import { evaluateOperatingSchedule } from './lib/operating-hours.ts';
import type {
  BusinessSettings,
  DashboardPayload,
  OperatingScheduleStatus,
  PlanningItem,
  Profile,
} from './types.ts';
import { LoginView } from './components/LoginView.tsx';
import { PendingAccessView } from './components/PendingAccessView.tsx';
import { SystemClosedLockView } from './components/SystemClosedLockView.tsx';
import { SystemLoadingView } from './components/SystemLoadingView.tsx';
import { DashboardShell } from './components/DashboardShell.tsx';
import { OnlineStorefrontView } from './components/OnlineStorefrontView.tsx';
import { OnlinePaymentView } from './components/OnlinePaymentView.tsx';
import { useTheme } from './hooks/useTheme.ts';
import { syncDocumentSeo } from './lib/seo.ts';

function isStorefrontUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return path === '/store' || path.startsWith('/store/') || params.get('store') === '1' || params.get('shop') === '1';
}

function parsePaymentRoute(): { orderRef: string; token: string } | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/pay\/([^/]+)\/?$/i);
  const params = new URLSearchParams(window.location.search);
  const queryRef = params.get('pay');
  const orderRef = match ? decodeURIComponent(match[1]) : queryRef;
  const token = params.get('token') || '';
  if (orderRef && token) {
    return { orderRef, token };
  }
  return null;
}

export default function App() {
  useTheme();
  const [isStorefront, setIsStorefront] = useState<boolean>(() => isStorefrontUrl());
  const [paymentRoute, setPaymentRoute] = useState<{ orderRef: string; token: string } | null>(() =>
    parsePaymentRoute()
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminUser, setAdminUser] = useState<{ uid: string; email: string } | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const activeUser = firebaseUser || (adminUser as User | null);

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [customerProfile, setCustomerProfile] = useState<Profile | null>(null);
  const [pendingProfile, setPendingProfile] = useState<Profile | null>(null);
  const [scheduleLock, setScheduleLock] = useState<{
    schedule: OperatingScheduleStatus;
    profile: Profile | null;
  } | null>(null);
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

  useEffect(() => {
    const onPopState = () => {
      setIsStorefront(isStorefrontUrl());
      setPaymentRoute(parsePaymentRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    syncDocumentSeo(paymentRoute ? 'payment' : isStorefront ? 'store' : 'home');
  }, [paymentRoute, isStorefront]);

  const openStorefront = useCallback(() => {
    if (typeof window !== 'undefined' && !isStorefrontUrl()) {
      window.history.pushState({}, '', '/store');
    }
    setPaymentRoute(null);
    setIsStorefront(true);
  }, []);

  const openPaymentLink = useCallback((orderRef: string, token: string) => {
    if (typeof window !== 'undefined') {
      window.history.pushState(
        {},
        '',
        `/pay/${encodeURIComponent(orderRef)}?token=${encodeURIComponent(token)}`
      );
    }
    setIsStorefront(false);
    setPaymentRoute({ orderRef, token });
  }, []);

  const closeStorefront = useCallback(() => {
    if (typeof window !== 'undefined' && (isStorefrontUrl() || parsePaymentRoute())) {
      window.history.pushState({}, '', '/');
    }
    setPaymentRoute(null);
    setIsStorefront(false);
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
        setCustomerProfile(null);
        setPendingProfile(sessionRes.profile);
        setScheduleLock(null);
        setDashboard(null);
        return;
      }

      if (sessionRes.profile.role === 'customer') {
        setDashboardUnlockToken(null);
        setPendingProfile(null);
        setScheduleLock(null);
        setDashboard(null);
        setCustomerProfile(sessionRes.profile);
        return;
      }

      setCustomerProfile(null);
      if (sessionRes.profile.role !== 'owner' && sessionRes.operatingSchedule?.isClosedNow) {
        setDashboardUnlockToken(null);
        setPendingProfile(null);
        setDashboard(null);
        setScheduleLock({
          schedule: sessionRes.operatingSchedule,
          profile: sessionRes.profile,
        });
        return;
      }

      setDashboardUnlockToken(null);

      const payload = await fetchDashboard();
      setCustomerProfile(null);
      setPendingProfile(null);
      setScheduleLock(null);
      setDashboard(payload);
      setIsCachedView(false);
      saveDashboardCache(user.uid, payload);
    } catch (err: any) {
      if (err?.status === 423 && err?.systemLockedBySchedule && err?.operatingSchedule) {
        const cached = loadDashboardCache(user.uid);
        setDashboardUnlockToken(null);
        setPendingProfile(null);
        setDashboard(null);
        setScheduleLock({
          schedule: err.operatingSchedule,
          profile: cached?.profile || null,
        });
        return;
      }

      if (err?.status === 403) {
        setPendingProfile(null);
        setScheduleLock(null);
        setDashboard(null);
        setAccessError(err.message);
        return;
      }

      const cached = loadDashboardCache(user.uid);
      if (cached) {
        const cachedSchedule = evaluateOperatingSchedule(cached.businessSettings);
        if (cached.profile.role !== 'owner' && cachedSchedule.isClosedNow) {
          setDashboardUnlockToken(null);
          setDashboard(null);
          setScheduleLock({
            schedule: cachedSchedule,
            profile: cached.profile,
          });
          return;
        }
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
        if (!getAdminSessionToken()) {
          setAdminUser(null);
          setDashboardUnlockToken(null);
          setDashboard(null);
          setCustomerProfile(null);
          setPendingProfile(null);
          setScheduleLock(null);
          setAccessError(null);
          setIsCachedView(false);
        }
        return;
      }

      setAdminSessionToken(null);
      setAdminUser(null);

      // Immediately hydrate cached dashboard shell if available and not locked by schedule
      const cached = loadDashboardCache(user.uid);
      if (cached) {
        const cachedSchedule = evaluateOperatingSchedule(cached.businessSettings);
        if (cached.profile.role !== 'owner' && cachedSchedule.isClosedNow) {
          setScheduleLock({ schedule: cachedSchedule, profile: cached.profile });
        } else {
          setDashboard(cached);
          setIsCachedView(true);
        }
      }
      loadExecutiveWorkspace(user, false);
    });

    return () => unsubscribe();
  }, [loadExecutiveWorkspace]);

  const handleAdminAuthenticated = useCallback(
    (res: AdminAuthResult) => {
      setAdminSessionToken(res.adminSessionToken);
      setDashboardUnlockToken(null);
      const nextAdmin = { uid: res.profile.uid, email: res.profile.email };
      setAdminUser(nextAdmin);
      setFirebaseUser(null);
      loadExecutiveWorkspace(nextAdmin as User, false);
    },
    [loadExecutiveWorkspace]
  );

  // Enforce automatic lock at closing time (20:00 hrs) for non-admin sessions
  useEffect(() => {
    if (!dashboard || dashboard.profile.role === 'owner') return;

    const checkSchedule = () => {
      const next = evaluateOperatingSchedule(dashboard.businessSettings);
      if (next.isClosedNow) {
        setDashboardUnlockToken(null);
        setDashboard(null);
        setScheduleLock({ schedule: next, profile: dashboard.profile });
      }
    };

    checkSchedule();
    const timer = window.setInterval(checkSchedule, 15000);
    return () => window.clearInterval(timer);
  }, [dashboard]);

  const handleSignOut = async () => {
    setAdminSessionToken(null);
    setAdminUser(null);
    setDashboardUnlockToken(null);
    setDashboard(null);
    setCustomerProfile(null);
    setPendingProfile(null);
    setScheduleLock(null);
    setAccessError(null);
    setIsCachedView(false);
    clearDashboardCache();
    await signOut(auth).catch(() => {});
  };

  const handleSettingsUpdated = (next: BusinessSettings) => {
    setDashboard((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, businessSettings: next };
      if (activeUser) {
        saveDashboardCache(activeUser.uid, updated);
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
      if (activeUser) {
        saveDashboardCache(activeUser.uid, updated);
      }
      return updated;
    });
  };

  if (paymentRoute) {
    return (
      <OnlinePaymentView
        orderRef={paymentRoute.orderRef}
        token={paymentRoute.token}
        onOpenStorefront={openStorefront}
      />
    );
  }

  if (isStorefront) {
    const storefrontDisplayName =
      scheduleLock?.profile?.displayName ||
      dashboard?.profile?.displayName ||
      pendingProfile?.displayName ||
      customerProfile?.displayName ||
      '';
    const showExitToStaffPortal = !customerProfile && !(activeUser && dashboard);
    const exitLabel =
      activeUser && scheduleLock
        ? 'Back to Closed Screen'
        : activeUser && pendingProfile
          ? 'Back to Access Screen'
          : 'Admin / Staff Sign In';

    return (
      <OnlineStorefrontView
        onExitStorefront={showExitToStaffPortal ? closeStorefront : undefined}
        onOpenPaymentLink={openPaymentLink}
        onSignOut={activeUser && (customerProfile || scheduleLock) ? handleSignOut : undefined}
        defaultCustomerName={storefrontDisplayName}
        exitLabel={exitLabel}
      />
    );
  }

  if (!authReady || (activeUser && loadingData && !dashboard && !customerProfile && !pendingProfile && !scheduleLock && !accessError)) {
    return (
      <SystemLoadingView
        statusText="Loading InnoWear Fashion Collection..."
        subText={
          !authReady
            ? 'Preparing storefront & secure session...'
            : 'Verifying executive session & live ZMW records...'
        }
      />
    );
  }

  if (!activeUser) {
    return (
      <LoginView
        onOpenStorefront={openStorefront}
        onAdminAuthenticated={handleAdminAuthenticated}
      />
    );
  }

  if (customerProfile) {
    return (
      <OnlineStorefrontView
        onOpenPaymentLink={openPaymentLink}
        onSignOut={handleSignOut}
        defaultCustomerName={customerProfile.displayName}
      />
    );
  }

  if (scheduleLock) {
    return (
      <SystemClosedLockView
        schedule={scheduleLock.schedule}
        profile={scheduleLock.profile}
        emailFallback={activeUser.email}
        onOpenStorefront={openStorefront}
        onRetryOpen={() => loadExecutiveWorkspace(activeUser, false)}
        onSignOut={handleSignOut}
      />
    );
  }

  if (pendingProfile || accessError) {
    return (
      <PendingAccessView
        profile={pendingProfile}
        emailFallback={activeUser.email}
        statusMessage={accessError}
        onOpenStorefront={openStorefront}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!dashboard) {
    return (
      <LoginView
        onOpenStorefront={openStorefront}
        onAdminAuthenticated={handleAdminAuthenticated}
      />
    );
  }

  return (
    <DashboardShell
      data={dashboard}
      isOnline={isOnline}
      isCachedView={isCachedView}
      refreshing={refreshing}
      onRefresh={() => loadExecutiveWorkspace(activeUser, true)}
      onSettingsUpdated={handleSettingsUpdated}
      onPlanningUpdated={handlePlanningUpdated}
      onOpenStorefront={openStorefront}
      onSignOut={handleSignOut}
    />
  );
}
