import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type {
  BusinessSettings,
  ProductCategory,
  ProductVariant,
  ProductWithVariants,
  SaleWithItems,
} from '../types.ts';
import {
  createSale,
  deleteCeoPicture,
  deleteSaleReceipt,
  fetchProducts,
  fetchSales,
  formatZmw,
  updateCeoPicture,
} from '../lib/api.ts';
import { compressImageFile, DEFAULT_CEO_IMAGE_PATH } from '../lib/image.ts';
import { PosReceipt } from './PosReceipt.tsx';

interface PosViewProps {
  settings: BusinessSettings;
  canSell: boolean;
  canDeleteReceipts?: boolean;
  canAccessInventory?: boolean;
  isOwner?: boolean;
  isCashier?: boolean;
  isOnline: boolean;
  onSaleCompleted: () => void;
  onGoToInventory?: () => void;
  onSettingsUpdated?: (next: BusinessSettings) => void;
}

interface CartLine {
  variantId: number;
  productId: number;
  productName: string;
  category: ProductCategory;
  size: string;
  colour: string;
  unitPriceZmw: number;
  maxStock: number;
  quantity: number;
}

const PAYMENT_LABELS: Record<'cash' | 'airtel_money' | 'mtn_momo' | 'card', string> = {
  cash: 'Cash',
  airtel_money: 'Airtel Money',
  mtn_momo: 'MTN MoMo',
  card: 'Bank Card',
};

