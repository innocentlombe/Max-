import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Package,
  RefreshCw,
  Save,
  Search,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import type {
  BusinessSettings,
  OrderDeliveryStatus,
  OrdersDeliveryDashboardPayload,
  StaffOnlineOrderSummary,
} from '../types.ts';
import {
  fetchOrdersDeliveryDashboard,
  formatZmw,
  updateOrderDelivery,
} from '../lib/api.ts';
import {
  buildWhatsAppUrl,
  formatPaymentMethodLabel,
} from '../lib/whatsapp.ts';

interface OrdersDeliveryViewProps {
  settings: BusinessSettings;
  canManage: boolean;
  isOnline: boolean;
  onOrderUpdated?: () => void;
}

type OrdersTab =
  | 'all'
  | 'pending'
  | 'in_transit'
  | 'delivered'
  | 'pos_counter';

const DELIVERY_STATUS_OPTIONS: Array<{
  value: OrderDeliveryStatus;
  label: string;
}> = [
  { value: 'pending', label: 'Pending Fulfillment' },
  { value: 'packed', label: 'Packed & Prepared' },
  { value: 'ready_for_pickup', label: 'Ready for Pickup' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

function getDeliveryStatusMeta(status: OrderDeliveryStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'packed':
      return {
        label: 'Packed & Prepared',
        badgeClass: 'border-sky-500/40 bg-sky-950/30 text-sky-300',
      };
    case 'ready_for_pickup':
      return {
        label: 'Ready for Pickup',
        badgeClass: 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#F3E5AB]',
      };
    case 'out_for_delivery':
      return {
        label: 'Out for Delivery',
        badgeClass: 'border-amber-500/40 bg-amber-950/30 text-amber-300',
      };
    case 'delivered':
      return {
        label: 'Delivered',
        badgeClass: 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        badgeClass: 'border-red-500/40 bg-red-950/30 text-red-300',
      };
    case 'pending':
    default:
      return {
        label: 'Pending Fulfillment',
        badgeClass: 'border-zinc-700 bg-[#09090B] text-zinc-300',
      };
  }
}

export const OrdersDeliveryView: React.FC<OrdersDeliveryViewProps> = ({
  settings,
  canManage,
  isOnline,
  onOrderUpdated,
}) => {
  const [data, setData] = useState<OrdersDeliveryDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<OrdersTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingOrderRef, setEditingOrderRef] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<OrderDeliveryStatus>('pending');
  const [editCourier, setEditCourier] = useState('');
  const [editTracking, setEditTracking] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingOrderRef, setSavingOrderRef] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchOrdersDeliveryDashboard();
      setData(payload);
    } catch (err: any) {
      setError(err?.message || 'Unable to load orders & delivery queue.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const startEditing = (order: StaffOnlineOrderSummary) => {
    setEditingOrderRef(order.orderRef);
    setEditStatus(order.deliveryStatus || 'pending');
    setEditCourier(order.courierName || '');
    setEditTracking(order.trackingNumber || '');
    setEditNotes(order.deliveryNotes || '');
    setNotice(null);
    setError(null);
  };

  const handleSaveDelivery = async (orderRef: string) => {
    if (!canManage || !isOnline || savingOrderRef) return;
    setSavingOrderRef(orderRef);
    setError(null);
    setNotice(null);
    try {
      const res = await updateOrderDelivery(orderRef, {
        deliveryStatus: editStatus,
        courierName: editCourier,
        trackingNumber: editTracking,
        deliveryNotes: editNotes,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              onlineOrders: prev.onlineOrders.map((o) =>
                o.orderRef === orderRef ? res.order : o
              ),
            }
          : prev
      );
      setEditingOrderRef(null);
      setNotice(
        `Updated ${orderRef} to "${getDeliveryStatusMeta(res.order.deliveryStatus).label}". Opted-in customer notifications were dispatched automatically.`
      );
      void loadData();
      onOrderUpdated?.();
    } catch (err: any) {
      setError(err?.message || `Unable to update delivery status for ${orderRef}.`);
    } finally {
      setSavingOrderRef(null);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredOnlineOrders = useMemo(() => {
    const list = data?.onlineOrders || [];
    return list.filter((order) => {
      const st = order.deliveryStatus || 'pending';
      if (activeTab === 'pending' && st !== 'pending') return false;
      if (
        activeTab === 'in_transit' &&
        !['packed', 'ready_for_pickup', 'out_for_delivery'].includes(st)
      ) {
        return false;
      }
      if (activeTab === 'delivered' && st !== 'delivered') return false;

      if (!normalizedQuery) return true;
      return (
        order.orderRef.toLowerCase().includes(normalizedQuery) ||
        order.customerName.toLowerCase().includes(normalizedQuery) ||
        order.customerPhone.toLowerCase().includes(normalizedQuery) ||
        order.deliveryAddress.toLowerCase().includes(normalizedQuery) ||
        (order.trackingNumber || '').toLowerCase().includes(normalizedQuery)
      );
    });
  }, [data?.onlineOrders, activeTab, normalizedQuery]);

  const filteredPosSales = useMemo(() => {
    const list = data?.posSales || [];
    if (!normalizedQuery) return list;
    return list.filter(
      (s) =>
        s.receiptNumber.toLowerCase().includes(normalizedQuery) ||
        s.customerName.toLowerCase().includes(normalizedQuery) ||
        s.customerPhone.toLowerCase().includes(normalizedQuery)
    );
  }, [data?.posSales, normalizedQuery]);

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border border-zinc-800 bg-[#111114] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-medium">
            <Truck className="h-3.5 w-3.5" />
            <span>Orders &amp; Delivery · Fulfillment, Dispatch &amp; Customer Tracking</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            Orders &amp; Delivery Operations
          </h1>
          <p className="text-xs text-zinc-400">
            Pack storefront orders, assign couriers or boutique pickup readiness, and trigger
            real-time order status alerts for Website &amp; Android customers.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={!isOnline || loading}
          className="min-h-[40px] self-start sm:self-auto inline-flex items-center gap-2 border border-zinc-700 bg-[#09090B] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200 flex items-center gap-2.5"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Metric Fulfillment Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Awaiting Dispatch</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-amber-300">
            {summary?.pendingDispatchCount ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">Online orders to pack</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">
            Packed / Pickup Ready
          </p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-[#F3E5AB]">
            {summary?.packedOrReadyCount ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">Staged at Lusaka hub</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Out for Delivery</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-[#D4AF37]">
            {summary?.outForDeliveryCount ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">With rider / courier</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500">Delivered Orders</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-emerald-400">
            {summary?.deliveredCount ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500 font-mono-tabular">
            +{summary?.posCounterOrdersCount ?? 0} in-store POS
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center border border-zinc-800 bg-[#111114] p-0.5 text-xs">
          {(
            [
              { id: 'all', label: `All Online (${summary?.totalOnlineOrders ?? 0})` },
              { id: 'pending', label: `Awaiting (${summary?.pendingDispatchCount ?? 0})` },
              {
                id: 'in_transit',
                label: `In Transit / Ready (${
                  (summary?.packedOrReadyCount ?? 0) + (summary?.outForDeliveryCount ?? 0)
                })`,
              },
              { id: 'delivered', label: `Delivered (${summary?.deliveredCount ?? 0})` },
              {
                id: 'pos_counter',
                label: `In-Store Counter (${summary?.posCounterOrdersCount ?? 0})`,
              },
            ] as Array<{ id: OrdersTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order ref, customer, address..."
            aria-label="Search orders and deliveries"
            className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] pl-8 pr-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      </div>

      {/* Main Content */}
      {activeTab === 'pos_counter' ? (
        <section className="border border-zinc-800 bg-[#111114]">
          <div className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              In-Store Counter Pickup Orders ({filteredPosSales.length})
            </h2>
            <span className="text-xs text-zinc-400">Fulfilled immediately at Boutique POS</span>
          </div>
          {filteredPosSales.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No in-store POS orders match this search.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-[#0D0D10] text-[11px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-6 py-3 font-medium">Receipt #</th>
                    <th className="px-6 py-3 font-medium">Customer</th>
                    <th className="px-6 py-3 font-medium">Items</th>
                    <th className="px-6 py-3 font-medium">Method</th>
                    <th className="px-6 py-3 font-medium text-right">Total</th>
                    <th className="px-6 py-3 font-medium">Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {filteredPosSales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-[#16161B]/60">
                      <td className="px-6 py-3.5 font-mono-tabular text-[#D4AF37] whitespace-nowrap">
                        <div>{sale.receiptNumber}</div>
                        <div className="text-[10px] text-zinc-500">
                          {new Date(sale.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-zinc-100">
                        <div>{sale.customerName}</div>
                        {sale.customerPhone && (
                          <div className="text-[11px] font-mono-tabular text-zinc-400">
                            {sale.customerPhone}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-zinc-300 max-w-xs">
                        {sale.items
                          .map((i) => `${i.productName} (${i.size}/${i.colour}) ×${i.quantity}`)
                          .join(', ')}
                      </td>
                      <td className="px-6 py-3.5 text-zinc-300 whitespace-nowrap">
                        {formatPaymentMethodLabel(sale.paymentMethod)}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono-tabular font-semibold text-[#F3E5AB] whitespace-nowrap">
                        {formatZmw(sale.totalZmw, settings.currencySymbol)}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 border border-emerald-500/40 bg-emerald-950/30 px-2 py-0.5 text-[11px] text-emerald-300">
                          <ShoppingBag className="h-3 w-3" />
                          <span>Counter Handed Over</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
          {loading && !data ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              Loading orders &amp; delivery queue...
            </div>
          ) : filteredOnlineOrders.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Package className="h-7 w-7 text-zinc-500 mx-auto" />
              <p className="text-sm font-medium text-zinc-200">
                No orders match this fulfillment filter
              </p>
              <p className="text-xs text-zinc-500">
                Online storefront orders appear here as soon as customers check out.
              </p>
            </div>
          ) : (
            filteredOnlineOrders.map((order) => {
              const statusMeta = getDeliveryStatusMeta(order.deliveryStatus || 'pending');
              const isPaid = order.paymentStatus === 'paid';
              const isEditing = editingOrderRef === order.orderRef;
              const customerWaText = `Hello ${order.customerName}, update on your ${settings.businessName} order ${order.orderRef}: Status is now "${statusMeta.label}"${
                order.courierName ? ` via ${order.courierName}` : ''
              }${order.trackingNumber ? ` (Tracking: ${order.trackingNumber})` : ''}.`;
              const customerWaUrl = order.customerPhone
                ? buildWhatsAppUrl(order.customerPhone, customerWaText)
                : null;

              return (
                <div key={order.id} className="p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-semibold text-[#D4AF37]">
                          {order.orderRef}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
                        >
                          <Truck className="h-3 w-3" />
                          <span>{statusMeta.label}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-medium ${
                            isPaid
                              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                              : 'border-amber-500/40 bg-amber-950/20 text-amber-300'
                          }`}
                        >
                          {isPaid ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          <span>
                            {isPaid ? 'Paid' : `Payment ${order.paymentStatus}`}
                          </span>
                        </span>
                        <span className="font-mono-tabular font-semibold text-[#F3E5AB]">
                          {formatZmw(order.totalZmw, settings.currencySymbol)}
                        </span>
                      </div>

                      <p className="text-xs text-zinc-100">
                        <span className="font-medium">{order.customerName}</span>
                        {order.customerPhone ? (
                          <span className="font-mono-tabular text-zinc-400">
                            {' '}
                            · {order.customerPhone}
                          </span>
                        ) : null}
                      </p>

                      <p className="text-xs text-zinc-300 flex items-start gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                        <span>{order.deliveryAddress}</span>
                      </p>

                      <p className="text-[11px] text-zinc-400">
                        {order.items
                          .map((i) => `${i.productName} (${i.size}/${i.colour}) ×${i.quantity}`)
                          .join(', ')}
                      </p>

                      {(order.courierName || order.trackingNumber || order.deliveryNotes) && (
                        <div className="pt-1 flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                          {order.courierName && (
                            <span>
                              Courier: <strong className="text-zinc-200">{order.courierName}</strong>
                            </span>
                          )}
                          {order.trackingNumber && (
                            <span className="font-mono-tabular">
                              Tracking:{' '}
                              <strong className="text-[#F3E5AB]">{order.trackingNumber}</strong>
                            </span>
                          )}
                          {order.deliveryNotes && <span>Notes: {order.deliveryNotes}</span>}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() =>
                            isEditing ? setEditingOrderRef(null) : startEditing(order)
                          }
                          className="min-h-[36px] inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 cursor-pointer whitespace-nowrap"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          <span>{isEditing ? 'Cancel Edit' : 'Update Delivery'}</span>
                        </button>
                      )}

                      {customerWaUrl && (
                        <a
                          href={customerWaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] inline-flex items-center gap-1.5 border border-emerald-500/50 bg-emerald-950/30 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:border-emerald-400 whitespace-nowrap"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>WhatsApp Customer</span>
                        </a>
                      )}

                      <span className="font-mono-tabular text-[11px] text-zinc-500">
                        {new Date(order.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {isEditing && canManage && (
                    <div className="border border-[#D4AF37]/30 bg-[#09090B] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          Fulfillment Stage
                        </label>
                        <select
                          value={editStatus}
                          onChange={(e) =>
                            setEditStatus(e.target.value as OrderDeliveryStatus)
                          }
                          className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                        >
                          {DELIVERY_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          Rider / Courier Name
                        </label>
                        <input
                          type="text"
                          value={editCourier}
                          onChange={(e) => setEditCourier(e.target.value)}
                          placeholder="e.g. Lusaka Express / In-House Rider"
                          className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          Tracking / Waybill #
                        </label>
                        <input
                          type="text"
                          value={editTracking}
                          onChange={(e) => setEditTracking(e.target.value)}
                          placeholder="Optional tracking ref"
                          className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          Dispatch Notes
                        </label>
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Gate code, pickup time, etc."
                          className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-between gap-3 pt-1">
                        <p className="text-[11px] text-zinc-500">
                          Saving dispatches an automatic order-update notification to subscribed
                          Website &amp; Android App customers.
                        </p>
                        <button
                          type="button"
                          disabled={savingOrderRef === order.orderRef || !isOnline}
                          onClick={() => void handleSaveDelivery(order.orderRef)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-4 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>
                            {savingOrderRef === order.orderRef
                              ? 'Updating...'
                              : 'Save & Notify Customer'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}
    </div>
  );
};
