import crypto from 'crypto';
import { and, asc, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  onlineOrderItems,
  onlineOrders,
  productVariants,
  products,
  pushVapidConfig,
  saleItems,
  salesOrders,
  stockMovements,
  type OnlineOrder,
  type OnlineOrderItem,
} from './schema.ts';
import { getBusinessSettings, getInitialCeoEmail, recordAuditLog } from './repository.ts';
import { findLowStockVariantsByIds, listSalesOrders } from './inventory-sales.ts';
import { createAndBroadcastNotification } from '../lib/push-notifications.ts';
import {
  getPaymentGatewayStatus,
  initiateLiveGatewayCharge,
  verifyLiveGatewayTransaction,
} from '../lib/payment-gateway.ts';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppPaymentLinkMessage,
  buildWhatsAppUrl,
  formatOrderAmount,
  hasCallableWhatsAppNumber,
  normalizeWhatsAppDigits,
} from '../lib/whatsapp.ts';
import type {
  OnlineOrderItemRecord,
  OnlinePaymentMethod,
  OnlinePaymentOption,
  OnlinePaymentStatus,
  OrderDeliveryStatus,
  OrdersDeliveryDashboardPayload,
  PaymentsDashboardPayload,
  PublicOnlineOrderPayload,
  StaffOnlineOrderSummary,
} from '../types.ts';

const ONLINE_PAYMENT_HMAC_KEY = 'online_payment_hmac';

let cachedSigningSecret: string | null = null;

async function getPaymentSigningSecret(): Promise<string> {
  const envSecret = (process.env.PAYMENT_TOKEN_SECRET || '').trim();
  if (envSecret) {
    return envSecret;
  }
  if (cachedSigningSecret) {
    return cachedSigningSecret;
  }

  const existing = await db
    .select()
    .from(pushVapidConfig)
    .where(eq(pushVapidConfig.configKey, ONLINE_PAYMENT_HMAC_KEY))
    .limit(1);

  if (existing.length > 0 && existing[0].privateKey) {
    cachedSigningSecret = existing[0].privateKey;
    return cachedSigningSecret;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  await db
    .insert(pushVapidConfig)
    .values({
      configKey: ONLINE_PAYMENT_HMAC_KEY,
      publicKey: 'hmac-sha256-v1',
      privateKey: generated,
      subject: 'online-payment-signing',
    })
    .onConflictDoNothing({ target: pushVapidConfig.configKey });

  const reloaded = await db
    .select()
    .from(pushVapidConfig)
    .where(eq(pushVapidConfig.configKey, ONLINE_PAYMENT_HMAC_KEY))
    .limit(1);

  cachedSigningSecret = reloaded[0]?.privateKey || generated;
  return cachedSigningSecret;
}

function deriveOrderPaymentToken(orderRef: string, tokenNonce: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderRef}:${tokenNonce}`)
    .digest('base64url');
}

function hashPaymentToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function verifyPaymentToken(token: string, expectedHashHex: string): boolean {
  if (!token || !expectedHashHex) return false;
  const candidateHex = hashPaymentToken(token);
  const a = Buffer.from(candidateHex, 'hex');
  const b = Buffer.from(expectedHashHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function verifyPaymentWebhookSignature(
  rawBody: string,
  signatureHeader: string
): Promise<boolean> {
  const sig = String(signatureHeader || '').trim();
  if (!sig) return false;
  const webhookSecret =
    (process.env.PAYMENT_WEBHOOK_SECRET || '').trim() || (await getPaymentSigningSecret());
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function buildOrderPaymentLink(baseUrl: string, orderRef: string, token: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/pay/${encodeURIComponent(orderRef)}?token=${encodeURIComponent(token)}`;
}

function maskMobileAccount(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) {
    throw new Error('Enter a valid Zambian mobile money number (e.g. 097... or +260 97...).');
  }
  const tail = digits.slice(-4);
  const prefix = digits.slice(0, Math.min(4, digits.length - 4));
  return `${prefix}***${tail}`;
}

function sanitizeCardPayerAccount(cardLast4Raw: unknown, cardHolderRaw: unknown): string {
  const digits = String(cardLast4Raw || '').replace(/\D/g, '');
  if (digits.length !== 4) {
    throw new Error('Provide the last 4 digits of your card for verification.');
  }
  const holder = String(cardHolderRaw || '')
    .trim()
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 50);
  return holder ? `${holder} •••• ${digits}` : `Card •••• ${digits}`;
}

function mapItemRecord(item: OnlineOrderItem): OnlineOrderItemRecord {
  return {
    id: item.id,
    productId: item.productId,
    variantId: item.variantId,
    productName: item.productName,
    category: item.category,
    size: item.size,
    colour: item.colour,
    quantity: item.quantity,
    unitPriceZmw: item.unitPriceZmw,
    lineTotalZmw: item.lineTotalZmw,
  };
}

class InsufficientStockAtConfirmationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientStockAtConfirmationError';
  }
}

