import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CreditCard,
  Globe,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  ScrollText,
  ShoppingBag,
  Truck,
  UserCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  BusinessSettings,
  DashboardPayload,
  DepartmentId,
  PlanningItem,
} from '../types.ts';
import { fetchDashboardLockStatus, setDashboardUnlockToken } from '../lib/api.ts';
import { DEFAULT_CEO_IMAGE_PATH } from '../lib/image.ts';
import { OverviewView } from './OverviewView.tsx';
import { BusinessSettingsView } from './BusinessSettingsView.tsx';
import { AccessTeamView } from './AccessTeamView.tsx';
import { NotificationsView } from './NotificationsView.tsx';
import { AuditLogView } from './AuditLogView.tsx';
import { InventoryView } from './InventoryView.tsx';
import { PosView } from './PosView.tsx';
import { DepartmentModuleView } from './DepartmentModuleView.tsx';
import { DashboardLockGate } from './DashboardLockGate.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { ChangePasswordModal } from './ChangePasswordModal.tsx';
import { NotificationBellPopover } from './NotificationBellPopover.tsx';
import { LivePushToast } from './LivePushToast.tsx';
import { usePushNotifications } from '../hooks/usePushNotifications.ts';

interface DashboardShellProps {
  data: DashboardPayload;
  isOnline: boolean;
  isCachedView: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onSettingsUpdated: (next: BusinessSettings) => void;
  onPlanningUpdated: (items: PlanningItem[]) => void;
  onSignOut: () => void;
}

interface NavItem {
  id: DepartmentId;
  label: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
  section: 'core' | 'operations' | 'governance';
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    subtitle: 'Business performance',
    icon: LayoutDashboard,
    section: 'core',
  },
  {
    id: 'pos',
    label: 'POS',
    subtitle: 'Sales and receipts',
    icon: ShoppingBag,
    section: 'operations',
  },
  {
    id: 'inventory',
    label: 'Inventory',
    subtitle: 'Stock, sizes and colours',
    icon: Package,
    section: 'operations',
  },
  {
    id: 'crm',
    label: 'CRM',
    subtitle: 'Customer information',
    icon: Users,
    section: 'operations',
  },
  {
    id: 'accounting',
    label: 'Accounting',
    subtitle: 'Income and expenses',
    icon: BookOpen,
    section: 'operations',
  },
  {
    id: 'payments',
    label: 'Payments',
    subtitle: 'Payment tracking',
    icon: CreditCard,
    section: 'operations',
  },
  {
    id: 'store',
    label: 'Online store',
    subtitle: 'Products and orders',
    icon: Globe,
    section: 'operations',
  },
  {
    id: 'suppliers',
    label: 'Suppliers',
    subtitle: 'Supplier records',
    icon: Truck,
    section: 'operations',
  },
  {
    id: 'employees',
    label: 'Employees',
    subtitle: 'Staff and permissions',
    icon: UserCheck,
    section: 'governance',
  },
  {
    id: 'reports',
    label: 'Reports',
    subtitle: 'Business performance',
    icon: BarChart3,
    section: 'governance',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    subtitle: 'Important alerts',
    icon: Bell,
    section: 'governance',
  },
  {
    id: 'audit-log',
    label: 'Audit Log',
    subtitle: 'Settings & passcode history',
    icon: ScrollText,
    section: 'governance',
  },
  {
    id: 'settings',
    label: 'Settings',
    subtitle: 'Business configuration',
    icon: Building2,
    section: 'governance',
  },
];

