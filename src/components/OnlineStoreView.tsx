import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  MessageCircle,
  Package,
  RefreshCw,
  Star,
} from 'lucide-react';
import type {
  AuditLog,
  BusinessSettings,
  ProductWithVariants,
  StaffOnlineOrderSummary,
} from '../types.ts';
import {
  fetchOnlineOrders,
  fetchProducts,
  formatZmw,
  verifyStaffOnlinePayment,
} from '../lib/api.ts';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppPaymentLinkMessage,
  buildWhatsAppUrl,
  formatPaymentMethodLabel,
  formatWhatsAppDisplayNumber,
} from '../lib/whatsapp.ts';

interface OnlineStoreViewProps {
  settings: BusinessSettings;
  isOwner: boolean;
  isOnline: boolean;
  auditLogs: AuditLog[];
  onOpenPublicStorefront: () => void;
  onOpenSettings: () => void;
  onOpenFeedback?: () => void;
  onPaymentConfirmed?: () => void;
}

export const OnlineStoreView: React.FC<OnlineStoreViewProps> = ({
  settings,
  isOwner,
  isOnline,
  onOpenPublicStorefront,
  onOpenSettings,
  onOpenFeedback,
  onPaymentConfirmed,
}) => {
  const [products, setProducts] = useState<ProductWithVariants[]>([]);
  const [onlineOrders, setOnlineOrders] = useState<StaffOnlineOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedStoreUrl, setCopiedStoreUrl] = useState(false);
  const [copiedProductId, setCopiedProductId] = useState<number | null>(null);
  const [copiedOrderRef, setCopiedOrderRef] = useState<string | null>(null);
  const [confirmingOrderRef, setConfirmingOrderRef] = useState<string | null>(null);
  const [manualPromptRef, setManualPromptRef] = useState<string | null>(null);
  const [confirmMessage, setConfirmMessage] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const storefrontUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/store` : '/store';

  const loadStoreData = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [productsRes, ordersRes] = await Promise.all([
        fetchProducts(),
        fetchOnlineOrders(40),
      ]);
      setProducts(productsRes.products);
      setOnlineOrders(ordersRes.orders);
    } catch (err: any) {
      setError(err?.message || 'Unable to load storefront data.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    loadStoreData();
  }, [loadStoreData]);

  const handleCopyStoreUrl = async () => {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(storefrontUrl);
      setCopiedStoreUrl(true);
      setTimeout(() => setCopiedStoreUrl(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyPaymentLink = async (orderRef: string, paymentLink: string) => {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(paymentLink);
      setCopiedOrderRef(orderRef);
      setTimeout(() => setCopiedOrderRef(null), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyProductLink = async (product: ProductWithVariants) => {
    if (!navigator.clipboard) return;
    const firstVariant =
      product.variants.find((v) => v.stockQty > 0) || product.variants[0];
    const url = firstVariant
      ? buildWhatsAppUrl(
          settings.phone,
          buildWhatsAppOrderMessage({
            businessName: settings.businessName,
            currencySymbol: settings.currencySymbol,
            customerName: 'Online Customer',
            deliveryAddress: 'Store Pickup / Delivery',
            items: [
              {
                productName: product.name,
                size: firstVariant.size,
                colour: firstVariant.colour,
                quantity: 1,
                unitPriceZmw: product.sellingPriceZmw,
              },
            ],
          })
        )
      : storefrontUrl;

    try {
      await navigator.clipboard.writeText(url);
      setCopiedProductId(product.id);
      setTimeout(() => setCopiedProductId(null), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleConfirmOrderPayment = async (orderRef: string, manualConfirm = false) => {
    if (!isOwner || confirmingOrderRef || !isOnline) return;
    setConfirmingOrderRef(orderRef);
    setConfirmMessage(null);
    try {
      const res = await verifyStaffOnlinePayment(orderRef, manualConfirm);
      if (res.verified) {
        setManualPromptRef(null);
        onPaymentConfirmed?.();
      } else if (res.canManualConfirm) {
        setManualPromptRef(orderRef);
      }
      setConfirmMessage({
        type: res.verified ? 'success' : res.status === 'failed' ? 'error' : 'info',
        text: res.message,
      });
      await loadStoreData();
    } catch (err: any) {
      setConfirmMessage({
        type: 'error',
        text: err?.message || `Unable to confirm payment for ${orderRef}.`,
      });
    } finally {
      setConfirmingOrderRef(null);
    }
  };

  const paidOrdersCount = onlineOrders.filter((o) => o.paymentStatus === 'paid').length;
  const pendingOrdersCount = onlineOrders.filter(
    (o) => o.paymentStatus === 'pending' || o.paymentStatus === 'processing'
  ).length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-800 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-medium">
            <CreditCard className="h-3.5 w-3.5" />
            <span>Online Store · Website Checkout & WhatsApp Payment Links</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            Online Storefront & Auto-Confirmed Payments
          </h1>
          <p className="text-sm text-zinc-400">
            Customers pay directly on the website or receive a WhatsApp payment link connected to{' '}
            <span className="font-mono-tabular text-zinc-200">
              {formatWhatsAppDisplayNumber(settings.phone)}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isOwner && onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="min-h-[40px] inline-flex items-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Star className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Customer Feedback</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenPublicStorefront}
            className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Open Customer Storefront</span>
          </button>
          <a
            href={storefrontUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#111114] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 transition-colors whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>New Tab</span>
          </a>
        </div>
      </div>

      {/* Store Link & WhatsApp Number Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 border border-zinc-800 bg-[#111114] p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Shareable Customer Storefront Link
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Share this link on WhatsApp Status, Instagram, or Facebook. Customers can pay directly
            on the website or generate a WhatsApp payment link with automatic payment confirmation.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              readOnly
              value={storefrontUrl}
              aria-label="Public online store link"
              className="min-h-[40px] flex-1 border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-xs text-zinc-200 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCopyStoreUrl}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedStoreUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedStoreUrl ? 'Copied Link' : 'Copy Store Link'}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 border border-zinc-800 bg-[#111114] p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-1.5">
            <p className="text-xs text-zinc-400">Receiving WhatsApp Number</p>
            <p className="font-mono-tabular text-xl font-semibold text-[#D4AF37]">
              {formatWhatsAppDisplayNumber(settings.phone)}
            </p>
            <p className="text-xs text-zinc-500">
              {paidOrdersCount} confirmed · {pendingOrdersCount} awaiting payment
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="self-start text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer"
            >
              Change WhatsApp Number in Settings →
            </button>
          )}
        </div>
      </section>

      {/* Live Online Orders & Payment Links */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-100">
              Online Orders & Payment Confirmations ({onlineOrders.length})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Automatic payment confirmation updates stock, receipts, and payment status in real
              time.
            </p>
          </div>
          <button
            type="button"
            onClick={loadStoreData}
            disabled={!isOnline || loading}
            className="min-h-[36px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {confirmMessage && (
          <div
            className={`border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
              confirmMessage.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                : confirmMessage.type === 'error'
                  ? 'border-red-500/40 bg-red-950/30 text-red-200'
                  : 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3E5AB]'
            }`}
          >
            <span>{confirmMessage.text}</span>
            <button
              type="button"
              onClick={() => setConfirmMessage(null)}
              className="text-[11px] underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
          {onlineOrders.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              No online orders placed yet. Share your storefront link above to accept website and
              WhatsApp link payments.
            </div>
          ) : (
            onlineOrders.map((order) => {
              const isPaid = order.paymentStatus === 'paid';
              const isProcessing = order.paymentStatus === 'processing';
              const fallbackCustomerWaUrl = buildWhatsAppUrl(
                order.customerPhone || settings.phone,
                buildWhatsAppPaymentLinkMessage({
                  businessName: settings.businessName,
                  currencySymbol: settings.currencySymbol,
                  orderRef: order.orderRef,
                  customerName: order.customerName,
                  totalZmw: order.totalZmw,
                  paymentLink: order.paymentLink,
                  itemsCount: order.items.reduce((s, i) => s + i.quantity, 0),
                })
              );

              return (
                <div
                  key={order.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-tabular font-semibold text-[#D4AF37]">
                        {order.orderRef}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[10px] font-semibold ${
                          isPaid
                            ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-400'
                            : isProcessing
                              ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3E5AB]'
                              : order.paymentStatus === 'failed'
                                ? 'border-red-500/40 bg-red-950/30 text-red-300'
                                : 'border-amber-500/40 bg-amber-950/20 text-amber-300'
                        }`}
                      >
                        {isPaid ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        <span>
                          {isPaid
                            ? 'Paid (Auto-Confirmed)'
                            : isProcessing
                              ? 'Confirming...'
                              : order.paymentStatus === 'failed'
                                ? 'Failed'
                                : 'Awaiting Payment'}
                        </span>
                      </span>
                      <span className="border border-zinc-800 bg-[#09090B] px-2 py-0.5 text-[10px] text-zinc-300">
                        {order.paymentOption === 'website' ? 'Website Checkout' : 'WhatsApp Link'}
                      </span>
                      <span className="text-zinc-400">
                        {formatPaymentMethodLabel(order.paymentMethod)}
                      </span>
                      {order.linkedReceiptNumber && (
                        <span className="font-mono-tabular text-[11px] text-emerald-400">
                          Receipt: {order.linkedReceiptNumber}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-zinc-200">
                      <span className="font-medium">{order.customerName}</span>
                      {order.customerPhone ? ` (${order.customerPhone})` : ''} ·{' '}
                      {order.deliveryAddress}
                    </p>

                    <p className="text-[11px] text-zinc-400">
                      {order.items
                        .map((i) => `${i.productName} (${i.size}/${i.colour}) ×${i.quantity}`)
                        .join(', ')}{' '}
                      —{' '}
                      <span className="font-mono-tabular font-semibold text-zinc-100">
                        {formatZmw(order.totalZmw, settings.currencySymbol)}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isPaid && isOwner && (
                      <>
                        <button
                          type="button"
                          disabled={confirmingOrderRef === order.orderRef || !isOnline}
                          onClick={() => handleConfirmOrderPayment(order.orderRef, false)}
                          className="min-h-[34px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3 py-1.5 text-[11px] font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {confirmingOrderRef === order.orderRef ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>Confirm Payment</span>
                        </button>

                        {manualPromptRef === order.orderRef && (
                          <button
                            type="button"
                            disabled={confirmingOrderRef === order.orderRef || !isOnline}
                            onClick={() => handleConfirmOrderPayment(order.orderRef, true)}
                            className="min-h-[34px] inline-flex items-center gap-1.5 border border-emerald-500/60 bg-emerald-950/40 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-900/50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Confirm Received Manually</span>
                          </button>
                        )}
                      </>
                    )}

                    {!isPaid && !isOwner && (
                      <span className="min-h-[34px] inline-flex items-center gap-1 border border-zinc-800 bg-[#09090B] px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 whitespace-nowrap">
                        <Lock className="h-3 w-3 text-[#D4AF37]" />
                        <span>Admin Only to Confirm</span>
                      </span>
                    )}

                    {!isPaid && (
                      <a
                        href={order.customerWhatsappUrl || fallbackCustomerWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] inline-flex items-center gap-1.5 border border-emerald-500/50 bg-emerald-950/30 px-3 py-1.5 text-[11px] font-medium text-emerald-300 hover:border-emerald-400 whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Send Payment Link</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyPaymentLink(order.orderRef, order.paymentLink)}
                      className="min-h-[34px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer whitespace-nowrap"
                    >
                      {copiedOrderRef === order.orderRef ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Link Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy Pay Link</span>
                        </>
                      )}
                    </button>

                    <span className="font-mono-tabular text-[11px] text-zinc-500">
                      {new Date(order.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Live Catalog & Direct WhatsApp Share Links */}
      <section className="space-y-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-100">
            Published Store Catalog ({products.length})
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Synced automatically with Inventory stock and {settings.currencyCode} pricing.
          </p>
        </div>

        {error ? (
          <div className="border border-red-500/40 bg-red-950/30 p-4 text-xs text-red-200">
            {error}
          </div>
        ) : products.length === 0 && !loading ? (
          <div className="border border-zinc-800 bg-[#111114] p-8 text-center space-y-2">
            <Package className="h-7 w-7 text-zinc-500 mx-auto" />
            <p className="text-xs text-zinc-400">
              No active products in catalog yet. Add products in Inventory to list them online.
            </p>
          </div>
        ) : (
          <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
            {products.map((product) => (
              <div
                key={product.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-zinc-100 truncate">
                      {product.name}
                    </span>
                    <span className="text-[11px] uppercase text-zinc-500">
                      {product.category}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 font-mono-tabular">
                    {formatZmw(product.sellingPriceZmw, settings.currencySymbol)} ·{' '}
                    {product.totalStock} units in stock ({product.variants.length} variants)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopyProductLink(product)}
                  className="min-h-[36px] inline-flex items-center justify-center gap-1.5 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  {copiedProductId === product.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>WhatsApp Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy WhatsApp Order Link</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
