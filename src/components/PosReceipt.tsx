import React, { useMemo, useState } from 'react';
import { Check, Copy, Printer, Trash2, X } from 'lucide-react';
import type { BusinessSettings, SaleWithItems } from '../types.ts';
import { formatZmw } from '../lib/api.ts';

interface PosReceiptProps {
  sale: SaleWithItems;
  settings: BusinessSettings;
  canDelete?: boolean;
  onDelete?: (sale: SaleWithItems) => Promise<void>;
  onClose: () => void;
}

const PAYMENT_LABELS: Record<'cash' | 'airtel_money' | 'mtn_momo' | 'card', string> = {
  cash: 'Cash',
  airtel_money: 'Airtel Money',
  mtn_momo: 'MTN MoMo',
  card: 'Bank Card',
};

function formatReceiptDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildBarcodeBars(seed: string): number[] {
  const bars: number[] = [];
  for (let i = 0; i < seed.length; i++) {
    const code = seed.charCodeAt(i);
    bars.push((code % 3) + 1);
    bars.push(((code >> 2) % 2) + 1);
  }
  return bars;
}

export const PosReceipt: React.FC<PosReceiptProps> = ({
  sale,
  settings,
  canDelete = false,
  onDelete,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const totalUnits = useMemo(
    () => sale.items.reduce((sum, item) => sum + item.quantity, 0),
    [sale.items]
  );

  const bars = useMemo(() => buildBarcodeBars(sale.receiptNumber), [sale.receiptNumber]);

  const handlePrint = () => {
    window.print();
  };

  const handleCopyText = async () => {
    const lines = [
      `${settings.businessName.toUpperCase()} — OFFICIAL RECEIPT`,
      settings.legalName,
      `${settings.headquarters}${settings.phone ? ` · ${settings.phone}` : ''}`,
      '----------------------------------------',
      `Receipt: ${sale.receiptNumber}`,
      `Date: ${formatReceiptDate(sale.createdAt)}`,
      `Customer: ${sale.customerName}${sale.customerPhone ? ` (${sale.customerPhone})` : ''}`,
      `Payment: ${PAYMENT_LABELS[sale.paymentMethod]}`,
      '----------------------------------------',
      ...sale.items.map(
        (item) =>
          `${item.quantity}x ${item.productName} (${item.size} / ${item.colour})  ${formatZmw(
            item.lineTotalZmw,
            settings.currencySymbol
          )}`
      ),
      '----------------------------------------',
      `Subtotal: ${formatZmw(sale.subtotalZmw, settings.currencySymbol)}`,
      ...(sale.discountZmw > 0
        ? [`Discount: -${formatZmw(sale.discountZmw, settings.currencySymbol)}`]
        : []),
      `TOTAL PAID: ${formatZmw(sale.totalZmw, settings.currencySymbol)}`,
      ...(sale.paymentMethod === 'cash'
        ? [
            `Tendered: ${formatZmw(sale.amountTenderedZmw, settings.currencySymbol)}`,
            `Change: ${formatZmw(sale.changeZmw, settings.currencySymbol)}`,
          ]
        : []),
      '----------------------------------------',
      settings.receiptFooter || 'Thank you for choosing InnoWear.',
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Receipt ${sale.receiptNumber}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto print:static print:bg-transparent print:p-0"
    >
      <div className="w-full max-w-md space-y-3 my-auto">
        {/* Top Action Bar */}
        <div className="bg-[#111114] border border-zinc-800 px-4 py-2.5 space-y-2 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="min-h-[36px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={handleCopyText}
                className="min-h-[36px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Text</span>
                  </>
                )}
              </button>

              {canDelete && onDelete && (
                confirmDelete ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={async () => {
                        setDeleting(true);
                        setDeleteError(null);
                        try {
                          await onDelete(sale);
                        } catch (err: any) {
                          setDeleteError(err?.message || 'Unable to delete receipt.');
                          setDeleting(false);
                        }
                      }}
                      className="min-h-[36px] border border-red-500/60 bg-red-950/60 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-900/70 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      {deleting ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[36px] border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label={`Delete receipt ${sale.receiptNumber}`}
                    className="min-h-[36px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-red-300 hover:border-red-500/60 hover:bg-red-950/30 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Receipt</span>
                  </button>
                )
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {deleteError && (
            <p role="alert" className="text-xs text-red-300">
              {deleteError}
            </p>
          )}
        </div>

        {/* Printable Boutique Paper Receipt */}
        <article
          id="innowear-printable-receipt"
          className="bg-[#FAF8F4] text-zinc-900 border border-zinc-300 border-t-4 border-t-[#B8891F] shadow-2xl px-6 py-7 space-y-5 print:border-0 print:shadow-none print:bg-white"
        >
          {/* Boutique Header */}
          <header className="text-center space-y-1.5 border-b border-dashed border-zinc-300 pb-5">
            <div className="mx-auto flex h-10 w-10 items-center justify-center border border-zinc-900 bg-zinc-900 text-[#D4AF37] font-display text-sm font-semibold tracking-wider">
              IW
            </div>
            <h2 className="font-display text-xl font-bold tracking-tight text-zinc-950 pt-1">
              {settings.businessName}
            </h2>
            <p className="text-xs font-medium text-zinc-700">{settings.legalName}</p>
            {settings.tagline && (
              <p className="text-[11px] text-zinc-500">{settings.tagline}</p>
            )}
            <p className="text-[11px] text-zinc-600 pt-1">
              {settings.headquarters}
              {settings.phone ? ` · ${settings.phone}` : ''}
            </p>
            {settings.email && (
              <p className="text-[11px] text-zinc-500">{settings.email}</p>
            )}
          </header>

          {/* Receipt Metadata */}
          <section className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs border-b border-dashed border-zinc-300 pb-4">
            <div>
              <p className="text-[11px] text-zinc-500">Receipt No.</p>
              <p className="font-mono-tabular font-semibold text-zinc-950 mt-0.5">
                {sale.receiptNumber}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-zinc-500">Date & Time</p>
              <p className="font-mono-tabular text-zinc-800 mt-0.5">
                {formatReceiptDate(sale.createdAt)}
              </p>
            </div>

            <div>
              <p className="text-[11px] text-zinc-500">Customer</p>
              <p className="font-medium text-zinc-900 mt-0.5">
                {sale.customerName}
                {sale.customerPhone ? ` · ${sale.customerPhone}` : ''}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-zinc-500">Payment Method</p>
              <p className="font-medium text-zinc-900 mt-0.5">
                {PAYMENT_LABELS[sale.paymentMethod]}
              </p>
            </div>
          </section>

          {/* Itemized Table */}
          <section className="border-b border-dashed border-zinc-300 pb-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-300 text-[11px] text-zinc-500">
                  <th className="pb-2 font-medium">Item</th>
                  <th className="pb-2 font-medium text-right">Qty</th>
                  <th className="pb-2 font-medium text-right">Price</th>
                  <th className="pb-2 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/80">
                {sale.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-2 align-top">
                      <p className="font-medium text-zinc-950 leading-snug">
                        {item.productName}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Size {item.size} · {item.colour}
                      </p>
                    </td>
                    <td className="py-2.5 pl-2 text-right align-top font-mono-tabular text-zinc-800">
                      {item.quantity}
                    </td>
                    <td className="py-2.5 pl-2 text-right align-top font-mono-tabular text-zinc-600 whitespace-nowrap">
                      {formatZmw(item.unitPriceZmw, settings.currencySymbol)}
                    </td>
                    <td className="py-2.5 pl-2 text-right align-top font-mono-tabular font-semibold text-zinc-950 whitespace-nowrap">
                      {formatZmw(item.lineTotalZmw, settings.currencySymbol)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Totals Summary (VAT-Free) */}
          <section className="space-y-2 text-xs">
            <div className="flex justify-between text-zinc-600">
              <span>Subtotal ({totalUnits} {totalUnits === 1 ? 'item' : 'items'})</span>
              <span className="font-mono-tabular text-zinc-900">
                {formatZmw(sale.subtotalZmw, settings.currencySymbol)}
              </span>
            </div>

            {sale.discountZmw > 0 && (
              <div className="flex justify-between text-zinc-600">
                <span>Discount</span>
                <span className="font-mono-tabular text-zinc-900">
                  -{formatZmw(sale.discountZmw, settings.currencySymbol)}
                </span>
              </div>
            )}

            <div className="flex items-baseline justify-between border-t border-zinc-900 pt-3 mt-2">
              <span className="font-display text-sm font-bold text-zinc-950">
                Total Paid
              </span>
              <span className="font-mono-tabular text-lg font-bold text-zinc-950">
                {formatZmw(sale.totalZmw, settings.currencySymbol)}
              </span>
            </div>

            {sale.paymentMethod === 'cash' && (
              <div className="pt-2 border-t border-dashed border-zinc-300 space-y-1 text-[11px] text-zinc-600">
                <div className="flex justify-between">
                  <span>Cash Tendered</span>
                  <span className="font-mono-tabular text-zinc-900">
                    {formatZmw(sale.amountTenderedZmw, settings.currencySymbol)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Change Given</span>
                  <span className="font-mono-tabular font-medium text-zinc-900">
                    {formatZmw(sale.changeZmw, settings.currencySymbol)}
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Footer & Reference Code */}
          <footer className="border-t border-dashed border-zinc-300 pt-4 text-center space-y-3">
            <p className="text-xs font-medium text-zinc-800">
              {settings.receiptFooter || 'Thank you for choosing InnoWear.'}
            </p>
            <p className="text-[11px] text-zinc-500">
              Served by {sale.cashierEmail}
            </p>

            {/* Clean Vector Reference Bar */}
            <div className="pt-1 flex flex-col items-center gap-1" aria-hidden="true">
              <div className="flex items-stretch justify-center gap-[2px] h-7">
                {bars.map((width, idx) => (
                  <span
                    key={idx}
                    className={idx % 2 === 0 ? 'bg-zinc-900' : 'bg-transparent'}
                    style={{ width: `${width}px` }}
                  />
                ))}
              </div>
              <span className="font-mono-tabular text-[10px] tracking-[0.2em] text-zinc-500">
                {sale.receiptNumber}
              </span>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
};
