import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Clock,
  CreditCard,
  Fingerprint,
  Globe,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Share2,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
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
  OperatingScheduleStatus,
  PlanningItem,
  SystemUpdateRecord,
} from '../types.ts';
import {
  fetchDashboardLockStatus,
  fetchSystemUpdates,
  setDashboardUnlockToken,
} from '../lib/api.ts';
import { applySystemUpdateAndReload } from '../lib/system-refresh.ts';
import { evaluateOperatingSchedule } from '../lib/operating-hours.ts';
import { DEFAULT_CEO_IMAGE_PATH } from '../lib/image.ts';
import {
  getAllowedDepartmentsForRole,
  getDefaultDepartmentForRole,
  getRoleDisplayLabel,
  isAuditorRole,
} from '../lib/roles.ts';
import { OverviewView } from './OverviewView.tsx';
import { SystemAdminView } from './SystemAdminView.tsx';
import { AccessTeamView } from './AccessTeamView.tsx';
import { SecurityCenterView } from './SecurityCenterView.tsx';
import { NotificationsView } from './NotificationsView.tsx';
import { NtwAiAssistantView } from './NtwAiAssistantView.tsx';
import { AuditLogView } from './AuditLogView.tsx';
import { InventoryView } from './InventoryView.tsx';
import { PosView } from './PosView.tsx';
import { OnlineStoreView } from './OnlineStoreView.tsx';
import { PaymentsView } from './PaymentsView.tsx';
import { OrdersDeliveryView } from './OrdersDeliveryView.tsx';
import { CustomersView } from './CustomersView.tsx';
import { SuppliersView } from './SuppliersView.tsx';
import { ExpensesView } from './ExpensesView.tsx';
import { LoyaltyView } from './LoyaltyView.tsx';
import { ReturnsView } from './ReturnsView.tsx';
import { ReportsView } from './ReportsView.tsx';
import { SystemUpdatesView } from './SystemUpdatesView.tsx';
import { CustomerFeedbackView } from './CustomerFeedbackView.tsx';
import { FirestoreErrorBoundary } from './FirestoreErrorBoundary.tsx';
import { DashboardLockGate } from './DashboardLockGate.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { ChangePasswordModal } from './ChangePasswordModal.tsx';
import { NotificationBellPopover } from './NotificationBellPopover.tsx';
import { LivePushToast } from './LivePushToast.tsx';
import { PublishShareModal } from './PublishShareModal.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';
import { usePushNotifications } from '../hooks/usePushNotifications.ts';

