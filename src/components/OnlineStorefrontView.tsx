import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Headphones,
  Home,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Phone,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  OnlinePaymentOption,
  PaymentGatewayStatus,
  ProductCategory,
  PublicOnlineOrderPayload,
  StorefrontCatalogPayload,
  StorefrontProduct,
  StorefrontVariant,
  WhatsAppOrderResponse,
} from '../types.ts';
import {
  fetchPublicOnlineOrder,
  fetchStorefrontCatalog,
  fetchStorefrontPaymentCapabilities,
  formatZmw,
  initiatePublicOnlinePayment,
  submitWhatsAppOrder,
} from '../lib/api.ts';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  formatPaymentMethodLabel,
  formatWhatsAppDisplayNumber,
} from '../lib/whatsapp.ts';
import { ThemeToggle } from './ThemeToggle.tsx';
import {
  OnlinePaymentCheckoutFields,
  validatePaymentMethodInput,
  type PaymentMethodFormState,
} from './OnlinePaymentCheckoutFields.tsx';
import { FirestoreErrorBoundary } from './FirestoreErrorBoundary.tsx';
import { StorefrontFeedbackSection } from './StorefrontFeedbackSection.tsx';
import { StorefrontScannerModal } from './StorefrontScannerModal.tsx';
import { CustomerNotificationModal } from './CustomerNotificationModal.tsx';
import { StorefrontSupportWidget } from './StorefrontSupportWidget.tsx';
import { useCustomerNotifications } from '../hooks/useCustomerNotifications.ts';
import {
  StorefrontMyOrdersSection,
  type SavedCustomerOrderRef,
} from './StorefrontMyOrdersSection.tsx';

interface OnlineStorefrontViewProps {
  onExitStorefront?: () => void;
  onOpenPaymentLink?: (orderRef: string, token: string) => void;
  exitLabel?: string;
  defaultCustomerName?: string;
  onSignOut?: () => void;
}

interface CartItem {
  product: StorefrontProduct;
  variant: StorefrontVariant;
  quantity: number;
}

type StorefrontFilterId =
  | 'home'
  | 'new_arrivals'
  | 'mens_fashion'
  | 'womens_fashion'
  | 'shoes'
  | 'bags'
  | 'curtains_carpets';

type StorefrontPage = StorefrontFilterId | 'my_orders' | 'contact';

const CATEGORY_TABS: Array<{ id: StorefrontFilterId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'new_arrivals', label: 'New Arrivals' },
  { id: 'mens_fashion', label: "Men's Fashion" },
  { id: 'womens_fashion', label: "Women's Fashion" },
  { id: 'shoes', label: 'Shoes' },
  { id: 'bags', label: 'Handbags' },
  { id: 'curtains_carpets', label: 'Curtains & Carpets' },
];

const CATEGORY_DISPLAY_LABELS: Record<ProductCategory, string> = {
  clothes: 'Fashion',
  mens_fashion: "Men's Fashion",
  womens_fashion: "Women's Fashion",
  shoes: 'Shoes',
  bags: 'Handbags',
  curtains_carpets: 'Curtains & Carpets',
};

const SAVED_ORDERS_STORAGE_KEY = 'innowear_customer_orders_v1';

