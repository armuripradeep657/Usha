import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Edit3,
  History,
  Layers,
  PackagePlus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Product } from '../types';
import { compressImageFile, formatCurrency, formatDateTime, parseVariantsSummary } from '../utils/format';
import {
  resolveCategoryName,
  resolveProductName,
  tr,
  translateStatus,
  translateUnit,
  translateVariant,
} from '../utils/i18n';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { SafeImage } from './SafeImage';

export function ProductsView({
  initialTab = 'catalog',
}: {
  initialTab?: 'catalog' | 'categories' | 'history' | 'trash';
}) {
  const {
    products,
    categories,
    inventoryTransactions,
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
  const [tab, setTab] = useState<'catalog' | 'categories' | 'history' | 'trash'>(initialTab);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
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

  const openNewProduct = () => {
    setEditingProduct({
      productCode: `UCW-${Math.floor(100 + Math.random() * 900)}`,
      name: '',
      nameTe: '',
      category: categories[0]?.name || 'Darwaja',
      barcode: '',
      purchasePrice: 0,
      sellingPrice: 0,
      stock: 0,
      lowStockThreshold: 10,
      taxRate: 18,
      unit: 'Piece',
      variantsSummary: '',
      imageUrl: '/src/assets/images/product_rcc_rings_1795879833190.jpg',
      description: '',
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct?.name?.trim() || !editingProduct.productCode?.trim()) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Product code and name are required', 'వస్తువు కోడ్ మరియు పేరు అవసరం'),
      });
      return;
    }
    await upsertProduct({
      id: editingProduct.id,
      productCode: editingProduct.productCode,
      name: editingProduct.name,
      nameTe: editingProduct.nameTe,
      category: editingProduct.category || 'Well & Septic Rings',
      barcode: editingProduct.barcode,
      purchasePrice: Number(editingProduct.purchasePrice || 0),
      sellingPrice: Number(editingProduct.sellingPrice || 0),
      stock: Number(editingProduct.stock || 0),
      lowStockThreshold: Number(editingProduct.lowStockThreshold ?? 10),
      taxRate: Number(editingProduct.taxRate ?? 18),
      unit: editingProduct.unit,
      variantsSummary: editingProduct.variantsSummary,
      imageUrl: editingProduct.imageUrl,
      description: editingProduct.description,
    });
    setEditingProduct(null);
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
              { id: 'history', label: tr(lang, 'Stock History', 'స్టాక్ చరిత్ర') },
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
            {filteredProducts.map((p) => {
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

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <span className="block text-[10px] text-slate-400">
                          {tr(lang, 'Buy', 'కొనుగోలు')}
                        </span>
                        <span className="font-mono-num font-semibold">
                          {formatCurrency(p.purchasePrice)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400">
                          {tr(lang, 'Sell', 'అమ్మకం')}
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
                              onClick={() => setEditingProduct(p)}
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

      {tab === 'history' && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 font-bold text-sm">
            <History className="w-4 h-4 text-cyan-500" />
            <span>{tr(lang, 'Stock Movement Audit Log', 'స్టాక్ మార్పుల చరిత్ర')}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">{tr(lang, 'Date', 'తేదీ')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Product', 'వస్తువు')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Type', 'రకం')}</th>
                  <th className="py-2.5 px-4 text-right">{tr(lang, 'Change', 'మార్పు')}</th>
                  <th className="py-2.5 px-4 text-right">{tr(lang, 'New Stock', 'కొత్త స్టాక్')}</th>
                  <th className="py-2.5 px-4">{tr(lang, 'Note', 'గమనిక')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {inventoryTransactions.slice(0, 100).map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 text-slate-400">{formatDateTime(tx.createdAt)}</td>
                    <td className="py-2.5 px-4 font-semibold">
                      {resolveProductName(
                        { productId: tx.productId, productName: tx.productName },
                        products,
                        lang,
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-semibold">{translateStatus(tx.type, lang)}</td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono-num font-bold ${
                        tx.quantityChange >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {tx.quantityChange > 0 ? `+${tx.quantityChange}` : tx.quantityChange}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{tx.newStock}</td>
                    <td className="py-2.5 px-4 text-slate-500">{tx.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="max-w-xl w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4 my-auto"
          >
            <h3 className="text-base font-bold text-[#0A2240] dark:text-white font-display">
              {editingProduct.id
                ? tr(lang, 'Edit Product', 'వస్తువును సవరించండి')
                : tr(lang, 'Add Cement / Precast Product', 'కొత్త సిమెంట్ వస్తువును జోడించండి')}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Product Code *', 'వస్తువు కోడ్ *')}
                </label>
                <input
                  type="text"
                  required
                  value={editingProduct.productCode || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, productCode: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Category *', 'వర్గం *')}
                </label>
                <select
                  value={editingProduct.category || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, category: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {resolveCategoryName(c.name, categories, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Product Name *', 'వస్తువు పేరు *')}
                </label>
                <input
                  type="text"
                  required
                  value={editingProduct.name || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Telugu Name', 'తెలుగు పేరు')}
                </label>
                <input
                  type="text"
                  value={editingProduct.nameTe || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, nameTe: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Barcode', 'బార్‌కోడ్')}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={editingProduct.barcode || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, barcode: e.target.value })
                    }
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                    title={tr(lang, 'Scan Barcode', 'బార్‌కోడ్ స్కాన్')}
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Unit', 'యూనిట్')}
                </label>
                <input
                  type="text"
                  value={editingProduct.unit || 'Piece'}
                  onChange={(e) => setEditingProduct({ ...editingProduct, unit: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Purchase Price (₹)', 'కొనుగోలు ధర (₹)')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingProduct.purchasePrice ?? 0}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      purchasePrice: Number(e.target.value || 0),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Selling Price (₹)', 'అమ్మకం ధర (₹)')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingProduct.sellingPrice ?? 0}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      sellingPrice: Number(e.target.value || 0),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Current Stock', 'ప్రస్తుత స్టాక్')}
                </label>
                <input
                  type="number"
                  value={editingProduct.stock ?? 0}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, stock: Number(e.target.value || 0) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Low Stock Alert', 'తక్కువ స్టాక్ అలర్ట్')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingProduct.lowStockThreshold ?? 10}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      lowStockThreshold: Number(e.target.value || 0),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'GST Rate (%)', 'జీఎస్‌టీ శాతం (%)')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editingProduct.taxRate ?? 18}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, taxRate: Number(e.target.value || 0) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Product Photo', 'వస్తువు ఫోటో')}
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer w-full justify-center">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{tr(lang, 'Upload Image', 'చిత్రం అప్‌లోడ్')}</span>
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(
                  lang,
                  'Size Variants (optional: Label|SellPrice|BuyPrice; ...)',
                  'సైజు రకాలు (ఐచ్ఛికం: పేరు|అమ్మకం ధర|కొనుగోలు ధర; ...)',
                )}
              </label>
              <input
                type="text"
                value={editingProduct.variantsSummary || ''}
                onChange={(e) =>
                  setEditingProduct({ ...editingProduct, variantsSummary: e.target.value })
                }
                placeholder={tr(
                  lang,
                  '3ft x 1ft|950|680; 4ft x 1ft|1450|1050',
                  '3అ x 1అ|950|680; 4అ x 1అ|1450|1050',
                )}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Cancel', 'రద్దు చేయి')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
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
          <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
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