export const PosView: React.FC<PosViewProps> = ({
  settings,
  canSell,
  canDeleteReceipts = false,
  canAccessInventory = true,
  isOwner = false,
  isCashier = false,
  isOnline,
  onSaleCompleted,
  onGoToInventory,
  onSettingsUpdated,
}) => {
  const [tab, setTab] = useState<'terminal' | 'history'>('terminal');
  const [products, setProducts] = useState<ProductWithVariants[]>([]);
  const [sales, setSales] = useState<SaleWithItems[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Catalog filter
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');

  // Cart & Checkout
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'airtel_money' | 'mtn_momo' | 'card'
  >('cash');
  const [discountZmw, setDiscountZmw] = useState(0);
  const [amountTendered, setAmountTendered] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Active Receipt Modal & Last Recorded Confirmation
  const [activeReceipt, setActiveReceipt] = useState<SaleWithItems | null>(null);
  const [lastCompletedSale, setLastCompletedSale] = useState<SaleWithItems | null>(null);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<number, boolean>>({});
  const [ceoImgError, setCeoImgError] = useState(false);
  const [ceoPhotoBusy, setCeoPhotoBusy] = useState(false);
  const [confirmDeleteSaleId, setConfirmDeleteSaleId] = useState<number | null>(null);
  const [deletingSaleId, setDeletingSaleId] = useState<number | null>(null);

  const ceoPhotoSrc = settings.ceoImageUrl || DEFAULT_CEO_IMAGE_PATH;

  useEffect(() => {
    setCeoImgError(false);
  }, [ceoPhotoSrc]);

  const handleUploadCeoPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isOwner || !isOnline) return;
    setCeoPhotoBusy(true);
    setError(null);
    setNotice(null);
    try {
      const dataUrl = await compressImageFile(file, 480);
      const res = await updateCeoPicture(dataUrl);
      onSettingsUpdated?.(res.businessSettings);
      setNotice('CEO picture updated on Cashier front.');
    } catch (err: any) {
      setError(err?.message || 'Unable to update CEO picture.');
    } finally {
      setCeoPhotoBusy(false);
    }
  };

  const handleDeleteCustomCeoPhoto = async () => {
    if (!isOwner || !isOnline || ceoPhotoBusy) return;
    setCeoPhotoBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await deleteCeoPicture();
      onSettingsUpdated?.(res.businessSettings);
      setNotice('Restored default CEO portrait.');
    } catch (err: any) {
      setError(err?.message || 'Unable to remove custom CEO picture.');
    } finally {
      setCeoPhotoBusy(false);
    }
  };

  const handleDeleteReceipt = async (sale: SaleWithItems) => {
    if (!canDeleteReceipts || !isOnline || deletingSaleId === sale.id) return;
    setDeletingSaleId(sale.id);
    setError(null);
    setNotice(null);
    try {
      const res = await deleteSaleReceipt(sale.id);
      setConfirmDeleteSaleId(null);
      if (activeReceipt?.id === sale.id) {
        setActiveReceipt(null);
      }
      if (lastCompletedSale?.id === sale.id) {
        setLastCompletedSale(null);
      }
      setNotice(`Deleted receipt ${res.receiptNumber} and restored stock.`);
      await loadPosData();
      onSaleCompleted();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete receipt.');
      throw err;
    } finally {
      setDeletingSaleId(null);
    }
  };

  const loadPosData = async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [prodRes, salesRes] = await Promise.all([fetchProducts(), fetchSales()]);
      setProducts(prodRes.products);
      setSales(salesRes.sales);
    } catch (err: any) {
      setError(err?.message || 'Unable to load POS data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPosData();
  }, [isOnline]);

  const addToCart = (product: ProductWithVariants, variant: ProductVariant) => {
    if (!canSell || variant.stockQty <= 0) return;
    setError(null);

    setCart((prev) => {
      const existing = prev.find((c) => c.variantId === variant.id);
      if (existing) {
        if (existing.quantity >= variant.stockQty) {
          setError(
            `Only ${variant.stockQty} units of ${product.name} (${variant.size} · ${variant.colour}) in stock.`
          );
          return prev;
        }
        return prev.map((c) =>
          c.variantId === variant.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          variantId: variant.id,
          productId: product.id,
          productName: product.name,
          category: product.category,
          size: variant.size,
          colour: variant.colour,
          unitPriceZmw: product.sellingPriceZmw,
          maxStock: variant.stockQty,
          quantity: 1,
        },
      ];
    });
  };

  const updateCartQty = (variantId: number, delta: number) => {
    setError(null);
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.variantId !== variantId) return c;
          const next = c.quantity + delta;
          if (next <= 0) return null;
          if (next > c.maxStock) {
            setError(`Maximum available stock is ${c.maxStock}.`);
            return c;
          }
          return { ...c, quantity: next };
        })
        .filter((c): c is CartLine => c !== null)
    );
  };

  const subtotalZmw = Number(
    cart.reduce((sum, item) => sum + item.unitPriceZmw * item.quantity, 0).toFixed(2)
  );
  const safeDiscount = Math.min(Math.max(0, Number(discountZmw || 0)), subtotalZmw);
  const totalZmw = Number((subtotalZmw - safeDiscount).toFixed(2));

  const parsedTendered =
    paymentMethod === 'cash'
      ? Number(amountTendered === '' ? totalZmw : amountTendered)
      : totalZmw;
  const changeZmw = Number(Math.max(0, parsedTendered - totalZmw).toFixed(2));

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSell || !isOnline || cart.length === 0) return;
    setError(null);

    if (paymentMethod === 'cash' && parsedTendered < totalZmw) {
      setError(
        `Amount tendered (${formatZmw(parsedTendered, settings.currencySymbol)}) is less than total (${formatZmw(totalZmw, settings.currencySymbol)}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await createSale({
        customerName: customerName.trim() || 'Walk-in Customer',
        customerPhone: customerPhone.trim(),
        paymentMethod,
        discountZmw: safeDiscount,
        amountTenderedZmw: parsedTendered,
        items: cart.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
      });

      setCart([]);
      setCustomerName('Walk-in Customer');
      setCustomerPhone('');
      setDiscountZmw(0);
      setAmountTendered('');
      setLastCompletedSale(res.sale);
      setActiveReceipt(res.sale);
      await loadPosData();
      onSaleCompleted();
    } catch (err: any) {
      setError(err?.message || 'Unable to complete sale.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    if (
      search.trim() &&
      !p.name.toLowerCase().includes(search.toLowerCase()) &&
      !p.sku.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* POS Terminal Header (CEO portrait hidden for Cashiers) */}
      <section className="border border-zinc-800 bg-[#111114] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5 min-w-0">
          {!isCashier ? (
            <div className="relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 border border-[#D4AF37]/60 bg-[#09090B] overflow-hidden flex items-center justify-center">
              {!ceoImgError ? (
                <img
                  src={ceoPhotoSrc}
                  alt={`${settings.businessName} CEO portrait`}
                  referrerPolicy="no-referrer"
                  onError={() => setCeoImgError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="font-display text-xl font-semibold text-[#D4AF37]">
                  {settings.businessName.slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
          ) : (
            <div className="relative h-14 w-14 sm:h-16 sm:w-16 shrink-0 border border-[#D4AF37]/50 bg-[#09090B] flex items-center justify-center text-[#D4AF37]">
              <ShoppingBag className="h-6 w-6" />
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#D4AF37] font-medium">
                {isCashier ? 'Cashier Terminal' : 'CEO / Owner'}
              </span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="text-zinc-300 font-medium">{settings.businessName}</span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="text-zinc-400">{settings.headquarters}</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-zinc-50">
              Cashier POS & Receipts
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400">
              {settings.tagline} · Checkout in {settings.currencyCode} ({settings.currencySymbol})
            </p>

            {!isCashier && isOwner && isOnline && (
              <div className="pt-1.5 flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 cursor-pointer whitespace-nowrap">
                  <Camera className="h-3.5 w-3.5" />
                  <span>{ceoPhotoBusy ? 'Uploading...' : 'Upload CEO Picture'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={ceoPhotoBusy}
                    onChange={handleUploadCeoPhoto}
                    className="sr-only"
                  />
                </label>
                {settings.ceoImageUrl && (
                  <button
                    type="button"
                    disabled={ceoPhotoBusy}
                    onClick={handleDeleteCustomCeoPhoto}
                    className="inline-flex items-center gap-1 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-red-300 hover:border-red-500/60 hover:bg-red-950/30 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Picture</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center border border-zinc-800 bg-[#09090B] p-0.5 text-xs shrink-0 self-start lg:self-center">
          <button
            type="button"
            onClick={() => setTab('terminal')}
            className={`px-3.5 py-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'terminal'
                ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Checkout Terminal
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'history'
                ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Receipts ({sales.length})
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {notice && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* Last Recorded Sale Banner */}
      {lastCompletedSale && !activeReceipt && (
        <section className="border border-[#D4AF37]/40 bg-[#111114] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-emerald-400">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-zinc-100">
                Sale Recorded — Receipt {lastCompletedSale.receiptNumber}
              </p>
              <p className="text-xs text-zinc-400">
                Stock reduced in inventory · {PAYMENT_LABELS[lastCompletedSale.paymentMethod]} ·{' '}
                <span className="font-mono-tabular text-[#D4AF37]">
                  {formatZmw(lastCompletedSale.totalZmw, settings.currencySymbol)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveReceipt(lastCompletedSale)}
              className="min-h-[36px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
            >
              <Receipt className="h-3.5 w-3.5" />
              Open Receipt
            </button>
            <button
              type="button"
              onClick={() => setLastCompletedSale(null)}
              className="min-h-[36px] border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </section>
      )}

      {/* Printable Boutique Receipt Modal */}
      {activeReceipt && (
        <PosReceipt
          sale={activeReceipt}
          settings={settings}
          canDelete={canDeleteReceipts && isOnline}
          onDelete={handleDeleteReceipt}
          onClose={() => setActiveReceipt(null)}
        />
      )}

      {tab === 'terminal' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Product & Variant Picker */}
          <section className="xl:col-span-7 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 justify-between">
              <div className="flex flex-wrap items-center border border-zinc-800 bg-[#111114] p-0.5 text-xs self-start">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'mens_fashion', label: "Men's" },
                    { id: 'womens_fashion', label: "Women's" },
                    { id: 'shoes', label: 'Shoes' },
                    { id: 'bags', label: 'Handbags' },
                    { id: 'curtains_carpets', label: 'Curtains & Carpets' },
                    { id: 'clothes', label: 'Clothes' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      categoryFilter === cat.id
                        ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search product or SKU..."
                  className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] pl-9 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            {loading ? (
              <div className="border border-zinc-800 bg-[#111114] p-8 text-xs text-zinc-500">
                Loading POS catalog...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="border border-zinc-800 bg-[#111114] p-10 text-center space-y-3">
                <ShoppingBag className="h-8 w-8 text-[#D4AF37] mx-auto" />
                <p className="font-display text-base font-medium text-zinc-100">
                  {products.length === 0
                    ? canAccessInventory
                      ? 'Add products in Inventory first'
                      : 'No products in catalog yet'
                    : 'No matching products'}
                </p>
                <p className="text-xs text-zinc-400">
                  {products.length === 0
                    ? canAccessInventory
                      ? 'Once clothes, shoes, or bags are added with sizes and colours, tap any variant here to sell.'
                      : 'Ask an Admin or Manager to add products and stock before processing POS sales.'
                    : 'Clear your search or category filter.'}
                </p>
                {products.length === 0 && canAccessInventory && onGoToInventory && (
                  <button
                    type="button"
                    onClick={onGoToInventory}
                    className="min-h-[40px] bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
                  >
                    Open Inventory & Products
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredProducts.map((product) => (
                  <div
                    key={product.id}
                    className="border border-zinc-800 bg-[#111114] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        {product.imageUrl && !brokenImageIds[product.id] && (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImageIds((prev) => ({ ...prev, [product.id]: true }))
                            }
                            className="h-14 w-14 shrink-0 border border-zinc-800 object-cover bg-[#09090B]"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-[11px] capitalize text-[#D4AF37]">
                            {product.category} ·{' '}
                            <span className="font-mono-tabular text-zinc-500">{product.sku}</span>
                          </p>
                          <h3 className="font-display text-sm font-semibold text-zinc-100 mt-0.5 truncate">
                            {product.name}
                          </h3>
                        </div>
                      </div>
                      <p className="font-mono-tabular text-sm font-semibold text-zinc-50 shrink-0">
                        {formatZmw(product.sellingPriceZmw, settings.currencySymbol)}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {product.variants.map((v) => {
                        const out = v.stockQty <= 0;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={out || !canSell || !isOnline}
                            onClick={() => addToCart(product, v)}
                            className={`min-h-[38px] border px-3 py-1.5 text-xs transition-colors flex items-center gap-2 ${
                              out
                                ? 'border-zinc-800/80 bg-[#09090B] text-zinc-600 cursor-not-allowed'
                                : 'border-zinc-700 bg-[#09090B] text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] cursor-pointer'
                            }`}
                          >
                            <span>
                              {v.size} · {v.colour}
                            </span>
                            <span
                              className={`font-mono-tabular text-[11px] ${
                                out ? 'text-red-500/80' : 'text-zinc-400'
                              }`}
                            >
                              {out ? '0' : v.stockQty}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Right: Cart & Total Calculation */}
          <aside className="xl:col-span-5 border border-zinc-800 bg-[#111114] p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h2 className="font-display text-base font-semibold text-zinc-100">
                Current Sale
              </h2>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-zinc-400 hover:text-red-400 cursor-pointer"
                >
                  Clear Cart
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                Select any size and colour variant from the left to add items to this sale.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {cart.map((line) => (
                  <div
                    key={line.variantId}
                    className="border border-zinc-800 bg-[#09090B] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-zinc-100 truncate">
                        {line.productName}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {line.size} · {line.colour} ·{' '}
                        <span className="font-mono-tabular">
                          {formatZmw(line.unitPriceZmw, settings.currencySymbol)}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.variantId, -1)}
                        className="h-7 w-7 flex items-center justify-center border border-zinc-800 bg-[#111114] text-zinc-300 hover:border-zinc-600 cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center font-mono-tabular text-xs text-zinc-100">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.variantId, 1)}
                        className="h-7 w-7 flex items-center justify-center border border-zinc-800 bg-[#111114] text-zinc-300 hover:border-[#D4AF37] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.filter((c) => c.variantId !== line.variantId)
                          )
                        }
                        aria-label="Remove line"
                        className="p-1.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleCheckout} className="space-y-4 border-t border-zinc-800 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in Customer"
                    className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Phone (Optional)
                  </label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+260 97 ..."
                    className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(
                        e.target.value as 'cash' | 'airtel_money' | 'mtn_momo' | 'card'
                      )
                    }
                    className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="cash">Cash</option>
                    <option value="airtel_money">Airtel Money</option>
                    <option value="mtn_momo">MTN MoMo</option>
                    <option value="card">Bank Card</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Discount ({settings.currencySymbol})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    max={subtotalZmw}
                    value={discountZmw}
                    onChange={(e) => setDiscountZmw(Number(e.target.value))}
                    className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              {paymentMethod === 'cash' && (
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Cash Tendered ({settings.currencySymbol}) — Leave blank for exact total
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={amountTendered}
                    onChange={(e) => setAmountTendered(e.target.value)}
                    placeholder={totalZmw.toFixed(2)}
                    className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              )}

              {/* Totals Summary */}
              <div className="border-t border-zinc-800 pt-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-400">
                  <span>Subtotal</span>
                  <span className="font-mono-tabular">
                    {formatZmw(subtotalZmw, settings.currencySymbol)}
                  </span>
                </div>
                {safeDiscount > 0 && (
                  <div className="flex justify-between text-zinc-400">
                    <span>Discount</span>
                    <span className="font-mono-tabular">
                      -{formatZmw(safeDiscount, settings.currencySymbol)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-base font-semibold text-zinc-50 pt-1">
                  <span>Total Payable</span>
                  <span className="font-mono-tabular text-[#D4AF37]">
                    {formatZmw(totalZmw, settings.currencySymbol)}
                  </span>
                </div>
                {paymentMethod === 'cash' && cart.length > 0 && (
                  <div className="flex justify-between text-zinc-400">
                    <span>Change Due</span>
                    <span className="font-mono-tabular">
                      {formatZmw(changeZmw, settings.currencySymbol)}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={!canSell || !isOnline || cart.length === 0 || submitting}
                className="min-h-[44px] w-full bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-40 transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Processing Sale & Updating Stock...'
                  : `Complete Sale · ${formatZmw(totalZmw, settings.currencySymbol)}`}
              </button>
            </form>
          </aside>
        </div>
      ) : (
        /* Sales & Receipts History */
        <section className="border border-zinc-800 bg-[#111114] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Receipt</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Items</th>
                <th className="px-4 py-3 font-medium">Payment</th>
                <th className="px-4 py-3 font-medium text-right">Total</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                    No customer purchases recorded yet.
                  </td>
                </tr>
              ) : (
                sales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-[#16161B]/60">
                    <td className="px-4 py-3 font-mono-tabular font-medium text-[#F3E5AB]">
                      {sale.receiptNumber}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-zinc-400 whitespace-nowrap">
                      {new Date(sale.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-zinc-200">{sale.customerName}</td>
                    <td className="px-4 py-3 font-mono-tabular text-zinc-300">
                      {sale.items.reduce((sum, i) => sum + i.quantity, 0)} pcs
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      {PAYMENT_LABELS[sale.paymentMethod]}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-zinc-100">
                      {formatZmw(sale.totalZmw, settings.currencySymbol)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {confirmDeleteSaleId === sale.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingSaleId === sale.id}
                            onClick={() => handleDeleteReceipt(sale)}
                            className="border border-red-500/60 bg-red-950/50 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-900/60 disabled:opacity-40 cursor-pointer"
                          >
                            {deletingSaleId === sale.id ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSaleId(null)}
                            className="border border-zinc-700 px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveReceipt(sale)}
                            className="inline-flex items-center gap-1 border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
                          >
                            <Receipt className="h-3 w-3" />
                            <span>View</span>
                          </button>
                          {canDeleteReceipts && isOnline && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSaleId(sale.id)}
                              aria-label={`Delete receipt ${sale.receiptNumber}`}
                              className="inline-flex items-center gap-1 border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-[11px] text-red-300 hover:border-red-500/60 hover:bg-red-950/30 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
};
