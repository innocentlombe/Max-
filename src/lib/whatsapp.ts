export interface WhatsAppOrderLineItem {
  productName: string;
  size: string;
  colour: string;
  quantity: number;
  unitPriceZmw: number;
}

export function normalizeWhatsAppDigits(rawPhone: string): string {
  const digitsOnly = String(rawPhone || '').replace(/\D/g, '');
  if (!digitsOnly) return '260970000000';
  // Convert local Zambian 09x/07x numbers to international 260 format
  if (digitsOnly.length === 10 && digitsOnly.startsWith('0')) {
    return `260${digitsOnly.slice(1)}`;
  }
  return digitsOnly;
}

export function hasCallableWhatsAppNumber(rawPhone: string): boolean {
  const digitsOnly = String(rawPhone || '').replace(/\D/g, '');
  return digitsOnly.length >= 9;
}

export function formatWhatsAppDisplayNumber(rawPhone: string): string {
  const trimmed = String(rawPhone || '').trim();
  return trimmed || '+260 97 000 0000';
}

export function formatOrderAmount(amount: number, currencySymbol = 'K'): string {
  return `${currencySymbol} ${amount.toLocaleString('en-ZM', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'airtel_money':
      return 'Airtel Money';
    case 'mtn_momo':
      return 'MTN MoMo';
    case 'card':
      return 'Debit / Credit Card';
    default:
      return 'Online Payment';
  }
}

export function buildWhatsAppOrderMessage(params: {
  businessName: string;
  currencySymbol: string;
  orderRef?: string;
  customerName: string;
  customerPhone?: string;
  deliveryAddress: string;
  notes?: string;
  paymentLink?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  receiptNumber?: string;
  items: WhatsAppOrderLineItem[];
}): string {
  const total = params.items.reduce(
    (sum, item) => sum + item.unitPriceZmw * item.quantity,
    0
  );

  const lines: string[] = [
    `Hello ${params.businessName}! I would like to place an online order:`,
    '',
  ];

  if (params.orderRef) {
    lines.push(`Order Ref: ${params.orderRef}`);
  }
  lines.push(`Customer: ${params.customerName.trim() || 'Online Customer'}`);
  if (params.customerPhone?.trim()) {
    lines.push(`Phone: ${params.customerPhone.trim()}`);
  }
  lines.push(`Delivery / Pickup: ${params.deliveryAddress.trim() || 'Store Pickup'}`);
  lines.push('');
  lines.push('Items:');

  params.items.forEach((item, index) => {
    const lineTotal = item.unitPriceZmw * item.quantity;
    lines.push(
      `${index + 1}. ${item.productName} (${item.size} / ${item.colour}) x${item.quantity} — ${formatOrderAmount(lineTotal, params.currencySymbol)}`
    );
  });

  lines.push('');
  lines.push(`Order Total: ${formatOrderAmount(total, params.currencySymbol)}`);

  if (params.paymentStatus === 'paid') {
    const methodLabel = params.paymentMethod
      ? ` via ${formatPaymentMethodLabel(params.paymentMethod)}`
      : '';
    lines.push(`Payment Status: PAID & CONFIRMED${methodLabel}`);
    if (params.receiptNumber) {
      lines.push(`Receipt No: ${params.receiptNumber}`);
    }
  } else if (params.paymentLink) {
    lines.push(`Payment Status: Pending Payment`);
    lines.push(`Pay Online Here (Auto-Confirmed): ${params.paymentLink}`);
  }

  if (params.notes?.trim()) {
    lines.push(`Notes: ${params.notes.trim()}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppPaymentLinkMessage(params: {
  businessName: string;
  currencySymbol: string;
  orderRef: string;
  customerName: string;
  totalZmw: number;
  paymentLink: string;
  itemsCount?: number;
}): string {
  const itemPart =
    typeof params.itemsCount === 'number' && params.itemsCount > 0
      ? ` (${params.itemsCount} ${params.itemsCount === 1 ? 'item' : 'items'})`
      : '';

  return [
    `Hello ${params.customerName || 'Customer'},`,
    `Thank you for ordering with ${params.businessName}!`,
    '',
    `Order Ref: ${params.orderRef}${itemPart}`,
    `Amount Due: ${formatOrderAmount(params.totalZmw, params.currencySymbol)}`,
    '',
    `Complete your payment securely using Airtel Money, MTN MoMo, or Card (automatic confirmation):`,
    params.paymentLink,
  ].join('\n');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
