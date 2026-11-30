import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileDown,
  Image as ImageIcon,
  Loader2,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  Share2,
  Smartphone,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { db } from '../firebase';
import { APP_LOGO_URL } from '../constants/catalogSeed';
import type { Bill, BillItem, Business, PublicInvoice, UpiSetting } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import {
  type AppLang,
  resolveCompanyName,
  resolveCustomerName,
  resolveProductName,
  tr,
  translatePaymentMethod,
  translateStatus,
  translateVariant,
} from '../utils/i18n';
import { generateBillShareImage, generateInvoicePdf } from '../utils/pdf';
import { buildCustomerInvoiceUrl } from '../utils/publicUrl';
import { buildUpiPaymentLinks } from '../utils/upi';
import { AnimatedLogoWatermark } from './AnimatedLogoWatermark';
import { BarcodeGraphic } from './BarcodeGraphic';
import { SafeImage } from './SafeImage';

interface PublicLine {
  name: string;
  variant?: string;
  qty: number;
  price: number;
  tax: number;
  total: number;
}

type RestLoadResult =
  | { status: 'ok'; invoice: PublicInvoice }
  | { status: 'not_found' }
  | { status: 'revoked' }
  | { status: 'error'; message: string };

function decodeFirestoreRestValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue ?? '');
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue ?? '');
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Array<Record<string, unknown>> })?.values || [];
    return arr.map((item) => decodeFirestoreRestValue(item));
  }
  if ('mapValue' in val) {
    const fields =
      (val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

async function fetchPublicInvoiceViaRest(token: string): Promise<RestLoadResult> {
  // 1. Try our same-origin Express API proxy first
  try {
    const apiResp = await fetch(`/api/public-invoice/${encodeURIComponent(token)}`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const contentType = (apiResp.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const payload = (await apiResp.json()) as {
        ok?: boolean;
        notFound?: boolean;
        revoked?: boolean;
        invoice?: PublicInvoice;
        error?: string;
      };
      if (apiResp.ok && payload.ok && payload.invoice) {
        return { status: 'ok', invoice: payload.invoice };
      }
      if (apiResp.status === 404 || payload.notFound) {
        return { status: 'not_found' };
      }
      if (apiResp.status === 410 || payload.revoked) {
        return { status: 'revoked' };
      }
    }
  } catch {
    // Fall through to direct Firestore REST API
  }

  // 2. Direct Firestore REST API fallback (works even if backend proxy is unavailable / static host)
  try {
    const projectId = firebaseConfig.projectId || 'resounding-hall-tbvhw';
    const databaseId =
      firebaseConfig.firestoreDatabaseId || 'ai-studio-bdf559cf-3388-4d17-81a4-690adff8216d';
    const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId,
    )}/databases/${encodeURIComponent(
      databaseId,
    )}/documents/publicInvoices/${encodeURIComponent(token)}`;

    const fsResp = await fetch(fsUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (fsResp.status === 404) {
      return { status: 'not_found' };
    }
    if (!fsResp.ok) {
      return { status: 'error', message: `Server returned HTTP ${fsResp.status}` };
    }

    const rawDoc = (await fsResp.json()) as {
      fields?: Record<string, Record<string, unknown>>;
    };
    const decoded: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(rawDoc.fields || {})) {
      decoded[key] = decodeFirestoreRestValue(val);
    }
    const invoice = decoded as unknown as PublicInvoice;
    if (invoice.revoked) {
      return { status: 'revoked' };
    }
    if (!invoice.invoiceNumber && !invoice.billId) {
      return { status: 'not_found' };
    }
    return { status: 'ok', invoice };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to connect to invoice server.',
    };
  }
}

export function PublicInvoicePortal({ token }: { token: string }) {
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upiQrUrl, setUpiQrUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'upi' | 'mobile' | 'amount' | 'link' | null>(null);
  const [sharingImage, setSharingImage] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [lang] = useState<AppLang>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('lang');
      if (param === 'te' || param === 'en') return param;
      const saved = window.localStorage.getItem('ucw_lang');
      if (saved === 'te') return 'te';
    }
    return 'en';
  });

  const hasLoadedRef = useRef(false);
  const isPaidRef = useRef(false);

  const applyInvoiceData = useCallback((data: PublicInvoice) => {
    hasLoadedRef.current = true;
    const due = Math.max(0, Number(data.pendingBalance ?? 0));
    isPaidRef.current =
      data.paymentStatus === 'paid' ||
      (data.paymentStatus !== 'cancelled' &&
        data.paymentStatus !== 'refunded' &&
        due <= 0.01);
    setInvoice(data);
    setError(null);
    setLoading(false);
  }, []);

  // Dual loader: immediate REST fetch (Express API + Firestore REST fallback) + real-time onSnapshot
  useEffect(() => {
    let active = true;
    let pollTimer: number | null = null;
    hasLoadedRef.current = false;
    setLoading(true);
    setError(null);

    const startFallbackPoll = () => {
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(() => {
        if (!active || isPaidRef.current) return;
        void fetchPublicInvoiceViaRest(token).then((res) => {
          if (!active) return;
          if (res.status === 'ok') {
            applyInvoiceData(res.invoice);
          }
        });
      }, 5000);
    };

    // Keep lightweight 5s REST sync active while bill is DUE so mobile WebViews / WhatsApp browsers
    // also flip automatically to PAID the moment owner marks payment received.
    startFallbackPoll();

    const loadViaRest = async () => {
      const res = await fetchPublicInvoiceViaRest(token);
      if (!active) return;
      if (res.status === 'ok') {
        applyInvoiceData(res.invoice);
      } else if (res.status === 'not_found') {
        if (!hasLoadedRef.current) {
          setInvoice(null);
          setError(
            lang === 'te'
              ? 'ఇన్‌వాయిస్ లింక్ కనుగొనబడలేదు లేదా గడువు ముగిసింది.'
              : 'Invoice link not found or has expired.',
          );
          setLoading(false);
        }
      } else if (res.status === 'revoked') {
        setInvoice(null);
        setError(
          lang === 'te'
            ? 'ఈ ఇన్‌వాయిస్ లింక్‌ను వ్యాపారి రద్దు చేశారు.'
            : 'This invoice share link was revoked by the merchant.',
        );
        setLoading(false);
      } else if (!hasLoadedRef.current) {
        // Keep waiting briefly for onSnapshot; if both fail, error will surface
        setError(
          lang === 'te'
            ? 'ఇన్‌వాయిస్ సర్వర్‌కు కనెక్ట్ కాలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి.'
            : 'Could not reach the invoice server. Please check your internet and tap Retry.',
        );
        setLoading(false);
      }
    };

    void loadViaRest();

    let unsub: (() => void) | null = null;
    try {
      unsub = onSnapshot(
        doc(db, 'publicInvoices', token),
        (snap) => {
          if (!active) return;
          if (!snap.exists()) {
            if (!hasLoadedRef.current) {
              setInvoice(null);
              setError(
                lang === 'te'
                  ? 'ఇన్‌వాయిస్ లింక్ కనుగొనబడలేదు లేదా గడువు ముగిసింది.'
                  : 'Invoice link not found or has expired.',
              );
              setLoading(false);
            }
            return;
          }
          const data = snap.data() as PublicInvoice;
          if (data.revoked) {
            setInvoice(null);
            setError(
              lang === 'te'
                ? 'ఈ ఇన్‌వాయిస్ లింక్‌ను వ్యాపారి రద్దు చేశారు.'
                : 'This invoice share link was revoked by the merchant.',
            );
            setLoading(false);
            return;
          }
          applyInvoiceData(data);
        },
        () => {
          if (!active) return;
          // Never clobber an already-loaded invoice when Firestore real-time stream drops!
          startFallbackPoll();
          if (!hasLoadedRef.current) {
            void loadViaRest();
          }
        },
      );
    } catch {
      startFallbackPoll();
    }

    return () => {
      active = false;
      if (unsub) unsub();
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [applyInvoiceData, lang, retryNonce, token]);

  const dueAmount = Math.max(0, Number(invoice?.pendingBalance ?? 0));
  const isPaid = Boolean(
    invoice &&
      (invoice.paymentStatus === 'paid' ||
        (invoice.paymentStatus !== 'cancelled' &&
          invoice.paymentStatus !== 'refunded' &&
          dueAmount <= 0.01)),
  );
  const isDue = Boolean(
    invoice &&
      !isPaid &&
      dueAmount > 0.01 &&
      invoice.paymentStatus !== 'cancelled' &&
      invoice.paymentStatus !== 'refunded',
  );

  const upiLinks = useMemo(() => {
    if (!invoice || !isDue || !invoice.upiId) {
      return buildUpiPaymentLinks({ upiId: '' });
    }
    return buildUpiPaymentLinks({
      upiId: invoice.upiId,
      amount: dueAmount,
      note: `Bill ${invoice.invoiceNumber}`,
    });
  }, [dueAmount, invoice, isDue]);

  // Display owner's uploaded QR scanner if configured, else generated UPI QR strictly while DUE
  useEffect(() => {
    let active = true;
    if (!isDue) {
      setUpiQrUrl('');
      return;
    }
    if (invoice?.upiQrImage) {
      setUpiQrUrl(invoice.upiQrImage);
      return;
    }
    if (!upiLinks.qrUri) {
      setUpiQrUrl('');
      return;
    }
    QRCode.toDataURL(upiLinks.qrUri, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: 'M',
    })
      .then((qr) => {
        if (active) setUpiQrUrl(qr);
      })
      .catch(() => {
        if (active) setUpiQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [invoice?.upiQrImage, isDue, upiLinks.qrUri]);

  const logoSrc = APP_LOGO_URL;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 space-y-4">
          <div className="h-8 w-2/3 rounded-lg ucw-skeleton" />
          <div className="h-24 w-full rounded-xl ucw-skeleton" />
          <div className="h-32 w-full rounded-xl ucw-skeleton" />
        </div>
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4 shadow-lg">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white font-display">
            {tr(lang, 'Invoice Unavailable', 'ఇన్‌వాయిస్ అందుబాటులో లేదు')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {error || tr(lang, 'Invalid invoice link.', 'చెల్లని ఇన్‌వాయిస్ లింక్.')}
          </p>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0A2240] text-white text-xs font-bold hover:bg-[#1D4ED8] cursor-pointer shadow-sm"
          >
            <RefreshCw className="w-4 h-4" />
            {tr(lang, 'Retry Loading Invoice', 'మళ్ళీ లోడ్ చేయండి')}
          </button>
        </div>
      </div>
    );
  }

  let lines: PublicLine[] = [];
  if (invoice.itemsJson) {
    try {
      lines = JSON.parse(invoice.itemsJson) as PublicLine[];
    } catch {
      lines = [];
    }
  }

  const bizTitle = resolveCompanyName(invoice.businessName, lang);
  const cleanUpiId = upiLinks.cleanUpiId;

  const handleDownloadQr = () => {
    if (!upiQrUrl) return;
    const a = document.createElement('a');
    a.href = upiQrUrl;
    a.download = `${invoice.invoiceNumber}-UPI-Due-${dueAmount.toFixed(0)}.png`;
    a.click();
  };

  const handleCopyText = async (
    text: string,
    field: 'upi' | 'mobile' | 'amount' | 'link',
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2200);
    } catch {
      // ignore clipboard restriction
    }
  };

  const currentPortalUrl =
    typeof window !== 'undefined' ? buildCustomerInvoiceUrl(token, lang) : '';

  const buildPdfObjects = (): {
    billObj: Bill;
    itemObjs: BillItem[];
    bizObj: Business;
    upiObj: UpiSetting | null;
  } => {
    const allowedMethods = ['Cash', 'UPI', 'Bank Transfer', 'Other', 'Unpaid'] as const;
    const rawMethod = invoice.paymentMethod || (isPaid ? 'Cash' : 'Unpaid');
    const safeMethod: Bill['paymentMethod'] = allowedMethods.includes(
      rawMethod as Bill['paymentMethod'],
    )
      ? (rawMethod as Bill['paymentMethod'])
      : 'Other';

    const billObj: Bill = {
      id: invoice.billId || token,
      businessId: invoice.businessId,
      ownerUid: '',
      authorizedUids: [],
      billNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      customerMobile: invoice.customerPhoneMasked,
      customerAddress: invoice.customerAddress,
      itemsSummary: invoice.itemsSummary,
      itemCount: lines.length || 1,
      subtotal: invoice.subtotal ?? invoice.grandTotal,
      discountAmount: invoice.discountAmount ?? 0,
      taxableAmount: Math.max(
        0,
        (invoice.subtotal ?? invoice.grandTotal) - (invoice.discountAmount ?? 0),
      ),
      gstType: 'NONE',
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalTax: 0,
      autoCharge: invoice.autoCharge ?? 0,
      grandTotal: invoice.grandTotal,
      amountPaid: invoice.amountPaid ?? 0,
      pendingBalance: isPaid ? 0 : dueAmount,
      paymentMethod: safeMethod,
      paymentStatus: isPaid ? 'paid' : invoice.paymentStatus,
      billStatus: 'active',
      createdAt: invoice.issuedAtIso || invoice.createdAt || new Date().toISOString(),
      createdByUid: '',
      createdByName: '',
      publicToken: token,
      publicLinkRevoked: invoice.revoked,
      verificationBarcode: invoice.verificationBarcode,
    };

    const itemObjs: BillItem[] = lines.map((l, idx) => ({
      id: `${token}_${idx}`,
      billId: billObj.id,
      businessId: invoice.businessId,
      ownerUid: '',
      authorizedUids: [],
      productId: `item_${idx}`,
      productCode: '',
      productName: l.name,
      variantLabel: l.variant,
      quantity: l.qty,
      unitPrice: l.price,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      lineTotal: l.total,
    }));

    const bizObj: Business = {
      id: invoice.businessId,
      name: invoice.businessName,
      phone: invoice.businessPhone,
      gstin: '',
      logoUrl: logoSrc,
      currency: 'INR',
      taxEnabled: false,
      ownerUid: '',
      authorizedUids: [],
      createdAt: invoice.createdAt || new Date().toISOString(),
    };

    const upiObj: UpiSetting | null =
      cleanUpiId || invoice.upiQrImage
        ? {
            id: 'public_upi',
            businessId: invoice.businessId,
            ownerUid: '',
            authorizedUids: [],
            upiId: cleanUpiId,
            accountHolderName: invoice.upiName || '',
            businessName: invoice.businessName,
            uploadedQrDataUrl: invoice.upiQrImage || '',
            activeMode: invoice.upiQrImage ? 'uploaded' : 'generated',
          }
        : null;

    return { billObj, itemObjs, bizObj, upiObj };
  };

  const handleSharePortalLink = async () => {
    const shareText = isPaid
      ? `${bizTitle} · ${invoice.invoiceNumber} (${formatCurrency(invoice.grandTotal)} - PAID): ${currentPortalUrl}`
      : `${bizTitle} · ${invoice.invoiceNumber} — Balance Due: ${formatCurrency(dueAmount)}. View & Pay via PhonePe / UPI: ${currentPortalUrl}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `${invoice.invoiceNumber} - ${bizTitle}`,
          text: shareText,
          url: currentPortalUrl,
        });
        return;
      }
    } catch {
      // fall through to copy
    }
    await handleCopyText(currentPortalUrl, 'link');
  };

  const handleWhatsAppImageShare = async () => {
    if (sharingImage) return;
    setSharingImage(true);
    try {
      const { billObj, itemObjs, bizObj, upiObj } = buildPdfObjects();
      const generated = await generateBillShareImage(
        billObj,
        itemObjs,
        bizObj,
        null,
        lang,
        [],
        upiObj,
      );
      const caption = isPaid
        ? `${bizTitle} · ${invoice.invoiceNumber} (${formatCurrency(invoice.grandTotal)} - PAID)\n${currentPortalUrl}`
        : `${bizTitle} · ${invoice.invoiceNumber} | Balance Due: ${formatCurrency(dueAmount)}\nPay via PhonePe / UPI: ${currentPortalUrl}`;

      const canNativeFileShare =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [generated.file] });

      if (canNativeFileShare) {
        await navigator.share({
          files: [generated.file],
          title: `${invoice.invoiceNumber} - ${bizTitle}`,
          text: caption,
        });
        return;
      }

      const objUrl = URL.createObjectURL(generated.blob);
      const dl = document.createElement('a');
      dl.href = objUrl;
      dl.download = generated.fileName;
      document.body.appendChild(dl);
      dl.click();
      dl.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
    } finally {
      setSharingImage(false);
    }
  };

  const handleDownloadPdf = () => {
    const { billObj, itemObjs, bizObj, upiObj } = buildPdfObjects();
    generateInvoicePdf(billObj, itemObjs, bizObj, null, lang, [], upiObj);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-slate-950 py-8 px-4 relative">
      {/* Centered Animated Logo Watermark */}
      <AnimatedLogoWatermark src={logoSrc} />

      <div className="max-w-2xl mx-auto relative z-10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5 no-print">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tr(lang, 'Verified Customer Invoice', 'ధృవీకరించబడిన కస్టమర్ ఇన్‌వాయిస్')} ·{' '}
              {invoice.invoiceNumber}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleSharePortalLink()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copiedField === 'link' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Share2 className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-cyan-400" />
              )}
              {copiedField === 'link'
                ? tr(lang, 'Link Copied!', 'లింక్ కాపీ అయింది!')
                : tr(lang, 'Share Link', 'లింక్ షేర్')}
            </button>
            <button
              type="button"
              disabled={sharingImage}
              onClick={() => void handleWhatsAppImageShare()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-70 cursor-pointer"
            >
              {sharingImage ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              {sharingImage
                ? tr(lang, 'Rendering...', 'తయారవుతోంది...')
                : tr(lang, 'WhatsApp Image', 'వాట్సాప్ చిత్రం')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {tr(lang, 'Print', 'ప్రింట్')}
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0A2240] text-white text-xs font-semibold hover:bg-[#1D4ED8] cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              {tr(lang, 'PDF', 'PDF')}
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 shadow-xl overflow-hidden print-only-area relative">
          <div className="bg-[#0A2240] text-white p-6 flex flex-wrap items-center justify-between gap-4 relative z-10">
            <div className="flex items-center gap-3.5">
              <SafeImage
                src={logoSrc}
                alt={bizTitle}
                className="w-14 h-14 rounded-xl object-cover border border-[#D4AF37]/60 bg-[#090909]"
              />
              <div>
                <h1 className="text-xl font-bold font-display">{bizTitle}</h1>
                {invoice.businessPhone && (
                  <p className="text-xs text-slate-300">
                    {tr(lang, 'Ph:', 'ఫోన్:')} {invoice.businessPhone}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-wider text-cyan-300 font-semibold">
                {tr(lang, 'Invoice / Receipt', 'ఇన్‌వాయిస్ / రసీదు')}
              </p>
              <p className="text-lg font-bold font-mono-num">{invoice.invoiceNumber}</p>
              <p className="text-xs text-slate-300">
                {formatDateTime(invoice.issuedAtIso || invoice.createdAt)}
              </p>
            </div>
          </div>

          <div className="relative p-6 space-y-6">
            {/* Centered Company Logo Watermark in middle background */}
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
            >
              <img
                src={logoSrc}
                alt=""
                className="w-56 h-56 sm:w-72 sm:h-72 object-contain opacity-[0.09]"
              />
            </div>
            <div className="relative z-10 space-y-6">
            {/* Live Payment Status Banner: replaces QR & Payment Apps with Amount Paid once settled */}
            {isPaid ? (
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border-2 border-emerald-300 dark:border-emerald-700 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-emerald-800 dark:text-emerald-200">
                    <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        {tr(lang, 'Amount Paid', 'చెల్లించిన మొత్తం')}
                      </p>
                      <p className="text-2xl font-extrabold font-mono-num text-emerald-900 dark:text-white">
                        {formatCurrency(invoice.amountPaid ?? invoice.grandTotal)}
                      </p>
                    </div>
                  </div>
                  <span className="px-3.5 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-extrabold uppercase tracking-wider shadow-xs">
                    ✓ {tr(lang, 'PAID IN FULL', 'పూర్తిగా చెల్లించబడింది')}
                  </span>
                </div>
                <div className="pt-2.5 border-t border-emerald-200 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                  <span>
                    {tr(lang, 'Payment Mode:', 'చెల్లింపు విధానం:')}{' '}
                    <strong>{translatePaymentMethod(invoice.paymentMethod, lang)}</strong>
                  </span>
                  <span className="font-mono-num font-bold">
                    {tr(lang, 'Due Balance:', 'బాకీ మొత్తం:')} {formatCurrency(0)}
                  </span>
                </div>
              </div>
            ) : (
              isDue && (
                <div className="rounded-2xl bg-rose-50/75 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/70 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                        {tr(lang, 'Payment Due', 'చెల్లించవలసిన బాకీ')}
                      </span>
                      <p className="text-2xl font-extrabold font-mono-num text-[#0A2240] dark:text-white mt-0.5">
                        {formatCurrency(dueAmount)}
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-bold uppercase">
                      {translateStatus(invoice.paymentStatus, lang)}
                    </span>
                  </div>

                  {cleanUpiId || upiQrUrl ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                      {upiQrUrl && (
                        <div className="sm:col-span-5 flex flex-col items-center bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                          <img
                            src={upiQrUrl}
                            alt="Owner Payment Scanner QR"
                            className="w-44 h-44 rounded-lg object-contain"
                          />
                          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-1.5 text-center">
                            {tr(lang, 'Scan QR to Pay', 'చెల్లించడానికి QR స్కాన్ చేయండి')}
                          </p>
                          <button
                            type="button"
                            onClick={handleDownloadQr}
                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] dark:text-cyan-400 hover:underline cursor-pointer no-print"
                          >
                            <Download className="w-3 h-3" />
                            {tr(lang, 'Save QR Image', 'QR చిత్రం సేవ్')}
                          </button>
                        </div>
                      )}

                      {cleanUpiId && (
                        <div className="sm:col-span-7 space-y-2.5 no-print">
                          <p className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                            <Smartphone className="w-4 h-4 text-[#5F259F] dark:text-purple-400" />
                            {tr(
                              lang,
                              'Tap PhonePe / UPI to pay directly:',
                              'నేరుగా చెల్లించడానికి PhonePe / UPI నొక్కండి:',
                            )}
                          </p>

                          {/* Primary 1-tap PhonePe Button — opens PhonePe directly to the UPI ID holder */}
                          <a
                            href={upiLinks.phonePeUrl}
                            target="_top"
                            className="w-full py-3.5 px-4 rounded-xl bg-[#5F259F] text-white text-sm font-extrabold flex items-center justify-center gap-2 hover:opacity-95 shadow-md"
                          >
                            <ExternalLink className="w-4 h-4" />
                            {tr(
                              lang,
                              `Pay ${formatCurrency(dueAmount)} with PhonePe`,
                              `PhonePe ద్వారా ${formatCurrency(dueAmount)} చెల్లించండి`,
                            )}
                          </a>

                          <div className="grid grid-cols-3 gap-2">
                            <a
                              href={upiLinks.gpayUrl}
                              target="_top"
                              className="py-2.5 px-2.5 rounded-xl bg-[#1A73E8] text-white text-xs font-bold flex items-center justify-center gap-1 hover:opacity-95 shadow-sm"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              {tr(lang, 'GPay', 'GPay')}
                            </a>
                            <a
                              href={upiLinks.paytmUrl}
                              target="_top"
                              className="py-2.5 px-2.5 rounded-xl bg-[#00BAF2] text-slate-950 text-xs font-bold flex items-center justify-center gap-1 hover:opacity-95 shadow-sm"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              Paytm
                            </a>
                            <a
                              href={upiLinks.genericUpiUrl}
                              target="_top"
                              className="py-2.5 px-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold flex items-center justify-center gap-1 hover:opacity-95 shadow-sm"
                            >
                              <QrCode className="w-3.5 h-3.5 shrink-0" />
                              {tr(lang, 'Any UPI', 'UPI')}
                            </a>
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleSharePortalLink()}
                            className="w-full py-2 px-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-emerald-100"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            {tr(lang, 'Share Payment Link', 'పేమెంట్ లింక్ షేర్')}
                          </button>

                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {tr(
                              lang,
                              'Tap PhonePe above or scan the QR to pay directly. Once the owner confirms payment, this page updates to PAID automatically.',
                              'పైనున్న PhonePe నొక్కండి లేదా QR స్కాన్ చేసి నేరుగా చెల్లించండి. యజమాని చెల్లింపు నిర్ధారించగానే ఈ బిల్ ఆటోమేటిక్‌గా PAID గా మారుతుంది.',
                            )}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-rose-700 dark:text-rose-300">
                      {tr(
                        lang,
                        'Owner payment scanner is not configured yet. Please pay Cash or ask owner for QR.',
                        'యజమాని చెల్లింపు స్కానర్ ఇంకా సెట్ చేయబడలేదు. దయచేసి నగదు లేదా యజమాని QR ద్వారా చెల్లించండి.',
                      )}
                    </p>
                  )}
                </div>
              )
            )}

            <div className="flex flex-wrap justify-between gap-4 text-sm border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-400">
                  {tr(lang, 'Billed To', 'కస్టమర్ పేరు')}
                </p>
                <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {resolveCustomerName(invoice.customerName, lang)}
                </p>
                {invoice.customerPhoneMasked && (
                  <p className="text-xs text-slate-500">
                    {tr(lang, 'Mobile:', 'మొబైల్:')} {invoice.customerPhoneMasked}
                  </p>
                )}
                {invoice.customerAddress && (
                  <p className="text-xs text-slate-500">{invoice.customerAddress}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold uppercase text-slate-400">
                  {tr(lang, 'Payment Status', 'చెల్లింపు స్థితి')}
                </p>
                <p
                  className={`inline-flex items-center gap-1.5 font-bold text-sm mt-0.5 ${
                    isPaid
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {lang === 'te'
                    ? translateStatus(isPaid ? 'paid' : invoice.paymentStatus, 'te')
                    : (isPaid ? 'PAID' : invoice.paymentStatus.toUpperCase())}
                </p>
                {invoice.paymentMethod && (
                  <p className="text-xs text-slate-500">
                    {tr(lang, 'Mode:', 'విధానం:')}{' '}
                    {translatePaymentMethod(invoice.paymentMethod, lang)}
                  </p>
                )}
              </div>
            </div>

            {lines.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500">
                      <th className="py-2 text-left">{tr(lang, 'Item', 'వస్తువు')}</th>
                      <th className="py-2 text-right">{tr(lang, 'Qty', 'సంఖ్య')}</th>
                      <th className="py-2 text-right">{tr(lang, 'Rate', 'ధర')}</th>
                      <th className="py-2 text-right">{tr(lang, 'Total', 'మొత్తం')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {lines.map((l, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 text-slate-800 dark:text-slate-200">
                          <span className="font-medium">
                            {resolveProductName({ productName: l.name }, [], lang)}
                          </span>
                          {l.variant && (
                            <span className="block text-xs text-slate-500">
                              {translateVariant(l.variant, lang)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right font-mono-num">{l.qty}</td>
                        <td className="py-2.5 text-right font-mono-num">
                          {formatCurrency(l.price)}
                        </td>
                        <td className="py-2.5 text-right font-semibold font-mono-num">
                          {formatCurrency(l.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-700 dark:text-slate-300">{invoice.itemsSummary}</p>
            )}

            <div className="flex flex-col sm:flex-row justify-between gap-6 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 flex flex-col items-start gap-2">
                <div className="flex items-center gap-1.5">
                  <FileDown className="w-4 h-4 text-slate-400" />
                  <span>
                    {tr(lang, 'Digital Verified Receipt', 'ధృవీకరించబడిన డిజిటల్ రసీదు')} ·{' '}
                    <strong className="font-mono text-slate-700 dark:text-slate-200">
                      {invoice.verificationBarcode || invoice.invoiceNumber}
                    </strong>
                  </span>
                </div>
                <BarcodeGraphic
                  value={invoice.verificationBarcode || invoice.invoiceNumber}
                  height={38}
                  className="border border-slate-200"
                />
              </div>

              <div className="w-full sm:w-64 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>{tr(lang, 'Subtotal', 'సబ్‌టోటల్')}</span>
                  <span className="font-mono-num">{formatCurrency(invoice.subtotal)}</span>
                </div>
                {(invoice.discountAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>{tr(lang, 'Discount', 'డిస్కౌంట్')}</span>
                    <span className="font-mono-num">-{formatCurrency(invoice.discountAmount)}</span>
                  </div>
                )}
                {(invoice.autoCharge ?? 0) > 0 && (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{tr(lang, 'Auto / Transport', 'రవాణా ఛార్జ్')}</span>
                    <span className="font-mono-num">{formatCurrency(invoice.autoCharge)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-base text-[#0A2240] dark:text-white pt-2 border-t border-slate-200 dark:border-slate-700">
                  <span>{tr(lang, 'Grand Total', 'మొత్తం బిల్')}</span>
                  <span className="font-mono-num">{formatCurrency(invoice.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span>{tr(lang, 'Paid', 'చెల్లించినది')}</span>
                  <span className="font-mono-num">{formatCurrency(invoice.amountPaid)}</span>
                </div>
                {isDue && (
                  <div className="flex justify-between text-xs font-semibold text-rose-600">
                    <span>{tr(lang, 'Pending Balance', 'బాకీ మొత్తం')}</span>
                    <span className="font-mono-num">{formatCurrency(dueAmount)}</span>
                  </div>
                )}
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
