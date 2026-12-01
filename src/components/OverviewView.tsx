import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Check,
  CreditCard,
  Globe,
  MessageSquare,
  Package,
  PackageCheck,
  Plus,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  DashboardPayload,
  DepartmentId,
  MonthlySalesPoint,
  PlanningItem,
} from '../types.ts';
import {
  addPlanningTrackerItem,
  deletePlanningTrackerItem,
  togglePlanningTrackerItem,
} from '../lib/api.ts';
import {
  getAllowedDepartmentsForRole,
  getRoleAccessSummary,
  getRoleDisplayLabel,
  isAuditorRole,
} from '../lib/roles.ts';
import { AuditTrail } from './AuditTrail.tsx';

function formatCompactZmw(amount: number, symbol = 'K'): string {
  const absFormatted = Math.abs(amount).toLocaleString('en-ZM', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${symbol}${absFormatted}` : `${symbol}${absFormatted}`;
}

function formatAxisZmw(amount: number, symbol = 'K'): string {
  if (amount >= 1000000) return `${symbol}${(amount / 1000000).toFixed(1)}M`;
  if (amount >= 1000) return `${symbol}${(amount / 1000).toFixed(1)}k`;
  return `${symbol}${Math.round(amount)}`;
}

function formatShortTimestamp(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-ZM', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPaymentMethod(method: string): string {
  switch (method) {
    case 'airtel_money':
      return 'Airtel Money';
    case 'mtn_momo':
      return 'MTN MoMo';
    case 'card':
      return 'Card';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'cash':
    default:
      return 'Cash';
  }
}

function formatCategoryLabel(category: string): string {
  switch (category) {
    case 'mens_fashion':
      return "Men's Fashion";
    case 'womens_fashion':
      return "Women's Fashion";
    case 'curtains_carpets':
      return 'Curtains & Carpets';
    case 'shoes':
      return 'Shoes';
    case 'bags':
      return 'Handbags';
    case 'clothes':
    default:
      return 'Apparel';
  }
}

const SYSTEM_MODULE_CARDS: Array<{
  id: DepartmentId;
  title: string;
  summary: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'pos',
    title: 'POS & Sales Management',
    summary: 'Cashier checkout, sales & receipts',
    icon: ShoppingBag,
  },
  {
    id: 'inventory',
    title: 'Inventory & Stock Control',
    summary: 'Garments, sizes, colours & scanning',
    icon: Package,
  },
  {
    id: 'crm',
    title: 'Customer Management (CRM)',
    summary: 'Profiles, purchase history & tiers',
    icon: Users,
  },
  {
    id: 'suppliers',
    title: 'Supplier Management',
    summary: 'Vendor directory, POs & balances',
    icon: Truck,
  },
  {
    id: 'accounting',
    title: 'Finance & Accounting',
    summary: 'Revenue, expenses & profit ledger',
    icon: BookOpen,
  },
  {
    id: 'store',
    title: 'Online Fashion Store',
    summary: 'Public storefront & digital catalog',
    icon: Globe,
  },
  {
    id: 'payments',
    title: 'Payments & Transactions',
    summary: 'Airtel Money, MTN MoMo, card & cash',
    icon: CreditCard,
  },
  {
    id: 'orders',
    title: 'Orders & Delivery',
    summary: 'Packing, dispatch & courier tracking',
    icon: PackageCheck,
  },
  {
    id: 'employees',
    title: 'Employee Management',
    summary: 'Staff accounts, roles & attendance',
    icon: UserCheck,
  },
  {
    id: 'reports',
    title: 'Reports & Analytics',
    summary: 'Daily, weekly & monthly performance',
    icon: BarChart3,
  },
  {
    id: 'notifications',
    title: 'Customer Notifications',
    summary: 'Website, Android app & staff push',
    icon: Bell,
  },
  {
    id: 'security',
    title: 'Security Center',
    summary: 'Account locks, policies & incidents',
    icon: ShieldAlert,
  },
  {
    id: 'settings',
    title: 'System Administration',
    summary: 'Config, passcodes, audit & updates',
    icon: Building2,
  },
];

const SECONDARY_MODULE_LINKS: Array<{
  id: DepartmentId;
  title: string;
  icon: React.FC<{ className?: string }>;
  ownerOnly?: boolean;
}> = [
  { id: 'loyalty', title: 'Loyalty Rewards', icon: Award },
  { id: 'returns', title: 'Returns & Exchanges', icon: RotateCcw },
  { id: 'feedback', title: 'Customer Feedback', icon: MessageSquare, ownerOnly: true },
  { id: 'audit-log', title: 'Audit Log', icon: ScrollText },
];

interface OverviewViewProps {
  data: DashboardPayload;
  isOnline: boolean;
  onNavigate: (dept: DepartmentId) => void;
  onPlanningUpdated: (items: PlanningItem[]) => void;
  onOpenStorefront?: () => void;
}

type TrackerFilter = 'all' | 'remaining' | 'completed';

export const OverviewView: React.FC<OverviewViewProps> = ({
  data,
  isOnline,
  onNavigate,
  onPlanningUpdated,
  onOpenStorefront,
}) => {
  const { profile, businessSettings, planningItems = [], summary, auditLogs } = data;
  const currency = businessSettings.currencySymbol || 'K';
  const isOwner = profile.role === 'owner';
  const isAuditor = isAuditorRole(profile.role);
  const allowedDepts = useMemo(
    () => new Set(getAllowedDepartmentsForRole(profile.role)),
    [profile.role]
  );

  const visibleModules = SYSTEM_MODULE_CARDS.filter((m) => allowedDepts.has(m.id));
  const visibleSecondaryLinks = SECONDARY_MODULE_LINKS.filter((link) => {
    if (link.ownerOnly && !isOwner) return false;
    return allowedDepts.has(link.id);
  });

  const safeNavigate = (dept: DepartmentId) => {
    if (allowedDepts.has(dept)) {
      onNavigate(dept);
    }
  };

  const totalRevenueZmw = summary.totalRevenueZmw ?? summary.totalSalesRevenueZmw ?? 0;
  const totalExpensesZmw = summary.totalExpensesZmw ?? 0;
  const totalRefundsZmw = summary.totalRefundsZmw ?? 0;
  const netProfitZmw = summary.netProfitZmw ?? 0;
  const totalOrdersCount = summary.totalOrdersCount ?? summary.totalSalesCount ?? 0;
  const availableStockUnits = summary.totalStockUnits ?? 0;
  const outstandingPaymentsZmw = summary.outstandingPaymentsZmw ?? 0;
  const outstandingOnlineCount = summary.outstandingOnlineOrdersCount ?? 0;
  const outstandingOnlineZmw = summary.outstandingOnlineOrdersZmw ?? 0;
  const outstandingSuppliersCount = summary.outstandingSuppliersCount ?? 0;
  const outstandingSuppliersZmw = summary.outstandingSuppliersZmw ?? 0;

  const bestSellingProducts = summary.bestSellingProducts ?? [];
  const monthlySales: MonthlySalesPoint[] = summary.monthlySales ?? [];
  const recentTransactions = summary.recentTransactions ?? [];
  const businessAlerts = summary.businessAlerts ?? [];

  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  const activeMonthPoint = useMemo(() => {
    if (monthlySales.length === 0) return null;
    if (selectedMonthKey) {
      const found = monthlySales.find((m) => m.monthKey === selectedMonthKey);
      if (found) return found;
    }
    return monthlySales[monthlySales.length - 1];
  }, [monthlySales, selectedMonthKey]);

  const maxMonthlyValue = useMemo(() => {
    const peak = monthlySales.reduce(
      (max, pt) => Math.max(max, pt.revenueZmw, pt.expensesZmw),
      0
    );
    return peak > 0 ? peak : 1000;
  }, [monthlySales]);

  const maxBestSellerRevenue = useMemo(() => {
    const top = bestSellingProducts.reduce((max, p) => Math.max(max, p.revenueZmw), 0);
    return top > 0 ? top : 1;
  }, [bestSellingProducts]);

  const [filter, setFilter] = useState<TrackerFilter>('all');
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [trackerError, setTrackerError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newDept, setNewDept] = useState<DepartmentId>('inventory');
  const [adding, setAdding] = useState(false);

  const completedCount = planningItems.filter((item) => item.isCompleted).length;
  const totalCount = planningItems.length;
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const filteredItems = planningItems.filter((item) => {
    if (filter === 'remaining') return !item.isCompleted;
    if (filter === 'completed') return item.isCompleted;
    return true;
  });

  const handleToggle = async (item: PlanningItem) => {
    if (!isOwner || !isOnline || togglingId === item.id) return;
    setTrackerError(null);
    const nextCompleted = !item.isCompleted;

    const previousItems = planningItems;
    const optimistic = planningItems.map((p) =>
      p.id === item.id
        ? {
            ...p,
            isCompleted: nextCompleted,
            completedAt: nextCompleted ? new Date().toISOString() : null,
          }
        : p
    );
    onPlanningUpdated(optimistic);
    setTogglingId(item.id);

    try {
      const res = await togglePlanningTrackerItem(item.id, nextCompleted);
      onPlanningUpdated(
        optimistic.map((p) => (p.id === item.id ? res.planningItem : p))
      );
    } catch (err: any) {
      onPlanningUpdated(previousItems);
      setTrackerError(err?.message || 'Unable to save planning tracker change.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !isOnline) return;
    const title = newTitle.trim();
    const subtitle = newSubtitle.trim();
    if (!title || !subtitle) return;

    setAdding(true);
    setTrackerError(null);
    try {
      const res = await addPlanningTrackerItem({
        title,
        subtitle,
        department: newDept,
      });
      onPlanningUpdated([...planningItems, res.planningItem]);
      setNewTitle('');
      setNewSubtitle('');
      setShowAddForm(false);
    } catch (err: any) {
      setTrackerError(err?.message || 'Unable to add milestone.');
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteFeature = async (item: PlanningItem) => {
    if (!isOwner || !isOnline || deletingId === item.id) return;
    setDeletingId(item.id);
    setTrackerError(null);
    try {
      await deletePlanningTrackerItem(item.id);
      setConfirmDeleteId(null);
      onPlanningUpdated(planningItems.filter((p) => p.id !== item.id));
    } catch (err: any) {
      setTrackerError(err?.message || 'Unable to delete feature milestone.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Executive Hero Banner */}
      <section className="border border-zinc-800 bg-[#111114] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <span className="text-[#D4AF37] font-medium">
              {getRoleDisplayLabel(profile.role)} · {getRoleAccessSummary(profile.role)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{businessSettings.headquarters}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {businessSettings.currencyCode} ({currency})
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50 [text-wrap:balance]">
            {isOwner ? 'CEO Dashboard' : `${getRoleDisplayLabel(profile.role)} Overview`}
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Welcome, <span className="text-zinc-200 font-medium">{profile.displayName}</span> —{' '}
            {businessSettings.legalName}. Live revenue, expenses, net profit, stock levels,
            outstanding balances, and alerts in {businessSettings.currencyCode}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {allowedDepts.has('inventory') && (
            <button
              type="button"
              onClick={() => safeNavigate('inventory')}
              className="min-h-[42px] border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap cursor-pointer"
            >
              Products &amp; Stock
            </button>
          )}
          {allowedDepts.has('security') && (
            <button
              type="button"
              onClick={() => safeNavigate('security')}
              className="min-h-[42px] border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap cursor-pointer"
            >
              Security Center
            </button>
          )}
          {allowedDepts.has('pos') && (
            <button
              type="button"
              onClick={() => safeNavigate('pos')}
              className="min-h-[42px] bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors whitespace-nowrap cursor-pointer"
            >
              Open POS Terminal
            </button>
          )}
          {!allowedDepts.has('pos') && allowedDepts.has('reports') && (
            <button
              type="button"
              onClick={() => safeNavigate('reports')}
              className="min-h-[42px] bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors whitespace-nowrap cursor-pointer"
            >
              Open Reports
            </button>
          )}
        </div>
      </section>

      {/* 6 Executive KPI Metrics */}
      <section
        aria-label="Executive financial and inventory summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:gap-px sm:bg-zinc-800"
      >
        {/* 1. Total Revenue */}
        <div className="bg-[#111114] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wider text-zinc-400">Total Revenue</p>
            <span className="text-[11px] font-mono-tabular text-[#D4AF37]">
              Today: {formatCompactZmw(summary.todaySalesZmw ?? 0, currency)}
            </span>
          </div>
          <p className="mt-2 font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#D4AF37]">
            {formatCompactZmw(totalRevenueZmw, currency)}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            POS &amp; paid online sales combined
          </p>
        </div>

        {/* 2. Total Expenses */}
        <button
          type="button"
          onClick={() => safeNavigate('accounting')}
          className="bg-[#111114] p-5 sm:p-6 text-left hover:bg-[#16161B] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wider text-zinc-400">Total Expenses</p>
            <span className="text-[11px] text-zinc-500 hover:text-[#D4AF37]">Ledger &rarr;</span>
          </div>
          <p className="mt-2 font-mono-tabular text-2xl sm:text-3xl font-semibold text-zinc-50">
            {formatCompactZmw(totalExpensesZmw, currency)}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            Returns/refunds: {formatCompactZmw(totalRefundsZmw, currency)}
          </p>
        </button>

        {/* 3. Net Profit */}
        <div className="bg-[#111114] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wider text-zinc-400">Net Profit</p>
            <span className="text-[11px] font-mono-tabular text-zinc-500">
              {totalRevenueZmw > 0
                ? `${((netProfitZmw / totalRevenueZmw) * 100).toFixed(1)}% margin`
                : '0.0% margin'}
            </span>
          </div>
          <p
            className={`mt-2 font-mono-tabular text-2xl sm:text-3xl font-semibold ${
              netProfitZmw < 0 ? 'text-red-400' : 'text-emerald-400'
            }`}
          >
            {formatCompactZmw(netProfitZmw, currency)}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">
            Revenue minus expenses &amp; returns
          </p>
        </div>

        {/* 4. Total Orders */}
        <button
          type="button"
          onClick={() => safeNavigate('reports')}
          className="bg-[#111114] p-5 sm:p-6 text-left hover:bg-[#16161B] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wider text-zinc-400">Total Orders</p>
            <span className="text-[11px] font-mono-tabular text-zinc-400">
              {summary.todayOrdersCount ?? 0} today
            </span>
          </div>
          <p className="mt-2 font-mono-tabular text-2xl sm:text-3xl font-semibold text-zinc-50">
            {totalOrdersCount.toLocaleString('en-ZM')}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            {summary.totalCustomersCount ?? 0} CRM customers · {summary.activeStaffCount} staff
          </p>
        </button>

        {/* 5. Available Stock */}
        <button
          type="button"
          onClick={() => safeNavigate('inventory')}
          className="bg-[#111114] p-5 sm:p-6 text-left hover:bg-[#16161B] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wider text-zinc-400">Available Stock</p>
            <span
              className={`text-[11px] font-mono-tabular ${
                (summary.lowStockCount ?? 0) > 0 ? 'text-amber-400' : 'text-zinc-500'
              }`}
            >
              {summary.lowStockCount ?? 0} low stock
            </span>
          </div>
          <p className="mt-2 font-mono-tabular text-2xl sm:text-3xl font-semibold text-zinc-50">
            {availableStockUnits.toLocaleString('en-ZM')} units
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            {summary.totalProductsCount ?? 0} active products · {summary.variantCount ?? 0} variants
          </p>
        </button>

        {/* 6. Outstanding Payments */}
        <button
          type="button"
          onClick={() =>
            safeNavigate(outstandingOnlineCount > 0 ? 'payments' : 'suppliers')
          }
          className="bg-[#111114] p-5 sm:p-6 text-left hover:bg-[#16161B] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-wider text-zinc-400">
              Outstanding Payments
            </p>
            <span className="text-[11px] text-zinc-500">
              {outstandingOnlineCount + outstandingSuppliersCount} open
            </span>
          </div>
          <p
            className={`mt-2 font-mono-tabular text-2xl sm:text-3xl font-semibold ${
              outstandingPaymentsZmw > 0 ? 'text-amber-400' : 'text-zinc-50'
            }`}
          >
            {formatCompactZmw(outstandingPaymentsZmw, currency)}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            Online pending: {formatCompactZmw(outstandingOnlineZmw, currency)} ({outstandingOnlineCount}) · Suppliers:{' '}
            {formatCompactZmw(outstandingSuppliersZmw, currency)} ({outstandingSuppliersCount})
          </p>
        </button>
      </section>

      {/* Row 2: Monthly Sales Graph + Business Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* 8. Monthly Sales Graph */}
        <section className="xl:col-span-7 border border-zinc-800 bg-[#111114] p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#D4AF37]" />
                <h2 className="font-display text-lg font-semibold text-zinc-100">
                  Monthly Sales Graph
                </h2>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                6-month revenue vs. operating expenses ({businessSettings.currencyCode}).
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-[#D4AF37]" />
                Revenue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 bg-zinc-600" />
                Expenses
              </span>
            </div>
          </div>

          {/* Selected Month Readout */}
          {activeMonthPoint && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border border-zinc-800/90 bg-[#09090B] p-3.5 text-xs">
              <div>
                <p className="text-zinc-500">Selected Month</p>
                <p className="mt-0.5 font-semibold text-zinc-100 font-mono-tabular">
                  {activeMonthPoint.label} {activeMonthPoint.year}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Monthly Sales</p>
                <p className="mt-0.5 font-semibold text-[#D4AF37] font-mono-tabular">
                  {formatCompactZmw(activeMonthPoint.revenueZmw, currency)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Monthly Expenses</p>
                <p className="mt-0.5 font-semibold text-zinc-200 font-mono-tabular">
                  {formatCompactZmw(activeMonthPoint.expensesZmw, currency)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Orders Completed</p>
                <p className="mt-0.5 font-semibold text-zinc-100 font-mono-tabular">
                  {activeMonthPoint.ordersCount}
                </p>
              </div>
            </div>
          )}

          {/* Responsive Bar Chart */}
          {monthlySales.length === 0 ? (
            <div className="h-52 flex items-center justify-center border border-zinc-800/80 bg-[#09090B] text-xs text-zinc-500">
              Monthly sales history will appear once orders or expenses are recorded.
            </div>
          ) : (
            <div className="pt-2">
              <div className="flex items-stretch gap-3">
                {/* Y-axis scale labels */}
                <div className="hidden sm:flex flex-col justify-between pb-7 text-[11px] font-mono-tabular text-zinc-500 text-right w-14 shrink-0">
                  <span>{formatAxisZmw(maxMonthlyValue, currency)}</span>
                  <span>{formatAxisZmw(maxMonthlyValue / 2, currency)}</span>
                  <span>{currency}0</span>
                </div>

                {/* Columns */}
                <div className="flex-1 grid grid-cols-6 gap-2 sm:gap-4 items-end">
                  {monthlySales.map((point) => {
                    const isSelected = activeMonthPoint?.monthKey === point.monthKey;
                    const revHeightPct =
                      point.revenueZmw > 0
                        ? Math.max(6, Math.round((point.revenueZmw / maxMonthlyValue) * 100))
                        : 2;
                    const expHeightPct =
                      point.expensesZmw > 0
                        ? Math.max(6, Math.round((point.expensesZmw / maxMonthlyValue) * 100))
                        : 2;

                    return (
                      <button
                        key={point.monthKey}
                        type="button"
                        onClick={() => setSelectedMonthKey(point.monthKey)}
                        onMouseEnter={() => setSelectedMonthKey(point.monthKey)}
                        className={`group flex flex-col items-center gap-2 p-1.5 border transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#D4AF37]/50 bg-[#16161B]'
                            : 'border-transparent hover:border-zinc-800'
                        }`}
                        aria-label={`${point.label} ${point.year}: Sales ${formatCompactZmw(
                          point.revenueZmw,
                          currency
                        )}, Expenses ${formatCompactZmw(point.expensesZmw, currency)}`}
                      >
                        <div className="w-full h-44 flex items-end justify-center gap-1.5 border-b border-zinc-800 pb-0.5 px-1">
                          <div
                            className="w-full max-w-[18px] bg-[#D4AF37] group-hover:bg-[#E5C158] transition-all"
                            style={{ height: `${revHeightPct}%` }}
                            title={`Revenue: ${formatCompactZmw(point.revenueZmw, currency)}`}
                          />
                          <div
                            className="w-full max-w-[14px] bg-zinc-600 group-hover:bg-zinc-500 transition-all"
                            style={{ height: `${expHeightPct}%` }}
                            title={`Expenses: ${formatCompactZmw(point.expensesZmw, currency)}`}
                          />
                        </div>
                        <div className="text-center">
                          <span
                            className={`block text-xs font-medium ${
                              isSelected ? 'text-[#F3E5AB]' : 'text-zinc-300'
                            }`}
                          >
                            {point.label}
                          </span>
                          <span className="block text-[10px] font-mono-tabular text-zinc-500">
                            {point.ordersCount} ord
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 10. Business Alerts */}
        <section className="xl:col-span-5 border border-zinc-800 bg-[#111114] p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[#D4AF37]" />
                <h2 className="font-display text-lg font-semibold text-zinc-100">
                  Business Alerts
                </h2>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Low stock, pending payments, supplier balances &amp; system notices.
              </p>
            </div>
            <button
              type="button"
              onClick={() => safeNavigate('notifications')}
              className="text-xs text-[#D4AF37] hover:text-[#F3E5AB] whitespace-nowrap cursor-pointer"
            >
              All Alerts &rarr;
            </button>
          </div>

          {businessAlerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center border border-zinc-800/80 bg-[#09090B] p-6 text-center">
              <p className="text-sm font-medium text-zinc-200">All operations clear</p>
              <p className="mt-1 text-xs text-zinc-500">
                No low stock items, overdue supplier invoices, or pending payment alerts.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80 border border-zinc-800 bg-[#09090B]">
              {businessAlerts.map((alert) => {
                const severityLabel =
                  alert.severity === 'critical'
                    ? 'Critical'
                    : alert.severity === 'warning'
                      ? 'Attention'
                      : 'Notice';
                const severityColor =
                  alert.severity === 'critical'
                    ? 'text-red-400'
                    : alert.severity === 'warning'
                      ? 'text-amber-400'
                      : 'text-[#D4AF37]';

                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => safeNavigate(alert.targetDepartment)}
                    className="w-full px-4 py-3 text-left hover:bg-[#16161B] transition-colors flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className={`font-semibold uppercase tracking-wider ${severityColor}`}>
                          {severityLabel}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                        <span className="text-zinc-500 capitalize">{alert.category}</span>
                      </div>
                      <p className="mt-0.5 text-xs sm:text-sm font-medium text-zinc-100 truncate">
                        {alert.title}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-400 line-clamp-2">{alert.detail}</p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 mt-1" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Best-Selling Products + Recent Transactions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* 7. Best-Selling Products */}
        <section className="xl:col-span-5 border border-zinc-800 bg-[#111114] p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-100">
                Best-Selling Products
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Top performers ranked by total ZMW revenue &amp; units sold.
              </p>
            </div>
            <button
              type="button"
              onClick={() => safeNavigate('inventory')}
              className="text-xs text-[#D4AF37] hover:text-[#F3E5AB] whitespace-nowrap cursor-pointer"
            >
              Inventory &rarr;
            </button>
          </div>

          {bestSellingProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center border border-zinc-800/80 bg-[#09090B] p-6 text-center">
              <p className="text-sm font-medium text-zinc-200">No sales recorded yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Best-selling products will rank automatically as POS and online orders complete.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80 border border-zinc-800 bg-[#09090B]">
              {bestSellingProducts.map((item, idx) => {
                const widthPct = Math.max(
                  8,
                  Math.round((item.revenueZmw / maxBestSellerRevenue) * 100)
                );
                return (
                  <div key={`${item.productId}-${item.productName}`} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular text-xs font-semibold text-[#D4AF37]">
                            #{idx + 1}
                          </span>
                          <p className="text-sm font-medium text-zinc-100 truncate">
                            {item.productName}
                          </p>
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-500">
                          {formatCategoryLabel(item.category)} ·{' '}
                          <span className="font-mono-tabular text-zinc-300">
                            {item.unitsSold} sold
                          </span>
                        </p>
                      </div>
                      <p className="font-mono-tabular text-sm font-semibold text-[#F3E5AB] shrink-0">
                        {formatCompactZmw(item.revenueZmw, currency)}
                      </p>
                    </div>
                    <div className="h-1.5 w-full bg-zinc-900 overflow-hidden">
                      <div
                        className="h-full bg-[#D4AF37]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 9. Recent Transactions */}
        <section className="xl:col-span-7 border border-zinc-800 bg-[#111114] p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-100">
                Recent Transactions
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Latest POS receipts, online store orders, and recorded expenses.
              </p>
            </div>
            <button
              type="button"
              onClick={() => safeNavigate('pos')}
              className="text-xs text-[#D4AF37] hover:text-[#F3E5AB] whitespace-nowrap cursor-pointer"
            >
              POS History &rarr;
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center border border-zinc-800/80 bg-[#09090B] p-6 text-center">
              <p className="text-sm font-medium text-zinc-200">No recent transactions</p>
              <p className="mt-1 text-xs text-zinc-500">
                Sales receipts, online checkouts, and expense entries will appear here in real time.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-zinc-800 bg-[#09090B]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                    <th className="py-2.5 px-3 font-medium">Reference</th>
                    <th className="py-2.5 px-3 font-medium">Party / Description</th>
                    <th className="py-2.5 px-3 font-medium">Channel</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {recentTransactions.map((tx) => {
                    const isExpense = tx.kind === 'expense' || tx.amountZmw < 0;
                    const isPending = tx.status === 'pending' || tx.status === 'processing';
                    return (
                      <tr
                        key={tx.id}
                        onClick={() => safeNavigate(tx.targetDepartment)}
                        className="hover:bg-[#16161B] transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-3 font-mono-tabular text-zinc-200 whitespace-nowrap">
                          <div>{tx.reference}</div>
                          <div className="text-[10px] text-zinc-500">
                            {formatShortTimestamp(tx.createdAt)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-zinc-100 max-w-[200px] truncate">
                          <div>{tx.title}</div>
                          <div className="text-[10px] text-zinc-500">
                            {formatPaymentMethod(tx.paymentMethod)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-zinc-300 whitespace-nowrap">
                          {tx.channel}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium capitalize ${
                              isExpense
                                ? 'text-zinc-400'
                                : isPending
                                  ? 'text-amber-400'
                                  : tx.status === 'failed'
                                    ? 'text-red-400'
                                    : 'text-emerald-400'
                            }`}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono-tabular font-semibold whitespace-nowrap ${
                            isExpense
                              ? 'text-red-300'
                              : isPending
                                ? 'text-amber-300'
                                : 'text-[#F3E5AB]'
                          }`}
                        >
                          {tx.amountZmw >= 0
                            ? `+${formatCompactZmw(tx.amountZmw, currency)}`
                            : formatCompactZmw(tx.amountZmw, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Business Management Modules Grid */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-100">
              Business Management Modules
            </h2>
            <p className="text-xs text-zinc-400">
              INNOWEAR FASHION COLLECTION IEM · Direct access across all {visibleModules.length}{' '}
              enterprise modules.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {visibleModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate(mod.id)}
                className="group border border-zinc-800 bg-[#111114] p-4 text-left hover:border-[#D4AF37]/60 hover:bg-[#16161B] transition-colors cursor-pointer flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 shrink-0 border border-[#D4AF37]/30 bg-[#09090B] flex items-center justify-center text-[#D4AF37]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-zinc-100 group-hover:text-[#F3E5AB] truncate">
                      {mod.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-400 leading-snug">
                      {mod.summary}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-600 group-hover:text-[#D4AF37] mt-1 transition-colors hidden sm:block" />
              </button>
            );
          })}
        </div>

        {visibleSecondaryLinks.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-zinc-400">
            <span className="text-zinc-500">Additional tools:</span>
            {visibleSecondaryLinks.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-[#F3E5AB] underline-offset-4 hover:underline transition-colors cursor-pointer"
                >
                  <Icon className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>{item.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Split: Interactive Planning Tracker & Security Audit */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        {/* Interactive Planning Tracker */}
        <section className={isOwner || isAuditor ? 'xl:col-span-7' : 'xl:col-span-12'}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-100">
                Implementation Planning Tracker
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {isOwner
                  ? 'Check a box as each InnoWear module is completed and verified.'
                  : 'Live rollout checklist maintained by the CEO / Owner.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center border border-zinc-800 bg-[#111114] p-0.5 text-xs">
                {(['all', 'remaining', 'completed'] as TrackerFilter[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`px-2.5 py-1 capitalize transition-colors cursor-pointer whitespace-nowrap ${
                      filter === tab
                        ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {isOwner && isOnline && (
                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="min-h-[30px] inline-flex items-center gap-1 border border-zinc-700 bg-[#111114] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              )}
            </div>
          </div>

          {/* Progress Bar */}
          <div className="mb-3 h-1.5 w-full bg-zinc-900 border border-zinc-800 overflow-hidden">
            <div
              className="h-full bg-[#D4AF37] transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {trackerError && (
            <div
              role="alert"
              className="mb-3 border border-red-500/40 bg-red-950/30 px-4 py-2.5 text-xs text-red-200"
            >
              {trackerError}
            </div>
          )}

          {showAddForm && isOwner && (
            <form
              onSubmit={handleAddMilestone}
              className="mb-4 border border-[#D4AF37]/40 bg-[#111114] p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Milestone Title
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Lusaka flagship POS"
                  className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Scope Description
                </label>
                <input
                  type="text"
                  required
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder="e.g. Thermal receipt printer setup"
                  className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Department
                </label>
                <select
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value as DepartmentId)}
                  className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-2 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="pos">POS &amp; Sales Management</option>
                  <option value="inventory">Inventory &amp; Stock Control</option>
                  <option value="crm">Customer Management (CRM)</option>
                  <option value="suppliers">Supplier Management</option>
                  <option value="accounting">Finance &amp; Accounting</option>
                  <option value="store">Online Fashion Store</option>
                  <option value="payments">Payments &amp; Transactions</option>
                  <option value="orders">Orders &amp; Delivery</option>
                  <option value="employees">Employee Management</option>
                  <option value="reports">Reports &amp; Analytics</option>
                  <option value="notifications">Customer Notifications</option>
                  <option value="settings">System Administration</option>
                  <option value="loyalty">Loyalty Rewards</option>
                  <option value="returns">Returns &amp; Exchanges</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={adding}
                  className="min-h-[38px] w-full bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
                >
                  {adding ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          )}

          <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
            {filteredItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No planning milestones match this filter.
              </div>
            ) : (
              filteredItems.map((item) => {
                const rawDept = item.department === 'access' ? 'employees' : item.department;
                const targetDept = (rawDept || 'overview') as DepartmentId;
                const isBusy = togglingId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`px-4 py-3.5 sm:px-5 flex items-center justify-between gap-4 transition-colors ${
                      item.isCompleted ? 'bg-[#0E0E11]' : 'hover:bg-[#16161B]/80'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={item.isCompleted}
                        aria-label={`Mark ${item.title} as ${item.isCompleted ? 'incomplete' : 'complete'}`}
                        disabled={!isOwner || !isOnline || isBusy}
                        onClick={() => handleToggle(item)}
                        className={`mt-0.5 h-5 w-5 shrink-0 flex items-center justify-center border transition-colors ${
                          item.isCompleted
                            ? 'border-[#D4AF37] bg-[#D4AF37] text-[#09090B]'
                            : 'border-zinc-600 bg-[#09090B] hover:border-[#D4AF37]'
                        } ${!isOwner || !isOnline ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        {item.isCompleted && <Check className="h-3.5 w-3.5 stroke-[2.75]" />}
                      </button>

                      <div
                        onClick={() => isOwner && isOnline && handleToggle(item)}
                        className={`min-w-0 flex-1 ${isOwner && isOnline ? 'cursor-pointer' : ''}`}
                      >
                        <p
                          className={`text-sm font-medium transition-colors ${
                            item.isCompleted
                              ? 'text-zinc-400 line-through decoration-zinc-600'
                              : 'text-zinc-100'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5">{item.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <span
                        className={`text-xs font-mono-tabular whitespace-nowrap ${
                          item.isCompleted ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {item.isCompleted ? 'Done' : 'Pending'}
                      </span>

                      {isOwner && isOnline && (
                        confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => handleDeleteFeature(item)}
                              className="border border-red-500/60 bg-red-950/50 px-2.5 py-1 text-xs font-medium text-red-200 hover:bg-red-900/60 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                            >
                              {deletingId === item.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="border border-zinc-700 px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete feature ${item.title}`}
                            title="Delete feature"
                            className="inline-flex items-center gap-1 border border-zinc-800 bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-400 hover:border-red-500/60 hover:text-red-300 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Delete</span>
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => safeNavigate(targetDept)}
                        aria-label={`Open ${item.title} department`}
                        className="p-2 text-zinc-500 hover:text-[#D4AF37] transition-colors cursor-pointer"
                      >
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Owner / Auditor Audit Trail */}
        {(isOwner || isAuditor) && (
          <div className="xl:col-span-5">
            <AuditTrail
              logs={auditLogs}
              maxItems={8}
              onViewFullLog={() => safeNavigate('audit-log')}
            />
          </div>
        )}
      </div>

      {/* Downward Brand & Storefront Action Footer */}
      <footer className="border-t border-zinc-800/80 pt-6 pb-2 flex flex-col items-center gap-3 text-center">
        {onOpenStorefront && (
          <button
            type="button"
            onClick={onOpenStorefront}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 border border-[#D4AF37]/60 bg-[#D4AF37]/12 px-5 py-2.5 text-xs font-semibold tracking-wider text-[#F3E5AB] hover:bg-[#D4AF37] hover:text-[#09090B] transition-colors cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4 shrink-0" />
            <span>InnoWear Fashion Collection</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </button>
        )}
        <p className="text-xs tracking-wider text-zinc-500">
          InnoWear Fashion Collection · Zambia · {businessSettings.currencyCode}
        </p>
      </footer>
    </div>
  );
};
