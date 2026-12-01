import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Download, Edit3, Minus, Package, Plus, Search, Trash2, X } from 'lucide-react';
import { auth, firestoreDb } from '../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors.ts';
import { formatZmw } from '../lib/api.ts';
import { downloadCsv } from '../lib/csv.ts';

export type FirestoreProductCategory = 'clothes' | 'shoes' | 'bags';

interface FirestoreProduct {
  id: string;
  name: string;
  category: FirestoreProductCategory;
  size: string;
  color: string;
  priceZmw: number;
  stockLevel: number;
  ownerId: string;
  createdAt?: any;
  updatedAt?: any;
}

interface ProductManagementProps {
  currencySymbol?: string;
  isOnline?: boolean;
}

const CEO_EMAIL = 'innowearfashioncollection.zy@gmail.com';

const SIZE_PRESETS: Record<FirestoreProductCategory, string[]> = {
  clothes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  shoes: ['38', '39', '40', '41', '42', '43', '44', '45'],
  bags: ['One Size', 'Small', 'Medium', 'Large'],
};

const COLOR_PRESETS = ['Black', 'Gold', 'White', 'Navy', 'Brown', 'Charcoal', 'Beige'];

export const ProductManagement: React.FC<ProductManagementProps> = ({
  currencySymbol = 'K',
  isOnline = true,
}) => {
  const [products, setProducts] = useState<FirestoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [asyncError, setAsyncError] = useState<Error | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'all' | FirestoreProductCategory>('all');
  const [search, setSearch] = useState('');

  // Form State (Add & Edit)
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<FirestoreProductCategory>('clothes');
  const [size, setSize] = useState('M');
  const [color, setColor] = useState('Black');
  const [priceZmw, setPriceZmw] = useState('');
  const [stockLevel, setStockLevel] = useState('10');
  const [submitting, setSubmitting] = useState(false);

  // Two-step inline delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Throw caught async listener error cleanly to FirestoreErrorBoundary
  if (asyncError) {
    throw asyncError;
  }

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) {
      setLoading(false);
      return;
    }

    const productsRef = collection(firestoreDb, 'products');
    const isCeo = (user.email || '').toLowerCase() === CEO_EMAIL;
    const productsQuery = isCeo
      ? query(productsRef, orderBy('createdAt', 'desc'))
      : query(productsRef, where('ownerId', '==', user.uid));

    const unsubscribe = onSnapshot(
      productsQuery,
      (snapshot) => {
        const items: FirestoreProduct[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || ''),
            category: (['clothes', 'shoes', 'bags'].includes(data.category)
              ? data.category
              : 'clothes') as FirestoreProductCategory,
            size: String(data.size || ''),
            color: String(data.color || ''),
            priceZmw: Number(data.priceZmw || 0),
            stockLevel: Number(data.stockLevel || 0),
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        items.sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
          const bTime = b.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
          return bTime - aTime;
        });
        setProducts(items);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'products');
        } catch (wrapped: any) {
          setAsyncError(wrapped);
        }
      }
    );

    return () => unsubscribe();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('clothes');
    setSize('M');
    setColor('Black');
    setPriceZmw('');
    setStockLevel('10');
    setFormError(null);
  };

  const openAddForm = () => {
    resetForm();
    setShowForm(true);
    setNotice(null);
  };

  const openEditForm = (product: FirestoreProduct) => {
    setEditingId(product.id);
    setName(product.name);
    setCategory(product.category);
    setSize(product.size);
    setColor(product.color);
    setPriceZmw(String(product.priceZmw));
    setStockLevel(String(product.stockLevel));
    setFormError(null);
    setNotice(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setFormError(null);
    setNotice(null);

    const user = auth.currentUser;
    if (!user) {
      setFormError('You must be signed in to manage products.');
      return;
    }

    const trimmedName = name.trim();
    const trimmedSize = size.trim();
    const trimmedColor = color.trim();
    const parsedPrice = Number(priceZmw);
    const parsedStock = Number(stockLevel);

    if (!trimmedName || trimmedName.length > 120) {
      setFormError('Product name is required (1–120 characters).');
      return;
    }
    if (!trimmedSize || trimmedSize.length > 30) {
      setFormError('Size is required.');
      return;
    }
    if (!trimmedColor || trimmedColor.length > 40) {
      setFormError('Color is required.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFormError('Price (ZMW) must be greater than 0.');
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setFormError('Current stock level must be a whole number (0 or greater).');
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        const ref = doc(firestoreDb, 'products', editingId);
        try {
          await updateDoc(ref, {
            name: trimmedName,
            category,
            size: trimmedSize,
            color: trimmedColor,
            priceZmw: parsedPrice,
            stockLevel: parsedStock,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `products/${editingId}`);
        }
        setNotice(`Updated "${trimmedName}" in Firestore.`);
      } else {
        try {
          await addDoc(collection(firestoreDb, 'products'), {
            name: trimmedName,
            category,
            size: trimmedSize,
            color: trimmedColor,
            priceZmw: parsedPrice,
            stockLevel: parsedStock,
            ownerId: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'products');
        }
        setNotice(`Added "${trimmedName}" to Firestore.`);
      }

      resetForm();
      setShowForm(false);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save product.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustStock = async (product: FirestoreProduct, delta: number) => {
    if (!isOnline || busyId === product.id) return;
    const nextStock = product.stockLevel + delta;
    if (nextStock < 0) return;

    setBusyId(product.id);
    setFormError(null);
    try {
      await updateDoc(doc(firestoreDb, 'products', product.id), {
        stockLevel: nextStock,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
      } catch (wrapped: any) {
        setFormError(wrapped?.message || 'Unable to adjust stock level.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (product: FirestoreProduct) => {
    if (!isOnline || busyId === product.id) return;
    setBusyId(product.id);
    setFormError(null);
    setNotice(null);
    try {
      await deleteDoc(doc(firestoreDb, 'products', product.id));
      setConfirmDeleteId(null);
      setNotice(`Deleted "${product.name}".`);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
      } catch (wrapped: any) {
        setFormError(wrapped?.message || 'Unable to delete product.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const filtered = products.filter((p) => {
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalUnits = products.reduce((sum, p) => sum + p.stockLevel, 0);
  const totalValueZmw = products.reduce((sum, p) => sum + p.priceZmw * p.stockLevel, 0);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `innowear-products-audit-${today}.csv`,
      [
        'Product ID',
        'Product Name',
        'Category',
        'Size',
        'Color',
        'Price (ZMW)',
        'Current Stock Level',
        'Stock Value (ZMW)',
      ],
      filtered.map((p) => [
        { value: p.id },
        { value: p.name },
        { value: p.category },
        { value: p.size },
        { value: p.color },
        { value: p.priceZmw.toFixed(2), numeric: true },
        { value: p.stockLevel, numeric: true },
        { value: (p.priceZmw * p.stockLevel).toFixed(2), numeric: true },
      ])
    );
    setNotice(`Exported ${filtered.length} product(s) to CSV for offline inventory audit.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-xs text-[#D4AF37] font-medium mb-1">
            Cloud Catalog · Real-Time Sync
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-zinc-50">
            Product Management (Firestore)
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Add, edit, export, and delete products with size, color, ZMW price, and live stock levels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="min-h-[42px] inline-flex items-center gap-2 border border-zinc-700 bg-[#111114] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            disabled={!isOnline}
            onClick={() => (showForm ? setShowForm(false) : openAddForm())}
            className="min-h-[42px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{showForm ? 'Close Form' : 'Add Product'}</span>
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
        <div className="p-5">
          <p className="text-xs text-zinc-400">Catalog Items</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {products.length}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Synced product records</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Total Current Stock</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-[#D4AF37]">
            {totalUnits} Units
          </p>
          <p className="mt-1 text-xs text-zinc-500">Across all listed sizes & colors</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Retail Stock Value</p>
          <p className="mt-1.5 font-mono-tabular text-xl font-semibold text-zinc-50">
            {formatZmw(totalValueZmw, currencySymbol)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Calculated in ZMW ({currencySymbol})</p>
        </div>
      </section>

      {formError && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          {formError}
        </div>
      )}

      {notice && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* Add / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="border border-[#D4AF37]/40 bg-[#111114] p-6 space-y-5"
        >
          <h3 className="font-display text-base font-semibold text-zinc-100">
            {editingId ? 'Edit Product' : 'Add New Product'}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Product Name
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Obsidian Tailored Blazer"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => {
                  const next = e.target.value as FirestoreProductCategory;
                  setCategory(next);
                  if (!editingId) setSize(SIZE_PRESETS[next][0]);
                }}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="clothes">Clothes</option>
                <option value="shoes">Shoes</option>
                <option value="bags">Bags</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Size
              </label>
              <input
                type="text"
                required
                maxLength={30}
                list="pm-size-presets"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="M / 42 / One Size"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
              <datalist id="pm-size-presets">
                {SIZE_PRESETS[category].map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Color
              </label>
              <input
                type="text"
                required
                maxLength={40}
                list="pm-color-presets"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Black / Gold"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
              <datalist id="pm-color-presets">
                {COLOR_PRESETS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Price (ZMW · {currencySymbol})
              </label>
              <input
                type="number"
                step="0.01"
                min={0.01}
                required
                value={priceZmw}
                onChange={(e) => setPriceZmw(e.target.value)}
                placeholder="850.00"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Current Stock Level
              </label>
              <input
                type="number"
                step={1}
                min={0}
                required
                value={stockLevel}
                onChange={(e) => setStockLevel(e.target.value)}
                placeholder="10"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="min-h-[40px] border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !isOnline}
              className="min-h-[40px] bg-[#D4AF37] px-6 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? 'Saving...'
                : editingId
                  ? 'Save Changes'
                  : 'Add Product'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center border border-zinc-800 bg-[#111114] p-0.5 text-xs self-start">
          {(['all', 'clothes', 'shoes', 'bags'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 capitalize transition-colors cursor-pointer whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, size, or color..."
            className="min-h-[40px] w-full border border-zinc-800 bg-[#111114] pl-9 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      </div>

      {/* Product Table */}
      <div className="border border-zinc-800 bg-[#111114] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">Product Name</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Size</th>
              <th className="px-4 py-3 font-medium">Color</th>
              <th className="px-4 py-3 font-medium text-right">Price (ZMW)</th>
              <th className="px-4 py-3 font-medium text-right">Stock Level</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-zinc-500">
                  Loading Firestore catalog...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center">
                  <Package className="h-7 w-7 text-[#D4AF37] mx-auto mb-2" />
                  <p className="text-sm font-medium text-zinc-200">
                    {products.length === 0
                      ? 'No products in Firestore yet'
                      : 'No products match your filter'}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">
                    {products.length === 0
                      ? 'Click "Add Product" above to add clothes, shoes, or bags.'
                      : 'Clear your search or category filter.'}
                  </p>
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[#16161B]/70">
                  <td className="px-4 py-3 font-medium text-zinc-100">{p.name}</td>
                  <td className="px-4 py-3 capitalize text-[#D4AF37]">{p.category}</td>
                  <td className="px-4 py-3 text-zinc-200">{p.size}</td>
                  <td className="px-4 py-3 text-zinc-300">{p.color}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular font-medium text-zinc-100">
                    {formatZmw(p.priceZmw, currencySymbol)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!isOnline || p.stockLevel <= 0 || busyId === p.id}
                        onClick={() => handleAdjustStock(p, -1)}
                        aria-label={`Decrease stock for ${p.name}`}
                        className="h-6 w-6 flex items-center justify-center border border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-zinc-600 disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span
                        className={`min-w-[28px] text-center font-mono-tabular font-semibold ${
                          p.stockLevel === 0
                            ? 'text-red-400'
                            : p.stockLevel <= 3
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {p.stockLevel}
                      </span>
                      <button
                        type="button"
                        disabled={!isOnline || busyId === p.id}
                        onClick={() => handleAdjustStock(p, 1)}
                        aria-label={`Increase stock for ${p.name}`}
                        className="h-6 w-6 flex items-center justify-center border border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-[#D4AF37] disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {confirmDeleteId === p.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!isOnline || busyId === p.id}
                          onClick={() => handleDelete(p)}
                          className="border border-red-500/60 bg-red-950/50 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-900/60 cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="border border-zinc-700 px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => openEditForm(p)}
                          aria-label={`Edit ${p.name}`}
                          className="inline-flex items-center gap-1 border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-[11px] text-zinc-300 hover:border-[#D4AF37] hover:text-[#F3E5AB] disabled:opacity-40 cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => setConfirmDeleteId(p.id)}
                          aria-label={`Delete ${p.name}`}
                          className="inline-flex items-center gap-1 border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-[11px] text-zinc-300 hover:border-red-500/60 hover:text-red-300 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
