import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MessageCircle,
  Package,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { PublicOnlineOrderPayload } from '../types.ts';
import { fetchPublicOnlineOrder, formatZmw } from '../lib/api.ts';
import { formatPaymentMethodLabel } from '../lib/whatsapp.ts';

export interface SavedCustomerOrderRef {
  orderRef: string;
  paymentToken: string;
  createdAt: string;
  totalZmw?: number;
}

interface StorefrontMyOrdersSectionProps {
  savedOrders: SavedCustomerOrderRef[];
  currencySymbol: string;
  prefillOrderRef?: string;
  prefillToken?: string;
  onSaveOrderRef: (entry: SavedCustomerOrderRef) => void;
  onRemoveSavedOrder: (orderRef: string) => void;
  onOpenPaymentLink?: (orderRef: string, token: string) => void;
}

export const StorefrontMyOrdersSection: React.FC<StorefrontMyOrdersSectionProps> = ({
  savedOrders,
  currencySymbol,
  prefillOrderRef = '',
  prefillToken = '',
  onSaveOrderRef,
  onRemoveSavedOrder,
  onOpenPaymentLink,
}) => {
  const [lookupRef, setLookupRef] = useState(prefillOrderRef);
  const [lookupToken, setLookupToken] = useState(prefillToken);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupOrder, setLookupOrder] = useState<PublicOnlineOrderPayload | null>(null);

  const [orderDetailsMap, setOrderDetailsMap] = useState<
    Record<string, PublicOnlineOrderPayload | { error: string }>
  >({});
  const [refreshingAll, setRefreshingAll] = useState(false);

  useEffect(() => {
    if (prefillOrderRef) setLookupRef(prefillOrderRef);
    if (prefillToken) setLookupToken(prefillToken);
  }, [prefillOrderRef, prefillToken]);

  const refreshSavedOrders = useCallback(async () => {
    if (savedOrders.length === 0) {
      setOrderDetailsMap({});
      return;
    }
    setRefreshingAll(true);
    const nextMap: Record<string, PublicOnlineOrderPayload | { error: string }> = {};
    await Promise.all(
      savedOrders.map(async (item) => {
        try {
          const res = await fetchPublicOnlineOrder(item.orderRef, item.paymentToken);
          nextMap[item.orderRef] = res.order;
        } catch (err: any) {
          nextMap[item.orderRef] = {
            error: err?.message || 'Unable to load order details.',
          };
        }
      })
    );
    setOrderDetailsMap(nextMap);
    setRefreshingAll(false);
  }, [savedOrders]);

  useEffect(() => {
    void refreshSavedOrders();
  }, [refreshSavedOrders]);

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let ref = lookupRef.trim();
    let tok = lookupToken.trim();

    if (ref.includes('order=')) {
      try {
        const parsedUrl = new URL(ref, window.location.origin);
        ref = parsedUrl.searchParams.get('order')?.trim() || ref;
        tok = parsedUrl.searchParams.get('token')?.trim() || tok;
      } catch {
        // Keep raw ref
      }
    }

    if (!ref || !tok) {
      setLookupError('Enter both your Order Reference and Payment Token from your payment link.');
      return;
    }

    setLookupLoading(true);
    setLookupError(null);
    setLookupOrder(null);
    try {
      const res = await fetchPublicOnlineOrder(ref.toUpperCase(), tok);
      setLookupOrder(res.order);
      onSaveOrderRef({
        orderRef: res.order.orderRef,
        paymentToken: tok,
        createdAt: res.order.createdAt,
        totalZmw: res.order.totalZmw,
      });
    } catch (err: any) {
      setLookupError(err?.message || 'Order not found or invalid payment token.');
    } finally {
      setLookupLoading(false);
    }
  };

  const renderOrderCard = (
    order: PublicOnlineOrderPayload,
    token: string,
    removable: boolean
  ) => {
    const statusBadgeClass =
      order.paymentStatus === 'paid'
        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
        : order.paymentStatus === 'processing'
          ? 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#F3E5AB]'
          : order.paymentStatus === 'failed'
            ? 'border-red-500/40 bg-red-950/30 text-red-300'
            : 'border-amber-500/40 bg-amber-950/20 text-amber-200';

    return (
      <div
        key={order.orderRef}
        className="border border-zinc-800 bg-[#111114] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800/80 pb-3">
          <div>
            <p className="font-mono-tabular text-sm font-semibold text-[#D4AF37]">
              {order.orderRef}
            </p>
            <p className="text-xs text-zinc-400 mt-0.5">
              {order.customerName} · {new Date(order.createdAt).toLocaleString()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 text-[11px] font-medium border capitalize ${statusBadgeClass}`}
            >
              {order.paymentStatus}
            </span>
            {removable && (
              <button
                type="button"
                onClick={() => onRemoveSavedOrder(order.orderRef)}
                aria-label={`Remove ${order.orderRef} from device history`}
                className="p-1.5 text-zinc-500 hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5 text-xs">
          {order.items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 text-zinc-300">
              <span className="truncate">
                {item.quantity}x {item.productName} ({item.size} · {item.colour})
              </span>
              <span className="font-mono-tabular text-zinc-200 shrink-0">
                {formatZmw(item.lineTotalZmw, currencySymbol)}
              </span>
            </div>
          ))}
        </div>

        <div className="border-t border-zinc-800/80 pt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div>
              <span className="text-zinc-400">
                {formatPaymentMethodLabel(order.paymentMethod)}
                {order.linkedReceiptNumber ? ` · Receipt ${order.linkedReceiptNumber}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-zinc-400">
                Fulfillment:{' '}
                <strong className="text-[#F3E5AB] capitalize">
                  {(order.deliveryStatus || 'pending').replace(/_/g, ' ')}
                </strong>
              </span>
              {order.courierName && (
                <span className="text-zinc-400">· Courier: {order.courierName}</span>
              )}
              {order.trackingNumber && (
                <span className="font-mono-tabular text-zinc-300">
                  · Tracking: {order.trackingNumber}
                </span>
              )}
            </div>
          </div>
          <p className="font-mono-tabular text-base font-semibold text-[#D4AF37]">
            {formatZmw(order.totalZmw, currencySymbol)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {order.paymentStatus !== 'paid' && onOpenPaymentLink && (
            <button
              type="button"
              onClick={() => onOpenPaymentLink(order.orderRef, token)}
              className="min-h-[38px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Complete Payment</span>
            </button>
          )}
          <a
            href={order.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] inline-flex items-center gap-1.5 border border-emerald-500/50 bg-emerald-950/30 px-3.5 py-1.5 text-xs font-medium text-emerald-300 hover:border-emerald-400"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>WhatsApp Order Support</span>
          </a>
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <div className="border border-zinc-800 bg-[#111114] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#D4AF37] mb-1">Order Tracking</p>
            <h2 className="font-display text-xl font-semibold text-zinc-50">
              My Orders &amp; Receipt Lookup
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Track orders placed on this device or look up any InnoWear order using its reference and payment token.
            </p>
          </div>
          {savedOrders.length > 0 && (
            <button
              type="button"
              disabled={refreshingAll}
              onClick={() => void refreshSavedOrders()}
              className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingAll ? 'animate-spin' : ''}`} />
              <span>Refresh Orders</span>
            </button>
          )}
        </div>

        <form onSubmit={handleLookupSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-medium text-zinc-300 mb-1">
              Order Reference (or Full Payment Link)
            </label>
            <input
              type="text"
              value={lookupRef}
              onChange={(e) => setLookupRef(e.target.value)}
              placeholder="e.g. IW-ORD-..."
              className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] font-medium text-zinc-300 mb-1">
              Payment Token
            </label>
            <input
              type="text"
              value={lookupToken}
              onChange={(e) => setLookupToken(e.target.value)}
              placeholder="Paste token from link"
              className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={lookupLoading}
              className="min-h-[40px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
            >
              {lookupLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              <span>Track Order</span>
            </button>
          </div>
        </form>

        {lookupError && (
          <div className="border border-red-500/40 bg-red-950/30 px-4 py-2.5 text-xs text-red-200">
            {lookupError}
          </div>
        )}
      </div>

      {lookupOrder && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Lookup Result
          </p>
          {renderOrderCard(lookupOrder, lookupToken.trim(), false)}
        </div>
      )}

      {savedOrders.length === 0 ? (
        <div className="border border-zinc-800 bg-[#111114] p-10 text-center space-y-2">
          <Package className="h-8 w-8 text-zinc-500 mx-auto" />
          <p className="text-sm font-medium text-zinc-200">No recent orders on this device yet</p>
          <p className="text-xs text-zinc-500">
            Orders you place in the Shopping Cart will automatically appear here for real-time tracking.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {savedOrders.map((entry) => {
            const detail = orderDetailsMap[entry.orderRef];
            if (!detail) {
              return (
                <div
                  key={entry.orderRef}
                  className="border border-zinc-800 bg-[#111114] p-5 flex items-center gap-3 text-xs text-zinc-400"
                >
                  <Clock className="h-4 w-4 text-[#D4AF37] shrink-0" />
                  <span>Loading order {entry.orderRef}...</span>
                </div>
              );
            }
            if ('error' in detail) {
              return (
                <div
                  key={entry.orderRef}
                  className="border border-zinc-800 bg-[#111114] p-5 flex items-center justify-between gap-3 text-xs text-zinc-400"
                >
                  <span>
                    {entry.orderRef}: {detail.error}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveSavedOrder(entry.orderRef)}
                    className="p-1.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            }
            return renderOrderCard(detail, entry.paymentToken, true);
          })}
        </div>
      )}
    </section>
  );
};
