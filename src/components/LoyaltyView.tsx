import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Gift,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { BusinessSettings, LoyaltySummaryPayload } from '../types.ts';
import {
  fetchLoyaltySummary,
  formatZmw,
  submitLoyaltyPointsTx,
} from '../lib/api.ts';

interface LoyaltyViewProps {
  settings: BusinessSettings;
  canManage: boolean;
  isOnline: boolean;
  onOpenCustomers?: () => void;
}

export const LoyaltyView: React.FC<LoyaltyViewProps> = ({
  settings,
  canManage,
  isOnline,
  onOpenCustomers,
}) => {
  const [data, setData] = useState<LoyaltySummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    customerId: '',
    txType: 'earn' as 'earn' | 'redeem' | 'adjust',
    points: '50',
    amountZmw: '',
    reference: '',
    notes: '',
  });

  const loadLoyalty = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLoyaltySummary();
      setData(res);
      setForm((prev) => ({
        ...prev,
        customerId:
          prev.customerId || (res.customers[0] ? String(res.customers[0].id) : ''),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load loyalty data.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadLoyalty();
  }, [loadLoyalty]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !isOnline || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const res = await submitLoyaltyPointsTx({
        customerId: Number(form.customerId),
        txType: form.txType,
        points: Number(form.points),
        amountZmw: Number(form.amountZmw || 0),
        reference: form.reference,
        notes: form.notes,
      });
      setNotice(
        `${form.txType === 'redeem' ? 'Redeemed' : 'Issued'} ${Math.abs(
          res.transaction.pointsDelta
        )} pts for ${res.customer.fullName}. New balance: ${res.customer.loyaltyPoints} pts (${res.customer.tier}).`
      );
      setForm((prev) => ({
        ...prev,
        amountZmw: '',
        reference: '',
        notes: '',
      }));
      await loadLoyalty();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update customer points.');
    } finally {
      setSaving(false);
    }
  };

  const customers = data?.customers || [];
  const transactions = data?.transactions || [];
  const summary = data?.summary;

  return (
    <div className="space-y-6">
      <div className="border border-zinc-800 bg-[#111114] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#D4AF37]" />
            <h1 className="font-display text-xl font-semibold text-zinc-50">
              Loyalty — Customer Points &amp; Rewards
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Award points on purchases, redeem ZMW fashion rewards, and track Bronze, Silver, Gold,
            and Black &amp; Gold VIP tiers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenCustomers && (
            <button
              type="button"
              onClick={onOpenCustomers}
              className="min-h-[40px] border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 cursor-pointer"
            >
              Register Customer
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadLoyalty()}
            disabled={!isOnline || loading}
            className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-700 bg-[#09090B] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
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

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Enrolled Members</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {summary?.enrolledCount ?? 0}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Active Points</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#F3E5AB]">
            {(summary?.activePointsTotal ?? 0).toLocaleString()} pts
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Lifetime Issued</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-100">
            {(summary?.lifetimePointsTotal ?? 0).toLocaleString()} pts
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Gold / VIP Tier</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {summary?.vipCount ?? 0} Members
          </p>
        </div>
      </div>

      {/* Points Award / Redeem Form */}
      {canManage && (
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-zinc-100 flex items-center gap-2">
              <Gift className="h-4 w-4 text-[#D4AF37]" />
              <span>Issue or Redeem Customer Points</span>
            </h2>
            <p className="text-[11px] text-zinc-400">
              Suggested rule: 1 pt per K 10 spent · 100 pts = K 50 reward voucher
            </p>
          </div>

          {customers.length === 0 ? (
            <div className="border border-zinc-800 bg-[#09090B] p-4 text-xs text-zinc-400 flex items-center justify-between gap-4">
              <span>Register a customer first before awarding or redeeming loyalty points.</span>
              {onOpenCustomers && (
                <button
                  type="button"
                  onClick={onOpenCustomers}
                  className="bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#09090B] cursor-pointer whitespace-nowrap"
                >
                  Open Customers
                </button>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              <div>
                <label className="block text-xs text-zinc-300 mb-1">Customer *</label>
                <select
                  required
                  value={form.customerId}
                  onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.loyaltyPoints} pts · {c.tier})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1">Action *</label>
                <select
                  value={form.txType}
                  onChange={(e) =>
                    setForm({ ...form, txType: e.target.value as 'earn' | 'redeem' | 'adjust' })
                  }
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="earn">Award Points (Purchase / Bonus)</option>
                  <option value="redeem">Redeem Points for Reward</option>
                  <option value="adjust">Manual Points Adjustment (+)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1">Points *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={100000}
                  value={form.points}
                  onChange={(e) => setForm({ ...form, points: e.target.value })}
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1">
                  Qualifying Value ({settings.currencyCode})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.amountZmw}
                  onChange={(e) => setForm({ ...form, amountZmw: e.target.value })}
                  placeholder="Optional ZMW value"
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1">Receipt / Reward Ref</label>
                <input
                  type="text"
                  value={form.reference}
                  onChange={(e) => setForm({ ...form, reference: e.target.value })}
                  placeholder="e.g. IW-20261127-102 or VOUCHER-50"
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1">Notes</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="e.g. VIP dress discount voucher"
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <button
                  type="submit"
                  disabled={saving || !isOnline}
                  className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>
                    {saving
                      ? 'Updating...'
                      : form.txType === 'redeem'
                        ? 'Redeem Reward Points'
                        : 'Award Loyalty Points'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Split: Leaderboard + Activity Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-6 border border-zinc-800 bg-[#111114]">
          <div className="border-b border-zinc-800 px-5 py-4">
            <h2 className="font-display text-sm font-semibold text-zinc-100">
              Member Tiers &amp; Points Balances
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Member</th>
                  <th className="px-5 py-3 font-medium">Tier</th>
                  <th className="px-5 py-3 font-medium text-right">Active</th>
                  <th className="px-5 py-3 font-medium text-right">Lifetime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {customers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-zinc-500">
                      No loyalty members enrolled yet.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.id} className="hover:bg-[#16161B]/60">
                      <td className="px-5 py-3">
                        <p className="font-medium text-zinc-100">{c.fullName}</p>
                        <p className="text-[11px] text-zinc-500">{c.phone || c.email || '—'}</p>
                      </td>
                      <td className="px-5 py-3 font-medium text-[#D4AF37]">{c.tier}</td>
                      <td className="px-5 py-3 text-right font-mono-tabular font-semibold text-[#F3E5AB]">
                        {c.loyaltyPoints.toLocaleString()}
                      </td>
                      <td className="px-5 py-3 text-right font-mono-tabular text-zinc-400">
                        {c.lifetimePoints.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-6 border border-zinc-800 bg-[#111114]">
          <div className="border-b border-zinc-800 px-5 py-4">
            <h2 className="font-display text-sm font-semibold text-zinc-100">
              Recent Points &amp; Reward Activity
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Customer</th>
                  <th className="px-5 py-3 font-medium">Details</th>
                  <th className="px-5 py-3 font-medium text-right">Points</th>
                  <th className="px-5 py-3 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-zinc-500">
                      No loyalty point transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#16161B]/60">
                      <td className="px-5 py-3 align-top">
                        <p className="font-medium text-zinc-100">{tx.customerName}</p>
                        <p className="text-[11px] uppercase text-zinc-500">{tx.txType}</p>
                      </td>
                      <td className="px-5 py-3 align-top text-zinc-300">
                        <p>{tx.notes || tx.reference || 'Loyalty points entry'}</p>
                        {tx.amountZmw > 0 && (
                          <p className="font-mono-tabular text-[11px] text-zinc-500">
                            Value: {formatZmw(tx.amountZmw, settings.currencySymbol)}
                          </p>
                        )}
                      </td>
                      <td
                        className={`px-5 py-3 align-top text-right font-mono-tabular font-semibold ${
                          tx.pointsDelta >= 0 ? 'text-emerald-400' : 'text-[#D4AF37]'
                        }`}
                      >
                        {tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta}
                      </td>
                      <td className="px-5 py-3 align-top text-right font-mono-tabular text-zinc-500 whitespace-nowrap">
                        {new Date(tx.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
