import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Package,
  Plus,
  QrCode,
  Search,
  X,
} from 'lucide-react';
import type { ProductWithVariants } from '../types.ts';
import { formatZmw } from '../lib/api.ts';

interface InventoryBarcodeScannerModalProps {
  isOpen: boolean;
  products: ProductWithVariants[];
  currencySymbol: string;
  autoApplyNewBarcode?: boolean;
  isOnline: boolean;
  onClose: () => void;
  onApplyNewSku: (skuCode: string) => void;
  onQuickRestock: (variantId: number, deltaQty: number, scannedCode: string) => Promise<void>;
}

export const InventoryBarcodeScannerModal: React.FC<InventoryBarcodeScannerModalProps> = ({
  isOpen,
  products,
  currencySymbol,
  autoApplyNewBarcode = false,
  isOnline,
  onClose,
  onApplyNewSku,
  onQuickRestock,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [scannedCode, setScannedCode] = useState('');
  const [autoFillNew, setAutoFillNew] = useState(autoApplyNewBarcode);
  const [restockQty, setRestockQty] = useState(1);
  const [busyVariantId, setBusyVariantId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'BarcodeDetector' in window
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    setAutoFillNew(autoApplyNewBarcode);
  }, [autoApplyNewBarcode, isOpen]);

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
      setFeedback(null);
      setErrorMsg(null);
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, stopCamera]);

  const matchedProduct = useMemo(() => {
    const q = scannedCode.trim().toUpperCase();
    if (!q) return null;
    return products.find((p) => p.sku.toUpperCase() === q) || null;
  }, [products, scannedCode]);

  const processScannedCode = useCallback(
    (rawValue: string) => {
      const normalized = rawValue.trim().toUpperCase().slice(0, 40);
      if (!normalized) return;

      setCodeInput(normalized);
      setScannedCode(normalized);
      setFeedback(null);
      setErrorMsg(null);

      const exists = products.some((p) => p.sku.toUpperCase() === normalized);
      if (!exists && autoFillNew) {
        stopCamera();
        onApplyNewSku(normalized);
        onClose();
      }
    },
    [autoFillNew, onApplyNewSku, onClose, products, stopCamera]
  );

  const startCamera = async () => {
    setCameraError(null);
    setFeedback(null);
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser. Scan with a USB barcode reader or enter the code below.'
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
          formats: [
            'ean_13',
            'ean_8',
            'upc_a',
            'upc_e',
            'code_128',
            'code_39',
            'itf',
            'codabar',
            'qr_code',
          ],
        });

        pollRef.current = window.setInterval(async () => {
          const video = videoRef.current;
          if (!video || video.readyState < 2) return;
          try {
            const barcodes = await detector.detect(video);
            if (Array.isArray(barcodes) && barcodes.length > 0) {
              const value = String(barcodes[0]?.rawValue || '').trim();
              if (value) {
                stopCamera();
                processScannedCode(value);
              }
            }
          } catch {
            // Keep scanning smoothly
          }
        }, 320);
      } else {
        setCameraError(
          'Live camera preview is active, but automatic barcode decoding is unsupported on this browser. Type or scan with a USB scanner below.'
        );
      }
    } catch (err: any) {
      stopCamera();
      setCameraError(
        err?.message ||
          'Unable to access camera. Allow camera permission or enter the barcode manually below.'
      );
    }
  };

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    processScannedCode(codeInput);
  };

  const handleRestock = async (variantId: number, label: string, qty: number) => {
    if (!isOnline || busyVariantId === variantId) return;
    setBusyVariantId(variantId);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await onQuickRestock(variantId, qty, scannedCode);
      setFeedback(`Added +${qty} unit${qty === 1 ? '' : 's'} to ${label}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to add scanned stock.');
    } finally {
      setBusyVariantId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-scanner-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-xl border border-zinc-800 bg-[#111114] text-zinc-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-[#D4AF37]" />
            <div>
              <h2
                id="inventory-scanner-title"
                className="font-display text-base font-semibold text-zinc-50"
              >
                Scan Inventory Barcode / SKU
              </h2>
              <p className="text-[11px] text-zinc-400">
                Scan a new item to fill its SKU or scan an existing item to restock immediately.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close inventory scanner"
            className="p-2 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Camera Reader */}
          <div className="border border-zinc-800 bg-[#09090B] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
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
                  <span>Stop Camera</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startCamera}
                  className="min-h-[36px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Start Camera Scan</span>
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

          {/* USB / Manual Input */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Barcode / SKU Input (USB Scanner or Manual)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    autoFocus
                    maxLength={40}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="Scan barcode or type SKU..."
                    className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] pl-9 pr-3 py-2 font-mono-tabular text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer whitespace-nowrap"
                >
                  Check Code
                </button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoFillNew}
                onChange={(e) => setAutoFillNew(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#D4AF37]"
              />
              <span>Auto-fill new barcodes straight into the Add New Product form</span>
            </label>
          </form>

          {errorMsg && (
            <div className="border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {feedback && (
            <div className="border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Result: Existing Product -> Quick Restock */}
          {scannedCode && matchedProduct && (
            <div className="border border-[#D4AF37]/40 bg-[#09090B] p-4 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-emerald-400">
                    Existing Product Matched — Quick Restock
                  </p>
                  <h3 className="font-display text-base font-semibold text-zinc-50 truncate">
                    {matchedProduct.name}
                  </h3>
                  <p className="font-mono-tabular text-[11px] text-zinc-400">
                    SKU: {matchedProduct.sku} · Total Stock: {matchedProduct.totalStock}
                  </p>
                </div>
                <p className="font-mono-tabular text-sm font-semibold text-[#D4AF37] shrink-0">
                  {formatZmw(matchedProduct.sellingPriceZmw, currencySymbol)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-zinc-800 pt-3">
                <label className="text-xs text-zinc-400">Custom Restock Quantity:</label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={restockQty}
                  onChange={(e) => setRestockQty(Math.max(1, Number(e.target.value) || 1))}
                  className="min-h-[34px] w-24 border border-zinc-800 bg-[#111114] px-2.5 py-1 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="divide-y divide-zinc-800/80 border border-zinc-800 bg-[#111114]">
                {matchedProduct.variants.map((v) => (
                  <div
                    key={v.id}
                    className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-zinc-100">
                        {v.size} · {v.colour}
                      </span>
                      <span className="ml-2 font-mono-tabular text-zinc-400">
                        ({v.stockQty} in stock)
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!isOnline || busyVariantId === v.id}
                        onClick={() =>
                          handleRestock(v.id, `${matchedProduct.name} (${v.size} · ${v.colour})`, 1)
                        }
                        className="min-h-[32px] border border-zinc-700 bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        disabled={!isOnline || busyVariantId === v.id}
                        onClick={() =>
                          handleRestock(
                            v.id,
                            `${matchedProduct.name} (${v.size} · ${v.colour})`,
                            restockQty
                          )
                        }
                        className="min-h-[32px] bg-[#D4AF37] px-3 py-1 text-[11px] font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-40 cursor-pointer"
                      >
                        {busyVariantId === v.id ? 'Saving...' : `Add +${restockQty}`}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Result: New Barcode -> Apply to Add Product Form */}
          {scannedCode && !matchedProduct && (
            <div className="border border-[#D4AF37]/40 bg-[#09090B] p-4 space-y-3">
              <div className="flex items-start gap-3">
                <Package className="h-5 w-5 text-[#D4AF37] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-[#F3E5AB]">
                    New Barcode Ready: <span className="font-mono-tabular">{scannedCode}</span>
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    This code is not yet in inventory. Add it as the SKU for a new product now.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onApplyNewSku(scannedCode);
                  onClose();
                }}
                className="min-h-[40px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Use Barcode &amp; Add Product</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
