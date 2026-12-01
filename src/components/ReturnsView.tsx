import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  BusinessSettings,
  ReturnsPayload,
  ReturnType,
  SaleWithItems,
} from '../types.ts';
import {
  fetchReturnsData,
  formatZmw,
  lookupReturnSaleReceipt,
  submitReturnRecord,
} from '../lib/api.ts';

interface ReturnsViewProps {
  settings: BusinessSettings;
  canManage: boolean;
  isOnline: boolean;
  onInventoryChanged?: () => void;
}

export const ReturnsView: React.FC<ReturnsViewProps> = ({
  settings,
  canManage,
  isOnline,
  onInventoryChanged,
}) => {
  const [data, setData] = useState<ReturnsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [receiptQuery, setReceiptQuery] = useState('');
  const [matchedSale, setMatchedSale] = useState<SaleWithItems | null>(null);

  const [form, setForm] = useState({
    returnType: 'refund' as ReturnType,
    selectedItemIndex: '0',
    customerName: '',
    customerPhone: '',
    itemSummary: '',
    quantity: '1',
    refundAmountZmw: '0',
    restockItem: true,
    reason: '',
    exchangeNotes: '',
  });

  const loadReturns = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchReturnsData();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load returns history.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadReturns();
  }, [loadReturns]);

  const applySaleItemSelection = (sale: SaleWithItems, idxStr: string) => {
    const idx = Number.parseInt(idxStr, 10);
    const item = sale.items[idx] || sale.items[0];
    if (!item) return;
    setForm((prev) => ({
      ...prev,
      selectedItemIndex: String(idx),
      customerName: sale.customerName || 'Walk-in Customer',
      customerPhone: sale.customerPhone || '',
      itemSummary: `${item.productName} (${item.size}/${item.colour})`,
      quantity: '1',
      refundAmountZmw: prev.returnType === 'refund' ? String(item.unitPriceZmw) : '0',
    }));
  };

  const handleLookupReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptQuery.trim() || lookingUp) return;
    setLookingUp(true);
    setError(null);
    setNotice(null);
    try {
      const res = await lookupReturnSaleReceipt(receiptQuery);
      setMatchedSale(res.sale);
      applySaleItemSelection(res.sale, '0');
      setNotice(`Loaded receipt ${res.sale.receiptNumber} (${res.sale.items.length} item line(s)).`);
    } catch (err) {
      setMatchedSale(null);
      setError(err instanceof Error ? err.message : 'Receipt not found.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !isOnline || submitting) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);

    const selectedItem =
      matchedSale?.items[Number.parseInt(form.selectedItemIndex, 10)] || null;

    try {
      const res = await submitReturnRecord({
        saleId: matchedSale?.id ?? null,
        receiptNumber: matchedSale?.receiptNumber || receiptQuery.trim(),
        customerName: form.customerName || 'Walk-in Customer',
        customerPhone: form.customerPhone,
        returnType: form.returnType,
        productId: selectedItem?.productId ?? null,
        variantId: selectedItem?.variantId ?? null,
        itemSummary: form.itemSummary,
        quantity: Number(form.quantity || 1),
        refundAmountZmw:
          form.returnType === 'refund' ? Number(form.refundAmountZmw || 0) : 0,
        restockItem: Boolean(form.restockItem && selectedItem?.variantId),
        reason: form.reason,
        exchangeNotes: form.exchangeNotes,
      });
      setNotice(
        `Processed ${res.returnRecord.returnRef} (${res.returnRecord.returnType})${
          res.returnRecord.restockApplied ? ' and restocked item into inventory.' : '.'
        }`
      );
      setMatchedSale(null);
      setReceiptQuery('');
      setForm({
        returnType: 'refund',
        selectedItemIndex: '0',
        customerName: '',
        customerPhone: '',
        itemSummary: '',
        quantity: '1',
        refundAmountZmw: '0',
        restockItem: true,
        reason: '',
        exchangeNotes: '',
      });
      await loadReturns();
      if (res.returnRecord.restockApplied) {
        onInventoryChanged?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process return.');
    } finally {
      setSubmitting(false);
    }
  };

  const summary = data?.summary;
  const rows = data?.returns || [];

  return (
    <div className="space-y-6">
      <div className="border border-zinc-800 bg-[#111114] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-[#D4AF37]" />
            <h1 className="font-display text-xl font-semibold text-zinc-50">
              Returns — Refunds &amp; Exchanges
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Look up POS receipts, process ZMW refunds or size/colour exchanges, and restock
            returned items back into inventory automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadReturns()}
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

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Total Returns</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {summary?.totalReturnsCount ?? 0}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Refunds / Exchanges</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-100">
            {summary?.refundCount ?? 0} / {summary?.exchangeCount ?? 0}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Total Refunded</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {formatZmw(summary?.totalRefundedZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Restocked Units</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-emerald-400">
            {summary?.restockedUnits ?? 0} Units
          </p>
        </div>
      </div>

      {/* Process Refund / Exchange */}
      {canManage && (
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-zinc-100">
                Process Refund or Exchange
              </h2>
              <p className="text-xs text-zinc-400">
                Optionally search a POS receipt number to pre-fill item and inventory restock
                details.
              </p>
            </div>

            <form onSubmit={handleLookupReceipt} className="flex items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={receiptQuery}
                  onChange={(e) => setReceiptQuery(e.target.value)}
                  placeholder="Receipt # (e.g. IW-...)"
                  className="min-h-[38px] w-48 sm:w-56 border border-zinc-800 bg-[#09090B] pl-8 pr-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp || !receiptQuery.trim()}
                className="min-h-[38px] border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3.5 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer"
              >
                {lookingUp ? 'Finding...' : 'Find Receipt'}
              </button>
            </form>
          </div>

          <form
            onSubmit={handleSubmitReturn}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Return Type *</label>
              <select
                value={form.returnType}
                onChange={(e) => {
                  const nextType = e.target.value as ReturnType;
                  setForm((prev) => ({
                    ...prev,
                    returnType: nextType,
                    refundAmountZmw: nextType === 'exchange' ? '0' : prev.refundAmountZmw,
                  }));
                }}
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="refund">Cash / Mobile Refund</option>
                <option value="exchange">Size / Colour Exchange</option>
              </select>
            </div>

            {matchedSale && matchedSale.items.length > 0 && (
              <div>
                <label className="block text-xs text-zinc-300 mb-1">
                  Receipt Line Item ({matchedSale.receiptNumber})
                </label>
                <select
                  value={form.selectedItemIndex}
                  onChange={(e) => applySaleItemSelection(matchedSale, e.target.value)}
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                >
                  {matchedSale.items.map((it, i) => (
                    <option key={it.id} value={i}>
                      {it.productName} ({it.size}/{it.colour}) ×{it.quantity} —{' '}
                      {formatZmw(it.unitPriceZmw, settings.currencySymbol)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Item Returned *</label>
              <input
                type="text"
                required
                value={form.itemSummary}
                onChange={(e) => setForm({ ...form, itemSummary: e.target.value })}
                placeholder="e.g. Silk Evening Gown (M / Black)"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Customer Name *</label>
              <input
                type="text"
                required
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                placeholder="Walk-in Customer"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Quantity *</label>
              <input
                type="number"
                required
                min={1}
                max={100}
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {form.returnType === 'refund' ? (
              <div>
                <label className="block text-xs text-zinc-300 mb-1">
                  Refund Amount ({settings.currencyCode}) *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={form.refundAmountZmw}
                  onChange={(e) => setForm({ ...form, refundAmountZmw: e.target.value })}
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs text-zinc-300 mb-1">
                  Replacement / Exchange Item
                </label>
                <input
                  type="text"
                  value={form.exchangeNotes}
                  onChange={(e) => setForm({ ...form, exchangeNotes: e.target.value })}
                  placeholder="e.g. Exchanged for Size L / Gold"
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs text-zinc-300 mb-1">Reason for Return *</label>
              <input
                type="text"
                required
                minLength={2}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="e.g. Size too small / Zipper exchange / Unused return with tag"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex items-end justify-between gap-4 sm:col-span-2 lg:col-span-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.restockItem}
                  disabled={!matchedSale}
                  onChange={(e) => setForm({ ...form, restockItem: e.target.checked })}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                <span>
                  Restock returned unit back into Inventory{' '}
                  {!matchedSale && (
                    <span className="text-zinc-500">(requires receipt lookup)</span>
                  )}
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || !isOnline}
                className="min-h-[40px] bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {submitting
                  ? 'Processing...'
                  : form.returnType === 'refund'
                    ? 'Process Refund'
                    : 'Process Exchange'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Returns History Table */}
      <section className="border border-zinc-800 bg-[#111114]">
        <div className="border-b border-zinc-800 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Returns &amp; Exchanges Log ({rows.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-6 py-3 font-medium">Return Ref / Receipt</th>
                <th className="px-6 py-3 font-medium">Customer &amp; Item</th>
                <th className="px-6 py-3 font-medium">Type &amp; Reason</th>
                <th className="px-6 py-3 font-medium text-right">Refunded</th>
                <th className="px-6 py-3 font-medium text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-zinc-500">
                    Loading returns log...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-zinc-500">
                    No refunds or exchanges recorded yet.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-[#16161B]/60">
                    <td className="px-6 py-3.5 align-top whitespace-nowrap">
                      <p className="font-mono-tabular font-semibold text-[#F3E5AB]">
                        {r.returnRef}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-zinc-500">
                        {r.receiptNumber || 'Direct Return'}
                      </p>
                    </td>
                    <td className="px-6 py-3.5 align-top">
                      <p className="font-medium text-zinc-100">
                        {r.itemSummary} ×{r.quantity}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {r.customerName}
                        {r.restockApplied ? ' · Restocked' : ''}
                      </p>
                    </td>
                    <td className="px-6 py-3.5 align-top">
                      <p className="capitalize font-medium text-[#D4AF37]">{r.returnType}</p>
                      <p className="text-zinc-400">
                        {r.reason}
                        {r.exchangeNotes ? ` (${r.exchangeNotes})` : ''}
                      </p>
                    </td>
                    <td className="px-6 py-3.5 align-top text-right font-mono-tabular font-semibold text-zinc-100 whitespace-nowrap">
                      {formatZmw(r.refundAmountZmw, settings.currencySymbol)}
                    </td>
                    <td className="px-6 py-3.5 align-top text-right font-mono-tabular text-zinc-500 whitespace-nowrap">
                      {new Date(r.createdAt).toLocaleDateString()}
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
