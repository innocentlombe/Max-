import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PackagePlus,
  Plus,
  RefreshCw,
  Truck,
} from 'lucide-react';
import type {
  BusinessSettings,
  SupplierPurchaseRecord,
  SuppliersPayload,
} from '../types.ts';
import {
  createSupplierProfile,
  createSupplierPurchaseOrder,
  fetchSuppliersData,
  formatZmw,
  recordSupplierPurchasePayment,
} from '../lib/api.ts';

interface SuppliersViewProps {
  settings: BusinessSettings;
  canManage: boolean;
  canSettlePayments?: boolean;
  isOnline: boolean;
}

export const SuppliersView: React.FC<SuppliersViewProps> = ({
  settings,
  canManage,
  canSettlePayments = canManage,
  isOnline,
}) => {
  const [data, setData] = useState<SuppliersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [supplierForm, setSupplierForm] = useState({
    companyName: '',
    contactName: '',
    phone: '',
    email: '',
    category: 'Apparel & Fabrics',
    paymentTerms: 'Net 14 Days',
    notes: '',
  });

  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [savingPurchase, setSavingPurchase] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({
    supplierId: '',
    purchaseRef: '',
    itemSummary: '',
    amountZmw: '',
    paidZmw: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
  });

  const [settlingId, setSettlingId] = useState<number | null>(null);

  const loadSuppliers = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchSuppliersData();
      setData(payload);
      setPurchaseForm((prev) => ({
        ...prev,
        supplierId:
          prev.supplierId || (payload.suppliers[0] ? String(payload.suppliers[0].id) : ''),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !isOnline || savingSupplier) return;
    setSavingSupplier(true);
    setError(null);
    setNotice(null);
    try {
      const res = await createSupplierProfile(supplierForm);
      setNotice(`Registered supplier ${res.supplier.companyName}.`);
      setSupplierForm({
        companyName: '',
        contactName: '',
        phone: '',
        email: '',
        category: 'Apparel & Fabrics',
        paymentTerms: 'Net 14 Days',
        notes: '',
      });
      setShowSupplierForm(false);
      await loadSuppliers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register supplier.');
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleAddPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !isOnline || savingPurchase) return;
    setSavingPurchase(true);
    setError(null);
    setNotice(null);
    try {
      const res = await createSupplierPurchaseOrder({
        supplierId: Number(purchaseForm.supplierId),
        purchaseRef: purchaseForm.purchaseRef,
        itemSummary: purchaseForm.itemSummary,
        amountZmw: Number(purchaseForm.amountZmw),
        paidZmw: Number(purchaseForm.paidZmw || 0),
        purchaseDate: purchaseForm.purchaseDate,
      });
      setNotice(`Recorded purchase ${res.purchase.purchaseRef} for ${res.purchase.supplierName}.`);
      setPurchaseForm((prev) => ({
        ...prev,
        purchaseRef: '',
        itemSummary: '',
        amountZmw: '',
        paidZmw: '',
      }));
      setShowPurchaseForm(false);
      await loadSuppliers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record supplier purchase.');
    } finally {
      setSavingPurchase(false);
    }
  };

  const handleSettleBalance = async (p: SupplierPurchaseRecord) => {
    if (!canManage || !isOnline || settlingId) return;
    const remaining = Math.max(0, p.amountZmw - p.paidZmw);
    if (remaining <= 0) return;

    setSettlingId(p.id);
    setError(null);
    setNotice(null);
    try {
      await recordSupplierPurchasePayment(p.id, remaining);
      setNotice(`Marked ${p.purchaseRef} as fully paid.`);
      await loadSuppliers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to settle balance.');
    } finally {
      setSettlingId(null);
    }
  };

  const suppliersList = data?.suppliers || [];
  const purchasesList = data?.purchases || [];
  const summary = data?.summary;

  return (
    <div className="space-y-6">
      <div className="border border-zinc-800 bg-[#111114] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-[#D4AF37]" />
            <h1 className="font-display text-xl font-semibold text-zinc-50">
              Suppliers — Supplier Records &amp; Purchases
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Manage garment wholesalers, fabric vendors, stock purchase orders, and ZMW payable
            balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadSuppliers()}
            disabled={!isOnline || loading}
            className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-700 bg-[#09090B] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowSupplierForm((v) => !v);
                  setShowPurchaseForm(false);
                }}
                className="min-h-[40px] inline-flex items-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Supplier</span>
              </button>
              <button
                type="button"
                disabled={suppliersList.length === 0}
                onClick={() => {
                  setShowPurchaseForm((v) => !v);
                  setShowSupplierForm(false);
                }}
                className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                <PackagePlus className="h-3.5 w-3.5" />
                <span>Record Purchase</span>
              </button>
            </>
          )}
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
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Suppliers</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {summary?.totalSuppliers ?? 0}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Total Purchased</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {formatZmw(summary?.totalPurchasedZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Total Paid</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-emerald-400">
            {formatZmw(summary?.totalPaidZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Balance Payable</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {formatZmw(summary?.totalBalanceDueZmw ?? 0, settings.currencySymbol)}
          </p>
        </div>
      </div>

      {/* Add Supplier Form */}
      {showSupplierForm && canManage && (
        <section className="border border-[#D4AF37]/40 bg-[#111114] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Register New Supplier
            </h2>
            <button
              type="button"
              onClick={() => setShowSupplierForm(false)}
              className="text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <form onSubmit={handleAddSupplier} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Company / Vendor Name *</label>
              <input
                type="text"
                required
                minLength={2}
                value={supplierForm.companyName}
                onChange={(e) => setSupplierForm({ ...supplierForm, companyName: e.target.value })}
                placeholder="e.g. Lusaka Textile Wholesale"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Contact Person</label>
              <input
                type="text"
                value={supplierForm.contactName}
                onChange={(e) => setSupplierForm({ ...supplierForm, contactName: e.target.value })}
                placeholder="e.g. Mutale Banda"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Phone</label>
              <input
                type="text"
                value={supplierForm.phone}
                onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                placeholder="+260 97 ..."
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Category</label>
              <select
                value={supplierForm.category}
                onChange={(e) => setSupplierForm({ ...supplierForm, category: e.target.value })}
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="Apparel & Fabrics">Apparel &amp; Fabrics</option>
                <option value="Shoes & Footwear">Shoes &amp; Footwear</option>
                <option value="Bags & Accessories">Bags &amp; Accessories</option>
                <option value="Packaging & Branding">Packaging &amp; Branding</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Payment Terms</label>
              <input
                type="text"
                value={supplierForm.paymentTerms}
                onChange={(e) => setSupplierForm({ ...supplierForm, paymentTerms: e.target.value })}
                placeholder="Cash on Delivery / Net 14 Days"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Email</label>
              <input
                type="email"
                value={supplierForm.email}
                onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })}
                placeholder="orders@supplier.com"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={savingSupplier}
                className="min-h-[40px] bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                {savingSupplier ? 'Saving...' : 'Save Supplier'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Record Supplier Purchase Form */}
      {showPurchaseForm && canManage && (
        <section className="border border-[#D4AF37]/40 bg-[#111114] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Record Supplier Stock Purchase
            </h2>
            <button
              type="button"
              onClick={() => setShowPurchaseForm(false)}
              className="text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <form onSubmit={handleAddPurchase} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Supplier *</label>
              <select
                required
                value={purchaseForm.supplierId}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, supplierId: e.target.value })}
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                {suppliersList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.companyName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Invoice / PO Ref</label>
              <input
                type="text"
                value={purchaseForm.purchaseRef}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, purchaseRef: e.target.value })}
                placeholder="Auto-generated if blank"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Purchase Date *</label>
              <input
                type="date"
                required
                value={purchaseForm.purchaseDate}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, purchaseDate: e.target.value })}
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Items Supplied *</label>
              <input
                type="text"
                required
                value={purchaseForm.itemSummary}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, itemSummary: e.target.value })}
                placeholder="e.g. 40 Gold Heels + 25 Leather Handbags"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">
                Total Invoice ({settings.currencyCode}) *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={purchaseForm.amountZmw}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, amountZmw: e.target.value })}
                placeholder="0.00"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">
                Amount Paid ({settings.currencyCode})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={purchaseForm.paidZmw}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, paidZmw: e.target.value })}
                placeholder="0.00"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={savingPurchase}
                className="min-h-[40px] bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                {savingPurchase ? 'Saving...' : 'Record Purchase Order'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Supplier Records Table */}
      <section className="border border-zinc-800 bg-[#111114]">
        <div className="border-b border-zinc-800 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Supplier Directory ({suppliersList.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-6 py-3 font-medium">Supplier</th>
                <th className="px-6 py-3 font-medium">Category &amp; Terms</th>
                <th className="px-6 py-3 font-medium text-right">Orders</th>
                <th className="px-6 py-3 font-medium text-right">Purchased</th>
                <th className="px-6 py-3 font-medium text-right">Balance Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {loading && suppliersList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-zinc-500">
                    Loading suppliers...
                  </td>
                </tr>
              ) : suppliersList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-zinc-500">
                    No suppliers registered yet. Click “Add Supplier” to get started.
                  </td>
                </tr>
              ) : (
                suppliersList.map((s) => (
                  <tr key={s.id} className="hover:bg-[#16161B]/60">
                    <td className="px-6 py-3.5 align-top">
                      <p className="font-medium text-zinc-100">{s.companyName}</p>
                      <p className="text-[11px] text-zinc-400">
                        {s.contactName || 'Primary Contact'}
                        {s.phone ? ` · ${s.phone}` : ''}
                      </p>
                    </td>
                    <td className="px-6 py-3.5 align-top">
                      <p className="text-zinc-200">{s.category}</p>
                      <p className="text-[11px] text-zinc-500">{s.paymentTerms}</p>
                    </td>
                    <td className="px-6 py-3.5 align-top text-right font-mono-tabular text-zinc-300">
                      {s.purchaseCount}
                    </td>
                    <td className="px-6 py-3.5 align-top text-right font-mono-tabular text-zinc-100">
                      {formatZmw(s.totalPurchasedZmw, settings.currencySymbol)}
                    </td>
                    <td className="px-6 py-3.5 align-top text-right font-mono-tabular font-semibold text-[#D4AF37]">
                      {formatZmw(s.balanceDueZmw, settings.currencySymbol)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Supplier Purchases Ledger */}
      <section className="border border-zinc-800 bg-[#111114]">
        <div className="border-b border-zinc-800 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Recent Supplier Purchases ({purchasesList.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-6 py-3 font-medium">Reference / Date</th>
                <th className="px-6 py-3 font-medium">Supplier &amp; Items</th>
                <th className="px-6 py-3 font-medium">Status</th>
                <th className="px-6 py-3 font-medium text-right">Amount</th>
                <th className="px-6 py-3 font-medium text-right">Paid</th>
                <th className="px-6 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {purchasesList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-zinc-500">
                    No supplier stock purchases recorded yet.
                  </td>
                </tr>
              ) : (
                purchasesList.map((p) => {
                  const unpaid = Math.max(0, p.amountZmw - p.paidZmw);
                  return (
                    <tr key={p.id} className="hover:bg-[#16161B]/60">
                      <td className="px-6 py-3.5 align-top whitespace-nowrap">
                        <p className="font-mono-tabular font-semibold text-[#F3E5AB]">
                          {p.purchaseRef}
                        </p>
                        <p className="font-mono-tabular text-[11px] text-zinc-500">
                          {p.purchaseDate}
                        </p>
                      </td>
                      <td className="px-6 py-3.5 align-top">
                        <p className="font-medium text-zinc-100">{p.supplierName}</p>
                        <p className="text-zinc-400">{p.itemSummary}</p>
                      </td>
                      <td className="px-6 py-3.5 align-top capitalize">
                        <span
                          className={
                            p.status === 'paid'
                              ? 'text-emerald-400 font-medium'
                              : p.status === 'partial'
                                ? 'text-[#D4AF37] font-medium'
                                : 'text-amber-300 font-medium'
                          }
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 align-top text-right font-mono-tabular text-zinc-100">
                        {formatZmw(p.amountZmw, settings.currencySymbol)}
                      </td>
                      <td className="px-6 py-3.5 align-top text-right font-mono-tabular text-zinc-400">
                        {formatZmw(p.paidZmw, settings.currencySymbol)}
                      </td>
                      <td className="px-6 py-3.5 align-top text-right">
                        {unpaid > 0.01 && canSettlePayments ? (
                          <button
                            type="button"
                            disabled={settlingId === p.id || !isOnline}
                            onClick={() => void handleSettleBalance(p)}
                            className="border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-2.5 py-1 text-[11px] font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer"
                          >
                            {settlingId === p.id ? 'Paying...' : 'Mark Paid'}
                          </button>
                        ) : unpaid > 0.01 ? (
                          <span className="text-[11px] text-amber-300/80">Balance Due</span>
                        ) : (
                          <span className="text-[11px] text-zinc-500">Settled</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
