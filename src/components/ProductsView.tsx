import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  Download,
  Edit3,
  Image as ImageIcon,
  Languages,
  Layers,
  PackagePlus,
  Plus,
  RotateCcw,
  Ruler,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Product } from '../types';
import { generateCode128DataUrl } from '../utils/barcode';
import { formatCurrency, compressImageFile, parseVariantsSummary } from '../utils/format';
import {
  resolveCategoryName,
  resolveProductName,
  tr,
  translateUnit,
  translateVariant,
} from '../utils/i18n';
import { translateProductNameToTelugu } from '../utils/teluguTranslate';
import { BarcodeGraphic } from './BarcodeGraphic';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { SafeImage } from './SafeImage';

interface EditableSizeRow {
  id: string;
  label: string;
  price: string;
  purchasePrice?: number;
}

function generateCode128Token(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function ProductsView({
  initialTab = 'catalog',
}: {
  initialTab?: 'catalog' | 'categories' | 'trash';
}) {
  const {
    products,
    categories,
    isAdmin,
    userAccount,
    catalogLanguage,
    upsertProduct,
    adjustProductStock,
    softDeleteProduct,
    restoreProduct,
    upsertCategory,
    deleteCategory,
    seedInitialCatalog,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;
  const canManage = isAdmin || Boolean(userAccount?.canManageProducts);
  const [tab, setTab] = useState<'catalog' | 'categories' | 'trash'>(initialTab);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [sizeRows, setSizeRows] = useState<EditableSizeRow[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [stockModalProd, setStockModalProd] = useState<Product | null>(null);
  const [stockDelta, setStockDelta] = useState('10');
  const [stockType, setStockType] = useState<'restock' | 'adjustment' | 'return'>('restock');
  const [stockNote, setStockNote] = useState('');

  const [catName, setCatName] = useState('');
  const [catNameTe, setCatNameTe] = useState('');

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (tab === 'trash') {
        if (!p.isDeleted) return false;
      } else {
        if (p.isDeleted) return false;
      }
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.nameTe || '').toLowerCase().includes(q) ||
        p.productCode.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [catFilter, products, search, tab]);

  const computeNextProductCode = () => {
    let maxNum = 0;
    for (const p of products) {
      const m = (p.productCode || '').match(/(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    const next = maxNum + 1;
    return `UCW-${String(next).padStart(3, '0')}`;
  };

  const openNewProduct = () => {
    setSizeRows([]);
    setEditingProduct({
      productCode: computeNextProductCode(),
      name: '',
      nameTe: '',
      category: categories[0]?.name || 'Cement',
      barcode: generateCode128Token(),
      purchasePrice: 0,
      sellingPrice: 0,
      stock: 0,
      lowStockThreshold: 0,
      taxRate: 0,
      unit: 'Piece',
      variantsSummary: '',
      imageUrl: '',
      description: '',
    });
  };

  const openEditProduct = (p: Product) => {
    const parsed = parseVariantsSummary(p.variantsSummary);
    setSizeRows(
      parsed.map((v, idx) => ({
        id: `sz_${idx}_${Date.now()}`,
        label: v.label,
        price: String(v.price),
        purchasePrice: v.purchasePrice,
      })),
    );
    setEditingProduct({
      ...p,
      barcode: p.barcode || generateCode128Token(),
    });
  };

  const handleAutoTranslate = () => {
    if (!editingProduct) return;
    const eng = (editingProduct.name || '').trim();
    if (!eng) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Enter Product Name (English) first', 'ముందుగా ఇంగ్లీష్ పేరు నమోదు చేయండి'),
      });
      return;
    }
    const translated = translateProductNameToTelugu(eng);
    setEditingProduct({ ...editingProduct, nameTe: translated });
  };

  const handleDownloadBarcodePng = () => {
    if (!editingProduct) return;
    const code = (editingProduct.barcode || editingProduct.productCode || '').trim();
    if (!code) return;
    const dataUrl = generateCode128DataUrl(code, 560, 140, true);
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${(editingProduct.productCode || code).replace(/[^a-zA-Z0-9_-]/g, '_')}-barcode.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingProduct) return;
    try {
      const dataUrl = await compressImageFile(file, 480, 110000);
      setEditingProduct({ ...editingProduct, imageUrl: dataUrl });
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Image upload error', 'చిత్రం అప్‌లోడ్ లోపం'),
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleAddSizeRow = () => {
    setSizeRows((prev) => [
      ...prev,
      {
        id: `sz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: '',
        price: '',
      },
    ]);
  };

  const handleUpdateSizeRow = (id: string, field: 'label' | 'price', value: string) => {
    setSizeRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  };

  const handleRemoveSizeRow = (id: string) => {
    setSizeRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (editingProduct?.name || '').trim();
    const cleanCode = (editingProduct?.productCode || '').trim() || computeNextProductCode();
    const cleanCategory = (editingProduct?.category || '').trim() || 'Cement';

    if (!cleanName) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Product name is required', 'వస్తువు పేరు అవసరం'),
      });
      return;
    }

    // Serialize visual Size Names & Prices rows into variantsSummary
    const validSizeEntries = sizeRows
      .map((r) => ({
        label: r.label.trim().replace(/[|;]/g, ' '),
        price: Number(r.price),
        purchasePrice: r.purchasePrice,
      }))
      .filter((r) => r.label.length > 0 && Number.isFinite(r.price) && r.price >= 0);

    const serializedVariants = validSizeEntries
      .map((r) =>
        r.purchasePrice !== undefined && Number.isFinite(r.purchasePrice)
          ? `${r.label}|${r.price}|${r.purchasePrice}`
          : `${r.label}|${r.price}`,
      )
      .join('; ');

    const defaultSellingPrice =
      Number(editingProduct?.sellingPrice || 0) > 0
        ? Number(editingProduct?.sellingPrice || 0)
        : validSizeEntries[0]?.price || 0;

    await upsertProduct({
      id: editingProduct?.id,
      productCode: cleanCode,
      name: cleanName,
      nameTe: (editingProduct?.nameTe || '').trim(),
      category: cleanCategory,
      barcode: (editingProduct?.barcode || '').trim(),
      purchasePrice: Number(editingProduct?.purchasePrice || 0),
      sellingPrice: defaultSellingPrice,
      stock: Number(editingProduct?.stock || 0),
      lowStockThreshold: Number(editingProduct?.lowStockThreshold ?? 0),
      taxRate: 0,
      unit: (editingProduct?.unit || 'Piece').trim() || 'Piece',
      variantsSummary: serializedVariants,
      imageUrl: (editingProduct?.imageUrl || '').trim(),
      description: editingProduct?.description || '',
    });
    setEditingProduct(null);
    setSizeRows([]);
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'catalog', label: tr(lang, 'Products', 'వస్తువులు') },
              { id: 'categories', label: tr(lang, 'Categories', 'వర్గాలు') },
              { id: 'trash', label: tr(lang, 'Trash', 'ట్రాష్') },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === t.id
                  ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => void seedInitialCatalog()}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:border-cyan-500"
            >
              {products.length === 0
                ? tr(lang, 'Load Usha Cement Catalog', 'ఉషా సిమెంట్ వస్తువులు లోడ్ చేయండి')
                : tr(lang, 'Sync Updated Catalog', 'కొత్త వస్తువులను సింక్ చేయండి')}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openNewProduct}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold hover:bg-[#1D4ED8] cursor-pointer"
            >
              <PackagePlus className="w-4 h-4" />
              {tr(lang, 'Add Product', 'వస్తువును జోడించు')}
            </button>
          )}
        </div>
      </div>

      {(tab === 'catalog' || tab === 'trash') && (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(
                  lang,
                  'Search products by name, Telugu label, SKU, or barcode...',
                  'వస్తువు పేరు, కోడ్ లేదా బార్‌కోడ్ ద్వారా వెతకండి...',
                )}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="ALL">{tr(lang, 'All Categories', 'అన్ని వర్గాలు')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {resolveCategoryName(c.name, categories, lang)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredProducts.map((p, idx) => {
              const low = p.stock <= (p.lowStockThreshold ?? 10);
              const displayName = resolveProductName(p, products, lang);
              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs flex flex-col"
                >
                  <div className="relative h-36 bg-slate-100 dark:bg-slate-800">
                    <SafeImage
                      src={p.imageUrl}
                      alt={displayName}
                      loading={idx < 4 ? 'eager' : 'lazy'}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-mono">
                      {p.productCode}
                    </span>
                    {low && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {tr(lang, 'Low', 'తక్కువ')}
                      </span>
                    )}
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {displayName}
                      </p>
                      {lang !== 'te' && p.nameTe && (
                        <p className="text-[11px] text-slate-500">{p.nameTe}</p>
                      )}
                      <p className="text-[11px] text-slate-400 mt-1">
                        {resolveCategoryName(p.category, categories, lang)}
                      </p>
                      {parseVariantsSummary(p.variantsSummary).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {parseVariantsSummary(p.variantsSummary).map((v) => (
                            <span
                              key={v.label}
                              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 font-mono-num"
                            >
                              {translateVariant(v.label, lang)}: {formatCurrency(v.price)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <span className="block text-[10px] text-slate-400">
                          {tr(lang, 'Price', 'ధర')}
                        </span>
                        <span className="font-mono-num font-bold text-[#1D4ED8] dark:text-cyan-400">
                          {formatCurrency(p.sellingPrice)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] text-slate-400">
                          {tr(lang, 'Stock', 'స్టాక్')}
                        </span>
                        <span
                          className={`font-mono-num font-bold ${
                            low ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {p.stock} {translateUnit(p.unit, lang)}
                        </span>
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1.5 pt-1">
                        {!p.isDeleted ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setStockModalProd(p);
                                setStockDelta('10');
                                setStockNote('');
                              }}
                              className="flex-1 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              {tr(lang, 'Adjust Stock', 'స్టాక్ మార్చు')}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              title={tr(lang, 'Edit product', 'వస్తువును సవరించండి')}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void softDeleteProduct(p.id)}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                title={tr(lang, 'Move to Trash', 'ట్రాష్‌కు తరలించు')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        ) : (
                          isAdmin && (
                            <button
                              type="button"
                              onClick={() => void restoreProduct(p.id)}
                              className="w-full py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {tr(lang, 'Restore Product', 'వస్తువును పునరుద్ధరించు')}
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {canManage && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!catName.trim()) return;
                await upsertCategory(catName, catNameTe);
                setCatName('');
                setCatNameTe('');
              }}
              className="lg:col-span-4 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 h-fit"
            >
              <h3 className="font-bold text-sm text-[#0A2240] dark:text-white font-display flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-500" />
                {tr(lang, 'Add Product Category', 'కొత్త వర్గాన్ని జోడించు')}
              </h3>
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder={tr(lang, 'Category Name (English)', 'వర్గం పేరు')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                value={catNameTe}
                onChange={(e) => setCatNameTe(e.target.value)}
                placeholder={tr(lang, 'Telugu Label (optional)', 'తెలుగు పేరు (ఐచ్ఛికం)')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Save Category', 'వర్గాన్ని సేవ్ చేయి')}
              </button>
            </form>
          )}

          <div className="lg:col-span-8 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
            {categories.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {resolveCategoryName(c.name, categories, lang)}
                  </p>
                  {lang !== 'te' && c.nameTe && (
                    <p className="text-xs text-slate-500">{c.nameTe}</p>
                  )}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void deleteCategory(c.id)}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add/Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveProduct}
            className="max-w-lg w-full max-h-[92vh] rounded-3xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Navy Header */}
            <div className="bg-[#0A2240] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h3 className="text-base sm:text-lg font-bold font-display">
                {editingProduct.id
                  ? tr(lang, 'Edit Product', 'వస్తువును సవరించండి')
                  : tr(lang, 'Add Product', 'కొత్త వస్తువును జోడించండి')}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  setSizeRows([]);
                }}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label={tr(lang, 'Close', 'మూసివేయి')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Product Name (English) */}
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, 'Product Name (English) *', 'వస్తువు పేరు (ఇంగ్లీష్) *')}
                </label>
                <input
                  type="text"
                  required
                  value={editingProduct.name || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  placeholder={tr(lang, 'e.g., Darwaja, Tulasikota, Goalm', 'ఉదా: Darwaja, Tulasikota')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </div>

              {/* Telugu Name + Auto-Translate */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {tr(lang, 'Telugu Name (తెలుగు)', 'తెలుగు పేరు (తెలుగు)')}
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoTranslate}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#9A4E1C] dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    {tr(lang, 'Auto-Translate', 'ఆటో-అనువాదం')}
                  </button>
                </div>
                <input
                  type="text"
                  value={editingProduct.nameTe || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, nameTe: e.target.value })
                  }
                  placeholder={tr(lang, 'తెలుగు పేరు (ఐచ్ఛికం)', 'తెలుగు పేరు (ఐచ్ఛికం)')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </div>

              {/* Product Code / Code 128 Barcode + Generate Code 128 + Live Barcode PNG */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {tr(lang, 'Product Code / Code 128 Barcode', 'వస్తువు కోడ్ / కోడ్ 128 బార్‌కోడ్')}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingProduct({ ...editingProduct, barcode: generateCode128Token() })
                    }
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#9A4E1C] dark:text-amber-400 hover:underline cursor-pointer shrink-0"
                  >
                    <Barcode className="w-3.5 h-3.5" />
                    {tr(lang, 'Generate Code 128', 'కోడ్ 128 తయారు చేయి')}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={editingProduct.productCode || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, productCode: e.target.value })
                    }
                    placeholder="UCW-001"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editingProduct.barcode || ''}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, barcode: e.target.value })
                      }
                      placeholder="Code 128"
                      className="min-w-0 flex-1 px-3 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="px-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 cursor-pointer shrink-0"
                      title={tr(lang, 'Scan Barcode', 'బార్‌కోడ్ స్కాన్')}
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Live Code 128 Barcode Card + PNG Download */}
                {(editingProduct.barcode || editingProduct.productCode) && (
                  <div className="rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-white px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 flex justify-center overflow-hidden">
                      <BarcodeGraphic
                        value={(editingProduct.barcode || editingProduct.productCode || '').trim()}
                        height={46}
                        showValue
                        className="px-0 py-0"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadBarcodePng}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E6DFD3] bg-[#FAF8F5] text-xs font-bold text-[#9A4E1C] hover:bg-amber-50 cursor-pointer shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PNG
                    </button>
                  </div>
                )}
              </div>

              {/* Default Selling Price */}
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, 'Default Selling Price (₹) *', 'అమ్మకం ధర (₹) *')}
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={editingProduct.sellingPrice ?? 0}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      sellingPrice: Number(e.target.value || 0),
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-white"
                />
              </div>

              {/* Stock & Low Threshold */}
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, 'Stock & Low Threshold', 'స్టాక్ & తక్కువ స్టాక్ అలర్ట్')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    value={editingProduct.stock ?? 0}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, stock: Number(e.target.value || 0) })
                    }
                    placeholder={tr(lang, 'Stock', 'స్టాక్')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={editingProduct.lowStockThreshold ?? 0}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        lowStockThreshold: Number(e.target.value || 0),
                      })
                    }
                    placeholder={tr(lang, 'Low Threshold', 'తక్కువ అలర్ట్')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Unit */}
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, 'Unit', 'యూనిట్')}
                </label>
                <input
                  type="text"
                  list="ucw-unit-suggestions"
                  value={editingProduct.unit || 'Piece'}
                  onChange={(e) => setEditingProduct({ ...editingProduct, unit: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
                <datalist id="ucw-unit-suggestions">
                  <option value="Piece" />
                  <option value="Set" />
                  <option value="Pair" />
                  <option value="Bag" />
                  <option value="Sq.ft" />
                  <option value="Running ft" />
                  <option value="Box" />
                </datalist>
              </div>

              {/* Size Names & Prices Card */}
              <div className="rounded-2xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800/40 p-4 space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Ruler className="w-4 h-4 text-[#9A4E1C] dark:text-amber-400" />
                    <span>{tr(lang, 'Size Names & Prices', 'సైజు పేర్లు & ధరలు')}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {tr(
                      lang,
                      'Add each size name and its selling price separately for one-tap billing.',
                      'ఒకే ట్యాప్ బిల్లింగ్ కోసం ప్రతి సైజు పేరు మరియు దాని అమ్మకం ధరను విడిగా జోడించండి.',
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleAddSizeRow}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold hover:bg-[#1D4ED8] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {tr(lang, 'Add Size', 'సైజు జోడించు')}
                </button>

                {sizeRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D8CEC0] dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 px-4 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    {tr(
                      lang,
                      'No separate sizes added. Default selling price above will be used, or click "+ Add Size".',
                      'వేరే సైజులు జోడించలేదు. పైనున్న అమ్మకం ధర ఉపయోగించబడుతుంది లేదా "+ సైజు జోడించు" నొక్కండి.',
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sizeRows.map((row) => (
                      <div key={row.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) => handleUpdateSizeRow(row.id, 'label', e.target.value)}
                          placeholder={tr(lang, 'Size name (e.g. 3 x 1)', 'సైజు పేరు (ఉదా: 3 x 1)')}
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                        />
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={row.price}
                          onChange={(e) => handleUpdateSizeRow(row.id, 'price', e.target.value)}
                          placeholder="₹"
                          className="w-24 px-3 py-2 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveSizeRow(row.id)}
                          className="p-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                          title={tr(lang, 'Remove size', 'సైజు తొలగించు')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Product Photo (Upload, Camera, or URL) Card */}
              <div className="rounded-2xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800/40 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <ImageIcon className="w-4 h-4 text-[#9A4E1C] dark:text-amber-400" />
                  <span>
                    {tr(lang, 'Product Photo (Upload, Camera, or URL)', 'వస్తువు ఫోటో (అప్‌లోడ్, కెమెరా, లేదా URL)')}
                  </span>
                </div>

                {/* Square Thumbnail Preview */}
                <div className="relative w-28 h-28 rounded-2xl border border-[#E6DFD3] dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center">
                  {editingProduct.imageUrl ? (
                    <>
                      <SafeImage
                        src={editingProduct.imageUrl}
                        alt={editingProduct.name || 'Product'}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingProduct({ ...editingProduct, imageUrl: '' })}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/75 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                        title={tr(lang, 'Remove photo', 'ఫోటో తొలగించు')}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <svg viewBox="0 0 80 80" className="w-16 h-16 text-slate-400" fill="none">
                      <polygon
                        points="40,18 68,32 40,46 12,32"
                        fill="#CBD5E1"
                        stroke="#475569"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                      <polygon
                        points="12,32 40,46 40,56 12,42"
                        fill="#94A3B8"
                        stroke="#475569"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                      <polygon
                        points="68,32 40,46 40,56 68,42"
                        fill="#64748B"
                        stroke="#475569"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </div>

                {/* Upload from Device + Take Camera Photo */}
                <div className="flex flex-col items-start gap-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <Upload className="w-4 h-4 text-[#9A4E1C] dark:text-amber-400" />
                    <span>{tr(lang, 'Upload from Device', 'డివైస్ నుండి అప్‌లోడ్')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>

                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <Camera className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                    <span>{tr(lang, 'Take Camera Photo', 'కెమెరాతో ఫోటో తీయండి')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Or paste image URL */}
                <input
                  type="url"
                  value={
                    editingProduct.imageUrl && !editingProduct.imageUrl.startsWith('data:')
                      ? editingProduct.imageUrl
                      : ''
                  }
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, imageUrl: e.target.value })
                  }
                  placeholder={tr(lang, 'Or paste image URL (https://...)', 'లేదా ఇమేజ్ URL పేస్ట్ చేయండి (https://...)')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="border-t border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  setSizeRows([]);
                }}
                className="px-5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                {tr(lang, 'Cancel', 'రద్దు చేయి')}
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold hover:bg-[#1D4ED8] cursor-pointer shadow-sm"
              >
                {tr(lang, 'Save Product', 'వస్తువును సేవ్ చేయి')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust Stock Modal */}
      {stockModalProd && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <h4 className="font-bold text-sm text-[#0A2240] dark:text-white">
              {tr(lang, 'Adjust Stock', 'స్టాక్ సర్దుబాటు')} —{' '}
              {resolveProductName(stockModalProd, products, lang)}
            </h4>
            <p className="text-xs text-slate-500">
              {tr(lang, 'Current Stock:', 'ప్రస్తుత స్టాక్:')}{' '}
              <span className="font-bold">{stockModalProd.stock}</span>
            </p>
            <select
              value={stockType}
              onChange={(e) => setStockType(e.target.value as typeof stockType)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="restock">{tr(lang, 'Restock (+ Add Quantity)', 'రీస్టాక్ (+ జోడించు)')}</option>
              <option value="return">{tr(lang, 'Customer Return (+ Add)', 'కస్టమర్ వాపసు (+ జోడించు)')}</option>
              <option value="adjustment">{tr(lang, 'Manual Adjustment (+/-)', 'సవరణ (+/-)')}</option>
            </select>
            <input
              type="number"
              value={stockDelta}
              onChange={(e) => setStockDelta(e.target.value)}
              placeholder={tr(lang, 'Quantity change (e.g. 20 or -5)', 'సంఖ్య మార్పు (ఉదా: 20 లేదా -5)')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
            />
            <input
              type="text"
              value={stockNote}
              onChange={(e) => setStockNote(e.target.value)}
              placeholder={tr(lang, 'Reason / batch note', 'కారణం / గమనిక')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStockModalProd(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Cancel', 'రద్దు చేయి')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await adjustProductStock(
                    stockModalProd.id,
                    Number(stockDelta || 0),
                    stockType,
                    stockNote,
                  );
                  setStockModalProd(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Apply Update', 'అప్‌డేట్ చేయి')}
              </button>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={(code) => {
          if (editingProduct) setEditingProduct({ ...editingProduct, barcode: code });
        }}
      />
    </div>
  );
}
