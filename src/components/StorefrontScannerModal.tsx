import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Package,
  QrCode,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import type { StorefrontProduct, StorefrontVariant } from '../types.ts';
import { formatZmw } from '../lib/api.ts';

interface StorefrontScannerModalProps {
  isOpen: boolean;
  products: StorefrontProduct[];
  currencySymbol: string;
  onClose: () => void;
  onAddToCart: (product: StorefrontProduct, variant: StorefrontVariant) => void;
  onLookupOrder: (orderRef: string, token?: string) => void;
}

function parseScannedCode(raw: string): {
  kind: 'order' | 'product';
  code: string;
  token?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'product', code: '' };

  if (trimmed.includes('order=')) {
    try {
      const url = new URL(trimmed, window.location.origin);
      const order = url.searchParams.get('order')?.trim() || '';
      const token = url.searchParams.get('token')?.trim() || undefined;
      if (order) return { kind: 'order', code: order.toUpperCase(), token };
    } catch {
      // Fallback to raw parsing
    }
  }

  if (/^IW-ORD-/i.test(trimmed)) {
    return { kind: 'order', code: trimmed.toUpperCase() };
  }

  return { kind: 'product', code: trimmed };
}

export const StorefrontScannerModal: React.FC<StorefrontScannerModalProps> = ({
  isOpen,
  products,
  currencySymbol,
  onClose,
  onAddToCart,
  onLookupOrder,
}) => {
  const [scanInput, setScanInput] = useState('');
  const [scannedQuery, setScannedQuery] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [addedNotice, setAddedNotice] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'BarcodeDetector' in window
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setAddedNotice(null);
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, stopCamera]);

  const handleDetectedValue = useCallback(
    (rawValue: string) => {
      const parsed = parseScannedCode(rawValue);
      if (!parsed.code) return;
      setScanInput(parsed.code);
      setScannedQuery(parsed.code);
      setAddedNotice(null);

      if (parsed.kind === 'order') {
        stopCamera();
        onLookupOrder(parsed.code, parsed.token);
        onClose();
      }
    },
    [onClose, onLookupOrder, stopCamera]
  );

  const startCamera = async () => {
    setCameraError(null);
    setAddedNotice(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser. Enter or scan a SKU below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);

      if (detectorSupported) {
        const BarcodeDetectorCtor = (window as any).BarcodeDetector;
        const detector = new BarcodeDetectorCtor({
          formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'],
        });

        pollRef.current = window.setInterval(async () => {
          const video = videoRef.current;
          if (!video || video.readyState < 2) return;
          try {
            const barcodes = await detector.detect(video);
            if (Array.isArray(barcodes) && barcodes.length > 0) {
              const value = String(barcodes[0]?.rawValue || '').trim();
              if (value) {
                handleDetectedValue(value);
                stopCamera();
              }
            }
          } catch {
            // Keep scanning smoothly
          }
        }, 350);
      } else {
        setCameraError(
          'Live camera preview is active, but automatic barcode decoding is unsupported on this browser. Type or scan the SKU code below.'
        );
      }
    } catch (err: any) {
      stopCamera();
      setCameraError(
        err?.message || 'Unable to access camera. Check camera permissions or type the SKU below.'
      );
    }
  };

  const matchedProducts = useMemo(() => {
    const q = scannedQuery.trim().toLowerCase();
    if (!q) return [];
    const exactSku = products.filter((p) => p.sku.toLowerCase() === q);
    if (exactSku.length > 0) return exactSku;
    return products.filter(
      (p) =>
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q)
    );
  }, [products, scannedQuery]);

  const featuredProduct = matchedProducts[0] || null;

  useEffect(() => {
    if (!featuredProduct) {
      setSelectedVariantId(null);
      return;
    }
    const firstInStock =
      featuredProduct.variants.find((v) => v.stockQty > 0) || featuredProduct.variants[0];
    setSelectedVariantId(firstInStock ? firstInStock.id : null);
  }, [featuredProduct]);

  if (!isOpen) return null;

  const activeVariant =
    featuredProduct?.variants.find((v) => v.id === selectedVariantId) ||
    featuredProduct?.variants[0] ||
    null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleDetectedValue(scanInput);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="storefront-scanner-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-xl border border-zinc-800 bg-[#111114] text-zinc-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-[#D4AF37]" />
            <div>
              <h2
                id="storefront-scanner-title"
                className="font-display text-base font-semibold text-zinc-50"
              >
                Product &amp; Order Scanning
              </h2>
              <p className="text-[11px] text-zinc-400">
                Scan a barcode/QR tag or enter an InnoWear SKU or Order Reference.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="p-2 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Camera Viewfinder */}
          <div className="border border-zinc-800 bg-[#09090B] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-zinc-200">
                Camera Barcode &amp; QR Reader
              </span>
              {cameraActive ? (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="min-h-[36px] inline-flex items-center gap-1.5 border border-red-500/40 bg-red-950/30 px-3 py-1.5 text-xs font-medium text-red-200 hover:border-red-400 cursor-pointer"
                >
                  <CameraOff className="h-3.5 w-3.5" />
                  Stop Camera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startCamera}
                  className="min-h-[36px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Start Camera Scan
                </button>
              )}
            </div>

            {cameraActive && (
              <div className="relative aspect-video w-full overflow-hidden border border-[#D4AF37]/40 bg-black">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-6 border border-[#D4AF37]/70" />
              </div>
            )}

            {cameraError && (
              <p className="text-xs text-amber-300 leading-relaxed">{cameraError}</p>
            )}
          </div>

          {/* Manual / USB Scanner Input */}
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="block text-xs font-medium text-zinc-300">
              Scan or Type SKU / Order Reference / Payment Link
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  autoFocus
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="e.g. IW-MF-SUIT-101 or IW-ORD-..."
                  className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] pl-9 pr-3 py-2 font-mono-tabular text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[42px] bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer whitespace-nowrap"
              >
                Scan Lookup
              </button>
            </div>
          </form>

          {addedNotice && (
            <div className="border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{addedNotice}</span>
            </div>
          )}

          {/* Matched Product Result */}
          {scannedQuery && !featuredProduct && (
            <div className="border border-zinc-800 bg-[#09090B] p-6 text-center space-y-1.5">
              <Package className="h-6 w-6 text-zinc-500 mx-auto" />
              <p className="text-xs font-medium text-zinc-200">
                No product matched &ldquo;{scannedQuery}&rdquo;
              </p>
              <p className="text-[11px] text-zinc-500">
                Check the product SKU label or enter an Order Reference starting with IW-ORD-.
              </p>
            </div>
          )}

          {featuredProduct && (
            <div className="border border-[#D4AF37]/40 bg-[#09090B] p-4 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-mono-tabular text-[11px] text-[#D4AF37]">
                    SKU: {featuredProduct.sku}
                  </p>
                  <h3 className="font-display text-base font-semibold text-zinc-50 truncate">
                    {featuredProduct.name}
                  </h3>
                  {featuredProduct.description && (
                    <p className="mt-1 text-xs text-zinc-400 line-clamp-2">
                      {featuredProduct.description}
                    </p>
                  )}
                </div>
                <p className="font-mono-tabular text-base font-semibold text-[#D4AF37] shrink-0">
                  {formatZmw(featuredProduct.sellingPriceZmw, currencySymbol)}
                </p>
              </div>

              {featuredProduct.variants.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-zinc-400">
                    Select Size &amp; Colour
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {featuredProduct.variants.map((v) => {
                      const isSelected = activeVariant?.id === v.id;
                      const soldOut = v.stockQty <= 0;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={soldOut}
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`px-2.5 py-1 text-[11px] border transition-colors ${
                            soldOut
                              ? 'border-zinc-800 text-zinc-600 line-through cursor-not-allowed'
                              : isSelected
                                ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3E5AB] font-medium cursor-pointer'
                                : 'border-zinc-800 bg-[#111114] text-zinc-300 hover:border-zinc-700 cursor-pointer'
                          }`}
                        >
                          {v.size} · {v.colour} ({v.stockQty})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!activeVariant || activeVariant.stockQty <= 0}
                onClick={() => {
                  if (!activeVariant) return;
                  onAddToCart(featuredProduct, activeVariant);
                  setAddedNotice(
                    `Added ${featuredProduct.name} (${activeVariant.size} · ${activeVariant.colour}) to Shopping Cart.`
                  );
                }}
                className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-40 cursor-pointer"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>
                  {activeVariant && activeVariant.stockQty > 0
                    ? 'Add Scanned Item to Shopping Cart'
                    : 'Currently Out of Stock'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