export const DashboardShell: React.FC<DashboardShellProps> = ({
  data,
  isOnline,
  isCachedView,
  refreshing,
  onRefresh,
  onSettingsUpdated,
  onPlanningUpdated,
  onSignOut,
}) => {
  const [activeDept, setActiveDept] = useState<DepartmentId>('pos');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [lockStatus, setLockStatus] = useState({
    loading: true,
    configured: false,
    envManaged: false,
    fingerprintEnrolled: false,
  });

  useEffect(() => {
    setAvatarError(false);
  }, [data.businessSettings.ceoImageUrl]);

  const refreshLockStatus = () => {
    if (!isOnline) {
      setLockStatus((prev) => ({ ...prev, loading: false }));
      return;
    }
    fetchDashboardLockStatus()
      .then((res) => {
        setLockStatus({
          loading: false,
          configured: res.configured,
          envManaged: res.envManaged,
          fingerprintEnrolled: Boolean(res.fingerprintEnrolled),
        });
      })
      .catch(() => {
        setLockStatus((prev) => ({ ...prev, loading: false }));
      });
  };

  useEffect(() => {
    if (!isOnline) {
      setLockStatus((prev) => ({ ...prev, loading: false }));
      return;
    }
    let cancelled = false;
    fetchDashboardLockStatus()
      .then((res) => {
        if (!cancelled) {
          setLockStatus({
            loading: false,
            configured: res.configured,
            envManaged: res.envManaged,
            fingerprintEnrolled: Boolean(res.fingerprintEnrolled),
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLockStatus((prev) => ({ ...prev, loading: false }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline]);

  const isOwner = data.profile.role === 'owner';
  const canManageInventory = isOwner || data.profile.role === 'manager';
  const canSellPos =
    isOwner || data.profile.role === 'manager' || data.profile.role === 'cashier';
  const activeItem = NAV_ITEMS.find((n) => n.id === activeDept) || NAV_ITEMS[1];

  const handleSelectDept = useCallback((id: DepartmentId) => {
    setActiveDept(id);
    setMobileMenuOpen(false);
  }, []);

  const push = usePushNotifications(isOnline, handleSelectDept);

  const handleLockDashboards = () => {
    setDashboardUnlockToken(null);
    setIsUnlocked(false);
    setActiveDept('pos');
    setMobileMenuOpen(false);
  };

  const renderGroup = (title: string, section: NavItem['section']) => (
    <div>
      <p className="px-3 mb-1.5 text-[11px] font-medium tracking-wider text-zinc-500">
        {title}
      </p>
      <div className="space-y-0.5">
        {NAV_ITEMS.filter((i) => i.section === section).map((item) => {
          const Icon = item.icon;
          const active = activeDept === item.id;
          const isLocked = item.id !== 'pos' && !isUnlocked;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectDept(item.id)}
              className={`min-h-[40px] w-full flex items-center justify-between gap-2.5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#D4AF37]/12 text-[#F3E5AB] border border-[#D4AF37]/30'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900/70 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[#D4AF37]' : 'text-zinc-500'}`}
                />
                <span className="min-w-0">
                  <span className={`block text-sm truncate ${active ? 'font-medium' : ''}`}>
                    {item.label}
                  </span>
                  <span className="block text-[11px] text-zinc-500 truncate">
                    {item.subtitle}
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {item.id === 'notifications' && push.unreadCount > 0 && (
                  <span className="font-mono-tabular text-[11px] font-semibold text-[#D4AF37]">
                    {push.unreadCount > 99 ? '99+' : push.unreadCount}
                  </span>
                )}
                {isLocked && (
                  <Lock
                    aria-label="Password protected"
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active ? 'text-[#D4AF37]' : 'text-zinc-600'
                    }`}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-[#0D0D10] border-r border-zinc-800/90">
      <div className="flex flex-col min-h-0 flex-1">
        {/* Wordmark */}
        <div className="flex items-center justify-between px-5 h-16 shrink-0 border-b border-zinc-800/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#D4AF37]/60 bg-[#111114] text-[#D4AF37] font-display text-sm font-semibold">
              IW
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-zinc-50 truncate">
                {data.businessSettings.businessName} IEMS
              </p>
              <p className="text-[11px] text-zinc-500 truncate">
                {data.businessSettings.currencyCode} ({data.businessSettings.currencySymbol}) · Live
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-2 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 12-Module Navigation */}
        <nav className="px-3 py-4 space-y-5 overflow-y-auto flex-1">
          {renderGroup('Executive', 'core')}
          {renderGroup('Operations', 'operations')}
          {renderGroup('Management & Control', 'governance')}
        </nav>
      </div>

      {/* CEO / Member Profile Footer */}
      <div className="border-t border-zinc-800/80 p-4 space-y-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {!avatarError ? (
            <img
              src={data.businessSettings.ceoImageUrl || DEFAULT_CEO_IMAGE_PATH}
              alt={data.profile.displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="h-9 w-9 shrink-0 object-cover border border-[#D4AF37]/40"
            />
          ) : (
            <div className="h-9 w-9 shrink-0 flex items-center justify-center border border-[#D4AF37]/40 bg-[#111114] text-xs font-semibold text-[#D4AF37]">
              {data.profile.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-100 truncate">
              {data.profile.displayName}
            </p>
            <p className="text-[11px] text-[#D4AF37] capitalize truncate">
              {isOwner ? 'CEO / Owner' : data.profile.role}
            </p>
          </div>
        </div>

        {isOwner && (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setChangePasswordOpen(true);
            }}
            className="min-h-[40px] w-full flex items-center justify-center gap-2 border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Change Password</span>
          </button>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[40px] w-full flex items-center justify-center gap-2 border border-zinc-800 bg-[#111114] px-3 py-2 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[272px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 border-b border-zinc-800/80 bg-[#09090B]/95 backdrop-blur px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center -ml-2 text-zinc-300 hover:text-zinc-50"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-zinc-500 hidden sm:inline whitespace-nowrap">
                {data.businessSettings.businessName} IEMS
              </span>
              <span className="text-zinc-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-zinc-100 truncate">
                {activeItem.label}
              </span>
              <span className="text-zinc-600 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-zinc-400 hidden md:inline truncate">
                {activeItem.subtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <NotificationBellPopover
              isOnline={isOnline}
              supported={push.supported}
              inIframe={push.inIframe}
              isCurrentDeviceSubscribed={push.isCurrentDeviceSubscribed}
              unreadCount={push.unreadCount}
              notifications={push.notifications}
              subscribing={push.subscribing}
              sendingTest={push.sendingTest}
              error={push.error}
              notice={push.notice}
              onEnablePush={() => push.enablePushNotifications()}
              onSendTest={push.sendTestPush}
              onMarkRead={push.markRead}
              onMarkAllRead={push.markAllRead}
              onOpenCenter={(dept) => handleSelectDept(dept || 'notifications')}
            />
            <PWAInstallButton variant="header" />
            {isUnlocked && (
              <button
                type="button"
                onClick={handleLockDashboards}
                className="min-h-[38px] inline-flex items-center gap-1.5 border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Lock Dashboards</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={!isOnline || refreshing}
              className="min-h-[38px] inline-flex items-center gap-2 border border-zinc-800 bg-[#111114] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        {(!isOnline || isCachedView) && (
          <div className="border-b border-amber-500/30 bg-amber-950/20 px-4 sm:px-8 py-2.5 flex items-center justify-between gap-4 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                {!isOnline
                  ? 'Offline — Viewing cached dashboard shell. Mutations pause until connection returns.'
                  : `Showing cached dashboard snapshot${data.cachedAt ? ` from ${new Date(data.cachedAt).toLocaleTimeString()}` : ''}.`}
              </span>
            </div>
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 max-w-6xl w-full mx-auto">
          {activeDept !== 'pos' && !isUnlocked ? (
            <DashboardLockGate
              moduleLabel={activeItem.label}
              moduleSubtitle={activeItem.subtitle}
              isOwner={isOwner}
              isOnline={isOnline}
              lockStatus={lockStatus}
              onUnlocked={(configured) => {
                setIsUnlocked(true);
                setLockStatus((prev) => ({ ...prev, configured }));
              }}
              onFingerprintEnrolled={() => {
                setIsUnlocked(true);
                setLockStatus((prev) => ({ ...prev, fingerprintEnrolled: true }));
              }}
              onReturnToCashier={() => handleSelectDept('pos')}
            />
          ) : (
            <>
              {activeDept === 'overview' && (
                <OverviewView
                  data={data}
                  isOnline={isOnline}
                  onNavigate={handleSelectDept}
                  onPlanningUpdated={onPlanningUpdated}
                />
              )}
              {activeDept === 'pos' && (
                <PosView
                  settings={data.businessSettings}
                  canSell={canSellPos}
                  canDeleteReceipts={canManageInventory}
                  isOwner={isOwner}
                  isOnline={isOnline}
                  onSaleCompleted={onRefresh}
                  onGoToInventory={() => handleSelectDept('inventory')}
                  onSettingsUpdated={onSettingsUpdated}
                />
              )}
              {activeDept === 'inventory' && (
                <InventoryView
                  settings={data.businessSettings}
                  canManage={canManageInventory}
                  isOnline={isOnline}
                  onInventoryChanged={onRefresh}
                />
              )}
              {activeDept === 'settings' && (
                <BusinessSettingsView
                  settings={data.businessSettings}
                  isOwner={isOwner}
                  isOnline={isOnline}
                  onUpdated={onSettingsUpdated}
                  onManageStaff={() => handleSelectDept('employees')}
                  onViewAuditLog={() => handleSelectDept('audit-log')}
                  onFingerprintChanged={refreshLockStatus}
                />
              )}
              {activeDept === 'employees' && (
                <AccessTeamView
                  isOwner={isOwner}
                  isOnline={isOnline}
                  onDataChanged={onRefresh}
                />
              )}
              {activeDept === 'notifications' && (
                <NotificationsView
                  isOwner={isOwner}
                  canManage={canManageInventory}
                  isOnline={isOnline}
                  settings={data.businessSettings}
                  fallbackLogs={data.auditLogs}
                  push={push}
                  onNavigate={handleSelectDept}
                />
              )}
              {activeDept === 'audit-log' && (
                <AuditLogView
                  isOwner={isOwner}
                  isOnline={isOnline}
                  settings={data.businessSettings}
                  fallbackLogs={data.auditLogs}
                />
              )}
              {activeDept !== 'overview' &&
                activeDept !== 'pos' &&
                activeDept !== 'inventory' &&
                activeDept !== 'settings' &&
                activeDept !== 'employees' &&
                activeDept !== 'notifications' &&
                activeDept !== 'audit-log' && (
                  <DepartmentModuleView
                    department={activeDept}
                    settings={data.businessSettings}
                    onBack={() => handleSelectDept('overview')}
                  />
                )}
            </>
          )}
        </main>
      </div>

      <ChangePasswordModal
        isOpen={changePasswordOpen}
        isOwner={isOwner}
        isOnline={isOnline}
        lockStatus={lockStatus}
        onClose={() => setChangePasswordOpen(false)}
        onPasscodeUpdated={(configured) => {
          setIsUnlocked(true);
          setLockStatus((prev) => ({ ...prev, configured }));
        }}
        onFingerprintChanged={refreshLockStatus}
      />

      <LivePushToast
        toast={push.liveToast}
        onDismiss={push.dismissToast}
        onOpen={(dept) => handleSelectDept(dept)}
      />
    </div>
  );
};
