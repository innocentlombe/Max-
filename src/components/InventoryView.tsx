import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Download,
  Image as ImageIcon,
  Minus,
  Package,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BusinessSettings,
  ProductCategory,
  ProductWithVariants,
  StockMovementDetail,
} from '../types.ts';
import {
  addProductVariant,
  adjustVariantStock,
  createProduct,
  deleteProduct,
  deleteProductImage,
  deleteProductVariant,
  fetchProducts,
  formatZmw,
  updateProductImage,
} from '../lib/api.ts';
import { downloadCsv } from '../lib/csv.ts';
import { FirestoreErrorBoundary } from './FirestoreErrorBoundary.tsx';
import { ProductManagement } from './ProductManagement.tsx';
import { InventoryBarcodeScannerModal } from './InventoryBarcodeScannerModal.tsx';

interface InventoryViewProps {
  settings: BusinessSettings;
  canManage: boolean;
  isOnline: boolean;
  onInventoryChanged: () => void;
}

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  mens_fashion: "Men's Fashion",
  womens_fashion: "Women's Fashion",
  shoes: 'Shoes',
  bags: 'Handbags',
  curtains_carpets: 'Curtains & Carpets',
  clothes: 'Clothes (General)',
};

const SIZE_PRESETS: Record<ProductCategory, string[]> = {
  clothes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  mens_fashion: ['S', 'M', 'L', 'XL', 'XXL', '3XL'],
  womens_fashion: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  shoes: ['38', '39', '40', '41', '42', '43', '44', '45'],
  bags: ['One Size', 'Small', 'Medium', 'Large'],
  curtains_carpets: ['2m x 2.5m', '3m x 2.5m', '160 x 230 cm', '200 x 300 cm', 'Standard'],
};

const COLOUR_SUGGESTIONS = ['Black', 'Gold', 'White', 'Navy', 'Brown', 'Charcoal', 'Beige'];

function generateSku(category: ProductCategory, name: string): string {
  const prefixMap: Record<ProductCategory, string> = {
    clothes: 'CL',
    mens_fashion: 'MF',
    womens_fashion: 'WF',
    shoes: 'SH',
    bags: 'HB',
    curtains_carpets: 'CC',
  };
  const prefix = prefixMap[category] || 'IW';
  const slug = name
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(3, 'X');
  const num = Math.floor(100 + Math.random() * 900);
  return `IW-${prefix}-${slug}-${num}`;
}