export async function createOnlineOrder(params: {
  baseUrl: string;
  customerName: string;
  customerPhone: string;
  customerNotificationKey?: string;
  deliveryAddress: string;
  notes: string;
  paymentOption: OnlinePaymentOption;
  paymentMethod: OnlinePaymentMethod;
  items: Array<{ variantId: number; quantity: number }>;
}) {
  const settings = await getBusinessSettings();
  const signingSecret = await getPaymentSigningSecret();
  const gatewayStatus = getPaymentGatewayStatus(params.baseUrl, settings.currencyCode);

  const mergedQty = new Map<number, number>();
  for (const item of params.items) {
    const variantId = Number(item.variantId);
    const quantity = Math.floor(Number(item.quantity));
    if (!Number.isInteger(variantId) || variantId <= 0 || !Number.isInteger(quantity) || quantity <= 0) {
      throw new Error('Invalid item or quantity in order.');
    }
    mergedQty.set(variantId, (mergedQty.get(variantId) || 0) + quantity);
  }

  if (mergedQty.size === 0) {
    throw new Error('Select at least one item to place an order.');
  }

  const variantIds = Array.from(mergedQty.keys());
  const dbRows = await db
    .select({
      variantId: productVariants.id,
      productId: products.id,
      productName: products.name,
      category: products.category,
      sellingPriceZmw: products.sellingPriceZmw,
      isActive: products.isActive,
      size: productVariants.size,
      colour: productVariants.colour,
      stockQty: productVariants.stockQty,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(inArray(productVariants.id, variantIds));

  const rowMap = new Map(dbRows.map((r) => [r.variantId, r]));

  const preparedLines: Array<{
    productId: number;
    variantId: number;
    productName: string;
    category: string;
    size: string;
    colour: string;
    quantity: number;
    unitPriceZmw: number;
    lineTotalZmw: number;
  }> = [];

  let subtotalZmw = 0;

  for (const [variantId, quantity] of mergedQty.entries()) {
    const match = rowMap.get(variantId);
    if (!match || !match.isActive) {
      throw new Error('One of the selected items is no longer available.');
    }
    if (match.stockQty <= 0) {
      throw new Error(`${match.productName} (${match.size} / ${match.colour}) is currently out of stock.`);
    }
    if (quantity > match.stockQty) {
      throw new Error(
        `Only ${match.stockQty} units available for ${match.productName} (${match.size} / ${match.colour}).`
      );
    }

    const lineTotalZmw = Number((match.sellingPriceZmw * quantity).toFixed(2));
    subtotalZmw = Number((subtotalZmw + lineTotalZmw).toFixed(2));

    preparedLines.push({
      productId: match.productId,
      variantId: match.variantId,
      productName: match.productName,
      category: match.category,
      size: match.size,
      colour: match.colour,
      quantity,
      unitPriceZmw: match.sellingPriceZmw,
      lineTotalZmw,
    });
  }

  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const randPart = crypto.randomInt(1000, 9999);
  const orderRef = `WA-${datePart}-${randPart}`;
  const tokenNonce = crypto.randomBytes(12).toString('hex');
  const paymentToken = deriveOrderPaymentToken(orderRef, tokenNonce, signingSecret);
  const paymentTokenHash = hashPaymentToken(paymentToken);
  const totalZmw = subtotalZmw;

  const created = await db.transaction(async (tx) => {
    const [order] = await tx
      .insert(onlineOrders)
      .values({
        orderRef,
        paymentOption: params.paymentOption,
        paymentMethod: params.paymentMethod,
        paymentStatus: 'pending',
        paymentReference: '',
        gatewayProvider: gatewayStatus.activeProvider,
        checkoutUrl: '',
        paymentTokenHash,
        tokenNonce,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        customerNotificationKey: String(params.customerNotificationKey || '').trim().slice(0, 120),
        deliveryAddress: params.deliveryAddress,
        notes: params.notes,
        payerAccount: '',
        subtotalZmw,
        totalZmw,
      })
      .returning();

    await tx.insert(onlineOrderItems).values(
      preparedLines.map((line) => ({
        orderId: order.id,
        ...line,
      }))
    );

    return order;
  });

  const paymentLink = buildOrderPaymentLink(params.baseUrl, orderRef, paymentToken);
  const messageText = buildWhatsAppOrderMessage({
    businessName: settings.businessName,
    currencySymbol: settings.currencySymbol,
    orderRef,
    customerName: params.customerName,
    customerPhone: params.customerPhone,
    deliveryAddress: params.deliveryAddress,
    notes: params.notes,
    paymentLink,
    paymentStatus: 'pending',
    paymentMethod: params.paymentMethod,
    items: preparedLines.map((l) => ({
      productName: l.productName,
      size: l.size,
      colour: l.colour,
      quantity: l.quantity,
      unitPriceZmw: l.unitPriceZmw,
    })),
  });

  const whatsappNumber = normalizeWhatsAppDigits(settings.phone);
  const whatsappUrl = buildWhatsAppUrl(settings.phone, messageText);
  const customerWhatsappLinkUrl = hasCallableWhatsAppNumber(params.customerPhone)
    ? buildWhatsAppUrl(
        params.customerPhone,
        buildWhatsAppPaymentLinkMessage({
          businessName: settings.businessName,
          currencySymbol: settings.currencySymbol,
          orderRef,
          customerName: params.customerName,
          totalZmw,
          paymentLink,
          itemsCount: preparedLines.reduce((acc, i) => acc + i.quantity, 0),
        })
      )
    : null;

  const summaryText = preparedLines
    .map((i) => `${i.productName} (${i.size}/${i.colour}) x${i.quantity}`)
    .join(', ');

  const modeLabel =
    params.paymentOption === 'whatsapp_link' ? 'WhatsApp payment link' : 'website checkout';

  await recordAuditLog({
    actorUid: 'public-storefront',
    actorEmail: params.customerPhone || 'online-customer',
    action: 'WHATSAPP_ONLINE_ORDER',
    target: orderRef,
    details: `${params.customerName} (${params.deliveryAddress}) ordered ${summaryText} via ${modeLabel} — ${formatOrderAmount(totalZmw, settings.currencySymbol)}`.slice(
      0,
      500
    ),
  });

  createAndBroadcastNotification({
    category: 'sale',
    severity: 'info',
    title: `New Online Order ${orderRef}`,
    body: `${params.customerName} ordered ${summaryText} (${formatOrderAmount(totalZmw, settings.currencySymbol)}) — awaiting ${modeLabel}.`,
    targetDepartment: 'store',
    targetAudience: 'management',
    orderRef,
    actorUid: 'public-storefront',
    actorEmail: params.customerPhone || params.customerName,
  }).catch((err) => console.error('Online order broadcast failed:', err));

  const cleanCustomerKey = String(params.customerNotificationKey || '').trim();
  if (cleanCustomerKey) {
    createAndBroadcastNotification({
      category: 'order_update',
      severity: 'info',
      title: `Order ${orderRef} Received`,
      body: `Thank you ${params.customerName}! Your order (${formatOrderAmount(totalZmw, settings.currencySymbol)}) is awaiting confirmation.`,
      targetDepartment: 'store',
      targetAudience: 'customers',
      targetCustomerKey: cleanCustomerKey,
      orderRef,
      actorUid: 'public-storefront',
      actorEmail: settings.businessName,
    }).catch(() => {});
  }

  return {
    order: created,
    orderRef,
    totalZmw,
    paymentOption: created.paymentOption as OnlinePaymentOption,
    paymentMethod: created.paymentMethod as OnlinePaymentMethod,
    paymentStatus: created.paymentStatus as OnlinePaymentStatus,
    paymentToken,
    paymentLink,
    whatsappUrl,
    customerWhatsappLinkUrl,
    messageText,
    whatsappNumber,
  };
}

export async function confirmOnlineOrderPayment(
  orderRef: string,
  paymentReference: string,
  confirmationSource = 'auto_gateway',
  payerAccountOverride?: string
): Promise<OnlineOrder> {
  const settings = await getBusinessSettings();

  let confirmedOrder: OnlineOrder | null = null;
  let justConfirmed = false;
  let touchedVariantIds: number[] = [];
  let itemSummary = '';

  try {
    await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(onlineOrders)
        .where(eq(onlineOrders.orderRef, orderRef))
        .limit(1);

      if (existingRows.length === 0) {
        throw new Error('Online order not found.');
      }

      const current = existingRows[0];
      if (current.paymentStatus === 'paid') {
        confirmedOrder = current;
        return;
      }

      const now = new Date();
      const [claimed] = await tx
        .update(onlineOrders)
        .set({
          paymentStatus: 'paid',
          paymentReference: paymentReference || current.paymentReference || `IWPAY-${Date.now()}`,
          payerAccount: payerAccountOverride || current.payerAccount,
          paidAt: now,
          updatedAt: now,
        })
        .where(and(eq(onlineOrders.orderRef, orderRef), ne(onlineOrders.paymentStatus, 'paid')))
        .returning();

      if (!claimed) {
        const reloaded = await tx
          .select()
          .from(onlineOrders)
          .where(eq(onlineOrders.orderRef, orderRef))
          .limit(1);
        confirmedOrder = reloaded[0];
        return;
      }

      const items = await tx
        .select()
        .from(onlineOrderItems)
        .where(eq(onlineOrderItems.orderId, claimed.id))
        .orderBy(asc(onlineOrderItems.id));

      if (items.length === 0) {
        throw new Error('Order contains no items to fulfill.');
      }

      for (const item of items) {
        const [deducted] = await tx
          .update(productVariants)
          .set({
            stockQty: sql`${productVariants.stockQty} - ${item.quantity}`,
            updatedAt: now,
          })
          .where(
            and(
              eq(productVariants.id, item.variantId),
              gte(productVariants.stockQty, item.quantity)
            )
          )
          .returning();

        if (!deducted) {
          throw new InsufficientStockAtConfirmationError(
            `Insufficient stock for ${item.productName} (${item.size} · ${item.colour}).`
          );
        }
      }

      const dateTag = now.toISOString().slice(0, 10).replace(/-/g, '');
      const receiptNumber = `IW-ONL-${dateTag}-${crypto.randomInt(1000, 9999)}`;

      const [saleOrder] = await tx
        .insert(salesOrders)
        .values({
          receiptNumber,
          customerName: claimed.customerName,
          customerPhone: claimed.customerPhone,
          paymentMethod: claimed.paymentMethod,
          subtotalZmw: claimed.subtotalZmw,
          taxRatePercent: 0,
          vatZmw: 0,
          discountZmw: 0,
          totalZmw: claimed.totalZmw,
          amountTenderedZmw: claimed.totalZmw,
          changeZmw: 0,
          cashierUid: 'online-storefront',
          cashierEmail: 'online-storefront',
        })
        .returning();

      await tx.insert(saleItems).values(
        items.map((i) => ({
          saleId: saleOrder.id,
          productId: i.productId,
          variantId: i.variantId,
          productName: i.productName,
          category: i.category,
          size: i.size,
          colour: i.colour,
          quantity: i.quantity,
          unitPriceZmw: i.unitPriceZmw,
          lineTotalZmw: i.lineTotalZmw,
        }))
      );

      await tx.insert(stockMovements).values(
        items.map((i) => ({
          variantId: i.variantId,
          productId: i.productId,
          changeQty: -i.quantity,
          reason: 'sale',
          reference: `${claimed.orderRef} (${receiptNumber})`,
          actorUid: 'online-storefront',
        }))
      );

      const [finalized] = await tx
        .update(onlineOrders)
        .set({
          linkedSaleId: saleOrder.id,
          linkedReceiptNumber: receiptNumber,
          updatedAt: now,
        })
        .where(eq(onlineOrders.id, claimed.id))
        .returning();

      confirmedOrder = finalized;
      justConfirmed = true;
      touchedVariantIds = items.map((i) => i.variantId);
      itemSummary = items.map((i) => `${i.productName} x${i.quantity}`).join(', ');
    });
  } catch (err: any) {
    if (err instanceof InsufficientStockAtConfirmationError) {
      await db
        .update(onlineOrders)
        .set({
          paymentStatus: 'failed',
          updatedAt: new Date(),
        })
        .where(and(eq(onlineOrders.orderRef, orderRef), ne(onlineOrders.paymentStatus, 'paid')));
    }
    throw err;
  }

  if (!confirmedOrder) {
    throw new Error('Unable to confirm online order payment.');
  }

  const finalOrder: OnlineOrder = confirmedOrder;

  if (justConfirmed) {
    await recordAuditLog({
      actorUid: 'online-payment-gateway',
      actorEmail: finalOrder.customerPhone || 'online-customer',
      action: 'ONLINE_PAYMENT_CONFIRMED',
      target: finalOrder.orderRef,
      details: `Confirmed ${finalOrder.paymentMethod} payment (${finalOrder.paymentReference}) for ${finalOrder.customerName} — ${formatOrderAmount(finalOrder.totalZmw, settings.currencySymbol)} (Receipt ${finalOrder.linkedReceiptNumber}, provider=${finalOrder.gatewayProvider}, source=${confirmationSource})`.slice(
        0,
        500
      ),
    });

    createAndBroadcastNotification({
      category: 'sale',
      severity: 'success',
      title: `Payment Confirmed: ${finalOrder.orderRef}`,
      body: `${finalOrder.customerName} paid ${formatOrderAmount(finalOrder.totalZmw, settings.currencySymbol)} (${itemSummary}). Receipt ${finalOrder.linkedReceiptNumber}.`,
      targetDepartment: 'payments',
      targetAudience: 'all',
      orderRef: finalOrder.orderRef,
      actorUid: 'online-payment-gateway',
      actorEmail: finalOrder.customerPhone || finalOrder.customerName,
    }).catch((err) => console.error('Payment confirmation broadcast failed:', err));

    if (finalOrder.customerNotificationKey) {
      createAndBroadcastNotification({
        category: 'order_update',
        severity: 'success',
        title: `Payment Confirmed · ${finalOrder.orderRef}`,
        body: `Your payment of ${formatOrderAmount(finalOrder.totalZmw, settings.currencySymbol)} is confirmed (Receipt ${finalOrder.linkedReceiptNumber}).`,
        targetDepartment: 'store',
        targetAudience: 'customers',
        targetCustomerKey: finalOrder.customerNotificationKey,
        orderRef: finalOrder.orderRef,
        actorUid: 'online-payment-gateway',
        actorEmail: settings.businessName,
      }).catch(() => {});
    }

    findLowStockVariantsByIds(touchedVariantIds)
      .then((lowVariants) => {
        for (const v of lowVariants) {
          createAndBroadcastNotification({
            category: 'low_stock',
            severity: v.stockQty === 0 ? 'critical' : 'warning',
            title: v.stockQty === 0 ? `Out of Stock: ${v.productName}` : `Low Stock: ${v.productName}`,
            body: `${v.productName} (${v.size} · ${v.colour}) has ${v.stockQty} left after online order ${finalOrder.orderRef}.`,
            targetDepartment: 'inventory',
            targetAudience: 'management',
            actorUid: 'online-payment-gateway',
            actorEmail: 'online-storefront',
          }).catch(() => {});
        }
      })
      .catch(() => {});
  }

  return finalOrder;
}

