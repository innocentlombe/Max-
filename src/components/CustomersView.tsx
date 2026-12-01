import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Edit3,
  History,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  BusinessSettings,
  CustomerDetailPayload,
  CustomerRecord,
} from '../types.ts';
import {
  createCustomerRecord,
  fetchCustomerHistory,
  fetchCustomersList,
  formatZmw,
  updateCustomerRecord,
} from '../lib/api.ts';

interface CustomersViewProps {
  settings: BusinessSettings;
  canManage: boolean;
  isOnline: boolean;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  settings,
  canManage,
  isOnline,
}) => {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CustomerDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    initialPoints: '0',
  });

  const loadCustomers = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCustomersList();
      setCustomers(res.customers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const loadHistory = async (customerId: number) => {
    setSelectedId(customerId);
    setLoadingDetail(true);
    setError(null);
    try {
      const res = await fetchCustomerHistory(customerId);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer purchase history.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      fullName: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
      initialPoints: '0',
    });
    setShowForm(true);
  };

  const openEditForm = (cust: CustomerRecord) => {
    setEditingId(cust.id);
    setForm({
      fullName: cust.fullName,
      phone: cust.phone,
      email: cust.email,
      address: cust.address,
      notes: cust.notes,
      initialPoints: String(cust.loyaltyPoints),
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !isOnline || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      if (editingId) {
        const res = await updateCustomerRecord(editingId, {
          fullName: form.fullName,
          phone: form.phone,
          email: form.email,
          address: form.address,
          notes: form.notes,
        });
        setNotice(`Updated profile for ${res.customer.fullName}.`);
        setShowForm(false);
        await loadCustomers();
        if (selectedId === editingId) {
          await loadHistory(editingId);
        }
      } else {
        const res = await createCustomerRecord({
          fullName: form.fullName,
          phone: form.phone,
          email: form.email,
          address: form.address,
          notes: form.notes,
          initialPoints: Number(form.initialPoints || 0),
        });
        setNotice(`Registered customer ${res.customer.fullName}.`);
        setShowForm(false);
        await loadCustomers();
        await loadHistory(res.customer.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.tier.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const totalSpentAll = useMemo(
    () => customers.reduce((sum, c) => sum + c.totalSpentZmw, 0),
    [customers]
  );
  const totalOrdersAll = useMemo(
    () => customers.reduce((sum, c) => sum + c.purchaseCount, 0),
    [customers]
  );
  const totalPointsAll = useMemo(
    () => customers.reduce((sum, c) => sum + c.loyaltyPoints, 0),
    [customers]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border border-zinc-800 bg-[#111114] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#D4AF37]" />
            <h1 className="font-display text-xl font-semibold text-zinc-50">
              Customers — Registration &amp; Purchase History
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Register fashion clients, record sizing preferences, and inspect complete POS and
            online purchase history in {settings.currencyCode}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadCustomers()}
            disabled={!isOnline || loading}
            className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-700 bg-[#09090B] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openCreateForm}
              className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Register Customer</span>
            </button>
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

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">
            Registered Customers
          </p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {customers.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">
            Tracked Orders
          </p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {totalOrdersAll}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">
            Customer Lifetime Spend
          </p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {formatZmw(totalSpentAll, settings.currencySymbol)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">
            Active Loyalty Points
          </p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#F3E5AB]">
            {totalPointsAll.toLocaleString()} pts
          </p>
        </div>
      </div>

      {/* Registration / Edit Form */}
      {showForm && canManage && (
        <section className="border border-[#D4AF37]/40 bg-[#111114] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              {editingId ? 'Update Customer Profile' : 'New Customer Registration'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Full Name *</label>
              <input
                type="text"
                required
                minLength={2}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="e.g. Chanda Mwansa"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Phone / WhatsApp</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+260 97 ..."
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="client@example.com"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Delivery Address / Area</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="e.g. Kabulonga, Lusaka"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">
                Size &amp; Style Notes
              </label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="e.g. Size M dresses, EU 39 heels"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {!editingId && (
              <div>
                <label className="block text-xs text-zinc-300 mb-1">
                  Welcome Loyalty Points
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={form.initialPoints}
                  onChange={(e) => setForm({ ...form, initialPoints: e.target.value })}
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            )}

            <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={saving || !isOnline}
                className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Register Customer'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main Split: Directory Table + Purchase History Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 border border-zinc-800 bg-[#111114]">
          <div className="border-b border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-sm font-semibold text-zinc-100">
              Customer Directory
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, tier..."
                className="min-h-[36px] w-full border border-zinc-800 bg-[#09090B] pl-8 pr-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Tier / Points</th>
                  <th className="px-4 py-3 font-medium text-right">Orders</th>
                  <th className="px-4 py-3 font-medium text-right">Spent</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {loading && customers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                      Loading customer records...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                      No customers found. Register a customer to start tracking purchase history.
                    </td>
                  </tr>
                ) : (
                  filtered.map((cust) => {
                    const active = selectedId === cust.id;
                    return (
                      <tr
                        key={cust.id}
                        className={`transition-colors ${
                          active ? 'bg-[#D4AF37]/10' : 'hover:bg-[#16161B]/60'
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-medium text-zinc-100">{cust.fullName}</p>
                          <p className="text-[11px] text-zinc-400">
                            {cust.phone || cust.email || 'No contact added'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-medium text-[#F3E5AB]">{cust.tier}</p>
                          <p className="font-mono-tabular text-[11px] text-zinc-400">
                            {cust.loyaltyPoints.toLocaleString()} pts
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top text-right font-mono-tabular text-zinc-300">
                          {cust.purchaseCount}
                        </td>
                        <td className="px-4 py-3.5 align-top text-right font-mono-tabular font-medium text-zinc-100 whitespace-nowrap">
                          {formatZmw(cust.totalSpentZmw, settings.currencySymbol)}
                        </td>
                        <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void loadHistory(cust.id)}
                              className="border border-zinc-700 bg-[#09090B] px-2.5 py-1 text-[11px] text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
                            >
                              History
                            </button>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => openEditForm(cust)}
                                aria-label={`Edit ${cust.fullName}`}
                                className="border border-zinc-800 bg-[#09090B] p-1.5 text-zinc-400 hover:text-[#D4AF37] cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Purchase History Panel */}
        <section className="xl:col-span-5 border border-zinc-800 bg-[#111114] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#D4AF37]" />
              <h2 className="font-display text-sm font-semibold text-zinc-100">
                Purchase &amp; Loyalty History
              </h2>
            </div>
            {detail && (
              <span className="text-[11px] font-medium text-[#D4AF37]">
                {detail.customer.tier}
              </span>
            )}
          </div>

          {!selectedId ? (
            <div className="py-12 text-center text-xs text-zinc-500 space-y-2">
              <ShoppingBag className="mx-auto h-6 w-6 text-zinc-600" />
              <p>Select “History” on any customer to inspect receipts and online orders.</p>
            </div>
          ) : loadingDetail ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              Loading customer history...
            </div>
          ) : detail ? (
            <div className="space-y-5">
              <div className="border border-zinc-800 bg-[#09090B] p-4 space-y-1.5 text-xs">
                <p className="font-medium text-zinc-100 text-sm">
                  {detail.customer.fullName}
                </p>
                {detail.customer.address && (
                  <p className="text-zinc-400">{detail.customer.address}</p>
                )}
                {detail.customer.notes && (
                  <p className="text-zinc-400">Notes: {detail.customer.notes}</p>
                )}
                <div className="pt-2 flex items-center justify-between border-t border-zinc-800/80 font-mono-tabular">
                  <span className="text-zinc-400">
                    Spend: {formatZmw(detail.customer.totalSpentZmw, settings.currencySymbol)}
                  </span>
                  <span className="text-[#F3E5AB] inline-flex items-center gap-1">
                    <Award className="h-3.5 w-3.5 text-[#D4AF37]" />
                    {detail.customer.loyaltyPoints} pts
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Purchases ({detail.purchases.length})
                </h3>
                {detail.purchases.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-3">
                    No matching POS receipts or online orders recorded under this customer yet.
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-800/80 border border-zinc-800 bg-[#09090B] max-h-72 overflow-y-auto">
                    {detail.purchases.map((p) => (
                      <div key={p.id} className="p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular font-semibold text-[#F3E5AB]">
                            {p.reference}
                          </span>
                          <span className="font-mono-tabular font-semibold text-zinc-100">
                            {formatZmw(p.totalZmw, settings.currencySymbol)}
                          </span>
                        </div>
                        <p className="text-zinc-300">{p.itemSummary}</p>
                        <div className="flex items-center justify-between text-[11px] text-zinc-500">
                          <span className="uppercase">
                            {p.channel} · {p.paymentMethod.replace('_', ' ')} ({p.status})
                          </span>
                          <span className="font-mono-tabular">
                            {new Date(p.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
};