async function compressProductImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Select a JPEG, PNG, or WebP picture.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Selected picture exceeds 10 MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected picture.'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Invalid picture file.'));
      img.onload = () => {
        const maxDim = 640;
        let width = img.naturalWidth || maxDim;
        let height = img.naturalHeight || maxDim;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxDim) / width));
            width = maxDim;
          } else {
            width = Math.max(1, Math.round((width * maxDim) / height));
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Unable to process picture in this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        if (compressed.length > 440_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.65));
          return;
        }
        resolve(compressed);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  settings,
  canManage,
  isOnline,
  onInventoryChanged,
}) => {
  const [products, setProducts] = useState<ProductWithVariants[]>([]);
  const [movements, setMovements] = useState<StockMovementDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inventoryMode, setInventoryMode] = useState<'pos' | 'firestore'>('pos');

  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Add Product Form State
  const [showAddForm, setShowAddForm] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerAutoFill, setScannerAutoFill] = useState(false);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<ProductCategory>('clothes');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [variants, setVariants] = useState<
    Array<{ size: string; colour: string; stockQty: number; reorderLevel: number }>
  >([{ size: 'M', colour: 'Black', stockQty: 10, reorderLevel: 3 }]);
  const [submitting, setSubmitting] = useState(false);

  // Add Variant to Existing Product State
  const [addingVariantForId, setAddingVariantForId] = useState<number | null>(null);
  const [newVarSize, setNewVarSize] = useState('M');
  const [newVarColour, setNewVarColour] = useState('Black');
  const [newVarQty, setNewVarQty] = useState(5);
  const [adjustingId, setAdjustingId] = useState<number | null>(null);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<number | null>(null);
  const [deletingProductId, setDeletingProductId] = useState<number | null>(null);
  const [imageBusyProductId, setImageBusyProductId] = useState<number | null>(null);
  const [confirmDeleteImageProductId, setConfirmDeleteImageProductId] = useState<number | null>(null);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<number, boolean>>({});

  const loadInventory = async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchProducts();
      setProducts(data.products);
      setMovements(data.movements);
    } catch (err: any) {
      setError(err?.message || 'Unable to load inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, [isOnline]);

  const handleCategoryChange = (next: ProductCategory) => {
    setCategory(next);
    const defaultSize = SIZE_PRESETS[next][0] || 'One Size';
    setVariants((prev) =>
      prev.map((v, idx) => (idx === 0 && !v.size ? { ...v, size: defaultSize } : v))
    );
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !isOnline) return;
    setError(null);
    setNotice(null);

    const finalSku = sku.trim() || generateSku(category, name.trim());
    setSubmitting(true);
    try {
      await createProduct({
        sku: finalSku.toUpperCase(),
        name: name.trim(),
        category,
        costPriceZmw: Number(costPrice || 0),
        sellingPriceZmw: Number(sellingPrice),
        description: description.trim(),
        imageUrl,
        variants: variants.map((v) => ({
          size: v.size.trim(),
          colour: v.colour.trim(),
          stockQty: Number(v.stockQty),
          reorderLevel: Number(v.reorderLevel),
        })),
      });
      setName('');
      setSku('');
      setCostPrice('');
      setSellingPrice('');
      setDescription('');
      setImageUrl('');
      setVariants([{ size: SIZE_PRESETS[category][0], colour: 'Black', stockQty: 10, reorderLevel: 3 }]);
      setShowAddForm(false);
      setNotice('Product and size/colour stock added to inventory.');
      await loadInventory();
      onInventoryChanged();
    } catch (err: any) {
      setError(err?.message || 'Failed to add product.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectNewProductPicture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await compressProductImage(file);
      setImageUrl(dataUrl);
    } catch (err: any) {
      setError(err?.message || 'Unable to load picture.');
    }
  };

  const handleUploadCardPicture = async (
    product: ProductWithVariants,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManage || !isOnline) return;
    setImageBusyProductId(product.id);
    setError(null);
    setNotice(null);
    try {
      const dataUrl = await compressProductImage(file);
      await updateProductImage(product.id, dataUrl);
      setBrokenImageIds((prev) => ({ ...prev, [product.id]: false }));
      setConfirmDeleteImageProductId(null);
      setNotice(`Updated picture for "${product.name}".`);
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Unable to save product picture.');
    } finally {
      setImageBusyProductId(null);
    }
  };

  const handleDeleteCardPicture = async (product: ProductWithVariants) => {
    if (!canManage || !isOnline || imageBusyProductId === product.id) return;
    setImageBusyProductId(product.id);
    setError(null);
    setNotice(null);
    try {
      await deleteProductImage(product.id);
      setConfirmDeleteImageProductId(null);
      setBrokenImageIds((prev) => ({ ...prev, [product.id]: false }));
      setNotice(`Deleted picture from "${product.name}".`);
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete product picture.');
    } finally {
      setImageBusyProductId(null);
    }
  };

  const handleDeleteVariant = async (variantId: number, label: string) => {
    if (!canManage || !isOnline || adjustingId === variantId) return;
    setAdjustingId(variantId);
    setError(null);
    setNotice(null);
    try {
      await deleteProductVariant(variantId);
      setNotice(`Deleted variant ${label}.`);
      await loadInventory();
      onInventoryChanged();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete variant.');
    } finally {
      setAdjustingId(null);
    }
  };

  const handleAddVariantRow = (productId: number, e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !isOnline) return;
    setError(null);
    setNotice(null);
    addProductVariant(productId, {
      size: newVarSize.trim(),
      colour: newVarColour.trim(),
      stockQty: Number(newVarQty),
      reorderLevel: 3,
    })
      .then(async () => {
        setAddingVariantForId(null);
        setNotice('New size and colour variant added.');
        await loadInventory();
        onInventoryChanged();
      })
      .catch((err: any) => {
        setError(err?.message || 'Failed to add variant.');
      });
  };

  const handleAdjustStock = async (variantId: number, deltaQty: number) => {
    if (!canManage || !isOnline || adjustingId === variantId) return;
    setAdjustingId(variantId);
    setError(null);
    try {
      await adjustVariantStock(variantId, {
        deltaQty,
        reason: deltaQty > 0 ? 'restock' : 'adjustment',
        reference: deltaQty > 0 ? 'Quick Restock' : 'Manual Adjustment',
      });
      await loadInventory();
      onInventoryChanged();
    } catch (err: any) {
      setError(err?.message || 'Unable to adjust stock.');
    } finally {
      setAdjustingId(null);
    }
  };

  const handleDeleteProduct = async (product: ProductWithVariants) => {
    if (!canManage || !isOnline || deletingProductId === product.id) return;
    setDeletingProductId(product.id);
    setError(null);
    setNotice(null);
    try {
      const res = await deleteProduct(product.id);
      setConfirmDeleteProductId(null);
      setNotice(
        res.archived
          ? `Removed "${res.productName}" from active inventory (past sales receipts preserved).`
          : `Deleted "${res.productName}" from inventory.`
      );
      await loadInventory();
      onInventoryChanged();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete product.');
    } finally {
      setDeletingProductId(null);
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
    if (lowStockOnly) {
      return p.variants.some((v) => v.stockQty <= v.reorderLevel);
    }
    return true;
  });

  const totalUnits = products.reduce((sum, p) => sum + p.totalStock, 0);
  const lowStockCount = products.reduce(
    (sum, p) => sum + p.variants.filter((v) => v.stockQty <= v.reorderLevel).length,
    0
  );

  const handleExportCsv = () => {
    if (filteredProducts.length === 0) return;
    const rows: Array<Array<{ value: string | number | null | undefined; numeric?: boolean }>> = [];
    for (const p of filteredProducts) {
      if (p.variants.length === 0) {
        rows.push([
          { value: p.sku },
          { value: p.name },
          { value: p.category },
          { value: '-' },
          { value: '-' },
          { value: p.costPriceZmw.toFixed(2), numeric: true },
          { value: p.sellingPriceZmw.toFixed(2), numeric: true },
          { value: 0, numeric: true },
          { value: 0, numeric: true },
          { value: 'Out of Stock' },
          { value: '0.00', numeric: true },
        ]);
        continue;
      }
      for (const v of p.variants) {
        const status =
          v.stockQty === 0
            ? 'Out of Stock'
            : v.stockQty <= v.reorderLevel
              ? 'Low Stock'
              : 'In Stock';
        rows.push([
          { value: p.sku },
          { value: p.name },
          { value: p.category },
          { value: v.size },
          { value: v.colour },
          { value: p.costPriceZmw.toFixed(2), numeric: true },
          { value: p.sellingPriceZmw.toFixed(2), numeric: true },
          { value: v.stockQty, numeric: true },
          { value: v.reorderLevel, numeric: true },
          { value: status },
          { value: (p.sellingPriceZmw * v.stockQty).toFixed(2), numeric: true },
        ]);
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `innowear-inventory-audit-${today}.csv`,
      [
        'SKU',
        'Product Name',
        'Category',
        'Size',
        'Colour',
        'Cost Price (ZMW)',
        'Selling Price (ZMW)',
        'Current Stock Level',
        'Reorder Level',
        'Stock Status',
        'Retail Stock Value (ZMW)',
      ],
      rows
    );
    setNotice(
      `Exported ${rows.length} inventory row(s) across ${filteredProducts.length} product(s) to CSV.`
    );
  };

  return (
    <div className="space-y-8">
      {/* View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <div className="flex items-center border border-zinc-800 bg-[#111114] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setInventoryMode('pos')}
            className={`px-3.5 py-2 transition-colors cursor-pointer whitespace-nowrap ${
              inventoryMode === 'pos'
                ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            POS Stock & Variants
          </button>
          <button
            type="button"
            onClick={() => setInventoryMode('firestore')}
            className={`px-3.5 py-2 transition-colors cursor-pointer whitespace-nowrap ${
              inventoryMode === 'firestore'
                ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Product Management (Firestore)
          </button>
        </div>
      </div>

      {inventoryMode === 'firestore' ? (
        <FirestoreErrorBoundary>
          <ProductManagement
            currencySymbol={settings.currencySymbol}
            isOnline={isOnline}
          />
        </FirestoreErrorBoundary>
      ) : (
        <>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-xs text-[#D4AF37] font-medium mb-1">
            Inventory & Products · Stock, sizes and colours
          </p>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            Products & Stock Management
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Add clothes, shoes, and bags with sizes and colours. Stock reduces automatically after
            every POS sale.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filteredProducts.length === 0}
            onClick={handleExportCsv}
            className="min-h-[42px] inline-flex items-center gap-2 border border-zinc-700 bg-[#111114] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>

          {canManage && isOnline && (
            <>
              <button
                type="button"
                onClick={() => {
                  setScannerAutoFill(false);
                  setScannerOpen(true);
                }}
                className="min-h-[42px] inline-flex items-center gap-2 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap cursor-pointer"
              >
                <QrCode className="h-4 w-4 text-[#D4AF37]" />
                <span>Scan Barcode</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="min-h-[42px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors whitespace-nowrap cursor-pointer"
              >
                {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                <span>{showAddForm ? 'Close Form' : 'Add Product'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-5">
          <p className="text-xs text-zinc-400">Active Products</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {products.length}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Clothes, shoes and bags</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Total Stock Units</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {totalUnits} Units
          </p>
          <p className="mt-1 text-xs text-zinc-500">Across all sizes and colours</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Low-Stock Variants</p>
          <p
            className={`mt-1.5 font-mono-tabular text-xl font-semibold ${
              lowStockCount > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {lowStockCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">At or below reorder threshold</p>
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

      {/* Add Product Form */}
      {showAddForm && canManage && (
        <form
          onSubmit={handleCreateProduct}
          className="border border-[#D4AF37]/40 bg-[#111114] p-6 space-y-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Add New Product
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as ProductCategory)}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="mens_fashion">Men&apos;s Fashion</option>
                <option value="womens_fashion">Women&apos;s Fashion</option>
                <option value="shoes">Shoes</option>
                <option value="bags">Handbags</option>
                <option value="curtains_carpets">Curtains &amp; Carpets</option>
                <option value="clothes">Clothes (General)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Product Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tailored Obsidian Blazer"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                SKU / Barcode (Auto if blank)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value.toUpperCase())}
                  placeholder="IW-CL-BLAZ-101"
                  className="min-h-[42px] flex-1 min-w-0 border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setScannerAutoFill(true);
                    setScannerOpen(true);
                  }}
                  title="Scan barcode or QR into SKU"
                  className="min-h-[42px] inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <QrCode className="h-4 w-4 text-[#D4AF37]" />
                  <span>Scan</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Cost Price ({settings.currencySymbol})
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="450.00"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Selling Price ({settings.currencySymbol})
              </label>
              <input
                type="number"
                step="0.01"
                min={0.01}
                required
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="850.00"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Notes / Material (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Fine wool blend, satin lining"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4 border border-zinc-800/80 bg-[#09090B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="h-20 w-20 shrink-0 border border-zinc-800 bg-[#111114] flex items-center justify-center overflow-hidden">
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt={name || 'Clothes preview'}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-zinc-600" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-zinc-200">
                    Clothes / Product Picture (Optional)
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    JPEG, PNG, or WebP. Shown in Inventory and POS terminal.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#111114] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] cursor-pointer whitespace-nowrap">
                  <Camera className="h-3.5 w-3.5" />
                  <span>{imageUrl ? 'Change Picture' : 'Upload Picture'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleSelectNewProductPicture}
                    className="sr-only"
                  />
                </label>

                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    aria-label="Delete selected clothes picture"
                    className="min-h-[38px] inline-flex items-center gap-1.5 border border-red-500/50 bg-red-950/30 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-900/50 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Picture</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Sizes & Colours Builder */}
          <div className="border-t border-zinc-800 pt-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-zinc-200">
                  Sizes, Colours & Starting Stock
                </h3>
                <p className="text-[11px] text-zinc-500">
                  Preset sizes for {category}: {SIZE_PRESETS[category].join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setVariants((prev) => [
                    ...prev,
                    {
                      size: SIZE_PRESETS[category][prev.length % SIZE_PRESETS[category].length],
                      colour: COLOUR_SUGGESTIONS[prev.length % COLOUR_SUGGESTIONS.length],
                      stockQty: 5,
                      reorderLevel: 3,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Size / Colour
              </button>
            </div>

            <div className="space-y-2.5">
              {variants.map((v, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-3 items-center border border-zinc-800/80 bg-[#09090B] p-3"
                >
                  <div className="col-span-4 sm:col-span-3">
                    <label className="block text-[11px] text-zinc-500 mb-1">Size</label>
                    <input
                      type="text"
                      required
                      list={`sizes-${category}`}
                      value={v.size}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, size: e.target.value } : row
                          )
                        )
                      }
                      className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-2.5 py-1 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="col-span-5 sm:col-span-4">
                    <label className="block text-[11px] text-zinc-500 mb-1">Colour</label>
                    <input
                      type="text"
                      required
                      list="colour-suggestions"
                      value={v.colour}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, colour: e.target.value } : row
                          )
                        )
                      }
                      className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-2.5 py-1 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="col-span-3 sm:col-span-2">
                    <label className="block text-[11px] text-zinc-500 mb-1">Stock</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={v.stockQty}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, stockQty: Number(e.target.value) } : row
                          )
                        )
                      }
                      className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-2.5 py-1 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="col-span-9 sm:col-span-2">
                    <label className="block text-[11px] text-zinc-500 mb-1">Alert At</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={v.reorderLevel}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, reorderLevel: Number(e.target.value) } : row
                          )
                        )
                      }
                      className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-2.5 py-1 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="col-span-3 sm:col-span-1 flex justify-end pt-4">
                    {variants.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setVariants((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove variant"
                        className="p-2 text-zinc-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <datalist id={`sizes-${category}`}>
              {SIZE_PRESETS[category].map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <datalist id="colour-suggestions">
              {COLOUR_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[42px] border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] bg-[#D4AF37] px-6 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving Product...' : 'Save Product & Stock'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center border border-zinc-800 bg-[#111114] p-0.5 text-xs">
            {(
              [
                'all',
                'mens_fashion',
                'womens_fashion',
                'shoes',
                'bags',
                'curtains_carpets',
                'clothes',
              ] as const
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {cat === 'all' ? 'All' : CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLowStockOnly((prev) => !prev)}
            className={`min-h-[34px] inline-flex items-center gap-1.5 border px-3 py-1 text-xs transition-colors cursor-pointer ${
              lowStockOnly
                ? 'border-amber-500/60 bg-amber-950/30 text-amber-300'
                : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Low Stock Only
          </button>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name or SKU..."
            className="min-h-[40px] w-full border border-zinc-800 bg-[#111114] pl-9 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      </div>

      {/* Products & Variants List */}
      <section className="space-y-4">
        {loading ? (
          <div className="border border-zinc-800 bg-[#111114] p-8 text-xs text-zinc-500">
            Loading products and stock levels...
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="border border-zinc-800 bg-[#111114] p-10 text-center space-y-3">
            <Package className="h-8 w-8 text-[#D4AF37] mx-auto" />
            <p className="font-display text-base font-medium text-zinc-100">
              {products.length === 0
                ? 'No products in inventory yet'
                : 'No products match your filter'}
            </p>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              {products.length === 0
                ? 'Add your first clothes, shoes, or bags with sizes and colours to start selling at POS.'
                : 'Try clearing the search or category filter.'}
            </p>
            {products.length === 0 && canManage && isOnline && (
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="min-h-[40px] bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
              >
                Add First Product
              </button>
            )}
          </div>
        ) : (
          filteredProducts.map((product) => (
            <div
              key={product.id}
              className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80"
            >
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="shrink-0 space-y-1.5">
                    <div className="relative h-20 w-20 sm:h-24 sm:w-24 border border-zinc-800 bg-[#09090B] flex items-center justify-center overflow-hidden">
                      {product.imageUrl && !brokenImageIds[product.id] ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImageIds((prev) => ({ ...prev, [product.id]: true }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-1 text-zinc-600 px-1 text-center">
                          <ImageIcon className="h-5 w-5" />
                          <span className="text-[10px]">No photo</span>
                        </div>
                      )}

                      {product.imageUrl &&
                        !brokenImageIds[product.id] &&
                        canManage &&
                        isOnline &&
                        confirmDeleteImageProductId !== product.id && (
                          <button
                            type="button"
                            disabled={imageBusyProductId === product.id}
                            onClick={() => setConfirmDeleteImageProductId(product.id)}
                            aria-label={`Delete picture for ${product.name}`}
                            title="Delete picture"
                            className="absolute top-1 right-1 h-7 w-7 flex items-center justify-center border border-red-500/60 bg-black/80 text-red-300 hover:bg-red-950 hover:text-red-100 disabled:opacity-40 cursor-pointer transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                    </div>

                    {canManage && isOnline && (
                      <div className="flex flex-col gap-1 w-20 sm:w-24">
                        {confirmDeleteImageProductId === product.id ? (
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              disabled={imageBusyProductId === product.id}
                              onClick={() => handleDeleteCardPicture(product)}
                              className="w-full border border-red-500/60 bg-red-950/60 px-1.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-900/70 disabled:opacity-40 cursor-pointer"
                            >
                              {imageBusyProductId === product.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteImageProductId(null)}
                              className="w-full border border-zinc-700 px-1.5 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <label className="w-full inline-flex items-center justify-center gap-1 border border-zinc-800 bg-[#09090B] px-1.5 py-1 text-[11px] text-zinc-300 hover:border-[#D4AF37] hover:text-[#F3E5AB] cursor-pointer whitespace-nowrap">
                              <Camera className="h-3 w-3" />
                              <span>{product.imageUrl ? 'Replace' : 'Add Photo'}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                disabled={imageBusyProductId === product.id}
                                onChange={(e) => handleUploadCardPicture(product, e)}
                                className="sr-only"
                              />
                            </label>
                            {product.imageUrl && (
                              <button
                                type="button"
                                disabled={imageBusyProductId === product.id}
                                onClick={() => setConfirmDeleteImageProductId(product.id)}
                                className="w-full inline-flex items-center justify-center gap-1 border border-zinc-800 bg-[#09090B] px-1.5 py-1 text-[11px] text-red-300 hover:border-red-500/60 hover:bg-red-950/30 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span className="capitalize text-[#D4AF37] font-medium">
                        {product.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-zinc-400">{product.sku}</span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-zinc-100">
                      {product.name}
                    </h3>
                    {product.description && (
                      <p className="text-xs text-zinc-400">{product.description}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-6 shrink-0">
                  <div className="text-right">
                    <p className="text-[11px] text-zinc-500">Selling Price</p>
                    <p className="font-mono-tabular text-base font-semibold text-zinc-100">
                      {formatZmw(product.sellingPriceZmw, settings.currencySymbol)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-zinc-500">Total Stock</p>
                    <p className="font-mono-tabular text-base font-semibold text-[#D4AF37]">
                      {product.totalStock}
                    </p>
                  </div>
                  {canManage && isOnline && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAddingVariantForId(
                            addingVariantForId === product.id ? null : product.id
                          );
                          setNewVarSize(SIZE_PRESETS[product.category][0] || 'M');
                          setNewVarColour('Black');
                          setNewVarQty(5);
                        }}
                        className="border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer whitespace-nowrap"
                      >
                        + Size / Colour
                      </button>

                      {confirmDeleteProductId === product.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingProductId === product.id}
                            onClick={() => handleDeleteProduct(product)}
                            className="border border-red-500/60 bg-red-950/50 px-2.5 py-1.5 text-xs font-medium text-red-200 hover:bg-red-900/60 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                          >
                            {deletingProductId === product.id ? 'Deleting...' : 'Confirm Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProductId(null)}
                            className="border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProductId(product.id)}
                          aria-label={`Delete ${product.name}`}
                          className="inline-flex items-center gap-1.5 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-red-500/60 hover:text-red-300 cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Inline Add Variant Form */}
              {addingVariantForId === product.id && (
                <form
                  onSubmit={(e) => handleAddVariantRow(product.id, e)}
                  className="bg-[#0D0D10] px-5 py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                >
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] text-zinc-400 mb-1">Size</label>
                    <input
                      type="text"
                      required
                      value={newVarSize}
                      onChange={(e) => setNewVarSize(e.target.value)}
                      className="min-h-[36px] w-full border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] text-zinc-400 mb-1">Colour</label>
                    <input
                      type="text"
                      required
                      value={newVarColour}
                      onChange={(e) => setNewVarColour(e.target.value)}
                      className="min-h-[36px] w-full border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-zinc-400 mb-1">Stock</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={newVarQty}
                      onChange={(e) => setNewVarQty(Number(e.target.value))}
                      className="min-h-[36px] w-full border border-zinc-800 bg-[#09090B] px-2.5 py-1 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3 flex gap-2">
                    <button
                      type="submit"
                      className="min-h-[36px] flex-1 bg-[#D4AF37] px-3 py-1 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingVariantForId(null)}
                      className="min-h-[36px] border border-zinc-700 px-3 py-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Variants Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800/80 text-zinc-500">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Size</th>
                      <th className="px-5 py-2.5 font-medium">Colour</th>
                      <th className="px-5 py-2.5 font-medium">Stock Status</th>
                      <th className="px-5 py-2.5 font-medium text-right">Quantity</th>
                      {canManage && (
                        <th className="px-5 py-2.5 font-medium text-right">Quick Adjust</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {product.variants.map((v) => {
                      const isOut = v.stockQty === 0;
                      const isLow = v.stockQty > 0 && v.stockQty <= v.reorderLevel;
                      return (
                        <tr key={v.id} className="hover:bg-[#16161B]/60">
                          <td className="px-5 py-2.5 font-medium text-zinc-200">{v.size}</td>
                          <td className="px-5 py-2.5 text-zinc-300">{v.colour}</td>
                          <td className="px-5 py-2.5">
                            {isOut ? (
                              <span className="text-red-400 font-medium">Out of Stock</span>
                            ) : isLow ? (
                              <span className="text-amber-400 font-medium">Low Stock</span>
                            ) : (
                              <span className="text-emerald-400">In Stock</span>
                            )}
                          </td>
                          <td className="px-5 py-2.5 text-right font-mono-tabular font-semibold text-zinc-100">
                            {v.stockQty}
                          </td>
                          {canManage && (
                            <td className="px-5 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={!isOnline || v.stockQty === 0 || adjustingId === v.id}
                                  onClick={() => handleAdjustStock(v.id, -1)}
                                  aria-label={`Decrease stock for ${product.name} ${v.size} ${v.colour}`}
                                  className="h-7 w-7 flex items-center justify-center border border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-zinc-600 disabled:opacity-40 cursor-pointer"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={!isOnline || adjustingId === v.id}
                                  onClick={() => handleAdjustStock(v.id, 1)}
                                  aria-label={`Increase stock for ${product.name} ${v.size} ${v.colour}`}
                                  className="h-7 w-7 flex items-center justify-center border border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={!isOnline || adjustingId === v.id}
                                  onClick={() => handleAdjustStock(v.id, 5)}
                                  className="h-7 px-2 border border-zinc-800 bg-[#09090B] text-[11px] font-mono-tabular text-[#D4AF37] hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                                >
                                  +5
                                </button>
                                {product.variants.length > 1 && (
                                  <button
                                    type="button"
                                    disabled={!isOnline || adjustingId === v.id}
                                    onClick={() =>
                                      handleDeleteVariant(v.id, `${v.size} · ${v.colour}`)
                                    }
                                    aria-label={`Delete variant ${v.size} ${v.colour} from ${product.name}`}
                                    title="Delete size/colour variant"
                                    className="h-7 w-7 flex items-center justify-center border border-zinc-800 bg-[#09090B] text-zinc-500 hover:border-red-500/60 hover:text-red-300 disabled:opacity-40 cursor-pointer"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </section>

      {/* Automatic Stock Movement Ledger */}
      <section>
        <h2 className="font-display text-base font-semibold text-zinc-100 mb-3">
          Recent Stock Movements (Automatic POS Deductions & Restocks)
        </h2>
        <div className="border border-zinc-800 bg-[#111114] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Variant</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Reference</th>
                <th className="px-4 py-3 font-medium text-right">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {movements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-zinc-500">
                    No stock movements recorded yet.
                  </td>
                </tr>
              ) : (
                movements.map((m) => (
                  <tr key={m.id} className="hover:bg-[#16161B]/60">
                    <td className="px-4 py-2.5 font-mono-tabular text-zinc-400 whitespace-nowrap">
                      {new Date(m.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-200 font-medium">{m.productName}</td>
                    <td className="px-4 py-2.5 text-zinc-400">
                      {m.size} · {m.colour}
                    </td>
                    <td className="px-4 py-2.5 capitalize text-zinc-300">
                      {m.reason.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-2.5 font-mono-tabular text-zinc-400">{m.reference}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono-tabular font-semibold ${
                        m.changeQty < 0 ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {m.changeQty > 0 ? `+${m.changeQty}` : m.changeQty}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}

      <InventoryBarcodeScannerModal
        isOpen={scannerOpen}
        products={products}
        currencySymbol={settings.currencySymbol}
        autoApplyNewBarcode={scannerAutoFill}
        isOnline={isOnline}
        onClose={() => setScannerOpen(false)}
        onApplyNewSku={(skuCode) => {
          setSku(skuCode);
          setShowAddForm(true);
          setNotice(`Scanned barcode ${skuCode} loaded into Add New Product.`);
        }}
        onQuickRestock={async (variantId, deltaQty, scannedCode) => {
          await adjustVariantStock(variantId, {
            deltaQty,
            reason: 'restock',
            reference: `Barcode Scan (${scannedCode})`,
          });
          await loadInventory();
          onInventoryChanged();
        }}
      />
    </div>
  );
};
