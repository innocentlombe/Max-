import React, { useState } from 'react';
import { ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import type { DashboardPayload, DepartmentId, PlanningItem } from '../types.ts';
import {
  addPlanningTrackerItem,
  deletePlanningTrackerItem,
  formatZmw,
  togglePlanningTrackerItem,
} from '../lib/api.ts';

interface OverviewViewProps {
  data: DashboardPayload;
  isOnline: boolean;
  onNavigate: (dept: DepartmentId) => void;
  onPlanningUpdated: (items: PlanningItem[]) => void;
}

type TrackerFilter = 'all' | 'remaining' | 'completed';

export const OverviewView: React.FC<OverviewViewProps> = ({
  data,
  isOnline,
  onNavigate,
  onPlanningUpdated,
}) => {
  const { profile, businessSettings, planningItems = [], summary, auditLogs } = data;
  const isOwner = profile.role === 'owner';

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

    // Optimistic update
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
            <span className="text-[#D4AF37] font-medium">Executive Control Centre</span>
            <span aria-hidden="true">·</span>
            <span>{businessSettings.headquarters}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {businessSettings.currencyCode} ({businessSettings.currencySymbol})
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50 [text-wrap:balance]">
            Welcome, {profile.displayName}
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {businessSettings.legalName} — {businessSettings.tagline}. Authentication, owner
            permissions, and central business settings are live. Track rollout milestones below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="min-h-[42px] border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap cursor-pointer"
          >
            Products & Stock
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="min-h-[42px] bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors whitespace-nowrap cursor-pointer"
          >
            Open POS Terminal
          </button>
        </div>
      </section>

      {/* 4-Column Foundation & Live Operations Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-5 sm:p-6">
          <p className="text-xs text-zinc-400">Recorded POS Sales</p>
          <p className="mt-2 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {formatZmw(summary.totalSalesRevenueZmw ?? 0, businessSettings.currencySymbol)}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            {summary.totalSalesCount ?? 0} Completed Receipts · {businessSettings.currencyCode} ({businessSettings.currencySymbol})
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs text-zinc-400">Inventory Stock</p>
          <p className="mt-2 font-mono-tabular text-xl font-semibold text-zinc-50">
            {summary.totalStockUnits ?? 0} Units
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            {summary.variantCount ?? 0} Size/Colour Variants · {summary.lowStockCount ?? 0} Low
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs text-zinc-400">Authorized Accounts</p>
          <p className="mt-2 font-mono-tabular text-xl font-semibold text-zinc-50">
            {summary.activeStaffCount} Active
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            {summary.pendingRequestsCount} Pending Approval
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs text-zinc-400">Planning Tracker</p>
          <p className="mt-2 font-mono-tabular text-xl font-semibold text-zinc-50">
            {completedCount} / {totalCount} Checked
          </p>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono-tabular">
            {progressPercent}% Rollout Complete
          </p>
        </div>
      </section>

      {/* Main Split: Interactive Planning Tracker & Security Audit */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        {/* Interactive Planning Tracker */}
        <section className={isOwner ? 'xl:col-span-7' : 'xl:col-span-12'}>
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
                  <option value="pos">POS</option>
                  <option value="inventory">Inventory</option>
                  <option value="crm">CRM</option>
                  <option value="accounting">Accounting</option>
                  <option value="payments">Payments</option>
                  <option value="store">Online store</option>
                  <option value="suppliers">Suppliers</option>
                  <option value="employees">Employees</option>
                  <option value="reports">Reports</option>
                  <option value="notifications">Notifications</option>
                  <option value="settings">Settings</option>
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
                        onClick={() => onNavigate(targetDept)}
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

        {/* Owner Security & Audit Activity */}
        {isOwner && (
          <section className="xl:col-span-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-100">
                  Recent Security & Config Log
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Recorded directly in PostgreSQL audit history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-medium text-[#D4AF37] hover:underline whitespace-nowrap cursor-pointer"
              >
                All Alerts
              </button>
            </div>

            <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
              {auditLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No audit events recorded yet.
                </div>
              ) : (
                auditLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-zinc-200">{log.action}</span>
                      <span className="font-mono-tabular text-zinc-500 shrink-0">
                        {new Date(log.createdAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 truncate">{log.details}</p>
                    <p className="text-xs text-zinc-500 truncate">{log.actorEmail}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
