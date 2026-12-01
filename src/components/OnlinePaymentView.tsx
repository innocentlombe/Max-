import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  MessageCircle,
  Receipt,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { PublicOnlineOrderPayload } from '../types.ts';
import {
  fetchPublicOnlineOrder,
  formatZmw,
  initiatePublicOnlinePayment,
} from '../lib/api.ts';
import { formatPaymentMethodLabel } from '../lib/whatsapp.ts';
import { ThemeToggle } from './ThemeToggle.tsx';
import {
  OnlinePaymentCheckoutFields,
  validatePaymentMethodInput,
  type PaymentMethodFormState,
} from './OnlinePaymentCheckoutFields.tsx';

interface OnlinePaymentViewProps {
  orderRef: string;
  token: string;
  onOpenStorefront: () => void;
}

export const OnlinePaymentView: React.FC<OnlinePaymentViewProps> = ({
  orderRef,
  token,
  onOpenStorefront,
}) => {
  const [order, setOrder] = useState<PublicOnlineOrderPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [paymentForm, setPaymentForm] = useState<PaymentMethodFormState>({
    paymentMethod: 'airtel_money',
    mobileNumber: '',
    cardHolderName: '',
    cardNumber: '',
    cardExpiry: '',
    cardCvc: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const gatewayTxId = useMemo(() => {
    if (typeof window === 'undefined') return undefined;
    const params = new URLSearchParams(window.location.search);
    const val = (params.get('transaction_id') || params.get('session_id') || '').trim();
    return val || undefined;
  }, []);

  const loadOrder = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const res = await fetchPublicOnlineOrder(orderRef, token, gatewayTxId);
        setOrder(res.order);
        if (!silent) {
          setPaymentForm((prev) => ({
            ...prev,
            paymentMethod: res.order.paymentMethod || prev.paymentMethod,
            mobileNumber: prev.mobileNumber || res.order.customerPhone || '',
            cardHolderName: prev.cardHolderName || res.order.customerName || '',
          }));
        }
      } catch (err: any) {
        if (!silent) {
          setLoadError(err?.message || 'Unable to verify this payment link.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [orderRef, token, gatewayTxId]
  );

  useEffect(() => {
    loadOrder(false);
  }, [loadOrder]);

  // Poll automatically while processing or pending until automatic confirmation finishes
  useEffect(() => {
    if (!order || order.paymentStatus === 'paid' || order.paymentStatus === 'failed') {
      return;
    }
    const intervalMs =
      order.paymentStatus === 'processing'
        ? order.gatewayProvider === 'innowear_instant'
          ? 900
          : 1800
        : 3500;
    const timer = window.setInterval(() => {
      loadOrder(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [order, loadOrder]);

  const handlePayNow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || submitting) return;

    const validation = validatePaymentMethodInput(
      paymentForm,
      order.customerPhone,
      order.liveGatewayEnabled
    );
    if (!validation.valid || !validation.payload) {
      setFormError(validation.error || 'Please check your payment details.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const res = await initiatePublicOnlinePayment(order.orderRef, {
        token,
        ...validation.payload,
      });
      setOrder(res.order);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to process payment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090B]/95 backdrop-blur px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#D4AF37]/60 bg-[#111114] text-[#D4AF37] font-display text-sm font-semibold">
            IW
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm sm:text-base font-semibold text-zinc-50 truncate">
              {order?.business.businessName || 'InnoWear'} Payment Checkout
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              Secure WhatsApp Payment Link · Automatic Confirmation
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <ThemeToggle variant="compact" />
          <button
            type="button"
            onClick={onOpenStorefront}
            className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Store</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="border border-zinc-800 bg-[#111114] p-8 flex items-center justify-center gap-3 text-sm text-zinc-300">
            <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" />
            <span>Verifying payment link for {orderRef}...</span>
          </div>
        ) : loadError || !order ? (
          <div className="border border-red-500/40 bg-red-950/30 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h1 className="font-display text-lg font-semibold text-red-200">
                  Payment Link Unavailable
                </h1>
                <p className="text-xs text-red-200/90 leading-relaxed">
                  {loadError || 'This payment link is invalid or could not be found.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenStorefront}
              className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return to Online Store</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Status Banner */}
            {order.paymentStatus === 'paid' ? (
              <section className="border border-emerald-500/40 bg-emerald-950/25 p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
                      Automatic Payment Confirmation
                    </p>
                    <h1 className="font-display text-2xl font-semibold text-zinc-50">
                      Payment Confirmed
                    </h1>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Thank you, {order.customerName}. Your payment of{' '}
                      <span className="font-mono-tabular font-semibold text-emerald-300">
                        {formatZmw(order.totalZmw, order.business.currencySymbol)}
                      </span>{' '}
                      via {formatPaymentMethodLabel(order.paymentMethod)} has been confirmed and
                      your order is queued for fulfillment.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-emerald-500/20 pt-4 text-xs">
                  <div>
                    <p className="text-zinc-400">Receipt Number</p>
                    <p className="font-mono-tabular font-semibold text-zinc-100 mt-0.5">
                      {order.linkedReceiptNumber || order.orderRef}
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-400">Payment Reference</p>
                    <p className="font-mono-tabular font-semibold text-zinc-100 mt-0.5">
                      {order.paymentReference || 'Confirmed'}
                    </p>
                  </div>
                  <div>
                    <p className="text-zinc-400">Paid Account</p>
                    <p className="font-mono-tabular font-semibold text-zinc-100 mt-0.5">
                      {order.payerAccount || formatPaymentMethodLabel(order.paymentMethod)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <a
                    href={order.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Send Paid Confirmation on WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={onOpenStorefront}
                    className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
                  >
                    <span>Continue Shopping</span>
                  </button>
                </div>
              </section>
            ) : order.paymentStatus === 'processing' ? (
              <section className="border border-[#D4AF37]/50 bg-[#111114] p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <Loader2 className="h-5 w-5 animate-spin text-[#D4AF37] shrink-0 mt-0.5" />
                    <div>
                      <h1 className="font-display text-lg font-semibold text-zinc-50">
                        {order.checkoutUrl
                          ? 'Complete Payment on Secure Gateway Page'
                          : order.liveGatewayEnabled
                            ? 'Confirming Gateway Payment...'
                            : 'Awaiting Admin Payment Confirmation'}
                      </h1>
                      <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                        {order.checkoutUrl
                          ? 'Open the encrypted payment page below to authorize your payment. This screen updates automatically as soon as payment settles.'
                          : order.liveGatewayEnabled
                            ? `Verifying ${formatPaymentMethodLabel(order.paymentMethod)} transaction ${order.paymentReference} and reserving your items.`
                            : `Your ${formatPaymentMethodLabel(order.paymentMethod)} reference ${order.paymentReference} is recorded and awaiting confirmation by the InnoWear Admin.`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadOrder(true)}
                    className="min-h-[34px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer shrink-0"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Check Now</span>
                  </button>
                </div>

                {order.checkoutUrl && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <a
                      href={order.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>Open Secure Payment Page</span>
                    </a>
                    <span className="text-[11px] text-zinc-400">
                      Ref: <span className="font-mono-tabular text-zinc-200">{order.paymentReference}</span>
                    </span>
                  </div>
                )}
              </section>
            ) : null}

            {/* Order Summary + Payment Form Grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              <section className="md:col-span-6 border border-zinc-800 bg-[#111114] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-[#D4AF37]" />
                    <h2 className="font-display text-base font-semibold text-zinc-100">
                      Order {order.orderRef}
                    </h2>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[11px] font-medium border ${
                      order.paymentStatus === 'paid'
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-400'
                        : order.paymentStatus === 'processing'
                          ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3E5AB]'
                          : order.paymentStatus === 'failed'
                            ? 'border-red-500/40 bg-red-950/30 text-red-300'
                            : 'border-amber-500/40 bg-amber-950/20 text-amber-300'
                    }`}
                  >
                    {order.paymentStatus === 'paid'
                      ? 'Paid & Confirmed'
                      : order.paymentStatus === 'processing'
                        ? 'Confirming...'
                        : order.paymentStatus === 'failed'
                          ? 'Failed'
                          : 'Awaiting Payment'}
                  </span>
                </div>

                <div className="space-y-1 text-xs text-zinc-400">
                  <p>
                    Customer: <span className="text-zinc-100 font-medium">{order.customerName}</span>
                  </p>
                  {order.customerPhone && (
                    <p>
                      Phone:{' '}
                      <span className="font-mono-tabular text-zinc-200">{order.customerPhone}</span>
                    </p>
                  )}
                  <p>
                    Delivery / Pickup:{' '}
                    <span className="text-zinc-200">{order.deliveryAddress}</span>
                  </p>
                </div>

                <div className="divide-y divide-zinc-800/80 border-t border-zinc-800 pt-2">
                  {order.items.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <p className="font-medium text-zinc-100">{item.productName}</p>
                        <p className="text-[11px] text-zinc-400">
                          {item.size} · {item.colour} × {item.quantity}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-zinc-200 shrink-0">
                        {formatZmw(item.lineTotalZmw, order.business.currencySymbol)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-zinc-800 pt-3 flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-400">Total Payable</span>
                  <span className="font-mono-tabular text-xl font-semibold text-[#D4AF37]">
                    {formatZmw(order.totalZmw, order.business.currencySymbol)}
                  </span>
                </div>
              </section>

              {order.paymentStatus !== 'paid' && (
                <section className="md:col-span-6 border border-zinc-800 bg-[#111114] p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
                      <h2 className="font-display text-base font-semibold text-zinc-100">
                        Complete Payment
                      </h2>
                    </div>
                    <Lock className="h-3.5 w-3.5 text-zinc-500" />
                  </div>

                  {order.paymentStatus === 'failed' && (
                    <div className="border border-red-500/40 bg-red-950/30 px-3 py-2.5 text-xs text-red-200">
                      Previous confirmation attempt could not be completed (stock availability changed
                      or authorization failed). Please verify and retry or contact the store.
                    </div>
                  )}

                  <form onSubmit={handlePayNow} className="space-y-4">
                    <OnlinePaymentCheckoutFields
                      value={paymentForm}
                      onChange={setPaymentForm}
                      disabled={submitting || order.paymentStatus === 'processing'}
                      liveHostedCardRedirect={order.liveGatewayEnabled}
                    />

                    {formError && (
                      <div className="border border-red-500/40 bg-red-950/30 px-3 py-2 text-[11px] text-red-200">
                        {formError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting || order.paymentStatus === 'processing'}
                      className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {submitting || order.paymentStatus === 'processing' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Processing & Confirming...</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>
                            Pay {formatZmw(order.totalZmw, order.business.currencySymbol)} Now
                          </span>
                        </>
                      )}
                    </button>
                  </form>
                </section>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