async function buildPublicOrderPayload(
  order: OnlineOrder,
  items: OnlineOrderItem[],
  settings: Awaited<ReturnType<typeof getBusinessSettings>>,
  liveGatewayEnabled: boolean
): Promise<PublicOnlineOrderPayload> {
  const messageText = buildWhatsAppOrderMessage({
    businessName: settings.businessName,
    currencySymbol: settings.currencySymbol,
    orderRef: order.orderRef,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    deliveryAddress: order.deliveryAddress,
    notes: order.notes,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    receiptNumber: order.linkedReceiptNumber,
    items: items.map((i) => ({
      productName: i.productName,
      size: i.size,
      colour: i.colour,
      quantity: i.quantity,
      unitPriceZmw: i.unitPriceZmw,
    })),
  });

  return {
    orderRef: order.orderRef,
    paymentOption: order.paymentOption as OnlinePaymentOption,
    paymentMethod: order.paymentMethod as OnlinePaymentMethod,
    paymentStatus: order.paymentStatus as OnlinePaymentStatus,
    paymentReference: order.paymentReference,
    gatewayProvider: order.gatewayProvider,
    checkoutUrl: order.checkoutUrl,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    deliveryAddress: order.deliveryAddress,
    deliveryStatus: (order.deliveryStatus || 'pending') as OrderDeliveryStatus,
    courierName: order.courierName || '',
    trackingNumber: order.trackingNumber || '',
    deliveryNotes: order.deliveryNotes || '',
    dispatchedAt: order.dispatchedAt ? new Date(order.dispatchedAt).toISOString() : null,
    deliveredAt: order.deliveredAt ? new Date(order.deliveredAt).toISOString() : null,
    notes: order.notes,
    payerAccount: order.payerAccount,
    totalZmw: order.totalZmw,
    linkedReceiptNumber: order.linkedReceiptNumber,
    paidAt: order.paidAt ? new Date(order.paidAt).toISOString() : null,
    createdAt: new Date(order.createdAt).toISOString(),
    items: items.map(mapItemRecord),
    business: {
      businessName: settings.businessName,
      tagline: settings.tagline,
      currencyCode: settings.currencyCode,
      currencySymbol: settings.currencySymbol,
      headquarters: settings.headquarters,
      phone: settings.phone,
      receiptFooter: settings.receiptFooter,
    },
    whatsappUrl: buildWhatsAppUrl(settings.phone, messageText),
    liveGatewayEnabled,
  };
}

