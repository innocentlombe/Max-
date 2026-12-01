import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import type {
  BusinessSettings,
  PaymentsDashboardPayload,
  StaffOnlineOrderSummary,
} from '../types.ts';
import {
  fetchPaymentsDashboard,
  formatZmw,
  verifyStaffOnlinePayment,
} from '../lib/api.ts';
import { formatPaymentMethodLabel } from '../lib/whatsapp.ts';

interface PaymentsViewProps {
  settings: BusinessSettings;
  canVerifyPayments: boolean;
  isOnline: boolean;
  onPaymentConfirmed?: () => void;
}

type LedgerFilter = 'all' | 'online' | 'pos' | 'awaiting';

interface UnifiedLedgerRow {
  key: string;
  channel: 'online' | 'pos';
  reference: string;
  receiptNumber: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: string;
  payerAccount: string;
  gatewayProvider: string;
  status: 'paid' | 'pending' | 'processing' | 'failed';
  amountZmw: number;
  createdAt: string;
  onlineOrder?: StaffOnlineOrderSummary;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  settings,
  canVerifyPayments,
  isOnline,
  onPaymentConfirmed,
}) => {
  const [payload, setPayload] = useState<PaymentsDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<LedgerFilter>('all');
  const [verifyingRef, setVerifyingRef] = useState<string | null>(null);
  const [manualPromptRef, setManualPromptRef] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!isOnline) {
        setLoading(false);
        return;
      }
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await fetchPaymentsDashboard();
        setPayload(res);
      } catch (err: any) {
        if (!silent) {
          setError(err?.message || 'Unable to load payment reconciliation.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [isOnline]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleCopy = async (text: string, id: string) => {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleVerifyOrder = async (orderRef: string, manualConfirm = false) => {
    if (!canVerifyPayments || verifyingRef) return;
    setVerifyingRef(orderRef);
    setActionBanner(null);
    try {
      const res = await verifyStaffOnlinePayment(orderRef, manualConfirm);
      if (res.verified) {
        setManualPromptRef(null);
      } else if (res.canManualConfirm) {
        setManualPromptRef(orderRef);
      }
      setActionBanner({
        type: res.verified ? 'success' : res.status === 'failed' ? 'error' : 'info',
        text: res.message,
      });
      await loadData(true);
      if (res.verified && onPaymentConfirmed) {
        onPaymentConfirmed();
      }
    } catch (err: any) {
      setActionBanner({
        type: 'error',
        text: err?.message || `Unable to confirm ${orderRef}.`,
      });
    } finally {
      setVerifyingRef(null);
    }
  };

  const unifiedRows = useMemo<UnifiedLedgerRow[]>(() => {
    if (!payload) return [];

    const onlineRows: UnifiedLedgerRow[] = payload.onlineOrders.map((o) => ({
      key: `online-${o.id}`,
      channel: 'online',
      reference: o.orderRef,
      receiptNumber: o.linkedReceiptNumber,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      paymentMethod: o.paymentMethod,
      payerAccount: o.payerAccount || o.paymentReference,
      gatewayProvider: o.gatewayProvider,
      status: o.paymentStatus,
      amountZmw: o.totalZmw,
      createdAt: o.createdAt,
      onlineOrder: o,
    }));

    const posRows: UnifiedLedgerRow[] = payload.posSales.map((s) => ({
      key: `pos-${s.id}`,
      channel: 'pos',
      reference: s.receiptNumber,
      receiptNumber: s.receiptNumber,
      customerName: s.customerName || 'Walk-in Customer',
      customerPhone: s.customerPhone || '',
      paymentMethod: s.paymentMethod,
      payerAccount: s.cashierEmail,
      gatewayProvider: 'in_store_pos',
      status: 'paid',
      amountZmw: s.totalZmw,
      createdAt: s.createdAt,
    }));

    return [...onlineRows, ...posRows]
      .filter((row) => {
        if (filter === 'online') return row.channel === 'online';
        if (filter === 'pos') return row.channel === 'pos';
        if (filter === 'awaiting') {
          return row.status === 'pending' || row.status === 'processing';
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [payload, filter]);

  const gateway = payload?.gatewayStatus;
  const summary = payload?.summary;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header & Refresh */}
      <section className="border border-zinc-800 bg-[#111114] p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#D4AF37]">
            <CreditCard className="h-3.5 w-3.5" />
            <span>
              Live Payment Gateway & {settings.currencyCode} ({settings.currencySymbol}) Reconciliation
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-50">
            Payments & Settlements
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl leading-relaxed">
            Monitor Airtel Money Zambia, MTN MoMo, Card checkout, and in-store POS collections in{' '}
            {settings.currencyCode} with real-time gateway verification and WhatsApp payment links.
          </p>
        </div>

        <button
          type="button"
          disabled={!isOnline || loading}
          onClick={() => loadData(false)}
          className="min-h-[40px] inline-flex items-center justify-center gap-2 border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] disabled:opacity-50 cursor-pointer shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Ledger</span>
        </button>
      </section>

      {!isOnline && (
        <div className="border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
          Offline mode: live payment verification and webhook status require an internet connection.
        </div>
      )}

      {error && (
        <div className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {actionBanner && (
        <div
          className={`border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            actionBanner.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : actionBanner.type === 'error'
                ? 'border-red-500/40 bg-red-950/30 text-red-200'
                : 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3E5AB]'
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-[11px] underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Gateway Connection & Webhook Status */}
      {gateway && (
        <section className="border border-zinc-800 bg-[#111114] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
            <div className="flex items-start gap-3">
              <div
                className={`h-9 w-9 shrink-0 flex items-center justify-center border ${
                  gateway.liveGatewayEnabled
                    ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-400'
                    : 'border-amber-500/50 bg-amber-950/30 text-amber-300'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-semibold text-zinc-100">
                    Gateway Status:{' '}
                    {gateway.activeProvider === 'flutterwave'
                      ? 'Flutterwave Live (Zambia Mobile Money & Card)'
                      : gateway.activeProvider === 'stripe'
                        ? 'Stripe Live (Hosted Card Checkout)'
                        : 'Instant Preview Mode (Connect Live Keys to Charge Real Accounts)'}
                  </h2>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border ${
                      gateway.liveGatewayEnabled
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-400'
                        : 'border-amber-500/40 bg-amber-950/20 text-amber-300'
                    }`}
                  >
                    {gateway.liveGatewayEnabled ? 'Live Active' : 'Preview Mode'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  {gateway.liveGatewayEnabled
                    ? 'Customer checkouts invoke the live payment processor, verify returned amounts in ZMW, and reconcile incoming webhooks automatically.'
                    : 'Set server-side FLW_SECRET_KEY & FLW_WEBHOOK_HASH (for Airtel Money, MTN MoMo & Cards in ZMW) or STRIPE_SECRET_KEY & STRIPE_WEBHOOK_SECRET in your environment variables to switch from instant preview to live billing.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px] shrink-0">
              <span
                className={`border px-2.5 py-1 ${
                  gateway.flutterwaveConfigured
                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                    : 'border-zinc-800 bg-[#09090B] text-zinc-400'
                }`}
              >
                Flutterwave: {gateway.flutterwaveConfigured ? 'Connected' : 'Not Set'}
              </span>
              <span
                className={`border px-2.5 py-1 ${
                  gateway.stripeConfigured
                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                    : 'border-zinc-800 bg-[#09090B] text-zinc-400'
                }`}
              >
                Stripe: {gateway.stripeConfigured ? 'Connected' : 'Not Set'}
              </span>
              <span
                className={`border px-2.5 py-1 ${
                  gateway.webhookConfigured
                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                    : 'border-zinc-800 bg-[#09090B] text-zinc-400'
                }`}
              >
                Webhook Secret: {gateway.webhookConfigured ? 'Verified' : 'Fallback HMAC'}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#09090B] border border-zinc-800 p-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-zinc-400">
                Live Payment Webhook Endpoint (paste in Flutterwave / Stripe dashboard)
              </p>
              <p className="font-mono-tabular text-xs text-zinc-200 truncate mt-0.5">
                {gateway.webhookUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(gateway.webhookUrl, 'webhook-url')}
              className="min-h-[34px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#111114] px-3 py-1 text-[11px] font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer shrink-0"
            >
              {copiedId === 'webhook-url' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Webhook URL</span>
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* ZMW Collection KPIs */}
      {summary && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="border border-zinc-800 bg-[#111114] p-5 space-y-1">
              <p className="text-xs text-zinc-400">Total Settled (Recent)</p>
              <p className="font-mono-tabular text-2xl font-semibold text-[#D4AF37]">
                {formatZmw(summary.totalCollectedZmw, settings.currencySymbol)}
              </p>
              <p className="text-[11px] text-zinc-500">
                Online + POS combined ({settings.currencyCode})
              </p>
            </div>

            <div className="border border-zinc-800 bg-[#111114] p-5 space-y-1">
              <p className="text-xs text-zinc-400">Online & WhatsApp Paid</p>
              <p className="font-mono-tabular text-2xl font-semibold text-emerald-400">
                {formatZmw(summary.onlinePaidZmw, settings.currencySymbol)}
              </p>
              <p className="text-[11px] text-zinc-500">
                {summary.paidCount} confirmed online {summary.paidCount === 1 ? 'order' : 'orders'}
              </p>
            </div>

            <div className="border border-zinc-800 bg-[#111114] p-5 space-y-1">
              <p className="text-xs text-zinc-400">In-Store POS Digital & Cash</p>
              <p className="font-mono-tabular text-2xl font-semibold text-zinc-100">
                {formatZmw(summary.posDigitalZmw + summary.posCashZmw, settings.currencySymbol)}
              </p>
              <p className="text-[11px] text-zinc-500">
                Digital {formatZmw(summary.posDigitalZmw, settings.currencySymbol)} · Cash{' '}
                {formatZmw(summary.posCashZmw, settings.currencySymbol)}
              </p>
            </div>

            <div className="border border-zinc-800 bg-[#111114] p-5 space-y-1">
              <p className="text-xs text-zinc-400">Awaiting Confirmation</p>
              <p className="font-mono-tabular text-2xl font-semibold text-amber-300">
                {formatZmw(summary.pendingZmw, settings.currencySymbol)}
              </p>
              <p className="text-[11px] text-zinc-500">
                {summary.pendingCount} pending · {summary.failedCount} failed
              </p>
            </div>
          </div>

          {/* Tender Method Breakdown */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="border border-zinc-800 bg-[#111114] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-zinc-400">Airtel Money</p>
                <p className="font-mono-tabular text-base font-semibold text-zinc-100 mt-0.5">
                  {formatZmw(summary.byMethod.airtel_money, settings.currencySymbol)}
                </p>
              </div>
              <Smartphone className="h-4 w-4 text-[#D4AF37] shrink-0" />
            </div>

            <div className="border border-zinc-800 bg-[#111114] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-zinc-400">MTN MoMo</p>
                <p className="font-mono-tabular text-base font-semibold text-zinc-100 mt-0.5">
                  {formatZmw(summary.byMethod.mtn_momo, settings.currencySymbol)}
                </p>
              </div>
              <Smartphone className="h-4 w-4 text-amber-400 shrink-0" />
            </div>

            <div className="border border-zinc-800 bg-[#111114] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-zinc-400">Card (Visa / MC)</p>
                <p className="font-mono-tabular text-base font-semibold text-zinc-100 mt-0.5">
                  {formatZmw(summary.byMethod.card, settings.currencySymbol)}
                </p>
              </div>
              <CreditCard className="h-4 w-4 text-sky-400 shrink-0" />
            </div>

            <div className="border border-zinc-800 bg-[#111114] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-zinc-400">Cash Drawer</p>
                <p className="font-mono-tabular text-base font-semibold text-zinc-100 mt-0.5">
                  {formatZmw(summary.byMethod.cash, settings.currencySymbol)}
                </p>
              </div>
              <Wallet className="h-4 w-4 text-emerald-400 shrink-0" />
            </div>
          </div>
        </>
      )}

      {/* Unified Payment Ledger */}
      <section className="border border-zinc-800 bg-[#111114]">
        <div className="p-5 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Payment Transaction Ledger
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Live reconciliation across Online Checkout, WhatsApp Payment Links, and In-Store POS
            </p>
          </div>

          <div className="flex flex-wrap gap-1 border border-zinc-800 bg-[#09090B] p-1">
            {(
              [
                { id: 'all', label: 'All Channels' },
                { id: 'online', label: 'Online & WhatsApp' },
                { id: 'pos', label: 'In-Store POS' },
                { id: 'awaiting', label: 'Awaiting Payment' },
              ] as Array<{ id: LedgerFilter; label: string }>
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading && !payload ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" />
            <span>Loading ZMW payment ledger...</span>
          </div>
        ) : unifiedRows.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-zinc-200">No payment records in this view</p>
            <p className="text-xs text-zinc-500">
              Completed POS receipts and online store orders appear here automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/80">
            {unifiedRows.map((row) => (
              <div
                key={row.key}
                className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-zinc-100">
                      {row.reference}
                    </span>
                    <span className="inline-flex items-center gap-1 border border-zinc-800 bg-[#09090B] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                      {row.channel === 'online' ? (
                        <>
                          <Globe className="h-3 w-3 text-[#D4AF37]" />
                          <span>Online</span>
                        </>
                      ) : (
                        <>
                          <CreditCard className="h-3 w-3 text-zinc-400" />
                          <span>In-Store POS</span>
                        </>
                      )}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-medium border ${
                        row.status === 'paid'
                          ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-400'
                          : row.status === 'processing'
                            ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3E5AB]'
                            : row.status === 'failed'
                              ? 'border-red-500/40 bg-red-950/30 text-red-300'
                              : 'border-amber-500/40 bg-amber-950/20 text-amber-300'
                      }`}
                    >
                      {row.status === 'paid'
                        ? 'Confirmed Paid'
                        : row.status === 'processing'
                          ? 'Verifying'
                          : row.status === 'failed'
                            ? 'Failed'
                            : 'Awaiting Payment'}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {formatPaymentMethodLabel(row.paymentMethod)}
                    </span>
                    {row.channel === 'online' && row.gatewayProvider && (
                      <span className="text-[10px] text-zinc-500">
                        via{' '}
                        {row.gatewayProvider === 'flutterwave'
                          ? 'Flutterwave'
                          : row.gatewayProvider === 'stripe'
                            ? 'Stripe'
                            : 'Instant'}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-zinc-300">
                    {row.customerName}
                    {row.customerPhone ? ` · ${row.customerPhone}` : ''}
                    {row.payerAccount ? ` · ${row.payerAccount}` : ''}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {new Date(row.createdAt).toLocaleString()}
                    {row.receiptNumber && row.receiptNumber !== row.reference
                      ? ` · Receipt ${row.receiptNumber}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                  <span className="font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                    {formatZmw(row.amountZmw, settings.currencySymbol)}
                  </span>

                  {row.onlineOrder && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.status !== 'paid' && canVerifyPayments && (
                        <>
                          <button
                            type="button"
                            disabled={verifyingRef === row.reference || !isOnline}
                            onClick={() => handleVerifyOrder(row.reference, false)}
                            className="min-h-[32px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3 py-1 text-[11px] font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
                          >
                            {verifyingRef === row.reference ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3" />
                            )}
                            <span>Confirm Payment</span>
                          </button>

                          {manualPromptRef === row.reference && (
                            <button
                              type="button"
                              disabled={verifyingRef === row.reference || !isOnline}
                              onClick={() => handleVerifyOrder(row.reference, true)}
                              className="min-h-[32px] inline-flex items-center gap-1.5 border border-emerald-500/60 bg-emerald-950/40 px-3 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-900/50 disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Confirm Received Manually</span>
                            </button>
                          )}
                        </>
                      )}

                      {row.status !== 'paid' && !canVerifyPayments && (
                        <span className="min-h-[32px] inline-flex items-center gap-1 border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-zinc-400">
                          <Lock className="h-3 w-3 text-[#D4AF37]" />
                          <span>Admin Only</span>
                        </span>
                      )}

                      {row.onlineOrder.customerWhatsappUrl && (
                        <a
                          href={row.onlineOrder.customerWhatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[32px] inline-flex items-center gap-1 border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:border-emerald-400"
                        >
                          <MessageCircle className="h-3 w-3" />
                          <span>WhatsApp Link</span>
                        </a>
                      )}

                      <a
                        href={row.onlineOrder.paymentLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[32px] inline-flex items-center gap-1 border border-zinc-700 bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-[#D4AF37]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Pay Page</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => handleCopy(row.onlineOrder!.paymentLink, row.key)}
                        className="min-h-[32px] inline-flex items-center gap-1 border border-zinc-700 bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:border-[#D4AF37] cursor-pointer"
                      >
                        {copiedId === row.key ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
