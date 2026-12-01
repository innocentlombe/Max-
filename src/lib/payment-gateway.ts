import crypto from 'crypto';
import type { OnlinePaymentMethod, PaymentGatewayStatus } from '../types.ts';
import { normalizeWhatsAppDigits } from './whatsapp.ts';

export interface LiveChargeResult {
  provider: 'flutterwave' | 'stripe';
  paymentReference: string;
  checkoutUrl: string;
  immediateSuccess: boolean;
}

export interface LiveVerificationResult {
  verified: boolean;
  failed: boolean;
  paymentReference: string;
  payerAccount?: string;
  reason?: string;
}

function getFlwSecretKey(): string {
  return (process.env.FLW_SECRET_KEY || '').trim();
}

function getFlwWebhookHash(): string {
  return (process.env.FLW_WEBHOOK_HASH || '').trim();
}

function getStripeSecretKey(): string {
  return (process.env.STRIPE_SECRET_KEY || '').trim();
}

function getStripeWebhookSecret(): string {
  return (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
}

export function getPaymentGatewayStatus(
  baseUrl: string,
  currencyCode = 'ZMW'
): PaymentGatewayStatus {
  const flwConfigured = Boolean(getFlwSecretKey());
  const stripeConfigured = Boolean(getStripeSecretKey());
  const webhookConfigured = Boolean(
    getFlwWebhookHash() || getStripeWebhookSecret() || process.env.PAYMENT_WEBHOOK_SECRET
  );

  const activeProvider: PaymentGatewayStatus['activeProvider'] = flwConfigured
    ? 'flutterwave'
    : stripeConfigured
      ? 'stripe'
      : 'innowear_instant';

  const cleanBase = baseUrl.replace(/\/+$/, '');
  return {
    liveGatewayEnabled: flwConfigured || stripeConfigured,
    activeProvider,
    flutterwaveConfigured: flwConfigured,
    stripeConfigured,
    webhookConfigured,
    webhookUrl: `${cleanBase}/api/storefront/payments/webhook`,
    currencyCode,
    supportedMethods: ['airtel_money', 'mtn_momo', 'card'],
  };
}

function assertSafeHttpsUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  return parsed.protocol === 'https:' ? parsed.toString() : '';
}

