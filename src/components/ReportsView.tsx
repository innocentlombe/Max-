import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  RefreshCw,
} from 'lucide-react';
import type {
  BusinessSettings,
  ReportPeriod,
  ReportSummaryPayload,
} from '../types.ts';
import { fetchBusinessReport, formatZmw } from '../lib/api.ts';

interface ReportsViewProps {
  settings: BusinessSettings;
  isOnline: boolean;
}

const PERIOD_TABS: Array<{ id: ReportPeriod; label: string }> = [
  { id: 'daily', label: 'Daily Report' },
  { id: 'weekly', label: 'Weekly Report' },
  { id: 'monthly', label: 'Monthly Report' },
];

export const ReportsView: React.FC<ReportsViewProps> = ({ settings, isOnline }) => {
  const [period, setPeriod] = useState<ReportPeriod>('daily');
  const [report, setReport] = useState<ReportSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(
    async (targetPeriod: ReportPeriod) => {
      if (!isOnline) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetchBusinessReport(targetPeriod);
        setReport(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load business report.');
      } finally {
        setLoading(false);
      }
    },
    [isOnline]
  );

  useEffect(() => {
    void loadReport(period);
  }, [loadReport, period]);

  const handleDownloadCsv = () => {
    if (!report) return;
    const lines = [
      ['InnoWear Fashion Collection Report', report.period.toUpperCase(), report.rangeLabel],
      [],
      ['Metric', `Amount (${settings.currencyCode})`],
      ['POS Sales Revenue', report.metrics.posRevenueZmw.toFixed(2)],
      ['Online Paid Revenue', report.metrics.onlinePaidRevenueZmw.toFixed(2)],
      ['Gross Revenue', report.metrics.grossRevenueZmw.toFixed(2)],
      ['VAT Collected', report.metrics.vatCollectedZmw.toFixed(2)],
      ['Operating Expenses', report.metrics.expensesTotalZmw.toFixed(2)],
      ['Customer Refunds', report.metrics.refundsTotalZmw.toFixed(2)],
      ['Supplier Purchases', report.metrics.supplierPurchasesZmw.toFixed(2)],
      ['Net Operating Profit', report.metrics.netOperatingProfitZmw.toFixed(2)],
      [],
      ['Period Breakdown', 'Sales', 'Expenses', 'Refunds', 'Net', 'Orders'],
      ...report.breakdownRows.map((r) => [
        r.label,
        r.salesZmw.toFixed(2),
        r.expensesZmw.toFixed(2),
        r.refundsZmw.toFixed(2),
        r.netZmw.toFixed(2),
        String(r.ordersCount),
      ]),
    ];

    const csv = lines
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `innowear-${report.period}-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const m = report?.metrics;

  return (
    <div className="space-y-6">
      {/* Header & Period Switcher */}
      <div className="border border-zinc-800 bg-[#111114] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#D4AF37]" />
            <h1 className="font-display text-xl font-semibold text-zinc-50">
              Reports — Daily, Weekly &amp; Monthly Performance
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            {report ? report.rangeLabel : 'Aggregating live POS, storefront, expense, and return totals...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center border border-zinc-800 bg-[#09090B] p-0.5 text-xs">
            {PERIOD_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriod(tab.id)}
                className={`px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  period === tab.id
                    ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={!report}
            className="min-h-[38px] inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3.5 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void loadReport(period)}
            disabled={!isOnline || loading}
            className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Financial Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Gross Sales</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#F3E5AB]">
            {formatZmw(m?.grossRevenueZmw ?? 0, settings.currencySymbol)}
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-zinc-400">
            {(m?.posOrderCount ?? 0) + (m?.onlineOrderCount ?? 0)} Orders (POS + Store)
          </p>
        </div>
        <div className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Business Expenses</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-100">
            {formatZmw(m?.expensesTotalZmw ?? 0, settings.currencySymbol)}
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-zinc-400">
            {m?.expenseCount ?? 0} Expense Entries
          </p>
        </div>
        <div className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Refunds &amp; VAT</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-100">
            {formatZmw(m?.refundsTotalZmw ?? 0, settings.currencySymbol)}
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-zinc-400">
            VAT: {formatZmw(m?.vatCollectedZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Net Operating Profit</p>
          <p
            className={`mt-1.5 font-mono-tabular text-xl font-semibold ${
              (m?.netOperatingProfitZmw ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {formatZmw(m?.netOperatingProfitZmw ?? 0, settings.currencySymbol)}
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-zinc-400">
            Supplier POs: {formatZmw(m?.supplierPurchasesZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
      </div>

      {/* Payment Method Mix + Top Products */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-5 border border-zinc-800 bg-[#111114] p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Payment Method Breakdown
          </h2>
          <div className="space-y-3 text-xs">
            {[
              { label: 'Cash (In-Store POS)', amount: report?.paymentBreakdown.cash ?? 0 },
              { label: 'Airtel Money', amount: report?.paymentBreakdown.airtel_money ?? 0 },
              { label: 'MTN MoMo', amount: report?.paymentBreakdown.mtn_momo ?? 0 },
              { label: 'Card / Bank', amount: report?.paymentBreakdown.card ?? 0 },
            ].map((row) => {
              const total = m?.grossRevenueZmw || 1;
              const pct = Math.min(100, Math.round((row.amount / total) * 100));
              return (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">{row.label}</span>
                    <span className="font-mono-tabular font-semibold text-zinc-100">
                      {formatZmw(row.amount, settings.currencySymbol)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full bg-[#D4AF37]"
                      style={{ width: `${m?.grossRevenueZmw ? pct : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="xl:col-span-7 border border-zinc-800 bg-[#111114]">
          <div className="border-b border-zinc-800 px-6 py-4">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Top Selling Products ({period})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-6 py-3 font-medium">Product</th>
                  <th className="px-6 py-3 font-medium">Category</th>
                  <th className="px-6 py-3 font-medium text-right">Units</th>
                  <th className="px-6 py-3 font-medium text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {!report || report.topProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-zinc-500">
                      No product sales recorded in this {period} window yet.
                    </td>
                  </tr>
                ) : (
                  report.topProducts.map((p) => (
                    <tr key={`${p.productName}-${p.category}`} className="hover:bg-[#16161B]/60">
                      <td className="px-6 py-3 font-medium text-zinc-100">{p.productName}</td>
                      <td className="px-6 py-3 capitalize text-zinc-400">{p.category}</td>
                      <td className="px-6 py-3 text-right font-mono-tabular text-zinc-300">
                        {p.unitsSold}
                      </td>
                      <td className="px-6 py-3 text-right font-mono-tabular font-semibold text-[#F3E5AB]">
                        {formatZmw(p.revenueZmw, settings.currencySymbol)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Period Breakdown Table */}
      <section className="border border-zinc-800 bg-[#111114]">
        <div className="border-b border-zinc-800 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            {period === 'daily'
              ? 'Hourly Cashflow Breakdown'
              : period === 'weekly'
                ? '7-Day Cashflow Breakdown'
                : 'Monthly Day-by-Day Breakdown'}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-6 py-3 font-medium">Period</th>
                <th className="px-6 py-3 font-medium text-right">Orders</th>
                <th className="px-6 py-3 font-medium text-right">Sales</th>
                <th className="px-6 py-3 font-medium text-right">Expenses</th>
                <th className="px-6 py-3 font-medium text-right">Refunds</th>
                <th className="px-6 py-3 font-medium text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {!report || report.breakdownRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-zinc-500">
                    No activity recorded for this reporting period yet.
                  </td>
                </tr>
              ) : (
                report.breakdownRows.map((r) => (
                  <tr key={r.label} className="hover:bg-[#16161B]/60">
                    <td className="px-6 py-3 font-mono-tabular text-zinc-200">{r.label}</td>
                    <td className="px-6 py-3 text-right font-mono-tabular text-zinc-400">
                      {r.ordersCount}
                    </td>
                    <td className="px-6 py-3 text-right font-mono-tabular text-zinc-100">
                      {formatZmw(r.salesZmw, settings.currencySymbol)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono-tabular text-zinc-400">
                      {formatZmw(r.expensesZmw, settings.currencySymbol)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono-tabular text-zinc-400">
                      {formatZmw(r.refundsZmw, settings.currencySymbol)}
                    </td>
                    <td
                      className={`px-6 py-3 text-right font-mono-tabular font-semibold ${
                        r.netZmw >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {formatZmw(r.netZmw, settings.currencySymbol)}
                    </td>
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