export async function getPublicOnlineOrder(
  orderRef: string,
  token: string,
  baseUrl: string,
  transactionId?: string
): Promise<PublicOnlineOrderPayload> {
  const rows = await db
    .select()
    .from(onlineOrders)
    .where(eq(onlineOrders.orderRef, orderRef))
    .limit(1);

  if (rows.length === 0) {
    throw new Error('Order not found.');
  }

  let order = rows[0];
  if (!verifyPaymentToken(token, order.paymentTokenHash)) {
    throw new Error('Invalid or expired payment link token.');
  }

  const settings = await getBusinessSettings();
  const gatewayStatus = getPaymentGatewayStatus(baseUrl, settings.currencyCode);

  if (order.paymentStatus === 'processing') {
    if (order.gatewayProvider === 'flutterwave' || order.gatewayProvider === 'stripe') {
      const check = await verifyLiveGatewayTransaction({
        provider: order.gatewayProvider,
        orderRef: order.orderRef,
        currencyCode: settings.currencyCode,
        expectedAmountZmw: order.totalZmw,
        transactionId: transactionId || undefined,
        paymentReference: order.paymentReference,
      });

      if (check.verified) {
        try {
          order = await confirmOnlineOrderPayment(
            order.orderRef,
            check.paymentReference,
            `live_${order.gatewayProvider}_verify`,
            check.payerAccount
          );
        } catch {
          const reloaded = await db
            .select()
            .from(onlineOrders)
            .where(eq(onlineOrders.orderRef, orderRef))
            .limit(1);
          if (reloaded[0]) order = reloaded[0];
        }
      } else if (check.failed) {
        const [failedOrder] = await db
          .update(onlineOrders)
          .set({ paymentStatus: 'failed', updatedAt: new Date() })
          .where(and(eq(onlineOrders.orderRef, orderRef), ne(onlineOrders.paymentStatus, 'paid')))
          .returning();
        if (failedOrder) order = failedOrder;
      }
    }
  }

  const items = await db
    .select()
    .from(onlineOrderItems)
    .where(eq(onlineOrderItems.orderId, order.id))
    .orderBy(asc(onlineOrderItems.id));

  return buildPublicOrderPayload(order, items, settings, gatewayStatus.liveGatewayEnabled);
}