function constantTimeMatch(aStr: string, bStr: string): boolean {
  if (!aStr || !bStr) return false;
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyFlutterwaveWebhookHash(headerVal: string): boolean {
  const expected = getFlwWebhookHash();
  if (!expected) return false;
  return constantTimeMatch(String(headerVal || '').trim(), expected);
}

export function verifyStripeWebhookSignature(rawBody: string, signatureHeader: string): boolean {
  const secret = getStripeWebhookSecret();
  if (!secret || !signatureHeader) return false;

  const parts = signatureHeader.split(',').map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const v1Parts = parts.filter((p) => p.startsWith('v1='));
  if (!timestampPart || v1Parts.length === 0) return false;

  const timestamp = timestampPart.slice(2);
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');

  return v1Parts.some((p) => constantTimeMatch(p.slice(3), expectedSig));
}

export async function initiateLiveGatewayCharge(params: {
  orderRef: string;
  amountZmw: number;
  currencyCode: string;
  paymentMethod: OnlinePaymentMethod;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  mobileNumber?: string;
  redirectUrl: string;
  businessName: string;
}): Promise<LiveChargeResult | null> {
  const flwKey = getFlwSecretKey();
  const stripeKey = getStripeSecretKey();

  if (flwKey) {
    if (params.paymentMethod === 'airtel_money' || params.paymentMethod === 'mtn_momo') {
      const phoneDigits = normalizeWhatsAppDigits(params.mobileNumber || params.customerPhone);
      const network = params.paymentMethod === 'airtel_money' ? 'AIRTEL' : 'MTN';

      const resp = await fetch('https://api.flutterwave.com/v3/charges?type=mobile_money_zambia', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${flwKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tx_ref: params.orderRef,
          amount: Number(params.amountZmw.toFixed(2)),
          currency: params.currencyCode || 'ZMW',
          network,
          email: params.customerEmail,
          phone_number: phoneDigits,
          fullname: params.customerName,
          redirect_url: params.redirectUrl,
        }),
      });

      const payload: any = await resp.json().catch(() => ({}));
      if (!resp.ok || payload?.status === 'error') {
        throw new Error(
          payload?.message || 'Unable to initiate live mobile money prompt with Flutterwave.'
        );
      }

      const data = payload?.data || {};
      const authRedirect = assertSafeHttpsUrl(
        payload?.meta?.authorization?.redirect || data?.link || ''
      );
      const txIdOrRef = String(data?.id || data?.flw_ref || params.orderRef);

      return {
        provider: 'flutterwave',
        paymentReference: txIdOrRef,
        checkoutUrl: authRedirect,
        immediateSuccess: String(data?.status || '').toLowerCase() === 'successful',
      };
    }

    // Hosted PCI-compliant Card checkout via Flutterwave Standard
    const resp = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${flwKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: params.orderRef,
        amount: Number(params.amountZmw.toFixed(2)),
        currency: params.currencyCode || 'ZMW',
        redirect_url: params.redirectUrl,
        payment_options: 'card,mobilemoneyzambia',
        customer: {
          email: params.customerEmail,
          phonenumber: normalizeWhatsAppDigits(params.customerPhone),
          name: params.customerName,
        },
        customizations: {
          title: `${params.businessName} Online Store`,
          description: `Order ${params.orderRef}`,
        },
      }),
    });

    const payload: any = await resp.json().catch(() => ({}));
    const checkoutUrl = assertSafeHttpsUrl(payload?.data?.link || '');
    if (!resp.ok || payload?.status === 'error' || !checkoutUrl) {
      throw new Error(
        payload?.message || 'Unable to create live card checkout session with Flutterwave.'
      );
    }

    return {
      provider: 'flutterwave',
      paymentReference: params.orderRef,
      checkoutUrl,
      immediateSuccess: false,
    };
  }

  if (stripeKey) {
    const amountMinor = Math.round(Number(params.amountZmw) * 100);
    const body = new URLSearchParams({
      mode: 'payment',
      success_url: `${params.redirectUrl}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: params.redirectUrl,
      client_reference_id: params.orderRef,
      'line_items[0][price_data][currency]': (params.currencyCode || 'ZMW').toLowerCase(),
      'line_items[0][price_data][product_data][name]': `${params.businessName} Order ${params.orderRef}`,
      'line_items[0][price_data][unit_amount]': String(amountMinor),
      'line_items[0][quantity]': '1',
    });

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const payload: any = await resp.json().catch(() => ({}));
    const checkoutUrl = assertSafeHttpsUrl(payload?.url || '');
    if (!resp.ok || !checkoutUrl) {
      throw new Error(
        payload?.error?.message || 'Unable to create live Stripe checkout session.'
      );
    }

    return {
      provider: 'stripe',
      paymentReference: String(payload.id || params.orderRef),
      checkoutUrl,
      immediateSuccess: false,
    };
  }

  return null;
}

export async function verifyLiveGatewayTransaction(params: {
  provider: string;
  orderRef: string;
  currencyCode: string;
  expectedAmountZmw: number;
  transactionId?: string;
  paymentReference?: string;
}): Promise<LiveVerificationResult> {
  if (params.provider === 'flutterwave') {
    const flwKey = getFlwSecretKey();
    if (!flwKey) {
      return {
        verified: false,
        failed: false,
        paymentReference: params.paymentReference || params.orderRef,
        reason: 'FLW_SECRET_KEY is not configured.',
      };
    }

    const numericTxId = String(params.transactionId || '').trim();
    const url =
      /^\d+$/.test(numericTxId)
        ? `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(numericTxId)}/verify`
        : `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(params.orderRef)}`;

    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${flwKey}`,
      },
    });
    const payload: any = await resp.json().catch(() => ({}));
    const data = payload?.data;

    if (!resp.ok || !data) {
      return {
        verified: false,
        failed: false,
        paymentReference: params.paymentReference || params.orderRef,
        reason: payload?.message || 'Awaiting gateway confirmation.',
      };
    }

    const status = String(data.status || '').toLowerCase();
    const currencyMatches =
      String(data.currency || '').toUpperCase() === (params.currencyCode || 'ZMW').toUpperCase();
    const amountMatches = Number(data.amount) >= Number(params.expectedAmountZmw) - 0.01;
    const refMatches = !data.tx_ref || String(data.tx_ref) === params.orderRef;

    if (status === 'successful' && currencyMatches && amountMatches && refMatches) {
      const cardLast4 = data?.card?.last_4digits;
      const phone = data?.customer?.phone_number;
      return {
        verified: true,
        failed: false,
        paymentReference: String(data.flw_ref || data.id || params.orderRef),
        payerAccount: cardLast4
          ? `Card •••• ${cardLast4}`
          : phone
            ? String(phone)
            : undefined,
      };
    }

    if (status === 'failed' || status === 'cancelled') {
      return {
        verified: false,
        failed: true,
        paymentReference: String(data.flw_ref || data.id || params.orderRef),
        reason: data.processor_response || 'Transaction declined or cancelled.',
      };
    }

    return {
      verified: false,
      failed: false,
      paymentReference: String(data.flw_ref || data.id || params.orderRef),
    };
  }

  if (params.provider === 'stripe') {
    const stripeKey = getStripeSecretKey();
    const sessionId = String(params.transactionId || params.paymentReference || '').trim();
    if (!stripeKey || !sessionId.startsWith('cs_')) {
      return {
        verified: false,
        failed: false,
        paymentReference: params.paymentReference || params.orderRef,
      };
    }

    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        headers: {
          Authorization: `Bearer ${stripeKey}`,
        },
      }
    );
    const session: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        verified: false,
        failed: false,
        paymentReference: sessionId,
      };
    }

    const expectedMinor = Math.round(Number(params.expectedAmountZmw) * 100);
    if (
      session.payment_status === 'paid' &&
      Number(session.amount_total) >= expectedMinor &&
      (!session.client_reference_id || session.client_reference_id === params.orderRef)
    ) {
      return {
        verified: true,
        failed: false,
        paymentReference: String(session.payment_intent || session.id),
      };
    }

    if (session.status === 'expired') {
      return {
        verified: false,
        failed: true,
        paymentReference: sessionId,
        reason: 'Checkout session expired.',
      };
    }

    return {
      verified: false,
      failed: false,
      paymentReference: sessionId,
    };
  }

  return {
    verified: false,
    failed: false,
    paymentReference: params.paymentReference || params.orderRef,
  };
}