interface DashboardShellProps {
  data: DashboardPayload;
  isOnline: boolean;
  isCachedView: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onSettingsUpdated: (next: BusinessSettings) => void;
  onPlanningUpdated: (items: PlanningItem[]) => void;
  onOpenStorefront?: () => void;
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
    label: 'CEO Dashboard',
    subtitle: 'Executive overview & KPIs',
    icon: LayoutDashboard,
    section: 'core',
  },
  {
    id: 'ai-assistant',
    label: 'NTW AI Assistant',
    subtitle: '7 specialized business agents',
    icon: Sparkles,
    section: 'core',
  },
  {
    id: 'pos',
    label: 'POS & Sales Management',
    subtitle: 'Cashier, checkout & receipts',
    icon: ShoppingBag,
    section: 'operations',
  },
  {
    id: 'inventory',
    label: 'Inventory & Stock Control',
    subtitle: 'Products, sizes, colours & scanning',
    icon: Package,
    section: 'operations',
  },
  {
    id: 'crm',
    label: 'Customer Management (CRM)',
    subtitle: 'Profiles & purchase history',
    icon: Users,
    section: 'operations',
  },
  {
    id: 'suppliers',
    label: 'Supplier Management',
    subtitle: 'Vendors, POs & settlements',
    icon: Truck,
    section: 'operations',
  },
  {
    id: 'accounting',
    label: 'Finance & Accounting',
    subtitle: 'Revenue, expenses & profit ledger',
    icon: BookOpen,
    section: 'operations',
  },
  {
    id: 'store',
    label: 'Online Fashion Store',
    subtitle: 'Public storefront & catalog',
    icon: Globe,
    section: 'operations',
  },
  {
    id: 'payments',
    label: 'Payments & Transactions',
    subtitle: 'MoMo, Airtel Money, card & cash',
    icon: CreditCard,
    section: 'operations',
  },
  {
    id: 'orders',
    label: 'Orders & Delivery',
    subtitle: 'Packing, dispatch & tracking',
    icon: RefreshCw,
    section: 'operations',
  },
  {
    id: 'employees',
    label: 'Employee Management',
    subtitle: 'Individual accounts, roles & attendance',
    icon: UserCheck,
    section: 'operations',
  },
  {
    id: 'security',
    label: 'Security Center',
    subtitle: 'Account locks, policies & incidents',
    icon: ShieldAlert,
    section: 'operations',
  },
  {
    id: 'reports',
    label: 'Reports & Analytics',
    subtitle: 'Daily, weekly & monthly reports',
    icon: BarChart3,
    section: 'operations',
  },
  {
    id: 'notifications',
    label: 'Customer Notifications',
    subtitle: 'Website, Android app & staff alerts',
    icon: Bell,
    section: 'operations',
  },
  {
    id: 'settings',
    label: 'System Administration',
    subtitle: 'Config, security, audit & updates',
    icon: Building2,
    section: 'operations',
  },
  {
    id: 'loyalty',
    label: 'Loyalty Rewards',
    subtitle: 'Customer points & VIP tiers',
    icon: Award,
    section: 'governance',
  },
  {
    id: 'returns',
    label: 'Returns & Exchanges',
    subtitle: 'Refunds & stock restocking',
    icon: RotateCcw,
    section: 'governance',
  },
  {
    id: 'feedback',
    label: 'Customer Feedback',
    subtitle: 'Storefront ratings & reviews',
    icon: MessageSquare,
    section: 'governance',
  },
  {
    id: 'audit-log',
    label: 'Audit Log',
    subtitle: 'Security & settings history',
    icon: ScrollText,
    section: 'governance',
  },
  {
    id: 'system-updates',
    label: 'System Updates',
    subtitle: 'Releases & device refresh',
    icon: ArrowUpCircle,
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
  onOpenStorefront,
  onSignOut,
}) => {
  const [activeDept, setActiveDept] = useState<DepartmentId>(() =>
    getDefaultDepartmentForRole(data.profile.role)
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [lockStatus, setLockStatus] = useState({
    loading: true,
    configured: false,
    envManaged: false,
    fingerprintEnrolled: false,
  });
  const [operatingSchedule, setOperatingSchedule] = useState<OperatingScheduleStatus>(() =>
    evaluateOperatingSchedule(data.businessSettings)
  );
  const bootReleaseIdRef = useRef<number | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<SystemUpdateRecord | null>(null);
  const [applyingSystemUpdate, setApplyingSystemUpdate] = useState(false);

  useEffect(() => {
    setOperatingSchedule(evaluateOperatingSchedule(data.businessSettings));
    const timer = window.setInterval(() => {
      setOperatingSchedule(evaluateOperatingSchedule(data.businessSettings));
    }, 30000);
    return () => window.clearInterval(timer);
  }, [data.businessSettings]);

  useEffect(() => {
    setAvatarError(false);
  }, [data.businessSettings.ceoImageUrl]);

  const role = data.profile.role;
  const isOwner = role === 'owner';
  const isManager = role === 'manager';
  const isAccountant = role === 'accountant';
  const isCashier = role === 'cashier';
  const isStockController = role === 'stock_controller';
  const isCustomerSupport = role === 'customer_support';
  const isAuditor = isAuditorRole(role);

  const canManageInventory = isOwner || isManager || isStockController;
  const canSellPos = isOwner || isManager || isCashier;
  const canWriteFinance = isOwner || isManager || isAccountant;
  const canWriteOrders =
    isOwner || isManager || isStockController || isCashier || isCustomerSupport;
  const canWriteCrm = isOwner || isManager || isCashier || isCustomerSupport;
  const canWriteNotifications =
    isOwner || isManager || isStockController || isCustomerSupport;
  const canWriteReturns =
    isOwner || isManager || isCashier || isStockController || isCustomerSupport;
  const canWriteLoyalty = isOwner || isManager || isCustomerSupport;
  const canVerifyPayments = isOwner || isManager || isAccountant;

  const allowedDepts = getAllowedDepartmentsForRole(role);
  const defaultDept = getDefaultDepartmentForRole(role);
  const canUseNotifications = !isCashier && allowedDepts.includes('notifications');
  const canUseAiAssistant = allowedDepts.includes('ai-assistant');

  const refreshLockStatus = () => {
    if (!isOnline || isCashier) {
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
    if (!isOnline || isCashier) {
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
  }, [isOnline, isCashier]);

  const visibleNavItems = NAV_ITEMS.filter((n) => allowedDepts.includes(n.id));
  const effectiveDept: DepartmentId = allowedDepts.includes(activeDept)
    ? activeDept
    : defaultDept;
  const activeItem =
    visibleNavItems.find((n) => n.id === effectiveDept) ||
    visibleNavItems[0] ||
    NAV_ITEMS[1];

  const handleSelectDept = useCallback(
    (id: DepartmentId) => {
      const nextDept = allowedDepts.includes(id) ? id : defaultDept;
      setActiveDept(nextDept);
      setMobileMenuOpen(false);
    },
    [allowedDepts, defaultDept]
  );

  const push = usePushNotifications(isOnline, handleSelectDept, canUseNotifications);

  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;

    const checkLiveRelease = async () => {
      try {
        const res = await fetchSystemUpdates();
        if (cancelled || !res?.latest) return;
        if (bootReleaseIdRef.current === null) {
          bootReleaseIdRef.current = res.latest.id;
          return;
        }
        if (res.latest.id > bootReleaseIdRef.current) {
          setAvailableUpdate(res.latest);
        }
      } catch {
        // Ignore transient update poll failure
      }
    };

    void checkLiveRelease();
    const timer = window.setInterval(() => {
      void checkLiveRelease();
    }, 60000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isOnline]);

  const handleLockDashboards = () => {
    setDashboardUnlockToken(null);
    setIsUnlocked(false);
    if (activeDept === 'pos') {
      setActiveDept(defaultDept === 'pos' ? 'pos' : defaultDept);
    }
    setMobileMenuOpen(false);
  };

  const renderGroup = (title: string, section: NavItem['section']) => {
    const items = visibleNavItems.filter((i) => i.section === section);
    if (items.length === 0) return null;
    return (
      <div>
        <p className="px-3 mb-1.5 text-[11px] font-medium tracking-wider text-zinc-500">
          {title}
        </p>
        <div className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            const active = effectiveDept === item.id;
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
  };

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
          {renderGroup('Business Management Modules', 'operations')}
          {renderGroup('Specialized Tools', 'governance')}
        </nav>
      </div>

      {/* Profile Footer */}
      <div className="border-t border-zinc-800/80 p-4 space-y-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {!isCashier && !avatarError ? (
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
            <p className="text-[11px] text-[#D4AF37] truncate">
              {getRoleDisplayLabel(data.profile.role)}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-zinc-400">
            Profile Theme
          </p>
          <ThemeToggle variant="segmented" />
        </div>

        {!isCashier && isUnlocked && (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setChangePasswordOpen(true);
            }}
            className="min-h-[40px] w-full flex items-center justify-center gap-2 border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer"
          >
            {isOwner ? (
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Fingerprint className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{isOwner ? 'Password & Fingerprint' : 'Fingerprint Setup'}</span>
            {!lockStatus.loading && !lockStatus.fingerprintEnrolled && (
              <span
                aria-label="Fingerprint not yet registered"
                className="h-1.5 w-1.5 bg-[#D4AF37]"
              />
            )}
          </button>
        )}

        {onOpenStorefront && (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenStorefront();
            }}
            className="min-h-[40px] w-full flex items-center justify-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/12 px-3 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37] hover:text-[#09090B] transition-colors cursor-pointer"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">InnoWear Fashion Collection</span>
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
            {canUseNotifications && (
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
            )}
            <PWAInstallButton variant="header" />
            {canUseAiAssistant && (
              <button
                type="button"
                onClick={() => handleSelectDept('ai-assistant')}
                className={`min-h-[38px] inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveDept === 'ai-assistant'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3E5AB]'
                    : 'border-zinc-800 bg-[#111114] text-zinc-200 hover:border-[#D4AF37]/60'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span className="hidden sm:inline">NTW AI</span>
              </button>
            )}
            {!isCashier && onOpenStorefront && (
              <button
                type="button"
                onClick={onOpenStorefront}
                className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ShoppingBag className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span className="hidden sm:inline">Buy Online</span>
              </button>
            )}
            {isOwner && isUnlocked && (
              <button
                type="button"
                onClick={() => setPublishModalOpen(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 border border-emerald-500/40 bg-emerald-950/30 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:border-emerald-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Publish & Share</span>
              </button>
            )}
            {!isCashier && isUnlocked && (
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

        {isOwner && operatingSchedule.lockEnabled && operatingSchedule.isClosedNow && (
          <div className="border-b border-[#D4AF37]/30 bg-[#D4AF37]/10 px-4 sm:px-8 py-2 flex items-center justify-between gap-4 text-xs text-[#F3E5AB]">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
              <span>
                After-Hours Admin Mode ({operatingSchedule.currentLocalTime}{' '}
                {operatingSchedule.timezone}) — System is locked ({operatingSchedule.closeTime}–
                {operatingSchedule.openTime} hrs). Only Admin has access until{' '}
                {operatingSchedule.openTime} hrs.
              </span>
            </div>
          </div>
        )}

        {availableUpdate && (
          <div className="border-b border-[#D4AF37]/40 bg-[#12100B] px-4 sm:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#F3E5AB]">
            <div className="flex items-center gap-2.5 min-w-0">
              <ArrowUpCircle className="h-4 w-4 shrink-0 text-[#D4AF37]" />
              <div className="min-w-0">
                <span className="font-semibold">
                  System Update Published ({availableUpdate.versionTag}):
                </span>{' '}
                <span className="text-zinc-200">{availableUpdate.title}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={applyingSystemUpdate}
                onClick={() => {
                  setApplyingSystemUpdate(true);
                  void applySystemUpdateAndReload(true);
                }}
                className="min-h-[32px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3 py-1 text-[11px] font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${applyingSystemUpdate ? 'animate-spin' : ''}`} />
                <span>{applyingSystemUpdate ? 'Updating...' : 'Update & Reload'}</span>
              </button>
              {!availableUpdate.isMandatory && (
                <button
                  type="button"
                  onClick={() => {
                    bootReleaseIdRef.current = availableUpdate.id;
                    setAvailableUpdate(null);
                  }}
                  aria-label="Dismiss update banner"
                  className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 max-w-6xl w-full mx-auto">
          {!isCashier && effectiveDept !== 'pos' && !isUnlocked ? (
            <DashboardLockGate
              moduleLabel={activeItem.label}
              moduleSubtitle={activeItem.subtitle}
              isOwner={isOwner}
              isOnline={isOnline}
              canReturnToCashier={canSellPos}
              lockStatus={lockStatus}
              onUnlocked={(configured) => {
                setIsUnlocked(true);
                setLockStatus((prev) => ({ ...prev, configured }));
              }}
              onReturnToCashier={() => handleSelectDept('pos')}
            />
          ) : (
            <>
              {effectiveDept === 'overview' && (
                <OverviewView
                  data={data}
                  isOnline={isOnline}
                  onNavigate={handleSelectDept}
                  onPlanningUpdated={onPlanningUpdated}
                  onOpenStorefront={onOpenStorefront}
                />
              )}
              {effectiveDept === 'ai-assistant' && (
                <NtwAiAssistantView
                  profile={data.profile}
                  settings={data.businessSettings}
                  isOnline={isOnline}
                  onNavigate={handleSelectDept}
                />
              )}
              {effectiveDept === 'pos' && (
                <PosView
                  settings={data.businessSettings}
                  canSell={canSellPos}
                  canDeleteReceipts={canManageInventory}
                  canAccessInventory={canManageInventory}
                  isOwner={isOwner}
                  isCashier={isCashier}
                  isOnline={isOnline}
                  onSaleCompleted={onRefresh}
                  onGoToInventory={
                    canManageInventory ? () => handleSelectDept('inventory') : undefined
                  }
                  onSettingsUpdated={onSettingsUpdated}
                />
              )}
              {effectiveDept === 'inventory' && (
                <InventoryView
                  settings={data.businessSettings}
                  canManage={canManageInventory}
                  isOnline={isOnline}
                  onInventoryChanged={onRefresh}
                />
              )}
              {effectiveDept === 'settings' && (
                <SystemAdminView
                  initialTab="config"
                  settings={data.businessSettings}
                  profile={data.profile}
                  isOwner={isOwner}
                  isAuditor={isAuditor}
                  isOnline={isOnline}
                  auditLogs={data.auditLogs}
                  onUpdated={onSettingsUpdated}
                  onManageStaff={() => handleSelectDept('employees')}
                  onFingerprintChanged={refreshLockStatus}
                  onUpdatePublished={(release) => {
                    bootReleaseIdRef.current = release.id;
                    setAvailableUpdate(null);
                  }}
                  onRefreshDashboard={onRefresh}
                />
              )}
              {effectiveDept === 'employees' && (
                <AccessTeamView
                  profile={data.profile}
                  isOwner={isOwner}
                  isOnline={isOnline}
                  onDataChanged={onRefresh}
                  onOpenSecurityCenter={
                    isOwner || isAuditor ? () => handleSelectDept('security') : undefined
                  }
                />
              )}
              {effectiveDept === 'security' && (
                <SecurityCenterView
                  isOwner={isOwner}
                  isOnline={isOnline}
                  onDataChanged={onRefresh}
                  onManageEmployees={isOwner ? () => handleSelectDept('employees') : undefined}
                />
              )}
              {effectiveDept === 'notifications' && (
                <NotificationsView
                  isOwner={isOwner}
                  canManage={canWriteNotifications}
                  isOnline={isOnline}
                  settings={data.businessSettings}
                  fallbackLogs={data.auditLogs}
                  push={push}
                  onNavigate={handleSelectDept}
                />
              )}
              {effectiveDept === 'audit-log' && (
                <AuditLogView
                  isOwner={isOwner}
                  canViewReadOnly={isAuditor}
                  isOnline={isOnline}
                  settings={data.businessSettings}
                  fallbackLogs={data.auditLogs}
                />
              )}
              {effectiveDept === 'system-updates' && (
                <SystemUpdatesView
                  isOwner={isOwner}
                  isOnline={isOnline}
                  onUpdatePublished={(release) => {
                    bootReleaseIdRef.current = release.id;
                    setAvailableUpdate(null);
                  }}
                  onRefreshDashboard={onRefresh}
                />
              )}
              {effectiveDept === 'store' && (
                <OnlineStoreView
                  settings={data.businessSettings}
                  isOwner={isOwner}
                  isOnline={isOnline}
                  auditLogs={data.auditLogs}
                  onOpenPublicStorefront={() => onOpenStorefront?.()}
                  onOpenSettings={() => handleSelectDept('settings')}
                  onOpenFeedback={isOwner ? () => handleSelectDept('feedback') : undefined}
                  onPaymentConfirmed={onRefresh}
                />
              )}
              {effectiveDept === 'feedback' && (
                <FirestoreErrorBoundary title="Customer Feedback Error">
                  <CustomerFeedbackView isOwner={isOwner} isOnline={isOnline} />
                </FirestoreErrorBoundary>
              )}
              {effectiveDept === 'payments' && (
                <PaymentsView
                  settings={data.businessSettings}
                  canVerifyPayments={canVerifyPayments}
                  isOnline={isOnline}
                  onPaymentConfirmed={onRefresh}
                />
              )}
              {effectiveDept === 'orders' && (
                <OrdersDeliveryView
                  settings={data.businessSettings}
                  canManage={canWriteOrders}
                  isOnline={isOnline}
                  onOrderUpdated={onRefresh}
                />
              )}
              {effectiveDept === 'crm' && (
                <CustomersView
                  settings={data.businessSettings}
                  canManage={canWriteCrm}
                  isOnline={isOnline}
                />
              )}
              {effectiveDept === 'suppliers' && (
                <SuppliersView
                  settings={data.businessSettings}
                  canManage={canManageInventory}
                  canSettlePayments={canWriteFinance}
                  isOnline={isOnline}
                />
              )}
              {effectiveDept === 'accounting' && (
                <ExpensesView
                  settings={data.businessSettings}
                  canManage={canWriteFinance}
                  isOwner={isOwner}
                  isOnline={isOnline}
                />
              )}
              {effectiveDept === 'loyalty' && (
                <LoyaltyView
                  settings={data.businessSettings}
                  canManage={canWriteLoyalty}
                  isOnline={isOnline}
                  onOpenCustomers={() => handleSelectDept('crm')}
                />
              )}
              {effectiveDept === 'returns' && (
                <ReturnsView
                  settings={data.businessSettings}
                  canManage={canWriteReturns}
                  isOnline={isOnline}
                  onInventoryChanged={onRefresh}
                />
              )}
              {effectiveDept === 'reports' && (
                <ReportsView
                  settings={data.businessSettings}
                  isOnline={isOnline}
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

      {canUseNotifications && (
        <LivePushToast
          toasts={push.liveToasts}
          onDismiss={push.dismissToast}
          onDismissAll={push.dismissAllToasts}
          onOpen={(dept, id) => {
            push.markRead(id);
            handleSelectDept(dept);
          }}
        />
      )}

      <PublishShareModal
        isOpen={publishModalOpen}
        businessName={data.businessSettings.businessName}
        onClose={() => setPublishModalOpen(false)}
        onOpenSettings={() => handleSelectDept('settings')}
      />
    </div>
  );
};