export async function initiateOnlineOrderPayment(params: {
  baseUrl: string;
  orderRef: string;
  token: string;
  paymentMethod: OnlinePaymentMethod;
  mobileNumber?: string;
  cardLast4?: string;
  cardHolderName?: string;
}): Promise<PublicOnlineOrderPayload> {
  const rows = await db
    .select()
    .from(onlineOrders)
    .where(eq(onlineOrders.orderRef, params.orderRef))
    .limit(1);

  if (rows.length === 0) {
    throw new Error('Order not found.');
  }

  const existing = rows[0];
  if (!verifyPaymentToken(params.token, existing.paymentTokenHash)) {
    throw new Error('Invalid or expired payment link token.');
  }

  const [items, settings] = await Promise.all([
    db
      .select()
      .from(onlineOrderItems)
      .where(eq(onlineOrderItems.orderId, existing.id))
      .orderBy(asc(onlineOrderItems.id)),
    getBusinessSettings(),
  ]);

  const gatewayStatus = getPaymentGatewayStatus(params.baseUrl, settings.currencyCode);

  if (existing.paymentStatus === 'paid') {
    return buildPublicOrderPayload(existing, items, settings, gatewayStatus.liveGatewayEnabled);
  }

  let payerAccount = '';
  if (params.paymentMethod === 'airtel_money' || params.paymentMethod === 'mtn_momo') {
    payerAccount = maskMobileAccount(params.mobileNumber || existing.customerPhone);
  } else if (params.paymentMethod === 'card') {
    payerAccount = gatewayStatus.liveGatewayEnabled
      ? 'Hosted Card Checkout'
      : sanitizeCardPayerAccount(params.cardLast4, params.cardHolderName);
  } else {
    throw new Error('Select Airtel Money, MTN MoMo, or Card.');
  }

  const variantIds = items.map((i) => i.variantId);
  const currentVariants = await db
    .select({
      id: productVariants.id,
      stockQty: productVariants.stockQty,
    })
    .from(productVariants)
    .where(inArray(productVariants.id, variantIds));

  const stockMap = new Map(currentVariants.map((v) => [v.id, v.stockQty]));
  for (const item of items) {
    const avail = stockMap.get(item.variantId) ?? 0;
    if (avail < item.quantity) {
      throw new Error(
        `Insufficient stock for ${item.productName} (${item.size} · ${item.colour}). Only ${avail} left.`
      );
    }
  }

  const redirectUrl = buildOrderPaymentLink(params.baseUrl, existing.orderRef, params.token);

  if (gatewayStatus.liveGatewayEnabled) {
    const liveCharge = await initiateLiveGatewayCharge({
      orderRef: existing.orderRef,
      amountZmw: existing.totalZmw,
      currencyCode: settings.currencyCode,
      paymentMethod: params.paymentMethod,
      customerName: existing.customerName,
      customerPhone: existing.customerPhone,
      customerEmail: settings.email || 'orders@innowear.zm',
      mobileNumber: params.mobileNumber,
      redirectUrl,
      businessName: settings.businessName,
    });

    if (liveCharge) {
      const [updated] = await db
        .update(onlineOrders)
        .set({
          paymentMethod: params.paymentMethod,
          paymentStatus: 'processing',
          paymentReference: liveCharge.paymentReference,
          gatewayProvider: liveCharge.provider,
          checkoutUrl: liveCharge.checkoutUrl,
          payerAccount,
          updatedAt: new Date(),
        })
        .where(and(eq(onlineOrders.id, existing.id), ne(onlineOrders.paymentStatus, 'paid')))
        .returning();

      let currentOrder = updated || existing;
      if (liveCharge.immediateSuccess) {
        currentOrder = await confirmOnlineOrderPayment(
          currentOrder.orderRef,
          liveCharge.paymentReference,
          `live_${liveCharge.provider}_immediate`
        );
      } else {
        createAndBroadcastNotification({
          category: 'sale',
          severity: 'warning',
          title: `Payment Submitted: ${currentOrder.orderRef}`,
          body: `${currentOrder.customerName} submitted ${formatOrderAmount(currentOrder.totalZmw, settings.currencySymbol)} (${params.paymentMethod.replace('_', ' ')}) — awaiting gateway or Admin confirmation.`,
          targetDepartment: 'payments',
          targetAudience: 'owner',
          actorUid: 'online-storefront',
          actorEmail: currentOrder.customerPhone || currentOrder.customerName,
        }).catch(() => {});
      }
      return buildPublicOrderPayload(currentOrder, items, settings, true);
    }
  }

  const paymentReference =
    existing.paymentStatus === 'processing' && existing.paymentReference
      ? existing.paymentReference
      : `IWPAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomInt(100, 999)}`;

  const [updated] = await db
    .update(onlineOrders)
    .set({
      paymentMethod: params.paymentMethod,
      paymentStatus: 'processing',
      paymentReference,
      gatewayProvider: 'innowear_instant',
      checkoutUrl: '',
      payerAccount,
      updatedAt: new Date(),
    })
    .where(and(eq(onlineOrders.id, existing.id), ne(onlineOrders.paymentStatus, 'paid')))
    .returning();

  const currentOrder = updated || existing;
  createAndBroadcastNotification({
    category: 'sale',
    severity: 'warning',
    title: `Confirm Online Payment: ${currentOrder.orderRef}`,
    body: `${currentOrder.customerName} submitted ${formatOrderAmount(currentOrder.totalZmw, settings.currencySymbol)} (Ref ${currentOrder.paymentReference}) — Admin confirmation required.`,
    targetDepartment: 'payments',
    targetAudience: 'owner',
    actorUid: 'online-storefront',
    actorEmail: currentOrder.customerPhone || currentOrder.customerName,
  }).catch(() => {});
  return buildPublicOrderPayload(currentOrder, items, settings, false);
}