function loadSavedOrderRefs(): SavedCustomerOrderRef[] {
  try {
    const raw = window.localStorage.getItem(SAVED_ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.orderRef === 'string' &&
          typeof item.paymentToken === 'string'
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

export const OnlineStorefrontView: React.FC<OnlineStorefrontViewProps> = ({
  onExitStorefront,
  onOpenPaymentLink,
  exitLabel = 'Staff Sign In',
  defaultCustomerName = '',
  onSignOut,
}) => {
  const [catalog, setCatalog] = useState<StorefrontCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<StorefrontPage>('home');
  const [search, setSearch] = useState('');
  const [selectedVariantByProduct, setSelectedVariantByProduct] = useState<
    Record<number, number>
  >({});

  const [scannerOpen, setScannerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [supportChatOpen, setSupportChatOpen] = useState(false);
  const [savedOrders, setSavedOrders] = useState<SavedCustomerOrderRef[]>(() =>
    loadSavedOrderRefs()
  );
  const [prefillOrderRef, setPrefillOrderRef] = useState('');
  const [prefillOrderToken, setPrefillOrderToken] = useState('');
  const cartPanelRef = useRef<HTMLElement | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState(defaultCustomerName);
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('Lusaka Delivery');
  const [notes, setNotes] = useState('');

  const handleOpenOrderFromNotification = useCallback((orderRef: string) => {
    setPrefillOrderRef(orderRef);
    setActivePage('my_orders');
  }, []);

  const customerNotif = useCustomerNotifications({
    customerName: customerName || defaultCustomerName,
    onOpenOrder: handleOpenOrderFromNotification,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const orderParam = params.get('order');
    if (orderParam) {
      setPrefillOrderRef(orderParam);
      setActivePage('my_orders');
    }
  }, []);

  useEffect(() => {
    if (defaultCustomerName && !customerName) {
      setCustomerName(defaultCustomerName);
    }
  }, [defaultCustomerName, customerName]);

  const [paymentOption, setPaymentOption] = useState<OnlinePaymentOption>('website');
  const [paymentForm, setPaymentForm] = useState<PaymentMethodFormState>({
    paymentMethod: 'airtel_money',
    mobileNumber: '',
    cardHolderName: '',
    cardNumber: '',
    cardExpiry: '',
    cardCvc: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<WhatsAppOrderResponse | null>(null);
  const [liveOrderState, setLiveOrderState] = useState<PublicOnlineOrderPayload | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<PaymentGatewayStatus | null>(null);
  const [copiedKey, setCopiedKey] = useState<'message' | 'link' | null>(null);

  const loadCatalog = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [data, capabilities] = await Promise.all([
        fetchStorefrontCatalog(),
        fetchStorefrontPaymentCapabilities().catch(() => null),
      ]);
      setCatalog(data);
      if (capabilities) {
        setGatewayStatus(capabilities);
      }
      setSelectedVariantByProduct((prev) => {
        const next: Record<number, number> = { ...prev };
        for (const product of data.products) {
          if (!next[product.id] || !product.variants.some((v) => v.id === next[product.id])) {
            const firstInStock = product.variants.find((v) => v.stockQty > 0) || product.variants[0];
            if (firstInStock) {
              next[product.id] = firstInStock.id;
            }
          }
        }
        return next;
      });
    } catch (err: any) {
      if (!silent) {
        setError(err?.message || 'Unable to load online store catalog right now.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadCatalog(false);
  }, [loadCatalog]);

  // Automatically poll submitted order status until payment is confirmed
  useEffect(() => {
    if (!submittedOrder?.orderRef || !submittedOrder?.paymentToken) return;
    const status = liveOrderState?.paymentStatus || submittedOrder.paymentStatus;
    if (status === 'paid' || status === 'failed') return;

    const intervalMs =
      status === 'processing'
        ? liveOrderState?.gatewayProvider === 'innowear_instant'
          ? 900
          : 1800
        : 2500;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetchPublicOnlineOrder(
          submittedOrder.orderRef,
          submittedOrder.paymentToken
        );
        setLiveOrderState(res.order);
        if (res.order.paymentStatus === 'paid') {
          loadCatalog(true);
        }
      } catch {
        // Keep polling gracefully on transient error
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [submittedOrder, liveOrderState?.paymentStatus, liveOrderState?.gatewayProvider, loadCatalog]);

  const business = catalog?.business || {
    businessName: 'InnoWear',
    tagline: 'Tailored Apparel & Retail Operations',
    currencyCode: 'ZMW',
    currencySymbol: 'K',
    headquarters: 'Lusaka, Zambia',
    phone: '+260 97 000 0000',
    receiptFooter: 'Thank you for choosing InnoWear.',
  };

  const saveOrderToDevice = useCallback((entry: SavedCustomerOrderRef) => {
    setSavedOrders((prev) => {
      const next = [entry, ...prev.filter((o) => o.orderRef !== entry.orderRef)].slice(0, 20);
      try {
        window.localStorage.setItem(SAVED_ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const removeSavedOrderFromDevice = useCallback((orderRef: string) => {
    setSavedOrders((prev) => {
      const next = prev.filter((o) => o.orderRef !== orderRef);
      try {
        window.localStorage.setItem(SAVED_ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const filteredProducts = useMemo(() => {
    if (!catalog) return [];
    const q = search.trim().toLowerCase();
    const list = catalog.products.filter((p) => {
      if (activePage === 'mens_fashion') {
        const matchesMens =
          p.category === 'mens_fashion' ||
          (p.category === 'clothes' &&
            !/\b(women|women's|womens|ladies|dress|skirt|gown|blouse|handbag|heels)\b/i.test(
              `${p.name} ${p.description}`
            ));
        if (!matchesMens) return false;
      } else if (activePage === 'womens_fashion') {
        const matchesWomens =
          p.category === 'womens_fashion' ||
          (p.category === 'clothes' &&
            !/\b(men|men's|mens|gents|necktie|boxers)\b/i.test(
              `${p.name} ${p.description}`
            ));
        if (!matchesWomens) return false;
      } else if (activePage === 'shoes') {
        if (p.category !== 'shoes') return false;
      } else if (activePage === 'bags') {
        if (p.category !== 'bags') return false;
      } else if (activePage === 'curtains_carpets') {
        if (p.category !== 'curtains_carpets') return false;
      }

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });

    if (activePage === 'new_arrivals') {
      return [...list].sort((a, b) => b.id - a.id);
    }
    return list;
  }, [catalog, activePage, search]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.sellingPriceZmw * item.quantity, 0),
    [cart]
  );

  const clearSubmittedState = () => {
    setSubmittedOrder(null);
    setLiveOrderState(null);
    setOrderError(null);
  };

  const addSpecificVariantToOrder = (
    product: StorefrontProduct,
    variant: StorefrontVariant
  ) => {
    if (!variant || variant.stockQty <= 0) return;
    clearSubmittedState();
    setSelectedVariantByProduct((prev) => ({
      ...prev,
      [product.id]: variant.id,
    }));
    setCart((prev) => {
      const existing = prev.find((c) => c.variant.id === variant.id);
      if (existing) {
        const nextQty = Math.min(existing.quantity + 1, variant.stockQty);
        return prev.map((c) =>
          c.variant.id === variant.id ? { ...c, quantity: nextQty } : c
        );
      }
      return [...prev, { product, variant, quantity: 1 }];
    });
  };

  const addToOrder = (product: StorefrontProduct) => {
    const selectedId = selectedVariantByProduct[product.id];
    const variant =
      product.variants.find((v) => v.id === selectedId) ||
      product.variants.find((v) => v.stockQty > 0);
    if (!variant || variant.stockQty <= 0) return;
    addSpecificVariantToOrder(product, variant);
  };

  const handleJumpToCart = () => {
    if (activePage === 'my_orders' || activePage === 'contact') {
      setActivePage('home');
    }
    window.setTimeout(() => {
      cartPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const updateCartQty = (variantId: number, delta: number) => {
    clearSubmittedState();
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.variant.id !== variantId) return item;
          const next = Math.min(item.quantity + delta, item.variant.stockQty);
          return next > 0 ? { ...item, quantity: next } : null;
        })
        .filter((item): item is CartItem => item !== null)
    );
  };

  const removeFromCart = (variantId: number) => {
    clearSubmittedState();
    setCart((prev) => prev.filter((item) => item.variant.id !== variantId));
  };

  const canSubmitOrder =
    cart.length > 0 && customerName.trim().length > 0 && deliveryAddress.trim().length > 0;

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitOrder || submitting) return;

    setOrderError(null);

    let validatedWebsitePayment: ReturnType<typeof validatePaymentMethodInput> | null = null;
    if (paymentOption === 'website') {
      validatedWebsitePayment = validatePaymentMethodInput(
        paymentForm,
        customerPhone,
        Boolean(gatewayStatus?.liveGatewayEnabled)
      );
      if (!validatedWebsitePayment.valid || !validatedWebsitePayment.payload) {
        setOrderError(validatedWebsitePayment.error || 'Check your payment details.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const orderRes = await submitWhatsAppOrder({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: deliveryAddress.trim(),
        notes: notes.trim(),
        paymentOption,
        paymentMethod: paymentForm.paymentMethod,
        customerNotificationKey: customerNotif.activeOrderNotificationKey || undefined,
        items: cart.map((c) => ({
          variantId: c.variant.id,
          quantity: c.quantity,
        })),
      });
      setSubmittedOrder(orderRes);
      saveOrderToDevice({
        orderRef: orderRes.orderRef,
        paymentToken: orderRes.paymentToken,
        createdAt: new Date().toISOString(),
        totalZmw: orderRes.totalZmw,
      });

      if (paymentOption === 'website' && validatedWebsitePayment?.payload) {
        const paidStart = await initiatePublicOnlinePayment(orderRes.orderRef, {
          token: orderRes.paymentToken,
          ...validatedWebsitePayment.payload,
        });
        setLiveOrderState(paidStart.order);
      } else {
        const fetched = await fetchPublicOnlineOrder(orderRes.orderRef, orderRes.paymentToken);
        setLiveOrderState(fetched.order);
      }
    } catch (err: any) {
      setOrderError(err?.message || 'Unable to process order right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (text: string, key: 'message' | 'link') => {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleStartNewOrder = () => {
    setCart([]);
    setNotes('');
    clearSubmittedState();
  };

  const activeStatus = liveOrderState?.paymentStatus || submittedOrder?.paymentStatus;

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col">
      {/* Top Storefront Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090B]/95 backdrop-blur px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#D4AF37]/60 bg-[#111114] text-[#D4AF37] font-display text-sm font-semibold">
            IW
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm sm:text-base font-semibold text-zinc-50 truncate">
              {business.businessName} Online Store
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              {business.headquarters} · Pay Online or via WhatsApp Link ({formatWhatsAppDisplayNumber(business.phone)})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setNotificationsOpen(true)}
            aria-label={`Customer notifications${
              customerNotif.unreadCount > 0 ? ` (${customerNotif.unreadCount} unread)` : ''
            }`}
            className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Bell
              className={`h-3.5 w-3.5 ${
                customerNotif.subscribed && customerNotif.internetConnected
                  ? 'text-[#D4AF37]'
                  : 'text-zinc-400'
              }`}
            />
            <span className="hidden sm:inline">
              {customerNotif.subscribed && customerNotif.internetConnected
                ? 'Alerts On'
                : 'Alerts'}
            </span>
            {customerNotif.unreadCount > 0 && (
              <span className="font-mono-tabular text-[11px] font-semibold text-[#D4AF37]">
                {customerNotif.unreadCount}
              </span>
            )}
          </button>
          <ThemeToggle variant="compact" />
          {onExitStorefront && (
            <button
              type="button"
              onClick={onExitStorefront}
              className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{exitLabel}</span>
            </button>
          )}
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[38px] inline-flex items-center gap-1.5 border border-[#D4AF37]/40 bg-[#111114] px-3 py-1.5 text-xs font-medium text-[#F3E5AB] hover:border-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </header>

      {/* Storefront Navigation Bar */}
      <nav
        aria-label="Online storefront navigation"
        className="border-b border-zinc-800/80 bg-[#111114] px-4 sm:px-8"
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 py-2.5 overflow-x-auto">
          <div className="flex items-center gap-1 shrink-0">
            {CATEGORY_TABS.map((tab) => {
              const active = activePage === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePage(tab.id)}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                    active
                      ? 'bg-[#D4AF37] text-[#09090B] border-[#D4AF37] font-semibold'
                      : 'text-zinc-300 border-transparent hover:text-[#F3E5AB] hover:border-zinc-800'
                  }`}
                >
                  {tab.id === 'home' && <Home className="h-3.5 w-3.5" />}
                  {tab.id === 'new_arrivals' && <Sparkles className="h-3.5 w-3.5" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 border-l border-zinc-800 pl-3">
            <button
              type="button"
              onClick={handleJumpToCart}
              className="min-h-[36px] inline-flex items-center gap-1.5 border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Shopping Cart ({cartCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePage('my_orders')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                activePage === 'my_orders'
                  ? 'bg-[#D4AF37] text-[#09090B] border-[#D4AF37] font-semibold'
                  : 'border-zinc-800 bg-[#09090B] text-zinc-200 hover:border-[#D4AF37]/60'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span>My Orders</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePage('contact')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                activePage === 'contact'
                  ? 'bg-[#D4AF37] text-[#09090B] border-[#D4AF37] font-semibold'
                  : 'border-zinc-800 bg-[#09090B] text-zinc-200 hover:border-[#D4AF37]/60'
              }`}
            >
              <Phone className="h-3.5 w-3.5" />
              <span>Contact Us</span>
            </button>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] transition-colors cursor-pointer whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Scanning</span>
            </button>

            <button
              type="button"
              onClick={() => setSupportChatOpen(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/12 px-3 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Headphones className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>AI Support</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {activePage === 'my_orders' ? (
          <StorefrontMyOrdersSection
            savedOrders={savedOrders}
            currencySymbol={business.currencySymbol}
            prefillOrderRef={prefillOrderRef}
            prefillToken={prefillOrderToken}
            onSaveOrderRef={saveOrderToDevice}
            onRemoveSavedOrder={removeSavedOrderFromDevice}
            onOpenPaymentLink={onOpenPaymentLink}
          />
        ) : activePage === 'contact' ? (
          <div className="space-y-6">
            <section className="border border-zinc-800 bg-[#111114] p-6 sm:p-8 space-y-6">
              <div>
                <p className="text-xs font-medium text-[#D4AF37] mb-1">Get In Touch</p>
                <h1 className="font-display text-2xl font-semibold text-zinc-50">
                  Contact {business.businessName} Fashion Collection
                </h1>
                <p className="mt-1 text-sm text-zinc-400 max-w-2xl">
                  Reach our Zambia retail and online fulfillment team for sizing assistance,
                  bulk curtain &amp; carpet inquiries, delivery updates, or payment support.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="border border-zinc-800 bg-[#09090B] p-5 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#D4AF37] text-xs font-medium">
                    <MapPin className="h-4 w-4" />
                    <span>Showroom &amp; Dispatch</span>
                  </div>
                  <p className="text-sm font-medium text-zinc-100">{business.headquarters}</p>
                  <p className="text-xs text-zinc-400">
                    Nationwide courier &amp; same-day Lusaka delivery available.
                  </p>
                </div>

                <div className="border border-zinc-800 bg-[#09090B] p-5 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#D4AF37] text-xs font-medium">
                    <Phone className="h-4 w-4" />
                    <span>Phone &amp; WhatsApp Orders</span>
                  </div>
                  <p className="font-mono-tabular text-sm font-medium text-zinc-100">
                    {formatWhatsAppDisplayNumber(business.phone)}
                  </p>
                  <a
                    href={buildWhatsAppUrl(
                      business.phone,
                      `Hello ${business.businessName}! I would like assistance from your online store.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:underline pt-1"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Message us on WhatsApp</span>
                  </a>
                </div>

                <div className="border border-zinc-800 bg-[#09090B] p-5 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#D4AF37] text-xs font-medium">
                    <Clock className="h-4 w-4" />
                    <span>Storefront Hours</span>
                  </div>
                  <p className="text-sm font-medium text-zinc-100">Online Store Open 24/7</p>
                  <p className="text-xs text-zinc-400">
                    Instant Airtel Money, MTN MoMo, Card &amp; WhatsApp Payment Links.
                  </p>
                </div>
              </div>
            </section>

            <FirestoreErrorBoundary title="Customer Feedback Error">
              <StorefrontFeedbackSection
                defaultCustomerName={customerName || defaultCustomerName}
                defaultOrderRef={submittedOrder?.orderRef || liveOrderState?.orderRef || ''}
                businessName={business.businessName}
              />
            </FirestoreErrorBoundary>
          </div>
        ) : (
          <>
        {/* Store Hero Banner */}
        <section className="border border-zinc-800 bg-[#111114] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#D4AF37]">
              <CreditCard className="h-3.5 w-3.5" />
              <span>
                Website Checkout &amp; WhatsApp Payment Links · Automatic Confirmation ·{' '}
                {business.currencyCode} ({business.currencySymbol})
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-50 [text-wrap:balance]">
              {activePage === 'home'
                ? `Shop ${business.businessName} Collections Online`
                : CATEGORY_TABS.find((t) => t.id === activePage)?.label ||
                  `Shop ${business.businessName}`}
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              {business.tagline}. Pick your items, size, and colour, then pay directly on the
              website or receive a secure payment link via WhatsApp—both with instant automatic
              confirmation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="h-4 w-4 text-[#D4AF37]" />
              <span>Scan Product / Order</span>
            </button>

            <a
              href="#customer-feedback"
              className="min-h-[42px] inline-flex items-center justify-center gap-2 border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-semibold text-zinc-200 hover:border-[#D4AF37] transition-colors whitespace-nowrap shrink-0"
            >
              <Star className="h-4 w-4 text-[#D4AF37]" />
              <span>Customer Feedback</span>
            </a>

            <a
              href={buildWhatsAppUrl(
                business.phone,
                `Hello ${business.businessName}! I would like to inquire about an item in your online store.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] inline-flex items-center justify-center gap-2 border border-emerald-500/50 bg-emerald-950/30 px-4 py-2 text-xs font-semibold text-emerald-400 hover:border-emerald-400 transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Chat on WhatsApp</span>
            </a>
          </div>
        </section>

        {/* Filter & Search Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-zinc-400">
            Showing{' '}
            <span className="font-mono-tabular font-semibold text-zinc-100">
              {filteredProducts.length}
            </span>{' '}
            {filteredProducts.length === 1 ? 'item' : 'items'} in{' '}
            <span className="text-[#D4AF37] font-medium">
              {CATEGORY_TABS.find((t) => t.id === activePage)?.label || 'Home'}
            </span>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search fashion, shoes, handbags, curtains..."
              aria-label="Search store products"
              className="min-h-[42px] w-full border border-zinc-800 bg-[#111114] pl-9 pr-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {/* Catalog + Order Checkout Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Product Grid */}
          <section className="lg:col-span-8">
            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="border border-zinc-800 bg-[#111114] p-5 space-y-3">
                    <div className="h-44 bg-zinc-900" />
                    <div className="h-4 w-2/3 bg-zinc-800" />
                    <div className="h-3 w-1/2 bg-zinc-800/70" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="border border-red-500/40 bg-red-950/30 p-6 space-y-3">
                <p className="text-sm text-red-200">{error}</p>
                <button
                  type="button"
                  onClick={() => loadCatalog(false)}
                  className="min-h-[38px] border border-red-400/50 px-4 py-1.5 text-xs font-medium text-red-100 cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="border border-zinc-800 bg-[#111114] p-10 text-center space-y-2">
                <Package className="h-8 w-8 text-zinc-500 mx-auto" />
                <p className="text-sm font-medium text-zinc-200">
                  No products found in this category
                </p>
                <p className="text-xs text-zinc-500">
                  {catalog && catalog.products.length === 0
                    ? 'Products added in Inventory will appear here automatically for online orders.'
                    : 'Try clearing your search or choosing another category.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {filteredProducts.map((product) => {
                  const selectedVariantId = selectedVariantByProduct[product.id];
                  const activeVariant =
                    product.variants.find((v) => v.id === selectedVariantId) ||
                    product.variants[0];
                  const inStock = Boolean(activeVariant && activeVariant.stockQty > 0);
                  const quickWhatsAppText = activeVariant
                    ? buildWhatsAppOrderMessage({
                        businessName: business.businessName,
                        currencySymbol: business.currencySymbol,
                        customerName: customerName || 'Online Customer',
                        customerPhone,
                        deliveryAddress: deliveryAddress || 'Store Pickup',
                        items: [
                          {
                            productName: product.name,
                            size: activeVariant.size,
                            colour: activeVariant.colour,
                            quantity: 1,
                            unitPriceZmw: product.sellingPriceZmw,
                          },
                        ],
                      })
                    : '';

                  return (
                    <article
                      key={product.id}
                      className="border border-zinc-800 bg-[#111114] flex flex-col justify-between"
                    >
                      <div>
                        <div className="relative h-52 bg-[#09090B] border-b border-zinc-800 overflow-hidden flex items-center justify-center">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="text-center space-y-1.5">
                              <span className="font-display text-2xl font-semibold text-[#D4AF37]">
                                {product.name.slice(0, 2).toUpperCase()}
                              </span>
                              <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                                {CATEGORY_DISPLAY_LABELS[product.category] || product.category}
                              </p>
                            </div>
                          )}
                          <span className="absolute top-3 left-3 border border-zinc-800 bg-[#09090B]/90 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-300">
                            {CATEGORY_DISPLAY_LABELS[product.category] || product.category}
                          </span>
                        </div>

                        <div className="p-5 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h2 className="font-display text-base font-semibold text-zinc-100 truncate">
                                {product.name}
                              </h2>
                              <p className="font-mono-tabular text-[11px] text-zinc-500">
                                SKU: {product.sku}
                              </p>
                            </div>
                            <p className="font-mono-tabular text-base font-semibold text-[#D4AF37] shrink-0">
                              {formatZmw(product.sellingPriceZmw, business.currencySymbol)}
                            </p>
                          </div>

                          {product.description && (
                            <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2">
                              {product.description}
                            </p>
                          )}

                          {/* Variant Selection */}
                          {product.variants.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              <p className="text-[11px] font-medium text-zinc-400">
                                Size & Colour
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {product.variants.map((v) => {
                                  const isSelected = activeVariant?.id === v.id;
                                  const soldOut = v.stockQty <= 0;
                                  return (
                                    <button
                                      key={v.id}
                                      type="button"
                                      disabled={soldOut}
                                      onClick={() =>
                                        setSelectedVariantByProduct((prev) => ({
                                          ...prev,
                                          [product.id]: v.id,
                                        }))
                                      }
                                      className={`px-2.5 py-1 text-[11px] border transition-colors ${
                                        soldOut
                                          ? 'border-zinc-800 text-zinc-600 line-through cursor-not-allowed opacity-60'
                                          : isSelected
                                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3E5AB] font-medium cursor-pointer'
                                            : 'border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-zinc-700 cursor-pointer'
                                      }`}
                                    >
                                      {v.size} · {v.colour}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="px-5 pb-5 pt-2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!inStock}
                          onClick={() => addToOrder(product)}
                          className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          <span>{inStock ? 'Add to Order' : 'Out of Stock'}</span>
                        </button>

                        {inStock && (
                          <a
                            href={buildWhatsAppUrl(business.phone, quickWhatsAppText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Quick inquiry via WhatsApp"
                            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 border border-emerald-500/50 bg-emerald-950/30 px-3 py-2 text-xs font-medium text-emerald-400 hover:border-emerald-400 transition-colors whitespace-nowrap"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Sticky Checkout & Payment Panel */}
          <aside
            id="shopping-cart-panel"
            ref={cartPanelRef}
            className="lg:col-span-4 lg:sticky lg:top-24 border border-zinc-800 bg-[#111114] p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="h-4 w-4 text-[#D4AF37]" />
                <h2 className="font-display text-base font-semibold text-zinc-100">
                  Shopping Cart &amp; Checkout
                </h2>
              </div>
              <span className="font-mono-tabular text-xs font-medium text-[#D4AF37]">
                {cartCount} {cartCount === 1 ? 'item' : 'items'}
              </span>
            </div>

            {cart.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-xs text-zinc-400">Your order bag is empty.</p>
                <p className="text-[11px] text-zinc-500">
                  Select a size and colour from any item and click &ldquo;Add to Order&rdquo;.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-zinc-800/80 max-h-56 overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div key={item.variant.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-100 truncate">
                          {item.product.name}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          {item.variant.size} · {item.variant.colour}
                        </p>
                        <p className="font-mono-tabular text-xs text-[#D4AF37] mt-1">
                          {formatZmw(
                            item.product.sellingPriceZmw * item.quantity,
                            business.currencySymbol
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.product.name} quantity`}
                          disabled={Boolean(submittedOrder)}
                          onClick={() => updateCartQty(item.variant.id, -1)}
                          className="h-7 w-7 flex items-center justify-center border border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center font-mono-tabular text-xs text-zinc-100">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.product.name} quantity`}
                          disabled={Boolean(submittedOrder)}
                          onClick={() => updateCartQty(item.variant.id, 1)}
                          className="h-7 w-7 flex items-center justify-center border border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${item.product.name}`}
                          disabled={Boolean(submittedOrder)}
                          onClick={() => removeFromCart(item.variant.id)}
                          className="h-7 w-7 flex items-center justify-center text-zinc-500 hover:text-red-400 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t border-zinc-800 pt-3 flex items-center justify-between">
                  <span className="text-xs text-zinc-400">Order Total</span>
                  <span className="font-mono-tabular text-lg font-semibold text-[#D4AF37]">
                    {formatZmw(cartTotal, business.currencySymbol)}
                  </span>
                </div>

                {!submittedOrder ? (
                  <form onSubmit={handleCheckoutSubmit} className="space-y-3 border-t border-zinc-800 pt-4">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                        Your Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Chanda Mwansa"
                        className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                        Your WhatsApp Number
                      </label>
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => {
                          setCustomerPhone(e.target.value);
                          if (!paymentForm.mobileNumber) {
                            setPaymentForm((prev) => ({ ...prev, mobileNumber: e.target.value }));
                          }
                        }}
                        placeholder="+260 97 ..."
                        className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                        Delivery Area or Store Pickup *
                      </label>
                      <input
                        type="text"
                        required
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="e.g. Kabulonga, Lusaka or Store Pickup"
                        className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                        Notes (Optional)
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Preferred delivery time or fit note"
                        className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    {/* Payment Option Choice */}
                    <div className="border-t border-zinc-800 pt-3 space-y-2">
                      <p className="text-[11px] font-medium text-zinc-300">
                        Choose How to Pay *
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentOption('website');
                            setOrderError(null);
                          }}
                          className={`border p-2.5 text-left transition-colors cursor-pointer ${
                            paymentOption === 'website'
                              ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3E5AB]'
                              : 'border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            <CreditCard className="h-3.5 w-3.5 text-[#D4AF37]" />
                            <span className="text-xs font-semibold">Pay on Website</span>
                          </div>
                          <p className="text-[10px] text-zinc-400 leading-snug">
                            Instant checkout & auto confirmation
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPaymentOption('whatsapp_link');
                            setOrderError(null);
                          }}
                          className={`border p-2.5 text-left transition-colors cursor-pointer ${
                            paymentOption === 'whatsapp_link'
                              ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3E5AB]'
                              : 'border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-xs font-semibold">WhatsApp Link</span>
                          </div>
                          <p className="text-[10px] text-zinc-400 leading-snug">
                            Get payment link via WhatsApp
                          </p>
                        </button>
                      </div>
                    </div>

                    {paymentOption === 'website' && (
                      <div className="border border-zinc-800 bg-[#09090B]/60 p-3">
                        <OnlinePaymentCheckoutFields
                          value={paymentForm}
                          onChange={setPaymentForm}
                          disabled={submitting}
                          liveHostedCardRedirect={Boolean(gatewayStatus?.liveGatewayEnabled)}
                        />
                      </div>
                    )}

                    {orderError && (
                      <div className="border border-red-500/40 bg-red-950/30 px-3 py-2 text-[11px] text-red-200">
                        {orderError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={!canSubmitOrder || submitting}
                      className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>
                            {paymentOption === 'website'
                              ? 'Initiating Payment...'
                              : 'Creating Payment Link...'}
                          </span>
                        </>
                      ) : paymentOption === 'website' ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>
                            Pay {formatZmw(cartTotal, business.currencySymbol)} on Website
                          </span>
                        </>
                      ) : (
                        <>
                          <MessageCircle className="h-4 w-4" />
                          <span>Order & Get WhatsApp Payment Link</span>
                        </>
                      )}
                    </button>
                  </form>
                ) : activeStatus === 'paid' && liveOrderState ? (
                  /* Automatic Payment Confirmed View */
                  <div className="border border-emerald-500/40 bg-emerald-950/30 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-emerald-400">
                          Payment Confirmed Automatically!
                        </p>
                        <p className="text-[11px] text-zinc-200 leading-relaxed">
                          Order <span className="font-mono-tabular">{liveOrderState.orderRef}</span>{' '}
                          paid via {formatPaymentMethodLabel(liveOrderState.paymentMethod)}.
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-emerald-500/20 pt-2.5 space-y-1 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Receipt No</span>
                        <span className="font-mono-tabular font-semibold text-zinc-100">
                          {liveOrderState.linkedReceiptNumber}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-400">Payment Ref</span>
                        <span className="font-mono-tabular text-zinc-200">
                          {liveOrderState.paymentReference}
                        </span>
                      </div>
                      {liveOrderState.payerAccount && (
                        <div className="flex justify-between">
                          <span className="text-zinc-400">Account</span>
                          <span className="font-mono-tabular text-zinc-200">
                            {liveOrderState.payerAccount}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-1">
                      <a
                        href={liveOrderState.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>Send Paid Receipt on WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={handleStartNewOrder}
                        className="min-h-[36px] w-full border border-zinc-700 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
                      >
                        Start Another Order
                      </button>
                    </div>
                  </div>
                ) : activeStatus === 'processing' ? (
                  /* Automatic Verification / Hosted Gateway Checkout in Progress */
                  <div className="border border-[#D4AF37]/50 bg-[#09090B] p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-[#F3E5AB]">
                          {liveOrderState?.checkoutUrl
                            ? 'Complete Payment on Gateway Page'
                            : 'Confirming Payment Automatically...'}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                          {liveOrderState?.checkoutUrl
                            ? `Order ${submittedOrder.orderRef} is ready. Open the secure payment page below; this panel confirms automatically as soon as you pay.`
                            : `Order ${submittedOrder.orderRef} · Verifying ${formatPaymentMethodLabel(
                                liveOrderState?.paymentMethod || submittedOrder.paymentMethod
                              )}`}
                        </p>
                      </div>
                    </div>

                    {liveOrderState?.checkoutUrl && (
                      <a
                        href={liveOrderState.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors"
                      >
                        <ExternalLink className="h-4 w-4" />
                        <span>Open Secure Payment Page</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={handleStartNewOrder}
                      className="w-full text-center text-[11px] text-zinc-400 hover:text-[#D4AF37] cursor-pointer pt-1"
                    >
                      Cancel & Start New Order
                    </button>
                  </div>
                ) : activeStatus === 'failed' ? (
                  <div className="border border-red-500/40 bg-red-950/30 p-4 space-y-3">
                    <p className="text-xs font-semibold text-red-200">
                      Payment Could Not Be Completed
                    </p>
                    <p className="text-[11px] text-red-200/90 leading-relaxed">
                      Order {submittedOrder.orderRef} was not paid or stock changed before
                      settlement. You can open the payment link to retry or start a fresh order.
                    </p>
                    <div className="flex gap-2">
                      {onOpenPaymentLink && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPaymentLink(submittedOrder.orderRef, submittedOrder.paymentToken)
                          }
                          className="min-h-[38px] flex-1 bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#09090B] cursor-pointer"
                        >
                          Retry Payment
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleStartNewOrder}
                        className="min-h-[38px] flex-1 border border-zinc-700 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-200 cursor-pointer"
                      >
                        New Order
                      </button>
                    </div>
                  </div>
                ) : (
                  /* WhatsApp Payment Link Ready (Pending Payment, Auto-Polling) */
                  <div className="border border-emerald-500/40 bg-emerald-950/25 p-4 space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-emerald-400">
                          Order {submittedOrder.orderRef} Created
                        </p>
                        <span className="inline-flex items-center gap-1 text-[10px] text-amber-300">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Awaiting Payment
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-300 leading-relaxed">
                        Send this order and payment link via WhatsApp. Once paid, confirmation
                        updates here automatically.
                      </p>
                    </div>

                    <a
                      href={submittedOrder.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>Send Order & Payment Link on WhatsApp</span>
                    </a>

                    {submittedOrder.customerWhatsappLinkUrl && (
                      <a
                        href={submittedOrder.customerWhatsappLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] w-full inline-flex items-center justify-center gap-2 border border-emerald-500/50 bg-emerald-950/30 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:border-emerald-400 transition-colors"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Send Payment Link to My WhatsApp</span>
                      </a>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      {onOpenPaymentLink ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPaymentLink(submittedOrder.orderRef, submittedOrder.paymentToken)
                          }
                          className="min-h-[36px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Open Pay Link</span>
                        </button>
                      ) : (
                        <a
                          href={submittedOrder.paymentLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-[#D4AF37]"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Open Pay Link</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopyText(submittedOrder.paymentLink, 'link')}
                        className="min-h-[36px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
                      >
                        {copiedKey === 'link' ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span>Link Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy Pay Link</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyText(submittedOrder.messageText, 'message')}
                      className="min-h-[34px] w-full inline-flex items-center justify-center gap-1.5 border border-zinc-800 bg-[#09090B] px-3 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      {copiedKey === 'message' ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          <span>WhatsApp Message Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy Full WhatsApp Message</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleStartNewOrder}
                      className="w-full text-center text-[11px] text-zinc-400 hover:text-[#D4AF37] cursor-pointer pt-1"
                    >
                      Start New Order
                    </button>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>

        <FirestoreErrorBoundary title="Customer Feedback Error">
          <StorefrontFeedbackSection
            defaultCustomerName={customerName || defaultCustomerName}
            defaultOrderRef={submittedOrder?.orderRef || liveOrderState?.orderRef || ''}
            businessName={business.businessName}
          />
        </FirestoreErrorBoundary>
          </>
        )}
      </main>

      <footer className="border-t border-zinc-800/80 bg-[#111114] px-4 sm:px-8 py-5 text-center text-xs text-zinc-500">
        {business.businessName} Fashion Collection · {business.headquarters} ·{' '}
        {business.currencyCode}
      </footer>

      <StorefrontScannerModal
        isOpen={scannerOpen}
        products={catalog?.products || []}
        currencySymbol={business.currencySymbol}
        onClose={() => setScannerOpen(false)}
        onAddToCart={addSpecificVariantToOrder}
        onLookupOrder={(orderRef, token) => {
          setPrefillOrderRef(orderRef);
          if (token) setPrefillOrderToken(token);
          setActivePage('my_orders');
        }}
      />

      <CustomerNotificationModal
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        businessName={business.businessName}
        platform={customerNotif.platform}
        deviceLabel={customerNotif.deviceLabel}
        internetConnected={customerNotif.internetConnected}
        internetLatencyMs={customerNotif.internetLatencyMs}
        permission={customerNotif.permission}
        subscribed={customerNotif.subscribed}
        preferences={customerNotif.preferences}
        notifications={customerNotif.notifications}
        unreadCount={customerNotif.unreadCount}
        busy={customerNotif.busy}
        error={customerNotif.error}
        notice={customerNotif.notice}
        onCheckConnectivity={customerNotif.checkConnectivity}
        onEnable={customerNotif.enableNotifications}
        onDisable={customerNotif.disableNotifications}
        onUpdatePreferences={customerNotif.updateTopicPreferences}
        onMarkRead={customerNotif.markRead}
        onMarkAllRead={customerNotif.markAllRead}
        onOpenOrder={handleOpenOrderFromNotification}
      />

      {customerNotif.liveBanner && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm border border-[#D4AF37]/60 bg-[#111114] p-4 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-[#F3E5AB] truncate">
                {customerNotif.liveBanner.title}
              </p>
              <p className="text-xs text-zinc-200 leading-relaxed">
                {customerNotif.liveBanner.body}
              </p>
              <div className="flex items-center gap-3 pt-1">
                {customerNotif.liveBanner.orderRef && (
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenOrderFromNotification(customerNotif.liveBanner!.orderRef!);
                      customerNotif.dismissBanner();
                    }}
                    className="text-[11px] font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                  >
                    View Order
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(true)}
                  className="text-[11px] text-zinc-300 hover:text-[#F3E5AB] cursor-pointer"
                >
                  Open Alerts
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={customerNotif.dismissBanner}
              aria-label="Dismiss storefront alert"
              className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
      <StorefrontSupportWidget
        businessName={business.businessName}
        isOpen={supportChatOpen}
        onClose={() => setSupportChatOpen(false)}
      />
    </div>
  );
};
