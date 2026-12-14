import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Languages,
  Loader2,
  MessageCircle,
  Minus,
  PackagePlus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp, type CartLineInput } from '../context/AppContext';
import type {
  Bill,
  BillItem,
  PaymentMethod,
  Product,
  ProductVariant,
} from '../types';
import { formatCurrency, parseVariantsSummary } from '../utils/format';
import {
  resolveCompanyName,
  resolveOwnerName,
  resolveProductName,
  tr,
  translatePaymentMethod,
  translateUnit,
  translateVariant,
} from '../utils/i18n';
import { translateProductNameToTelugu } from '../utils/teluguTranslate';
import {
  SUPPORTED_UPI_APPS,
  buildScannableQrPng,
  buildUpiPaymentLinks,
  downloadQrPng,
  generateDynamicUpiQrDataUrl,
  normalizeUpiId,
  watchForNoUpiApp,
} from '../utils/upi';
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
    products,
    customers,
    upiSettings,
    isAdmin,
    catalogLanguage,
    createBill,
    editBill,
    upsertCustomer,
    upsertProduct,
    updateUpiSettings,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;
  const cartSectionRef = useRef<HTMLDivElement | null>(null);
  const addedBannerTimerRef = useRef<number | null>(null);
  const [mobileStep, setMobileStep] = useState<'catalog' | 'cart'>(editingBill ? 'cart' : 'catalog');
  const [highlightCart, setHighlightCart] = useState(false);
  const [addedBanner, setAddedBanner] = useState<{ label: string; qty: number } | null>(null);
  const [quickUpiInput, setQuickUpiInput] = useState('');
  const [savingQuickUpi, setSavingQuickUpi] = useState(false);
  const [savingNewCustomer, setSavingNewCustomer] = useState(false);

  const [search, setSearch] = useState('');
  const [variantModalProduct, setVariantModalProduct] = useState<Product | null>(null);

  // Custom Product modal state (adds to current bill and optionally directly to Products catalog)
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customNameTe, setCustomNameTe] = useState('');
  const [customVariant, setCustomVariant] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customUnit, setCustomUnit] = useState('Piece');
  const [customSaveToCatalog, setCustomSaveToCatalog] = useState(isAdmin);
  const [customSaving, setCustomSaving] = useState(false);

  const [cart, setCart] = useState<CartLineInput[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [extraDiscount, setExtraDiscount] = useState<number>(0);
  const [includeLabour, setIncludeLabour] = useState(false);
  const [labourCharge, setLabourCharge] = useState<number>(0);
  const [includeAuto, setIncludeAuto] = useState(false);
  const [autoCharge, setAutoCharge] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paymentMethodUserSet, setPaymentMethodUserSet] = useState(false);
  const [paymentReference, setPaymentReference] = useState('');
  const [ownerBankVerifiedUpi, setOwnerBankVerifiedUpi] = useState(false);
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const [upiQrError, setUpiQrError] = useState<string | null>(null);
  const [upiQrRetryNonce, setUpiQrRetryNonce] = useState(0);
  const [posUpiCopied, setPosUpiCopied] = useState<'upi' | 'amount' | null>(null);
  const [posNoUpiAppNotice, setPosNoUpiAppNotice] = useState(false);
  const [posUpiModalOpen, setPosUpiModalOpen] = useState(false);
  const [preparingPosQr, setPreparingPosQr] = useState(false);

  const upiEnabled = upiSettings?.upiEnabled !== false;

  useEffect(() => {
    if (editingBill || paymentMethodUserSet) return;
    const preferred = upiSettings?.defaultPaymentMethod;
    if (preferred) {
      if (preferred === 'UPI' && !upiEnabled) {
        setPaymentMethod('Cash');
      } else {
        setPaymentMethod(preferred);
      }
    }
  }, [editingBill, paymentMethodUserSet, upiEnabled, upiSettings?.defaultPaymentMethod]);

  useEffect(() => {
    if (!upiEnabled && paymentMethod === 'UPI') {
      setPaymentMethod('Cash');
    }
  }, [paymentMethod, upiEnabled]);

  useEffect(() => {
    if (!editingBill) return;
    setMobileStep('cart');
    setSelectedCustomerId(editingBill.customerId || '');
    setCustomerName(
      editingBill.customerName === 'Walk-in Customer' ? '' : editingBill.customerName || '',
    );
    setCustomerMobile(editingBill.customerMobile || '');
    setCustomerAddress(editingBill.customerAddress || '');
    setIncludeLabour(Number(editingBill.labourCharge || 0) > 0);
    setLabourCharge(Number(editingBill.labourCharge || 0));
    setIncludeAuto(Number(editingBill.autoCharge || 0) > 0);
    setAutoCharge(Number(editingBill.autoCharge || 0));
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
          fixedUnitPrice: it.unitPrice,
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
          if (!search.trim()) return true;
          const q = search.toLowerCase().trim();
          return (
            p.name.toLowerCase().includes(q) ||
            (p.nameTe || '').toLowerCase().includes(q) ||
            p.productCode.toLowerCase().includes(q) ||
            (p.barcode || '').toLowerCase().includes(q)
          );
        }),
    [products, search],
  );

  const productsById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cart) {
      map.set(c.productId, (map.get(c.productId) || 0) + Number(c.quantity || 0));
    }
    return map;
  }, [cart]);

  const totalPieces = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    [cart],
  );

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDisc = 0;
    cart.forEach((item) => {
      const gross = item.quantity * item.unitPrice;
      const d = Math.min(gross, Math.max(0, item.discount || 0));
      subtotal += gross;
      itemDisc += d;
    });

    const discountAmount = Math.min(subtotal, itemDisc + Math.max(0, extraDiscount));
    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const activeLabour = includeLabour ? Math.max(0, Number(labourCharge || 0)) : 0;
    const activeAuto = includeAuto ? Math.max(0, Number(autoCharge || 0)) : 0;
    const grandTotal = Number((taxableAmount + activeLabour + activeAuto).toFixed(2));
    return {
      subtotal: Number(subtotal.toFixed(2)),
      discountAmount: Number(discountAmount.toFixed(2)),
      taxableAmount: Number(taxableAmount.toFixed(2)),
      labourCharge: Number(activeLabour.toFixed(2)),
      autoCharge: Number(activeAuto.toFixed(2)),
      grandTotal,
    };
  }, [autoCharge, cart, extraDiscount, includeAuto, includeLabour, labourCharge]);

  useEffect(() => {
    if (!paidManuallyEdited) {
      setAmountPaid(paymentMethod === 'Unpaid' ? 0 : totals.grandTotal);
    }
  }, [paidManuallyEdited, paymentMethod, totals.grandTotal]);

  const posPayAmount = amountPaid > 0 ? amountPaid : totals.grandTotal;
  const posCleanUpiId = normalizeUpiId(upiSettings?.upiId);

  const posUpiLinks = useMemo(() => {
    if (!upiEnabled || paymentMethod !== 'UPI' || totals.grandTotal <= 0 || !posCleanUpiId) {
      return buildUpiPaymentLinks({ upiId: '' });
    }
    const nextInvoiceRef = `${business?.billPrefix || 'SLP'}-${business?.nextBillNumber || 'NEW'}`;
    return buildUpiPaymentLinks({
      upiId: posCleanUpiId,
      businessName: upiSettings?.businessName || resolveCompanyName(business?.name, 'en'),
      payeeName: upiSettings?.accountHolderName || resolveOwnerName(business?.proprietor, 'en'),
      amount: posPayAmount,
      invoiceNumber: nextInvoiceRef,
      note: `Bill ${nextInvoiceRef}`,
      transactionRef: nextInvoiceRef,
    });
  }, [
    business?.billPrefix,
    business?.name,
    business?.nextBillNumber,
    business?.proprietor,
    paymentMethod,
    posCleanUpiId,
    posPayAmount,
    totals.grandTotal,
    upiEnabled,
    upiSettings?.accountHolderName,
    upiSettings?.businessName,
  ]);

  const activePosQrUri = posUpiLinks.qrUri;
  const activePosPhonePeUrl = posUpiLinks.phonePeUrl;
  const activePosLaunchUrl = posUpiLinks.androidIntentUrl || posUpiLinks.genericUpiUrl;

  useEffect(() => {
    if (!upiEnabled || paymentMethod !== 'UPI' || totals.grandTotal <= 0) {
      setUpiQrDataUrl('');
      setUpiQrError(null);
      setPosUpiModalOpen(false);
      return;
    }
    if (upiSettings?.activeMode === 'uploaded' && upiSettings?.uploadedQrDataUrl) {
      setUpiQrDataUrl(upiSettings.uploadedQrDataUrl);
      setUpiQrError(null);
      return;
    }
    if (!activePosQrUri) {
      setUpiQrDataUrl('');
      setUpiQrError(null);
      return;
    }
    let active = true;
    setUpiQrError(null);
    generateDynamicUpiQrDataUrl(activePosQrUri, 300)
      .then((u) => {
        if (active) setUpiQrDataUrl(u);
      })
      .catch(() => {
        if (active) {
          setUpiQrDataUrl('');
          setUpiQrError(tr(lang, 'QR generation failed. Tap Retry.', 'QR రూపొందించడం విఫలమైంది.'));
        }
      });
    return () => {
      active = false;
    };
  }, [
    activePosQrUri,
    lang,
    paymentMethod,
    totals.grandTotal,
    upiEnabled,
    upiQrRetryNonce,
    upiSettings?.activeMode,
    upiSettings?.uploadedQrDataUrl,
  ]);

  const handlePosUpiAnchorClick = () => {
    setPosNoUpiAppNotice(false);
    watchForNoUpiApp(() => {
      setPosNoUpiAppNotice(true);
    }, 2200);
  };

  const handlePosCopyField = async (val: string, field: 'upi' | 'amount') => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setPosUpiCopied(field);
      window.setTimeout(() => setPosUpiCopied(null), 2000);
    } catch {
      pushToast({ type: 'info', title: val });
    }
  };

  const handlePosDownloadQr = async () => {
    if (preparingPosQr) return;
    setPreparingPosQr(true);
    try {
      const fileName = `POS-UPI-Rs${Math.round(posPayAmount)}-QR.png`;
      const qrFile = await buildScannableQrPng(posUpiLinks.qrUri, upiQrDataUrl, fileName);
      if (qrFile) {
        downloadQrPng(qrFile.dataUrl, fileName);
      }
    } finally {
      setPreparingPosQr(false);
    }
  };

  const addProductToCart = (prod: Product, variant?: ProductVariant) => {
    const label = variant?.label || '';
    const price = variant ? variant.price : prod.sellingPrice;
    let nextQty = 1;
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.productId === prod.id && (c.variantLabel || '') === label,
      );
      if (idx >= 0) {
        const copy = [...prev];
        nextQty = copy[idx].quantity + 1;
        copy[idx] = { ...copy[idx], quantity: nextQty };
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
          fixedUnitPrice: price,
          unitPrice: price,
          discount: 0,
          taxRate: 0,
        },
      ];
    });

    const displayName = `${resolveProductName(prod, products, lang)}${
      variant ? ` (${translateVariant(variant.label, lang)})` : ''
    }`;
    setAddedBanner({ label: displayName, qty: nextQty });
    if (addedBannerTimerRef.current) {
      window.clearTimeout(addedBannerTimerRef.current);
    }
    addedBannerTimerRef.current = window.setTimeout(() => {
      setAddedBanner(null);
    }, 3200);
  };

  const handleProductTileClick = (prod: Product) => {
    const variants = parseVariantsSummary(prod.variantsSummary);
    if (variants.length > 0) {
      setVariantModalProduct(prod);
    } else {
      addProductToCart(prod);
    }
  };

  const openCustomProductModal = () => {
    setCustomName('');
    setCustomNameTe('');
    setCustomVariant('');
    setCustomPrice('');
    setCustomQty('1');
    setCustomUnit('Piece');
    setCustomSaveToCatalog(isAdmin);
    setCustomModalOpen(true);
  };

  const handleAddCustomProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customName.trim();
    const unitPrice = Number(customPrice);
    const qty = Math.max(1, Number(customQty || 1));
    const cleanVariant = customVariant.trim();
    const cleanUnit = customUnit.trim() || 'Piece';
    const cleanNameTe = customNameTe.trim() || translateProductNameToTelugu(cleanName);

    if (!cleanName) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Enter product name', 'వస్తువు పేరు నమోదు చేయండి'),
      });
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Enter a valid price', 'సరైన ధర నమోదు చేయండి'),
      });
      return;
    }

    setCustomSaving(true);
    try {
      let productId = `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      let productCode = 'CUSTOM';

      if (isAdmin && customSaveToCatalog) {
        let maxNum = 0;
        for (const p of products) {
          const m = (p.productCode || '').match(/(\d+)$/);
          if (m) {
            const n = Number(m[1]);
            if (Number.isFinite(n) && n > maxNum) maxNum = n;
          }
        }
        productCode = `UCW-${String(maxNum + 1).padStart(3, '0')}`;
        productId = `prod_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

        await upsertProduct({
          id: productId,
          productCode,
          name: cleanName,
          nameTe: cleanNameTe,
          category: 'Cement',
          barcode: '',
          purchasePrice: 0,
          sellingPrice: unitPrice,
          stock: Math.max(qty, 20),
          lowStockThreshold: 0,
          taxRate: 0,
          unit: cleanUnit,
          variantsSummary: cleanVariant ? `${cleanVariant}|${unitPrice}` : '',
          imageUrl: '',
          description: '',
        });
      }

      setCart((prev) => [
        ...prev,
        {
          productId,
          productCode,
          productName: cleanName,
          variantLabel: cleanVariant,
          quantity: qty,
          fixedUnitPrice: unitPrice,
          unitPrice,
          discount: 0,
          taxRate: 0,
        },
      ]);

      const displayLabel = `${lang === 'te' && cleanNameTe ? cleanNameTe : cleanName}${
        cleanVariant ? ` (${cleanVariant})` : ''
      }`;
      setAddedBanner({ label: displayLabel, qty });
      if (addedBannerTimerRef.current) {
        window.clearTimeout(addedBannerTimerRef.current);
      }
      addedBannerTimerRef.current = window.setTimeout(() => {
        setAddedBanner(null);
      }, 3200);

      setCustomModalOpen(false);
    } finally {
      setCustomSaving(false);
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

  const handleQuickSaveCustomer = async () => {
    if (!customerName.trim()) {
      pushToast({
        type: 'info',
        title: tr(lang, 'Enter customer name first', 'ముందుగా కస్టమర్ పేరు నమోదు చేయండి'),
      });
      return;
    }
    setSavingNewCustomer(true);
    try {
      const saved = await upsertCustomer({
        name: customerName.trim(),
        mobile: customerMobile.trim(),
        address: customerAddress.trim(),
      });
      setSelectedCustomerId(saved.id);
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Could not save customer', 'కస్టమర్ సేవ్ కాలేదు'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSavingNewCustomer(false);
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
      const effectivePaid =
        paymentMethod === 'Unpaid'
          ? 0
          : Math.min(totals.grandTotal, Math.max(0, Number(amountPaid || 0)));
      // Anti-fraud rule: UPI payments remain PENDING VERIFICATION unless an authorized Owner
      // explicitly confirms actual bank credit at the counter.
      const keepUpiPending =
        paymentMethod === 'UPI' && effectivePaid > 0 && (!isAdmin || !ownerBankVerifiedUpi);
      const payload = {
        customerId: selectedCustomerId || undefined,
        customerName: customerName.trim() || tr(lang, 'Walk-in Customer', 'వాక్-ఇన్ కస్టమర్'),
        customerMobile: customerMobile.trim(),
        customerAddress: customerAddress.trim(),
        items: cart,
        gstType: 'NONE' as const,
        extraDiscount,
        labourCharge: totals.labourCharge,
        labourRatePerPiece: 0,
        autoCharge: totals.autoCharge,
        amountPaid: effectivePaid,
        paymentMethod,
        paymentReference: paymentReference.trim() || undefined,
        pendingUpiVerification: keepUpiPending,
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
        setIncludeLabour(false);
        setLabourCharge(0);
        setIncludeAuto(false);
        setAutoCharge(0);
        setPaymentReference('');
        setOwnerBankVerifiedUpi(false);
        setPaidManuallyEdited(false);
        setNotes('');
        setMobileStep('catalog');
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

  const effectivePayingNow =
    paymentMethod === 'Unpaid'
      ? 0
      : Math.min(totals.grandTotal, Math.max(0, Number(amountPaid || 0)));
  const liveDueBalance = Math.max(0, Number((totals.grandTotal - effectivePayingNow).toFixed(2)));
  const isLivePaidFull = totals.grandTotal > 0 && liveDueBalance <= 0.01;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Catalog Column */}
      <div
        className={`lg:col-span-7 space-y-4 ${
          mobileStep === 'cart' ? 'hidden lg:block' : 'block'
        }`}
      >
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(
                  lang,
                  'Search product by name, Telugu name, or code...',
                  'వస్తువు పేరు లేదా కోడ్ ద్వారా వెతకండి...',
                )}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
            <button
              type="button"
              onClick={openCustomProductModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <PackagePlus className="w-4 h-4" />
              {tr(lang, 'Custom Product', 'కస్టమ్ వస్తువు')}
            </button>
          </div>
        </div>

        {/* Product Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {activeProducts.map((prod, idx) => {
            const lowStock = prod.stock <= (prod.lowStockThreshold ?? 10);
            const displayName = resolveProductName(prod, products, lang);
            const qtyInCart = cartQtyByProductId.get(prod.id) || 0;
            return (
              <motion.button
                key={prod.id}
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => handleProductTileClick(prod)}
                className={`text-left rounded-2xl border bg-white dark:bg-slate-900 overflow-hidden shadow-xs hover:border-cyan-500/60 hover:shadow-md transition-all flex flex-col cursor-pointer ${
                  qtyInCart > 0
                    ? 'border-cyan-500 ring-1 ring-cyan-500/40'
                    : 'border-[#EAE2D7] dark:border-slate-800'
                }`}
              >
                <div className="relative h-28 w-full bg-slate-100 dark:bg-slate-800">
                  <SafeImage
                    src={prod.imageUrl}
                    alt={displayName}
                    loading={idx < 4 ? 'eager' : 'lazy'}
                    className="w-full h-full object-cover"
                  />
                  {qtyInCart > 0 && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold shadow-sm">
                      +{qtyInCart} {tr(lang, 'in cart', 'కార్ట్‌లో')}
                    </span>
                  )}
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
        className={`lg:col-span-5 rounded-2xl border bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4 lg:sticky lg:top-20 transition-all duration-300 ${
          mobileStep === 'catalog' ? 'hidden lg:block' : 'block'
        } ${
          highlightCart
            ? 'border-cyan-500 ring-2 ring-cyan-500/50 shadow-cyan-500/20'
            : 'border-[#EAE2D7] dark:border-slate-800'
        }`}
      >
        {/* Mobile Back to Products Header */}
        <div className="flex lg:hidden items-center justify-between gap-2 pb-3 border-b border-[#EAE2D7] dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMobileStep('catalog');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4EFE8] dark:bg-slate-800 text-[#0A2240] dark:text-white text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {tr(lang, 'Select Products', 'వస్తువులు ఎంచుకోండి')}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCustomProductModal}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-[11px] font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {tr(lang, 'Custom', 'కస్టమ్')}
            </button>
            <span className="text-xs font-extrabold font-mono-num text-amber-800 dark:text-amber-300">
              {totalPieces} · {formatCurrency(totals.grandTotal)}
            </span>
          </div>
        </div>

        {/* Desktop Cart Header */}
        <div className="hidden lg:flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
            <h3 className="font-bold text-sm text-[#0A2240] dark:text-white font-display">
              {editingBill
                ? `${tr(lang, 'Editing Bill', 'బిల్ సవరణ')} ${editingBill.billNumber}`
                : tr(lang, 'Current Bill Cart', 'ప్రస్తుత బిల్ కార్ట్')}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCustomProductModal}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A2240]/10 dark:bg-cyan-500/15 text-[#0A2240] dark:text-cyan-300 text-[11px] font-bold hover:bg-[#0A2240]/20 cursor-pointer"
              title={tr(lang, 'Add Custom Product', 'కస్టమ్ వస్తువు జోడించు')}
            >
              <PackagePlus className="w-3.5 h-3.5" />
              {tr(lang, 'Custom', 'కస్టమ్')}
            </button>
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
        </div>

        {editingBill && (
          <div className="flex lg:hidden items-center justify-between px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs">
            <span className="font-bold text-[#0A2240] dark:text-blue-200">
              {tr(lang, 'Editing Bill', 'బిల్ సవరణ')} {editingBill.billNumber}
            </span>
            <button
              type="button"
              onClick={onCancelEdit}
              className="font-bold text-rose-600 cursor-pointer"
            >
              {tr(lang, 'Cancel Edit', 'సవరణ రద్దు')}
            </button>
          </div>
        )}

        {/* Customer Box */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-[#0A2240] dark:text-slate-200">
              {tr(lang, 'Customer', 'కస్టమర్')}
            </label>
            <button
              type="button"
              disabled={savingNewCustomer}
              onClick={() => void handleQuickSaveCustomer()}
              className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 dark:text-amber-400 hover:underline cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {savingNewCustomer
                ? tr(lang, 'Saving...', 'సేవ్ అవుతోంది...')
                : tr(lang, 'Save New Customer', 'కొత్త కస్టమర్ సేవ్')}
            </button>
          </div>

          <select
            value={selectedCustomerId}
            onChange={(e) => handleSelectCustomer(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-medium"
          >
            <option value="">{tr(lang, 'Walk-in / Custom Customer', 'కొత్త / వాక్-ఇన్ కస్టమర్')}</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.mobile ? `(${c.mobile})` : ''}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder={tr(lang, 'Walk-in Customer', 'వాక్-ఇన్ కస్టమర్')}
            className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
          />

          <input
            type="tel"
            inputMode="tel"
            value={customerMobile}
            onChange={(e) => setCustomerMobile(e.target.value)}
            placeholder={tr(lang, 'WhatsApp / Mobile', 'వాట్సాప్ / మొబైల్')}
            className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-mono-num"
          />

          {(() => {
            const digits = customerMobile.replace(/[^\d]/g, '');
            const last10 = digits.length >= 10 ? digits.slice(-10) : '';
            if (!last10) return null;
            const formatted = `+91 ${last10.slice(0, 5)} ${last10.slice(5)}`;
            return (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {tr(lang, `1-click WhatsApp ready for ${formatted}`, `${formatted} వాట్సాప్ సిద్ధం`)}
              </p>
            );
          })()}

          <input
            type="text"
            value={customerAddress}
            onChange={(e) => setCustomerAddress(e.target.value)}
            placeholder={tr(lang, 'Delivery Address / Site (Optional)', 'డెలివరీ చిరునామా / స్థలం (ఐచ్ఛికం)')}
            className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
          />
        </div>

        {/* Cart Lines with Fixed Price / Reduce / Bill Rate */}
        <div className="space-y-2.5 pt-2 border-t border-[#EAE2D7] dark:border-slate-800">
          {cart.length === 0 ? (
            <div className="text-center py-6 space-y-2">
              <p className="text-xs text-slate-500">
                {tr(
                  lang,
                  'No items selected yet. Choose products to start billing.',
                  'ఇంకా వస్తువులు ఎంచుకోలేదు. బిల్లింగ్ ప్రారంభించడానికి వస్తువులను ఎంచుకోండి.',
                )}
              </p>
              <button
                type="button"
                onClick={() => setMobileStep('catalog')}
                className="lg:hidden px-4 py-2 rounded-xl bg-[#0A2240] text-white text-xs font-bold cursor-pointer"
              >
                {tr(lang, 'Browse Products', 'వస్తువులు చూడండి')}
              </button>
            </div>
          ) : (
            cart.map((item, idx) => {
              const matchedProd = productsById.get(item.productId);
              const thumbUrl = item.imageUrl || matchedProd?.imageUrl || '';
              const fixedPrice = Number(
                item.fixedUnitPrice ?? matchedProd?.sellingPrice ?? item.unitPrice,
              );
              const reducePerPc = Math.max(0, Number((fixedPrice - item.unitPrice).toFixed(2)));
              const itemTitle = resolveProductName(
                {
                  productId: item.productId,
                  productCode: item.productCode,
                  productName: item.productName,
                },
                products,
                lang,
              );

              return (
                <div
                  key={`${item.productId}-${item.variantLabel || idx}`}
                  className="p-3 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SafeImage
                        src={thumbUrl}
                        alt={itemTitle}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                      />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-[#0A2240] dark:text-white truncate">
                          {itemTitle}
                          {item.variantLabel
                            ? ` (${translateVariant(item.variantLabel, lang)})`
                            : ''}
                        </p>
                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md bg-[#F4EFE8] dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 font-mono-num">
                          {tr(lang, 'Fixed:', 'స్థిర ధర:')} {formatCurrency(fixedPrice)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Fixed Price / Reduce / Bill Rate Grid */}
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">
                        {tr(lang, 'Fixed Price (₹)', 'స్థిర ధర (₹)')}
                      </label>
                      <div className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 font-mono-num font-bold text-slate-600 dark:text-slate-300">
                        {formatCurrency(fixedPrice)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">
                        {tr(lang, 'Reduce (₹/pc)', 'తగ్గింపు (₹/పీస్)')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={reducePerPc || ''}
                        placeholder="0"
                        onChange={(e) => {
                          const red = Math.max(0, Number(e.target.value || 0));
                          const nextRate = Math.max(0, Number((fixedPrice - red).toFixed(2)));
                          setCart((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, unitPrice: nextRate } : c)),
                          );
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">
                        {tr(lang, 'Bill Rate (₹)', 'బిల్ ధర (₹)')}
                      </label>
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
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num font-bold text-[#0A2240] dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Stepper & Line Total */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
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
                        className="px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer rounded-l-xl"
                      >
                        <Minus className="w-3.5 h-3.5" />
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
                        className="w-14 text-center text-xs sm:text-sm font-mono-num font-bold bg-transparent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c)),
                          )
                        }
                        className="px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer rounded-r-xl"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="font-mono-num text-sm sm:text-base font-extrabold text-[#0A2240] dark:text-white">
                      {formatCurrency(item.quantity * item.unitPrice - item.discount)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Additional Charges (If Applicable) */}
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-[#FAF7F2] dark:bg-slate-800/40 p-3.5 space-y-2.5 text-xs">
          <p className="font-bold text-[#0A2240] dark:text-slate-200">
            {tr(lang, 'Additional Charges (If Applicable)', 'అదనపు ఛార్జీలు (అవసరమైతే)')}
          </p>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLabour}
                  onChange={(e) => {
                    setIncludeLabour(e.target.checked);
                    if (!e.target.checked) setLabourCharge(0);
                  }}
                  className="w-4 h-4 rounded accent-[#0A2240]"
                />
                {tr(lang, 'Labour Charges', 'లేబర్ ఛార్జీలు')}
              </label>
              {includeLabour && (
                <input
                  type="number"
                  min={0}
                  value={labourCharge || ''}
                  placeholder="₹ 0"
                  onChange={(e) => setLabourCharge(Math.max(0, Number(e.target.value || 0)))}
                  className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num text-right font-bold"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAuto}
                  onChange={(e) => {
                    setIncludeAuto(e.target.checked);
                    if (!e.target.checked) setAutoCharge(0);
                  }}
                  className="w-4 h-4 rounded accent-[#0A2240]"
                />
                {tr(lang, 'Auto Charges', 'ఆటో / రవాణా ఛార్జీలు')}
              </label>
              {includeAuto && (
                <input
                  type="number"
                  min={0}
                  value={autoCharge || ''}
                  placeholder="₹ 0"
                  onChange={(e) => setAutoCharge(Math.max(0, Number(e.target.value || 0)))}
                  className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num text-right font-bold"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#EAE2D7]/70 dark:border-slate-700/60">
              <label className="font-semibold text-slate-600 dark:text-slate-400">
                {tr(lang, 'Extra Discount (₹)', 'అదనపు డిస్కౌంట్ (₹)')}
              </label>
              <input
                type="number"
                min={0}
                value={extraDiscount || ''}
                placeholder="0"
                onChange={(e) => setExtraDiscount(Math.max(0, Number(e.target.value || 0)))}
                className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num text-right"
              />
            </div>
          </div>
        </div>

        {/* Payment Method & Amount Paid */}
        <div className="space-y-2.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1.5">
              {tr(lang, 'Payment Method', 'చెల్లింపు విధానం')}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'Cash' as PaymentMethod, label: translatePaymentMethod('Cash', lang), disabled: false },
                  {
                    id: 'UPI' as PaymentMethod,
                    label: upiEnabled ? tr(lang, 'UPI (All Apps)', 'UPI (అన్ని యాప్స్)') : tr(lang, 'UPI (Off)', 'UPI (ఆఫ్)'),
                    disabled: !upiEnabled,
                  },
                  { id: 'Bank Transfer' as PaymentMethod, label: translatePaymentMethod('Bank Transfer', lang), disabled: false },
                  { id: 'Unpaid' as PaymentMethod, label: tr(lang, 'Due / Credit', 'బాకీ'), disabled: false },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={m.disabled}
                  onClick={() => {
                    setPaymentMethodUserSet(true);
                    setPaymentMethod(m.id);
                    setOwnerBankVerifiedUpi(false);
                    setPaidManuallyEdited(false);
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                    paymentMethod === m.id
                      ? 'bg-[#0A2240] text-white border-[#0A2240] dark:bg-cyan-500 dark:text-slate-950 dark:border-cyan-500 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-[#EAE2D7] dark:border-slate-700 hover:bg-[#FAF8F5]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                {tr(lang, 'Amount Paid Now (₹)', 'ఇప్పుడు చెల్లించిన మొత్తం (₹)')}
              </label>
              <input
                type="number"
                min={0}
                max={totals.grandTotal}
                disabled={paymentMethod === 'Unpaid'}
                value={paymentMethod === 'Unpaid' ? 0 : amountPaid}
                onChange={(e) => {
                  setPaidManuallyEdited(true);
                  setAmountPaid(Math.max(0, Number(e.target.value || 0)));
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-mono-num font-bold disabled:opacity-50"
              />
            </div>

            {totals.grandTotal > 0 && paymentMethod !== 'Unpaid' && (
              <div className="flex flex-wrap items-center justify-end gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setPaidManuallyEdited(true);
                    setAmountPaid(totals.grandTotal);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer"
                >
                  {tr(lang, 'Full Paid', 'పూర్తి')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaidManuallyEdited(true);
                    setAmountPaid(Math.round(totals.grandTotal / 2));
                  }}
                  className="px-2.5 py-2 rounded-xl bg-blue-100 dark:bg-cyan-950/50 text-[#0A2240] dark:text-cyan-300 font-bold cursor-pointer"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaidManuallyEdited(true);
                    setAmountPaid(0);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold cursor-pointer"
                >
                  {tr(lang, '₹0 Due', '₹0 బాకీ')}
                </button>
              </div>
            )}
          </div>

          {(paymentMethod === 'UPI' || paymentMethod === 'Bank Transfer') && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                {tr(
                  lang,
                  'UPI / PhonePe / Bank Transaction Reference',
                  'UPI / PhonePe / బ్యాంక్ రిఫరెన్స్ నంబర్',
                )}
              </label>
              <input
                type="text"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder={tr(lang, 'UTR / PhonePe Ref (Optional)', 'UTR / PhonePe రిఫరెన్స్ (ఐచ్ఛికం)')}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
            </div>
          )}

          {liveDueBalance > 0.01 && (
            <div className="p-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-[11px] space-y-2">
              {upiSettings?.upiId?.trim() || upiSettings?.uploadedQrDataUrl ? (
                <p className="text-amber-900 dark:text-amber-300 font-medium flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {tr(
                      lang,
                      'Protected UPI Payment QR Ready (ID Hidden)',
                      'సురక్షిత UPI చెల్లింపు QR సిద్ధంగా ఉంది (ID దాచబడింది)',
                    )}
                  </span>
                </p>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {tr(
                      lang,
                      'Configure Owner Payment QR in Settings so customers can scan and pay:',
                      'కస్టమర్లు స్కాన్ చేసి చెల్లించడానికి సెట్టింగ్స్‌లో యజమాని పేమెంట్ QR సెట్ చేయండి:',
                    )}
                  </p>
                  {isAdmin && (
                    <div className="flex gap-1.5">
                      <input
                        type="password"
                        autoComplete="off"
                        value={quickUpiInput}
                        onChange={(e) => setQuickUpiInput(e.target.value)}
                        placeholder={tr(lang, 'Enter hidden UPI handle', 'రహస్య UPI హ్యాండిల్ నమోదు చేయండి')}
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

          {paymentMethod === 'UPI' && upiEnabled && (upiQrDataUrl || posUpiLinks.genericUpiUrl || upiQrError) && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center gap-3">
                {upiQrDataUrl ? (
                  <button
                    type="button"
                    onClick={() => setPosUpiModalOpen(true)}
                    className="shrink-0 rounded-lg bg-white p-1 border border-slate-200 hover:ring-2 hover:ring-[#0A2240]/40 transition cursor-pointer"
                    title={tr(lang, 'Tap to enlarge QR', 'QR పెద్దదిగా చూడటానికి నొక్కండి')}
                  >
                    <img
                      src={upiQrDataUrl}
                      alt="UPI QR"
                      loading="lazy"
                      decoding="async"
                      className="w-16 h-16 rounded object-contain"
                    />
                  </button>
                ) : upiQrError ? (
                  <button
                    type="button"
                    onClick={() => setUpiQrRetryNonce((n) => n + 1)}
                    className="w-16 h-16 shrink-0 rounded-lg bg-rose-50 border border-rose-200 flex flex-col items-center justify-center text-[10px] font-bold text-rose-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 mb-0.5" />
                    {tr(lang, 'Retry', 'మళ్ళీ')}
                  </button>
                ) : null}
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                    <QrCode className="w-3.5 h-3.5 text-[#0A2240] dark:text-cyan-400 shrink-0" />
                    <span className="truncate">
                      {tr(lang, 'Universal UPI Payment', 'యూనివర్సల్ UPI చెల్లింపు')} ·{' '}
                      <span className="font-mono-num">{formatCurrency(posPayAmount)}</span>
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {tr(
                      lang,
                      'Works with GPay, PhonePe, Paytm, BHIM, Amazon Pay & WhatsApp Pay',
                      'GPay, PhonePe, Paytm, BHIM, Amazon Pay & WhatsApp Pay అన్నీ పనిచేస్తాయి',
                    )}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {activePosLaunchUrl ? (
                  <a
                    href={activePosLaunchUrl}
                    onClick={handlePosUpiAnchorClick}
                    className="sm:col-span-3 py-2 px-3 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-[11px] font-extrabold flex items-center justify-center gap-1.5 hover:opacity-95 shadow-xs"
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    {tr(lang, 'Open Any UPI App', 'UPI యాప్ తెరువు (అన్ని యాప్స్)')}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPosUpiModalOpen(true)}
                    className="sm:col-span-3 py-2 px-3 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-[11px] font-extrabold flex items-center justify-center gap-1.5 hover:opacity-95 shadow-xs cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    {tr(lang, 'Open UPI QR', 'UPI QR తెరువు')}
                  </button>
                )}
                {activePosLaunchUrl && (
                  <div className="sm:col-span-3 grid grid-cols-3 gap-1">
                    {SUPPORTED_UPI_APPS.map((app) => (
                      <a
                        key={app.id}
                        href={posUpiLinks.appLinks[app.id] || activePosLaunchUrl}
                        onClick={handlePosUpiAnchorClick}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:border-slate-400"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: app.accent }}
                        />
                        <span className="truncate">{app.short}</span>
                      </a>
                    ))}
                  </div>
                )}
                {posCleanUpiId && (
                  <button
                    type="button"
                    onClick={() => void handlePosCopyField(posCleanUpiId, 'upi')}
                    className="py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {posUpiCopied === 'upi' ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3 text-slate-500" />
                    )}
                    {posUpiCopied === 'upi' ? tr(lang, 'Copied', 'కాపీ') : tr(lang, 'Copy UPI ID', 'UPI కాపీ')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handlePosCopyField(posPayAmount.toFixed(2), 'amount')}
                  className="py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  {posUpiCopied === 'amount' ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3 text-slate-500" />
                  )}
                  {posUpiCopied === 'amount' ? tr(lang, 'Copied', 'కాపీ') : tr(lang, 'Copy Amt', 'మొత్తం కాపీ')}
                </button>
                <button
                  type="button"
                  onClick={() => setPosUpiModalOpen(true)}
                  className="py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <QrCode className="w-3 h-3 text-slate-500" />
                  {tr(lang, 'Full QR', 'పెద్ద QR')}
                </button>
              </div>

              {posNoUpiAppNotice && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-2.5 py-1.5">
                  {tr(
                    lang,
                    'No UPI app detected on this device. Scan the QR code from a phone or copy the UPI ID.',
                    'ఈ పరికరంలో UPI యాప్ కనుగొనబడలేదు. ఫోన్‌తో QR స్కాన్ చేయండి లేదా UPI ID కాపీ చేయండి.',
                  )}
                </p>
              )}

              {/* Anti-Fraud Verification Control */}
              {effectivePayingNow > 0 && (
                isAdmin ? (
                  <label className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={ownerBankVerifiedUpi}
                      onChange={(e) => setOwnerBankVerifiedUpi(e.target.checked)}
                      className="mt-0.5 w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                    />
                    <span className="text-amber-950 dark:text-amber-200 leading-snug">
                      <strong>
                        {tr(
                          lang,
                          'Owner Bank Verification Confirmed:',
                          'యజమాని బ్యాంక్ క్రెడిట్ ధృవీకరణ:',
                        )}
                      </strong>{' '}
                      {tr(
                        lang,
                        'Check only after verifying actual bank/UPI credit. Leaving unchecked keeps this UPI payment PENDING VERIFICATION.',
                        'నిజమైన బ్యాంక్ క్రెడిట్ చూసిన తర్వాతే టిక్ చేయండి. టిక్ చేయకపోతే PENDING VERIFICATION గా సేవ్ అవుతుంది.',
                      )}
                    </span>
                  </label>
                ) : (
                  <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
                    <ShieldCheck className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                    <span>
                      {tr(
                        lang,
                        'Security safeguard: UPI payments stay PENDING OWNER VERIFICATION until the owner confirms bank credit in Payments.',
                        'భద్రతా నియమం: యజమాని బ్యాంక్ క్రెడిట్ ధృవీకరించే వరకు UPI చెల్లింపు PENDING VERIFICATION లో ఉంటుంది.',
                      )}
                    </span>
                  </div>
                )
              )}
            </div>
          )}

          {/* Live Summary Card */}
          <div className="rounded-2xl bg-[#FAF7F2] dark:bg-slate-800/70 border border-[#EAE2D7] dark:border-slate-700 p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>
                {tr(lang, 'Subtotal', 'సబ్‌టోటల్')} ({totalPieces} {tr(lang, 'pcs', 'పీసులు')})
              </span>
              <span className="font-mono-num font-semibold">{formatCurrency(totals.subtotal)}</span>
            </div>
            {totals.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>{tr(lang, 'Discount', 'డిస్కౌంట్')}</span>
                <span className="font-mono-num">-{formatCurrency(totals.discountAmount)}</span>
              </div>
            )}
            {totals.labourCharge > 0 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>{tr(lang, 'Labour Charges', 'లేబర్ ఛార్జీలు')}</span>
                <span className="font-mono-num">{formatCurrency(totals.labourCharge)}</span>
              </div>
            )}
            {totals.autoCharge > 0 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>{tr(lang, 'Auto Charges', 'ఆటో ఛార్జీలు')}</span>
                <span className="font-mono-num">{formatCurrency(totals.autoCharge)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-extrabold text-[#0A2240] dark:text-white pt-1.5 border-t border-[#EAE2D7] dark:border-slate-700">
              <span>{tr(lang, 'Grand Total', 'మొత్తం బిల్')}</span>
              <span className="font-mono-num">{formatCurrency(totals.grandTotal)}</span>
            </div>
            {totals.grandTotal > 0 && (
              <>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-semibold">
                  <span>{tr(lang, 'Paying Now', 'ఇప్పుడు చెల్లించేది')}</span>
                  <span className="font-mono-num">{formatCurrency(effectivePayingNow)}</span>
                </div>
                {isLivePaidFull ? (
                  <div className="flex justify-between items-center text-emerald-700 dark:text-emerald-400 font-extrabold pt-0.5">
                    <span>{tr(lang, 'Status:', 'స్థితి:')}</span>
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {tr(lang, 'AMOUNT PAID', 'పూర్తిగా చెల్లించబడింది')}
                    </span>
                  </div>
                ) : (
                  <div className="flex justify-between items-center text-amber-800 dark:text-amber-300 font-extrabold pt-0.5">
                    <span>{tr(lang, 'Due Balance (Shows QR):', 'బాకీ (QR చూపిస్తుంది):')}</span>
                    <span className="font-mono-num">{formatCurrency(liveDueBalance)}</span>
                  </div>
                )}
              </>
            )}
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={tr(
              lang,
              'Delivery note / vehicle number (optional)',
              'డెలివరీ గమనిక / వాహనం నంబర్ (ఐచ్ఛికం)',
            )}
            className="w-full px-3 py-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            disabled={submitting || cart.length === 0}
            onClick={() => void handleSubmitBill()}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#0A2240] to-[#1D4ED8] dark:from-cyan-500 dark:to-blue-500 text-white dark:text-slate-950 font-bold text-sm shadow-lg hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {tr(lang, 'Confirming with Cloud Server...', 'క్లౌడ్ సర్వర్‌లో సేవ్ అవుతోంది...')}
                </span>
              </>
            ) : (
              <>
                {editingBill ? <CheckCircle2 className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                <span>
                  {editingBill
                    ? `${tr(lang, 'Update Bill', 'బిల్ నవీకరించండి')} (${formatCurrency(totals.grandTotal)})`
                    : `${tr(lang, 'Save & Generate Bill', 'బిల్ సేవ్ & రూపొందించండి')} (${formatCurrency(totals.grandTotal)})`}
                </span>
              </>
            )}
          </motion.button>

          {!editingBill && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              disabled={submitting || cart.length === 0}
              onClick={() => void handleSubmitBill()}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{tr(lang, 'Share via WhatsApp', 'వాట్సాప్ ద్వారా పంపండి')}</span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Variant Picker Modal */}
      {variantModalProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4">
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

      {/* Add Custom Product Modal (adds to bill and optionally directly to Products catalog) */}
      {customModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAddCustomProduct}
            className="max-w-md w-full max-h-[92vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 shadow-2xl"
          >
            <div className="bg-[#0A2240] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PackagePlus className="w-4 h-4 text-amber-300" />
                <h4 className="font-bold text-sm sm:text-base font-display">
                  {tr(lang, 'Add Custom Product', 'కస్టమ్ వస్తువు జోడించండి')}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs sm:text-sm">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Product Name (English) *', 'వస్తువు పేరు (ఇంగ్లీష్) *')}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={tr(lang, 'e.g., Cement Pillar, Goalm, Custom Slab', 'ఉదా: సిమెంట్ పిల్లర్, గోళం')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    {tr(lang, 'Telugu Name (Optional)', 'తెలుగు పేరు (ఐచ్ఛికం)')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setCustomNameTe(translateProductNameToTelugu(customName))}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#9A4E1C] dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    {tr(lang, 'Auto-Translate', 'ఆటో-అనువాదం')}
                  </button>
                </div>
                <input
                  type="text"
                  value={customNameTe}
                  onChange={(e) => setCustomNameTe(e.target.value)}
                  placeholder={tr(lang, 'తెలుగు పేరు', 'తెలుగు పేరు')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {tr(lang, 'Size / Variant (Optional)', 'సైజు / రకం (ఐచ్ఛికం)')}
                </label>
                <input
                  type="text"
                  value={customVariant}
                  onChange={(e) => setCustomVariant(e.target.value)}
                  placeholder={tr(lang, 'e.g., 3 x 1, Big, Standard', 'ఉదా: 3 x 1, పెద్దది')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(lang, 'Price (₹) *', 'ధర (₹) *')}
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="any"
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono-num font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(lang, 'Qty *', 'సంఖ్య *')}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={customQty}
                    onChange={(e) => setCustomQty(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono-num font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {tr(lang, 'Unit', 'యూనిట్')}
                  </label>
                  <input
                    type="text"
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {isAdmin && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customSaveToCatalog}
                    onChange={(e) => setCustomSaveToCatalog(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#0A2240] rounded cursor-pointer"
                  />
                  <div className="text-xs leading-snug">
                    <p className="font-bold text-emerald-900 dark:text-emerald-200">
                      {tr(lang, 'Also save directly to Products list', 'వస్తువుల జాబితా (Products) లో కూడా నేరుగా సేవ్ చేయండి')}
                    </p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      {tr(
                        lang,
                        'Adds this product to your catalog immediately for future bills.',
                        'తదుపరి బిల్లుల కోసం ఈ వస్తువు వెంటనే ప్రోడక్ట్స్‌లో సేవ్ అవుతుంది.',
                      )}
                    </p>
                  </div>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#E6DFD3] dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  {tr(lang, 'Cancel', 'రద్దు చేయి')}
                </button>
                <button
                  type="submit"
                  disabled={customSaving}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  {customSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  {isAdmin && customSaveToCatalog
                    ? tr(lang, 'Add to Bill & Products', 'బిల్ & ప్రోడక్ట్స్‌లో జోడించు')
                    : tr(lang, 'Add to Bill', 'బిల్‌లో జోడించు')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Top-Right Quick "Added to Cart -> View Cart" Toast */}
      <AnimatePresence>
        {addedBanner && (
          <motion.div
            initial={{ y: -24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -24, opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="fixed top-16 right-4 z-40 max-w-xs w-[calc(100%-2rem)] no-print"
          >
            <div className="rounded-xl bg-emerald-600 text-white shadow-xl border border-emerald-400/50 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
                  ✓ {tr(lang, 'Added to Cart', 'కార్ట్‌కు జోడించబడింది')}
                </p>
                <p className="text-xs font-bold truncate">
                  {addedBanner.label} ({addedBanner.qty})
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAddedBanner(null);
                  setMobileStep('cart');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  setHighlightCart(true);
                  window.setTimeout(() => setHighlightCart(false), 1500);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white text-emerald-700 text-[11px] font-extrabold shrink-0 hover:bg-emerald-50 cursor-pointer"
              >
                {tr(lang, 'View Cart →', 'కార్ట్ చూడండి →')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile-only Floating Bottom "View Bill" Bar when on Catalog step */}
      <AnimatePresence>
        {cart.length > 0 && mobileStep === 'catalog' && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="lg:hidden fixed bottom-[4.6rem] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md no-print"
          >
            <div className="rounded-2xl bg-gradient-to-r from-[#2D1418] via-[#4A1C24] to-[#2B1217] backdrop-blur-md text-white border border-[#E7C266]/60 shadow-[0_14px_34px_-6px_rgba(74,28,36,0.58)] px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#E7C266]/15 border border-[#E7C266]/45 flex items-center justify-center relative shrink-0">
                  <ShoppingBag className="w-5 h-5 text-[#F7DC8C]" />
                  <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#FFF4D2] text-[#3B131A] ring-2 ring-[#3A161D] text-[10px] font-extrabold flex items-center justify-center">
                    {totalPieces}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-[#F6D98B] font-semibold truncate">
                    {cart.length} {tr(lang, 'items in bill', 'వస్తువులు కార్ట్‌లో')} · {totalPieces}{' '}
                    {tr(lang, 'pcs', 'పీసులు')}
                  </p>
                  <p className="text-base font-extrabold font-mono-num text-white tracking-tight">
                    {formatCurrency(totals.grandTotal)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileStep('cart');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  setHighlightCart(true);
                  window.setTimeout(() => setHighlightCart(false), 1200);
                }}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F6D365] via-[#E5B84B] to-[#D49B2A] text-[#2A0F14] text-xs font-extrabold shadow-[0_6px_18px_-3px_rgba(231,194,102,0.55)] hover:brightness-105 active:scale-[0.98] transition flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <span>{tr(lang, 'View Bill', 'బిల్ చూడండి')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* POS Universal UPI Payment Modal */}
      {posUpiModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPosUpiModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 bg-[#0A2240] text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold font-display truncate">
                  {tr(lang, 'UPI Payment QR', 'UPI చెల్లింపు QR')}
                </p>
                <p className="text-[11px] text-slate-300 truncate">
                  {upiSettings?.businessName || resolveCompanyName(business?.name, lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPosUpiModalOpen(false)}
                className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close payment modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-center">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {tr(lang, 'Amount:', 'మొత్తం:')}
                </span>
                <span className="text-lg font-extrabold font-mono-num text-[#0A2240] dark:text-white">
                  {formatCurrency(posPayAmount)}
                </span>
              </div>

              {upiQrDataUrl ? (
                <div className="mx-auto w-56 h-56 rounded-2xl bg-white p-3 border border-slate-200 shadow-xs flex items-center justify-center">
                  <img
                    src={upiQrDataUrl}
                    alt="UPI Payment QR"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="mx-auto w-56 h-56 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center justify-center p-4 gap-2 text-xs text-slate-500">
                  <AlertCircle className="w-6 h-6 text-rose-500" />
                  <span>{upiQrError || tr(lang, 'QR unavailable', 'QR అందుబాటులో లేదు')}</span>
                  <button
                    type="button"
                    onClick={() => setUpiQrRetryNonce((n) => n + 1)}
                    className="px-3 py-1 rounded-lg bg-[#0A2240] text-white text-xs font-bold cursor-pointer"
                  >
                    {tr(lang, 'Retry', 'మళ్ళీ ప్రయత్నించండి')}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-1">
                {SUPPORTED_UPI_APPS.map((app) => {
                  const href = posUpiLinks.appLinks[app.id] || activePosLaunchUrl;
                  return href ? (
                    <a
                      key={app.id}
                      href={href}
                      onClick={handlePosUpiAnchorClick}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-slate-400"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: app.accent }}
                      />
                      {app.short}
                    </a>
                  ) : (
                    <span
                      key={app.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10px] font-bold text-slate-400"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full opacity-50"
                        style={{ backgroundColor: app.accent }}
                      />
                      {app.short}
                    </span>
                  );
                })}
              </div>

              <div className="space-y-2">
                {(activePosPhonePeUrl || activePosLaunchUrl) && (
                  <div className="grid grid-cols-2 gap-2">
                    {activePosPhonePeUrl && (
                      <a
                        href={activePosPhonePeUrl}
                        onClick={handlePosUpiAnchorClick}
                        className="w-full py-2.5 px-2.5 rounded-xl bg-[#5F259F] text-white text-xs font-extrabold flex items-center justify-center gap-1 hover:opacity-95 shadow-sm"
                      >
                        {tr(lang, 'Pay via PhonePe', 'PhonePe చెల్లించు')}
                      </a>
                    )}
                    {activePosLaunchUrl && (
                      <a
                        href={activePosLaunchUrl}
                        onClick={handlePosUpiAnchorClick}
                        className="w-full py-2.5 px-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1 hover:opacity-95 shadow-sm"
                      >
                        {tr(lang, 'Pay Any UPI App', 'ఏదైనా UPI యాప్')}
                      </a>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  {posCleanUpiId && (
                    <button
                      type="button"
                      onClick={() => void handlePosCopyField(posCleanUpiId, 'upi')}
                      className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {posUpiCopied === 'upi' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {posUpiCopied === 'upi' ? tr(lang, 'Copied!', 'కాపీ!') : tr(lang, 'Copy UPI ID', 'UPI కాపీ')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePosCopyField(posPayAmount.toFixed(2), 'amount')}
                    className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {posUpiCopied === 'amount' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {posUpiCopied === 'amount' ? tr(lang, 'Copied!', 'కాపీ!') : tr(lang, 'Copy Amount', 'మొత్తం కాపీ')}
                  </button>
                </div>

                {upiQrDataUrl && (
                  <button
                    type="button"
                    disabled={preparingPosQr}
                    onClick={() => void handlePosDownloadQr()}
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 cursor-pointer"
                  >
                    {preparingPosQr ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Download className="w-3.5 h-3.5 shrink-0" />
                    )}
                    {tr(lang, 'Save QR Image', 'QR చిత్రం సేవ్')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