export async function verifyOnlineOrderPaymentByStaff(
  orderRef: string,
  actorUid: string,
  actorEmail: string,
  manualConfirm = false
): Promise<{
  verified: boolean;
  status: OnlinePaymentStatus;
  message: string;
  canManualConfirm?: boolean;
}> {
  if (actorEmail.trim().toLowerCase() !== getInitialCeoEmail()) {
    throw new Error('Forbidden: Only the Admin can confirm online payments.');
  }

  const rows = await db
    .select()
    .from(onlineOrders)
    .where(eq(onlineOrders.orderRef, orderRef))
    .limit(1);

  if (rows.length === 0) {
    throw new Error('Online order not found.');
  }

  const order = rows[0];
  if (order.paymentStatus === 'paid') {
    return {
      verified: true,
      status: 'paid',
      message: `Order ${order.orderRef} is already paid and confirmed.`,
    };
  }

  const settings = await getBusinessSettings();

  if (order.gatewayProvider === 'flutterwave' || order.gatewayProvider === 'stripe') {
    const check = await verifyLiveGatewayTransaction({
      provider: order.gatewayProvider,
      orderRef: order.orderRef,
      currencyCode: settings.currencyCode,
      expectedAmountZmw: order.totalZmw,
      paymentReference: order.paymentReference,
    });

    if (check.verified) {
      await confirmOnlineOrderPayment(
        order.orderRef,
        check.paymentReference,
        `admin_gateway_verify_${actorEmail}`,
        check.payerAccount
      );
      return {
        verified: true,
        status: 'paid',
        message: `Live payment confirmed by Admin for ${order.orderRef}.`,
      };
    }

    if (manualConfirm) {
      await confirmOnlineOrderPayment(
        order.orderRef,
        order.paymentReference || `ADMIN-${Date.now().toString(36).toUpperCase()}`,
        `admin_manual_confirm_${actorEmail}`
      );
      return {
        verified: true,
        status: 'paid',
        message: `Payment manually confirmed by Admin for ${order.orderRef}.`,
      };
    }

    if (check.failed) {
      await db
        .update(onlineOrders)
        .set({ paymentStatus: 'failed', updatedAt: new Date() })
        .where(and(eq(onlineOrders.orderRef, order.orderRef), ne(onlineOrders.paymentStatus, 'paid')));
      return {
        verified: false,
        canManualConfirm: true,
        status: 'failed',
        message: check.reason || 'Payment gateway reported transaction failed.',
      };
    }

    return {
      verified: false,
      canManualConfirm: true,
      status: order.paymentStatus as OnlinePaymentStatus,
      message:
        check.reason ||
        'Gateway has not confirmed settlement yet. Confirm manually only if you have verified funds received.',
    };
  }

  if (order.paymentStatus === 'processing' || manualConfirm) {
    await confirmOnlineOrderPayment(
      order.orderRef,
      order.paymentReference || `ADMIN-${Date.now().toString(36).toUpperCase()}`,
      `admin_confirm_${actorUid}`
    );
    return {
      verified: true,
      status: 'paid',
      message: `Online payment confirmed by Admin for ${order.orderRef}.`,
    };
  }

  return {
    verified: false,
    canManualConfirm: true,
    status: order.paymentStatus as OnlinePaymentStatus,
    message: 'Customer has not submitted online checkout yet. Confirm manually only if payment was received directly.',
  };
}

export async function getOnlineOrderVerificationContext(orderRef: string): Promise<{
  orderRef: string;
  totalZmw: number;
  currencyCode: string;
} | null> {
  const [rows, settings] = await Promise.all([
    db
      .select({
        orderRef: onlineOrders.orderRef,
        totalZmw: onlineOrders.totalZmw,
      })
      .from(onlineOrders)
      .where(eq(onlineOrders.orderRef, orderRef))
      .limit(1),
    getBusinessSettings(),
  ]);

  if (rows.length === 0) return null;
  return {
    orderRef: rows[0].orderRef,
    totalZmw: rows[0].totalZmw,
    currencyCode: settings.currencyCode || 'ZMW',
  };
}

