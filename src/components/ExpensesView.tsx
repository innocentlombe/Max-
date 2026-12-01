import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  BusinessSettings,
  ExpensePaymentMethod,
  ExpensesPayload,
} from '../types.ts';
import {
  createExpenseRecord,
  deleteExpenseRecord,
  fetchExpensesData,
  formatZmw,
} from '../lib/api.ts';

interface ExpensesViewProps {
  settings: BusinessSettings;
  canManage: boolean;
  isOwner: boolean;
  isOnline: boolean;
}

const EXPENSE_CATEGORIES = [
  'Inventory Restock',
  'Rent & Utilities',
  'Staff Salaries & Allowances',
  'Transport & Delivery',
  'Marketing & Promotions',
  'Packaging & Store Supplies',
  'Equipment & Repairs',
  'Taxes & Licenses',
  'Other Operating Cost',
];

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  settings,
  canManage,
  isOwner,
  isOnline,
}) => {
  const [data, setData] = useState<ExpensesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    category: EXPENSE_CATEGORIES[1],
    vendor: '',
    description: '',
    receiptRef: '',
    paymentMethod: 'cash' as ExpensePaymentMethod,
    amountZmw: '',
    expenseDate: new Date().toISOString().slice(0, 10),
  });

  const loadExpenses = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchExpensesData();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load business expenses.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !isOnline || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const res = await createExpenseRecord({
        category: form.category,
        vendor: form.vendor,
        description: form.description,
        receiptRef: form.receiptRef,
        paymentMethod: form.paymentMethod,
        amountZmw: Number(form.amountZmw),
        expenseDate: form.expenseDate,
      });
      setNotice(
        `Recorded expense: ${res.expense.category} (${formatZmw(
          res.expense.amountZmw,
          settings.currencySymbol
        )}).`
      );
      setForm((prev) => ({
        ...prev,
        vendor: '',
        description: '',
        receiptRef: '',
        amountZmw: '',
      }));
      await loadExpenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record business expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!isOwner || !isOnline || deletingId) return;
    setDeletingId(id);
    setError(null);
    setNotice(null);
    try {
      await deleteExpenseRecord(id);
      setNotice('Expense record removed.');
      await loadExpenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete expense.');
    } finally {
      setDeletingId(null);
    }
  };

  const summary = data?.summary;
  const fin = data?.financialOverview;
  const rows = data?.expenses || [];

  return (
    <div className="space-y-6">
      <div className="border border-zinc-800 bg-[#111114] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#D4AF37]" />
            <h1 className="font-display text-xl font-semibold text-zinc-50">
              Finance &amp; Accounting — Revenue, Expenses &amp; Ledger
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Track gross sales income, operating expenses, supplier payables, and net profit in{' '}
            {settings.currencyCode} ({settings.currencySymbol}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadExpenses()}
          disabled={!isOnline || loading}
          className="min-h-[40px] self-start sm:self-auto inline-flex items-center gap-2 border border-zinc-700 bg-[#09090B] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {/* Income & Profit Overview */}
      {fin && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">
              Gross Revenue (POS + Online)
            </p>
            <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
              {formatZmw(fin.totalRevenueZmw, settings.currencySymbol)}
            </p>
            <p className="mt-1 text-[11px] font-mono-tabular text-zinc-500">
              POS {formatZmw(fin.posRevenueZmw, settings.currencySymbol)} · Online{' '}
              {formatZmw(fin.onlinePaidRevenueZmw, settings.currencySymbol)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">
              Total Expenses &amp; Refunds
            </p>
            <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
              {formatZmw(
                (summary?.totalAllZmw ?? 0) + fin.totalRefundsZmw,
                settings.currencySymbol
              )}
            </p>
            <p className="mt-1 text-[11px] font-mono-tabular text-zinc-500">
              Refunds: {formatZmw(fin.totalRefundsZmw, settings.currencySymbol)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">Net Profit</p>
            <p
              className={`mt-1.5 font-mono-tabular text-xl font-semibold ${
                fin.netProfitZmw < 0 ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {formatZmw(fin.netProfitZmw, settings.currencySymbol)}
            </p>
            <p className="mt-1 text-[11px] font-mono-tabular text-zinc-500">
              Operating margin: {fin.profitMarginPct}%
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">Supplier Payables</p>
            <p
              className={`mt-1.5 font-mono-tabular text-xl font-semibold ${
                fin.supplierPayablesZmw > 0 ? 'text-amber-300' : 'text-zinc-50'
              }`}
            >
              {formatZmw(fin.supplierPayablesZmw, settings.currencySymbol)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">Open supplier balances</p>
          </div>
        </div>
      )}

      {/* Expense Period Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Today Expenses</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {formatZmw(summary?.todayZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Last 7 Days</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {formatZmw(summary?.weekZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">This Month</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {formatZmw(summary?.monthZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">All Operating Costs</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#F3E5AB]">
            {formatZmw(summary?.totalAllZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
      </div>

      {/* Record New Expense Form */}
      {canManage && (
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Record Business Expense
          </h2>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Category *</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">
                Amount ({settings.currencyCode}) *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={form.amountZmw}
                onChange={(e) => setForm({ ...form, amountZmw: e.target.value })}
                placeholder="0.00"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Payment Method *</label>
              <select
                value={form.paymentMethod}
                onChange={(e) =>
                  setForm({ ...form, paymentMethod: e.target.value as ExpensePaymentMethod })
                }
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="cash">Cash</option>
                <option value="airtel_money">Airtel Money</option>
                <option value="mtn_momo">MTN MoMo</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Expense Date *</label>
              <input
                type="date"
                required
                value={form.expenseDate}
                onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Payee / Vendor</label>
              <input
                type="text"
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value })}
                placeholder="e.g. ZESCO / Landlord / Courier"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs text-zinc-300 mb-1">Description *</label>
              <input
                type="text"
                required
                minLength={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="e.g. November boutique electricity & showroom lighting"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Receipt / Voucher Ref</label>
              <input
                type="text"
                value={form.receiptRef}
                onChange={(e) => setForm({ ...form, receiptRef: e.target.value })}
                placeholder="Optional ref #"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <button
                type="submit"
                disabled={saving || !isOnline}
                className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{saving ? 'Recording...' : 'Record Expense'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Expense Ledger Table */}
      <section className="border border-zinc-800 bg-[#111114]">
        <div className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Expense Ledger ({rows.length})
          </h2>
          {summary && summary.byCategory.length > 0 && (
            <span className="text-xs text-zinc-400">
              Top category: <strong className="text-[#F3E5AB]">{summary.byCategory[0].category}</strong>
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-6 py-3 font-medium">Date</th>
                <th className="px-6 py-3 font-medium">Category &amp; Vendor</th>
                <th className="px-6 py-3 font-medium">Description</th>
                <th className="px-6 py-3 font-medium">Method</th>
                <th className="px-6 py-3 font-medium text-right">Amount</th>
                {isOwner && <th className="px-6 py-3 font-medium text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={isOwner ? 6 : 5} className="px-6 py-8 text-center text-zinc-500">
                    Loading expenses...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={isOwner ? 6 : 5} className="px-6 py-8 text-center text-zinc-500">
                    No expenses recorded yet.
                  </td>
                </tr>
              ) : (
                rows.map((item) => (
                  <tr key={item.id} className="hover:bg-[#16161B]/60">
                    <td className="px-6 py-3.5 align-top font-mono-tabular text-zinc-400 whitespace-nowrap">
                      {item.expenseDate}
                    </td>
                    <td className="px-6 py-3.5 align-top">
                      <p className="font-medium text-zinc-100">{item.category}</p>
                      <p className="text-[11px] text-zinc-400">
                        {item.vendor || item.receiptRef || item.recordedByEmail}
                      </p>
                    </td>
                    <td className="px-6 py-3.5 align-top text-zinc-300 max-w-xs">
                      {item.description}
                    </td>
                    <td className="px-6 py-3.5 align-top uppercase text-[11px] text-zinc-400 whitespace-nowrap">
                      {item.paymentMethod.replace('_', ' ')}
                    </td>
                    <td className="px-6 py-3.5 align-top text-right font-mono-tabular font-semibold text-[#F3E5AB] whitespace-nowrap">
                      {formatZmw(item.amountZmw, settings.currencySymbol)}
                    </td>
                    {isOwner && (
                      <td className="px-6 py-3.5 align-top text-right">
                        <button
                          type="button"
                          disabled={deletingId === item.id || !isOnline}
                          onClick={() => void handleDelete(item.id)}
                          aria-label={`Delete expense ${item.description}`}
                          className="border border-zinc-800 bg-[#09090B] p-1.5 text-zinc-400 hover:border-red-500/60 hover:text-red-300 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
