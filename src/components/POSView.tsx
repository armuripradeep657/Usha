import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowDown,
  Camera,
  CheckCircle2,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp, type CartLineInput } from '../context/AppContext';
import type {
  Bill,
  BillItem,
  GstType,
  PaymentMethod,
  Product,
  ProductVariant,
} from '../types';
import { formatCurrency, parseVariantsSummary } from '../utils/format';
import {
  resolveCategoryName,
  resolveCompanyName,
  resolveOwnerName,
  resolveProductName,
  tr,
  translatePaymentMethod,
  translateUnit,
  translateVariant,
} from '../utils/i18n';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { SafeImage } from './SafeImage';

interface POSViewProps {
  editingBill?: Bill | null;
  editingItems?: BillItem[];
  editingApprovalId?: string;
  onCancelEdit?: () => void;
  onBillCreated: (bill: Bill) => void;
}

export function POSView({
  editingBill,
  editingItems,
  editingApprovalId,
  onCancelEdit,
  onBillCreated,
}: POSViewProps) {
  const {
    business,
    businessSettings,
    categories,
    products,
    customers,
    upiSettings,
    isAdmin,
    catalogLanguage,
    createBill,
    editBill,
    updateUpiSettings,
    sendBillMessage,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;
  const cartSectionRef = useRef<HTMLDivElement | null>(null);
  const [highlightCart, setHighlightCart] = useState(false);
  const [quickUpiInput, setQuickUpiInput] = useState('');
  const [savingQuickUpi, setSavingQuickUpi] = useState(false);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [variantModalProduct, setVariantModalProduct] = useState<Product | null>(null);

  const [cart, setCart] = useState<CartLineInput[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [gstType, setGstType] = useState<GstType>(
    business?.taxEnabled ? 'CGST_SGST' : 'NONE',
  );
  const [extraDiscount, setExtraDiscount] = useState<number>(0);
  const [autoCharge, setAutoCharge] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const [whatsAppPromptBill, setWhatsAppPromptBill] = useState<{
    bill: Bill;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!editingBill) return;
    setSelectedCustomerId(editingBill.customerId || '');
    setCustomerName(
      editingBill.customerName === 'Walk-in Customer' ? '' : editingBill.customerName || '',
    );
    setCustomerMobile(editingBill.customerMobile || '');
    setCustomerAddress(editingBill.customerAddress || '');
    setGstType(editingBill.gstType || 'NONE');
    setAutoCharge(editingBill.autoCharge || 0);
    setPaymentMethod(editingBill.paymentMethod || 'Cash');
    setAmountPaid(editingBill.amountPaid || 0);
    setPaidManuallyEdited(true);
    setNotes(editingBill.notes || '');
    if (editingItems && editingItems.length > 0) {
      setCart(
        editingItems.map((it) => ({
          productId: it.productId,
          productCode: it.productCode,
          productName: it.productName,
          variantLabel: it.variantLabel,
          barcode: it.barcode,
          imageUrl: it.imageUrl,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          discount: it.discount,
          taxRate: it.taxRate,
        })),
      );
    }
  }, [editingBill, editingItems]);

  const activeProducts = useMemo(
    () =>
      products
        .filter((p) => !p.isDeleted)
        .filter((p) => {
          if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
          if (!search.trim()) return true;
          const q = search.toLowerCase().trim();
          return (
            p.name.toLowerCase().includes(q) ||
            (p.nameTe || '').toLowerCase().includes(q) ||
            p.productCode.toLowerCase().includes(q) ||
            (p.barcode || '').toLowerCase().includes(q)
          );
        }),
    [products, search, selectedCategory],
  );

  const totalPieces = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    [cart],
  );

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDisc = 0;
    let totalTax = 0;
    cart.forEach((item) => {
      const gross = item.quantity * item.unitPrice;
      const d = Math.min(gross, Math.max(0, item.discount || 0));
      const net = Math.max(0, gross - d);
      const rate = gstType === 'NONE' ? 0 : item.taxRate;
      const tax = (net * rate) / 100;
      subtotal += gross;
      itemDisc += d;
      totalTax += tax;
    });

    const discountAmount = Math.min(subtotal, itemDisc + Math.max(0, extraDiscount));
    const taxableAmount = Math.max(0, subtotal - discountAmount);
    if (extraDiscount > 0 && subtotal - itemDisc > 0 && gstType !== 'NONE') {
      totalTax = totalTax * (taxableAmount / (subtotal - itemDisc));
    }
    totalTax = Number(totalTax.toFixed(2));
    const grandTotal = Number((taxableAmount + totalTax + Math.max(0, autoCharge)).toFixed(2));
    return {
      subtotal: Number(subtotal.toFixed(2)),
      discountAmount: Number(discountAmount.toFixed(2)),
      taxableAmount: Number(taxableAmount.toFixed(2)),
      totalTax,
      grandTotal,
    };
  }, [autoCharge, cart, extraDiscount, gstType]);

  useEffect(() => {
    if (!paidManuallyEdited) {
      setAmountPaid(paymentMethod === 'Unpaid' ? 0 : totals.grandTotal);
    }
  }, [paidManuallyEdited, paymentMethod, totals.grandTotal]);

  useEffect(() => {
    if (paymentMethod !== 'UPI' || !upiSettings?.upiId || totals.grandTotal <= 0) {
      setUpiQrDataUrl('');
      return;
    }
    let active = true;
    const payAmt = amountPaid > 0 ? amountPaid : totals.grandTotal;
    const uri = `upi://pay?pa=${encodeURIComponent(upiSettings.upiId)}&pn=${encodeURIComponent(
      upiSettings.accountHolderName || resolveOwnerName(business?.proprietor, lang),
    )}&am=${payAmt.toFixed(2)}&cu=INR&tn=${encodeURIComponent(resolveCompanyName(business?.name, lang))}`;
    QRCode.toDataURL(uri, { width: 170, margin: 1 })
      .then((u) => {
        if (active) setUpiQrDataUrl(u);
      })
      .catch(() => {
        if (active) setUpiQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [amountPaid, business?.name, business?.proprietor, lang, paymentMethod, totals.grandTotal, upiSettings]);

  const addProductToCart = (prod: Product, variant?: ProductVariant) => {
    const label = variant?.label || '';
    const price = variant ? variant.price : prod.sellingPrice;
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.productId === prod.id && (c.variantLabel || '') === label,
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          productCode: prod.productCode,
          productName: prod.name,
          variantLabel: label,
          barcode: prod.barcode,
          imageUrl: prod.imageUrl,
          quantity: 1,
          unitPrice: price,
          discount: 0,
          taxRate: prod.taxRate,
        },
      ];
    });
  };

  const handleProductTileClick = (prod: Product) => {
    const variants = parseVariantsSummary(prod.variantsSummary);
    if (variants.length > 0) {
      setVariantModalProduct(prod);
    } else {
      addProductToCart(prod);
    }
  };

  const handleBarcodeMatch = (code: string) => {
    const q = code.trim().toLowerCase();
    const found = products.find(
      (p) =>
        !p.isDeleted &&
        ((p.barcode || '').toLowerCase() === q || p.productCode.toLowerCase() === q),
    );
    if (found) {
      addProductToCart(found);
      pushToast({
        type: 'success',
        title: `${tr(lang, 'Scanned:', 'స్కాన్ చేయబడింది:')} ${resolveProductName(found, products, lang)}`,
      });
    } else {
      setSearch(code);
      pushToast({
        type: 'info',
        title: tr(lang, `No exact barcode match for "${code}"`, `"${code}" కోసం బార్‌కోడ్ కనుగొనబడలేదు`),
        message: tr(lang, 'Filtered catalog by scanned text.', 'స్కాన్ చేసిన టెక్స్ట్ ద్వారా వెతికింది.'),
      });
    }
  };

  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) {
      setCustomerName('');
      setCustomerMobile('');
      setCustomerAddress('');
      return;
    }
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.name);
      setCustomerMobile(found.mobile || '');
      setCustomerAddress(found.address || '');
    }
  };

  const handleSubmitBill = async () => {
    if (cart.length === 0) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Cart is empty', 'కార్ట్ ఖాళీగా ఉంది'),
        message: tr(lang, 'Select at least one product.', 'కనీసం ఒక వస్తువును ఎంచుకోండి.'),
      });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        customerId: selectedCustomerId || undefined,
        customerName: customerName.trim() || tr(lang, 'Walk-in Customer', 'వాక్-ఇన్ కస్టమర్'),
        customerMobile: customerMobile.trim(),
        customerAddress: customerAddress.trim(),
        items: cart,
        gstType,
        extraDiscount,
        labourCharge: 0,
        labourRatePerPiece: 0,
        autoCharge,
        amountPaid: paymentMethod === 'Unpaid' ? 0 : amountPaid,
        paymentMethod,
        notes,
      };

      if (editingBill) {
        await editBill(editingBill.id, payload, editingApprovalId);
        onCancelEdit?.();
      } else {
        const created = await createBill(payload);
        setCart([]);
        setSelectedCustomerId('');
        setCustomerName('');
        setCustomerMobile('');
        setCustomerAddress('');
        setExtraDiscount(0);
        setAutoCharge(0);
        setPaidManuallyEdited(false);
        setNotes('');
        if (businessSettings?.autoWhatsAppThankYou && created.customerMobile) {
          const portalUrl = `${window.location.origin}/?invoice=${created.publicToken}${
            lang === 'te' ? '&lang=te' : ''
          }`;
          const bizTitle = resolveCompanyName(business?.name, lang);
          const msg =
            lang === 'te'
              ? `నమస్తే ${created.customerName}, ${bizTitle}‌ను ఎంచుకున్నందుకు ధన్యవాదాలు! మీ బిల్ నం: ${
                  created.billNumber
                } (మొత్తం ₹${created.grandTotal.toFixed(2)}) సిద్ధంగా ఉంది. ఇన్‌వాయిస్ చూడండి: ${portalUrl}`
              : `Namaste ${created.customerName}, thank you for choosing ${bizTitle}! Your Bill ${created.billNumber} (Total ₹${created.grandTotal.toFixed(
                  2,
                )}) is ready. View invoice: ${portalUrl}`;
          setWhatsAppPromptBill({ bill: created, message: msg });
        }
        onBillCreated(created);
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Billing Failed', 'బిల్లింగ్ విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Catalog Column */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(
                  lang,
                  'Search cement product, Telugu name, SKU, or barcode...',
                  'సిమెంట్ వస్తువు పేరు, కోడ్ లేదా బార్‌కోడ్ ద్వారా వెతకండి...',
                )}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4" />
              {tr(lang, 'Scan Barcode', 'బార్‌కోడ్ స్కాన్')}
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === 'ALL'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tr(lang, 'All Items', 'అన్ని వస్తువులు')} ({products.filter((p) => !p.isDeleted).length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.name)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === cat.name
                    ? 'bg-[#1D4ED8] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {resolveCategoryName(cat.name, categories, lang)}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {activeProducts.map((prod) => {
            const lowStock = prod.stock <= (prod.lowStockThreshold ?? 10);
            const displayName = resolveProductName(prod, products, lang);
            return (
              <motion.button
                key={prod.id}
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => handleProductTileClick(prod)}
                className="text-left rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs hover:border-cyan-500/60 hover:shadow-md transition-all flex flex-col cursor-pointer"
              >
                <div className="relative h-28 w-full bg-slate-100 dark:bg-slate-800">
                  <SafeImage
                    src={prod.imageUrl}
                    alt={displayName}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-2 right-2 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      lowStock ? 'bg-rose-600 text-white' : 'bg-slate-900/75 text-white'
                    }`}
                  >
                    {prod.stock} {translateUnit(prod.unit, lang)}
                  </span>
                </div>
                <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                      {displayName}
                    </p>
                    {lang !== 'te' && prod.nameTe && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {prod.nameTe}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono-num text-sm font-extrabold text-[#0A2240] dark:text-cyan-400">
                      {formatCurrency(prod.sellingPrice)}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">{prod.productCode}</span>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Right Cart & Checkout Column */}
      <div
        ref={cartSectionRef}
        className={`lg:col-span-5 rounded-2xl border bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4 sticky top-20 transition-all duration-300 ${
          highlightCart
            ? 'border-cyan-500 ring-2 ring-cyan-500/50 shadow-cyan-500/20'
            : 'border-[#EAE2D7] dark:border-slate-800'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
            <h3 className="font-bold text-sm text-[#0A2240] dark:text-white font-display">
              {editingBill
                ? `${tr(lang, 'Editing Bill', 'బిల్ సవరణ')} ${editingBill.billNumber}`
                : tr(lang, 'Current Bill Cart', 'ప్రస్తుత బిల్ కార్ట్')}
            </h3>
          </div>
          {editingBill && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              {tr(lang, 'Cancel Edit', 'సవరణ రద్దు')}
            </button>
          )}
        </div>

        {/* Customer Box */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2 border border-slate-200/70 dark:border-slate-700/70">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <UserPlus className="w-3.5 h-3.5" />
              {tr(lang, 'Customer', 'కస్టమర్')}
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="text-xs px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-w-[180px]"
            >
              <option value="">{tr(lang, 'Walk-in / New Customer', 'కొత్త / వాక్-ఇన్ కస్టమర్')}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.mobile ? `(${c.mobile})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder={tr(lang, 'Customer Name (Walk-in)', 'కస్టమర్ పేరు (వాక్-ఇన్)')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <input
              type="tel"
              value={customerMobile}
              onChange={(e) => setCustomerMobile(e.target.value)}
              placeholder={tr(lang, 'Mobile Number', 'మొబైల్ నంబర్')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <input
            type="text"
            value={customerAddress}
            onChange={(e) => setCustomerAddress(e.target.value)}
            placeholder={tr(
              lang,
              'Delivery Address / Site Location (optional)',
              'డెలివరీ చిరునామా / స్థలం (ఐచ్ఛికం)',
            )}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
        </div>

        {/* Cart Lines */}
        <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
          {cart.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">
              {tr(
                lang,
                'Tap products on the left or scan a barcode to add items.',
                'వస్తువులను జోడించడానికి ఎడమవైపు ఉన్న ఉత్పత్తులను తాకండి లేదా బార్‌కోడ్ స్కాన్ చేయండి.',
              )}
            </p>
          ) : (
            cart.map((item, idx) => (
              <div
                key={`${item.productId}-${item.variantLabel || idx}`}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {resolveProductName(
                        {
                          productId: item.productId,
                          productCode: item.productCode,
                          productName: item.productName,
                        },
                        products,
                        lang,
                      )}
                    </p>
                    {item.variantLabel && (
                      <p className="text-[11px] text-cyan-600 dark:text-cyan-400">
                        {translateVariant(item.variantLabel, lang)}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((c, i) =>
                              i === idx ? { ...c, quantity: Math.max(0, c.quantity - 1) } : c,
                            )
                            .filter((c) => c.quantity > 0),
                        )
                      }
                      className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value || 1));
                        setCart((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, quantity: val } : c)),
                        );
                      }}
                      className="w-12 text-center text-xs font-mono-num font-bold bg-transparent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c)),
                        )
                      }
                      className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-400">₹</span>
                    <input
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value || 0));
                        setCart((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, unitPrice: val } : c)),
                        );
                      }}
                      className="w-16 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num text-right"
                    />
                  </div>

                  <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-white">
                    {formatCurrency(item.quantity * item.unitPrice - item.discount)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* GST, Discount & Auto / Transport */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {tr(lang, 'GST Mode', 'జీఎస్‌టీ విధానం')}
            </label>
            <select
              value={gstType}
              onChange={(e) => setGstType(e.target.value as GstType)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="CGST_SGST">{tr(lang, 'CGST + SGST', 'సీజీఎస్టీ + ఎస్‌జీఎస్టీ')}</option>
              <option value="IGST">{tr(lang, 'IGST (Interstate)', 'ఐజీఎస్టీ')}</option>
              <option value="NONE">{tr(lang, 'No GST', 'జీఎస్‌టీ లేదు')}</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {tr(lang, 'Extra Discount (₹)', 'అదనపు డిస్కౌంట్ (₹)')}
            </label>
            <input
              type="number"
              min={0}
              value={extraDiscount}
              onChange={(e) => setExtraDiscount(Math.max(0, Number(e.target.value || 0)))}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {tr(lang, 'Auto / Transport (₹)', 'ఆటో / రవాణా (₹)')}
            </label>
            <input
              type="number"
              min={0}
              value={autoCharge}
              onChange={(e) => setAutoCharge(Math.max(0, Number(e.target.value || 0)))}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
            />
          </div>
        </div>

        {/* Totals Summary */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 space-y-1 text-xs">
          <div className="flex justify-between text-slate-600 dark:text-slate-400">
            <span>
              {tr(lang, 'Subtotal', 'సబ్‌టోటల్')} ({totalPieces} {tr(lang, 'pcs', 'పీసులు')})
            </span>
            <span className="font-mono-num">{formatCurrency(totals.subtotal)}</span>
          </div>
          {totals.discountAmount > 0 && (
            <div className="flex justify-between text-emerald-600">
              <span>{tr(lang, 'Discount', 'డిస్కౌంట్')}</span>
              <span className="font-mono-num">-{formatCurrency(totals.discountAmount)}</span>
            </div>
          )}
          {totals.totalTax > 0 && (
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>
                {tr(lang, 'GST', 'జీఎస్‌టీ')} (
                {gstType === 'CGST_SGST'
                  ? tr(lang, 'CGST + SGST', 'సీజీఎస్టీ + ఎస్‌జీఎస్టీ')
                  : tr(lang, 'IGST', 'ఐజీఎస్టీ')}
                )
              </span>
              <span className="font-mono-num">{formatCurrency(totals.totalTax)}</span>
            </div>
          )}
          {autoCharge > 0 && (
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>{tr(lang, 'Auto / Transport', 'ఆటో / రవాణా')}</span>
              <span className="font-mono-num">{formatCurrency(autoCharge)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-extrabold text-[#0A2240] dark:text-white pt-1.5 border-t border-slate-200 dark:border-slate-700">
            <span>{tr(lang, 'Grand Total', 'మొత్తం బిల్')}</span>
            <span className="font-mono-num">{formatCurrency(totals.grandTotal)}</span>
          </div>
        </div>

        {/* Payment Mode */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-5 gap-1">
            {(['Cash', 'UPI', 'Bank Transfer', 'Other', 'Unpaid'] as PaymentMethod[]).map(
              (m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(m);
                    setPaidManuallyEdited(false);
                  }}
                  className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold border cursor-pointer truncate ${
                    paymentMethod === m
                      ? 'bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 border-transparent'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang === 'te'
                    ? m === 'Bank Transfer'
                      ? 'బ్యాంక్'
                      : translatePaymentMethod(m, 'te')
                    : m === 'Bank Transfer'
                    ? 'Bank'
                    : m}
                </button>
              ),
            )}
          </div>

          {paymentMethod !== 'Unpaid' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Amount Received (₹)', 'అందిన మొత్తం (₹)')}
                </span>
                <input
                  type="number"
                  min={0}
                  max={totals.grandTotal}
                  value={amountPaid}
                  onChange={(e) => {
                    setPaidManuallyEdited(true);
                    setAmountPaid(Math.max(0, Number(e.target.value || 0)));
                  }}
                  className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num text-right font-bold"
                />
              </div>
              {totals.grandTotal > 0 && (
                <div className="flex items-center justify-end gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setPaidManuallyEdited(true);
                      setAmountPaid(totals.grandTotal);
                    }}
                    className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer"
                  >
                    {tr(lang, 'Full Paid', 'పూర్తిగా చెల్లింపు')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaidManuallyEdited(true);
                      setAmountPaid(0);
                    }}
                    className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-semibold cursor-pointer"
                  >
                    {tr(lang, 'Full Due (₹0 Paid)', 'పూర్తి బాకీ (₹0)')}
                  </button>
                </div>
              )}
            </div>
          )}

          {(paymentMethod === 'Unpaid' || (totals.grandTotal > 0 && amountPaid < totals.grandTotal)) && (
            <div className="p-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-[11px] space-y-2">
              {upiSettings?.upiId?.trim() ? (
                <p className="text-amber-900 dark:text-amber-300 font-medium flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {tr(lang, 'Due UPI QR & Link active:', 'బాకీ UPI QR & లింక్ సిద్ధంగా ఉంది:')}{' '}
                    <strong className="font-mono">{upiSettings.upiId}</strong>
                  </span>
                </p>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {tr(
                      lang,
                      'Set Owner UPI ID so customer can pay due via PhonePe / UPI QR:',
                      'కస్టమర్ PhonePe / UPI ద్వారా చెల్లించడానికి యజమాని UPI ID నమోదు చేయండి:',
                    )}
                  </p>
                  {isAdmin && (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={quickUpiInput}
                        onChange={(e) => setQuickUpiInput(e.target.value)}
                        placeholder="9876543210@ybl / name@okicici"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                      />
                      <button
                        type="button"
                        disabled={savingQuickUpi || !quickUpiInput.includes('@')}
                        onClick={async () => {
                          setSavingQuickUpi(true);
                          try {
                            await updateUpiSettings({ upiId: quickUpiInput.trim() });
                            setQuickUpiInput('');
                          } finally {
                            setSavingQuickUpi(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#0A2240] text-white font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {tr(lang, 'Save', 'సేవ్')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {paymentMethod === 'UPI' && upiQrDataUrl && (
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <img src={upiQrDataUrl} alt="UPI QR" className="w-16 h-16 rounded-lg bg-white p-0.5" />
              <div className="text-xs">
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                  <QrCode className="w-3.5 h-3.5 text-cyan-500" />
                  {tr(lang, 'Dynamic UPI QR', 'డైనమిక్ యూపీఐ క్యూఆర్')}
                </p>
                <p className="text-slate-500 font-mono">{upiSettings?.upiId}</p>
              </div>
            </div>
          )}

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={tr(
              lang,
              'Delivery note / vehicle number (optional)',
              'డెలివరీ గమనిక / వాహనం నంబర్ (ఐచ్ఛికం)',
            )}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            disabled={submitting || cart.length === 0}
            onClick={() => void handleSubmitBill()}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#0A2240] to-[#1D4ED8] dark:from-cyan-500 dark:to-blue-500 text-white dark:text-slate-950 font-bold text-sm shadow-lg hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? (
              <span>{tr(lang, 'Processing Invoice...', 'ఇన్‌వాయిస్ తయారవుతోంది...')}</span>
            ) : (
              <>
                {editingBill ? <CheckCircle2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                <span>
                  {editingBill
                    ? `${tr(lang, 'Update Bill', 'బిల్ నవీకరించండి')} (${formatCurrency(totals.grandTotal)})`
                    : `${tr(lang, 'Generate Invoice', 'ఇన్‌వాయిస్ రూపొందించండి')} (${formatCurrency(totals.grandTotal)})`}
                </span>
              </>
            )}
          </motion.button>
        </div>
      </div>

      {/* Variant Picker Modal */}
      {variantModalProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900 dark:text-white font-display">
                {tr(lang, 'Select Size / Variant', 'సైజు / రకం ఎంచుకోండి')}
              </h4>
              <button
                type="button"
                onClick={() => setVariantModalProduct(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {resolveProductName(variantModalProduct, products, lang)}
            </p>
            <div className="space-y-2">
              {parseVariantsSummary(variantModalProduct.variantsSummary).map((v) => (
                <button
                  key={v.label}
                  type="button"
                  onClick={() => {
                    addProductToCart(variantModalProduct, v);
                    setVariantModalProduct(null);
                  }}
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-cyan-500 flex items-center justify-between text-sm font-semibold cursor-pointer"
                >
                  <span>{translateVariant(v.label, lang)}</span>
                  <span className="font-mono-num text-[#1D4ED8] dark:text-cyan-400">
                    {formatCurrency(v.price)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleBarcodeMatch}
      />

      {whatsAppPromptBill && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Auto-Send WhatsApp Thank You', 'వాట్సాప్ ధన్యవాద సందేశం పంపండి')} (
                {whatsAppPromptBill.bill.billNumber})
              </h4>
              <button
                type="button"
                onClick={() => setWhatsAppPromptBill(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {tr(lang, 'Recipient:', 'గ్రహీత:')}{' '}
              <span className="font-semibold">{whatsAppPromptBill.bill.customerMobile}</span>
            </p>
            <textarea
              rows={4}
              value={whatsAppPromptBill.message}
              onChange={(e) =>
                setWhatsAppPromptBill({ ...whatsAppPromptBill, message: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWhatsAppPromptBill(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Skip', 'దాటవేయి')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await sendBillMessage(
                      'whatsapp',
                      whatsAppPromptBill.bill.customerMobile || '',
                      whatsAppPromptBill.bill,
                      whatsAppPromptBill.message,
                    );
                    if (res.shareUrl) window.location.assign(res.shareUrl);
                    setWhatsAppPromptBill(null);
                  } catch (err) {
                    pushToast({
                      type: 'error',
                      title: tr(lang, 'WhatsApp Error', 'వాట్సాప్ లోపం'),
                      message: err instanceof Error ? err.message : String(err),
                    });
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
              >
                {tr(lang, 'Send via WhatsApp', 'వాట్సాప్‌లో పంపండి')}
              </button>
              </div>
            </div>
          </div>
        )}

      {/* Floating Bottom "View Bill" Notification Bar when items are in Cart */}
      <AnimatePresence>
        {cart.length > 0 && !whatsAppPromptBill && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="fixed bottom-[4.6rem] lg:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md no-print"
          >
            <div className="rounded-2xl bg-[#0A2240]/95 dark:bg-slate-800/95 backdrop-blur-md text-white border border-cyan-400/40 shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center relative shrink-0">
                  <ShoppingBag className="w-5 h-5 text-cyan-300" />
                  <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#D4AF37] text-slate-950 text-[10px] font-extrabold flex items-center justify-center">
                    {totalPieces}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-cyan-200 font-semibold truncate">
                    {cart.length} {tr(lang, 'items in bill', 'వస్తువులు కార్ట్‌లో')} · {totalPieces}{' '}
                    {tr(lang, 'pcs', 'పీసులు')}
                  </p>
                  <p className="text-base font-extrabold font-mono-num text-white">
                    {formatCurrency(totals.grandTotal)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  cartSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  setHighlightCart(true);
                  window.setTimeout(() => setHighlightCart(false), 1500);
                }}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-400 text-slate-950 text-xs font-extrabold shadow-md hover:opacity-95 flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <span>{tr(lang, 'View Bill', 'బిల్ చూడండి')}</span>
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