export async function listOnlineOrdersForStaff(
  baseUrl: string,
  limit = 40
): Promise<StaffOnlineOrderSummary[]> {
  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const [orders, settings, signingSecret] = await Promise.all([
    db
      .select()
      .from(onlineOrders)
      .orderBy(desc(onlineOrders.createdAt), desc(onlineOrders.id))
      .limit(safeLimit),
    getBusinessSettings(),
    getPaymentSigningSecret(),
  ]);

  if (orders.length === 0) return [];

  const orderIds = orders.map((o) => o.id);
  const allItems = await db
    .select()
    .from(onlineOrderItems)
    .where(inArray(onlineOrderItems.orderId, orderIds))
    .orderBy(asc(onlineOrderItems.id));

  const itemsByOrder = new Map<number, OnlineOrderItemRecord[]>();
  for (const item of allItems) {
    const list = itemsByOrder.get(item.orderId) || [];
    list.push(mapItemRecord(item));
    itemsByOrder.set(item.orderId, list);
  }

  return orders.map((o) => {
    const orderItems = itemsByOrder.get(o.id) || [];
    const token = deriveOrderPaymentToken(o.orderRef, o.tokenNonce, signingSecret);
    const paymentLink = buildOrderPaymentLink(baseUrl, o.orderRef, token);
    const customerWhatsappUrl = hasCallableWhatsAppNumber(o.customerPhone)
      ? buildWhatsAppUrl(
          o.customerPhone,
          buildWhatsAppPaymentLinkMessage({
            businessName: settings.businessName,
            currencySymbol: settings.currencySymbol,
            orderRef: o.orderRef,
            customerName: o.customerName,
            totalZmw: o.totalZmw,
            paymentLink,
            itemsCount: orderItems.reduce((sum, i) => sum + i.quantity, 0),
          })
        )
      : null;

    return {
      id: o.id,
      orderRef: o.orderRef,
      paymentOption: o.paymentOption as OnlinePaymentOption,
      paymentMethod: o.paymentMethod as OnlinePaymentMethod,
      paymentStatus: o.paymentStatus as OnlinePaymentStatus,
      paymentReference: o.paymentReference,
      gatewayProvider: o.gatewayProvider,
      checkoutUrl: o.checkoutUrl,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      deliveryAddress: o.deliveryAddress,
      deliveryStatus: (o.deliveryStatus || 'pending') as OrderDeliveryStatus,
      courierName: o.courierName || '',
      trackingNumber: o.trackingNumber || '',
      deliveryNotes: o.deliveryNotes || '',
      dispatchedAt: o.dispatchedAt ? new Date(o.dispatchedAt).toISOString() : null,
      deliveredAt: o.deliveredAt ? new Date(o.deliveredAt).toISOString() : null,
      payerAccount: o.payerAccount,
      totalZmw: o.totalZmw,
      linkedReceiptNumber: o.linkedReceiptNumber,
      paidAt: o.paidAt ? new Date(o.paidAt).toISOString() : null,
      createdAt: new Date(o.createdAt).toISOString(),
      paymentLink,
      customerWhatsappUrl,
      items: orderItems,
    };
  });
}

export async function getPaymentsDashboardData(baseUrl: string): Promise<PaymentsDashboardPayload> {
  const [settings, onlineList, allSales] = await Promise.all([
    getBusinessSettings(),
    listOnlineOrdersForStaff(baseUrl, 60),
    listSalesOrders(60),
  ]);

  const gatewayStatus = getPaymentGatewayStatus(baseUrl, settings.currencyCode);
  const posSales = allSales.filter((s) => s.cashierUid !== 'online-storefront');

  let onlinePaidZmw = 0;
  let pendingZmw = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let failedCount = 0;
  const byMethod = {
    airtel_money: 0,
    mtn_momo: 0,
    card: 0,
    cash: 0,
  };

  for (const order of onlineList) {
    if (order.paymentStatus === 'paid') {
      onlinePaidZmw += order.totalZmw;
      paidCount += 1;
      if (order.paymentMethod === 'airtel_money') byMethod.airtel_money += order.totalZmw;
      else if (order.paymentMethod === 'mtn_momo') byMethod.mtn_momo += order.totalZmw;
      else if (order.paymentMethod === 'card') byMethod.card += order.totalZmw;
    } else if (order.paymentStatus === 'pending' || order.paymentStatus === 'processing') {
      pendingZmw += order.totalZmw;
      pendingCount += 1;
    } else if (order.paymentStatus === 'failed') {
      failedCount += 1;
    }
  }

  let posDigitalZmw = 0;
  let posCashZmw = 0;

  for (const sale of posSales) {
    if (sale.paymentMethod === 'cash') {
      posCashZmw += sale.totalZmw;
      byMethod.cash += sale.totalZmw;
    } else {
      posDigitalZmw += sale.totalZmw;
      if (sale.paymentMethod === 'airtel_money') byMethod.airtel_money += sale.totalZmw;
      else if (sale.paymentMethod === 'mtn_momo') byMethod.mtn_momo += sale.totalZmw;
      else if (sale.paymentMethod === 'card') byMethod.card += sale.totalZmw;
    }
  }

  return {
    gatewayStatus,
    summary: {
      totalCollectedZmw: Number((onlinePaidZmw + posDigitalZmw + posCashZmw).toFixed(2)),
      onlinePaidZmw: Number(onlinePaidZmw.toFixed(2)),
      posDigitalZmw: Number(posDigitalZmw.toFixed(2)),
      posCashZmw: Number(posCashZmw.toFixed(2)),
      pendingZmw: Number(pendingZmw.toFixed(2)),
      paidCount,
      pendingCount,
      failedCount,
      byMethod: {
        airtel_money: Number(byMethod.airtel_money.toFixed(2)),
        mtn_momo: Number(byMethod.mtn_momo.toFixed(2)),
        card: Number(byMethod.card.toFixed(2)),
        cash: Number(byMethod.cash.toFixed(2)),
      },
    },
    onlineOrders: onlineList,
    posSales: posSales.map((s) => ({
      ...s,
      createdAt:
        s.createdAt instanceof Date ? s.createdAt.toISOString() : String(s.createdAt),
    })) as any,
  };
}

const VALID_DELIVERY_STATUSES: OrderDeliveryStatus[] = [
  'pending',
  'packed',
  'ready_for_pickup',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

function formatDeliveryStatusLabel(status: OrderDeliveryStatus): string {
  switch (status) {
    case 'packed':
      return 'Packed & Prepared';
    case 'ready_for_pickup':
      return 'Ready for Boutique Pickup';
    case 'out_for_delivery':
      return 'Out for Delivery';
    case 'delivered':
      return 'Delivered';
    case 'cancelled':
      return 'Cancelled';
    case 'pending':
    default:
      return 'Pending Fulfillment';
  }
}

export async function getOrdersDeliveryDashboardData(
  baseUrl: string
): Promise<OrdersDeliveryDashboardPayload> {
  const [onlineList, allSales] = await Promise.all([
    listOnlineOrdersForStaff(baseUrl, 80),
    listSalesOrders(40),
  ]);

  const posSales = allSales
    .filter((s) => s.cashierUid !== 'online-storefront')
    .map((s) => ({
      ...s,
      createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : String(s.createdAt),
    })) as any[];

  let pendingDispatchCount = 0;
  let packedOrReadyCount = 0;
  let outForDeliveryCount = 0;
  let deliveredCount = 0;
  let cancelledCount = 0;

  for (const order of onlineList) {
    const st = order.deliveryStatus || 'pending';
    if (st === 'pending') pendingDispatchCount += 1;
    else if (st === 'packed' || st === 'ready_for_pickup') packedOrReadyCount += 1;
    else if (st === 'out_for_delivery') outForDeliveryCount += 1;
    else if (st === 'delivered') deliveredCount += 1;
    else if (st === 'cancelled') cancelledCount += 1;
  }

  return {
    summary: {
      totalOnlineOrders: onlineList.length,
      pendingDispatchCount,
      packedOrReadyCount,
      outForDeliveryCount,
      deliveredCount,
      cancelledCount,
      posCounterOrdersCount: posSales.length,
    },
    onlineOrders: onlineList,
    posSales,
  };
}

export async function updateOrderDeliveryStatus(params: {
  baseUrl: string;
  orderRef: string;
  deliveryStatus: OrderDeliveryStatus;
  courierName?: string;
  trackingNumber?: string;
  deliveryNotes?: string;
  actorUid: string;
  actorEmail: string;
}): Promise<StaffOnlineOrderSummary> {
  if (!VALID_DELIVERY_STATUSES.includes(params.deliveryStatus)) {
    throw new Error('Invalid delivery status.');
  }

  const rows = await db
    .select()
    .from(onlineOrders)
    .where(eq(onlineOrders.orderRef, params.orderRef))
    .limit(1);

  if (rows.length === 0) {
    throw new Error(`Order ${params.orderRef} not found.`);
  }

  const existing = rows[0];
  const now = new Date();
  const courierName = String(params.courierName ?? existing.courierName ?? '').trim().slice(0, 120);
  const trackingNumber = String(params.trackingNumber ?? existing.trackingNumber ?? '')
    .trim()
    .slice(0, 80);
  const deliveryNotes = String(params.deliveryNotes ?? existing.deliveryNotes ?? '')
    .trim()
    .slice(0, 300);

  const dispatchedAt =
    params.deliveryStatus === 'out_for_delivery'
      ? existing.dispatchedAt || now
      : existing.dispatchedAt;
  const deliveredAt =
    params.deliveryStatus === 'delivered'
      ? existing.deliveredAt || now
      : existing.deliveredAt;

  await db
    .update(onlineOrders)
    .set({
      deliveryStatus: params.deliveryStatus,
      courierName,
      trackingNumber,
      deliveryNotes,
      dispatchedAt,
      deliveredAt,
      updatedAt: now,
    })
    .where(eq(onlineOrders.id, existing.id));

  const statusLabel = formatDeliveryStatusLabel(params.deliveryStatus);
  const settings = await getBusinessSettings();

  await recordAuditLog({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'ORDER_DELIVERY_UPDATED',
    target: existing.orderRef,
    details: `${existing.customerName}: ${statusLabel}${courierName ? ` · Courier: ${courierName}` : ''}${trackingNumber ? ` · Tracking: ${trackingNumber}` : ''}`.slice(
      0,
      500
    ),
  });

  createAndBroadcastNotification({
    category: 'order_update',
    severity: params.deliveryStatus === 'cancelled' ? 'warning' : 'info',
    title: `Delivery ${statusLabel}: ${existing.orderRef}`,
    body: `${existing.customerName} (${existing.deliveryAddress})${courierName ? ` via ${courierName}` : ''}.`,
    targetDepartment: 'orders',
    targetAudience: 'management',
    orderRef: existing.orderRef,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
  }).catch(() => {});

  if (existing.customerNotificationKey) {
    const trackingSuffix = trackingNumber ? ` (Tracking: ${trackingNumber})` : '';
    const courierSuffix = courierName ? ` via ${courierName}` : '';
    createAndBroadcastNotification({
      category: 'order_update',
      severity:
        params.deliveryStatus === 'delivered'
          ? 'success'
          : params.deliveryStatus === 'cancelled'
            ? 'warning'
            : 'info',
      title: `Order ${existing.orderRef}: ${statusLabel}`,
      body:
        params.deliveryStatus === 'out_for_delivery'
          ? `Your InnoWear order is out for delivery${courierSuffix}${trackingSuffix} to ${existing.deliveryAddress}.`
          : params.deliveryStatus === 'ready_for_pickup'
            ? `Your InnoWear order is ready for pickup at ${settings.headquarters}.`
            : params.deliveryStatus === 'delivered'
              ? `Your InnoWear order ${existing.orderRef} has been delivered. Thank you for shopping with ${settings.businessName}!`
              : `Order ${existing.orderRef} status updated to ${statusLabel}${courierSuffix}${trackingSuffix}.`,
      targetDepartment: 'store',
      targetAudience: 'customers',
      targetCustomerKey: existing.customerNotificationKey,
      orderRef: existing.orderRef,
      actorUid: params.actorUid,
      actorEmail: settings.businessName,
    }).catch(() => {});
  }

  const allUpdated = await listOnlineOrdersForStaff(params.baseUrl, 80);
  const found = allUpdated.find((o) => o.orderRef === existing.orderRef);
  if (!found) {
    throw new Error('Updated order could not be reloaded.');
  }
  return found;
}

