import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  FileDown,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  WifiOff,
  XCircle,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { db } from '../firebase';
import { APP_LOGO_URL, COMPANY_LOGO_URL, WATERMARK_EMBLEM_URL } from '../constants/catalogSeed';
import type {
  Bill,
  BillItem,
  Business,
  PublicInvoice,
  PublicPaymentClaim,
  UpiSetting,
} from '../types';
import { formatCurrency, generateId, toDate } from '../utils/format';
import {
  type AppLang,
  resolveCompanyName,
  resolveCustomerName,
  tr,
  translatePaymentMethod,
} from '../utils/i18n';
import { generateBillShareImage, generateInvoicePdf } from '../utils/pdf';
import { buildCustomerInvoiceUrl } from '../utils/publicUrl';
import {
  SUPPORTED_UPI_APPS,
  buildUpiPaymentLinks,
  generateAndVerifyUpiQr,
  isLikelyPersonalVpa,
  isValidUpiId,
  isValidUtrReference,
  normalizeUpiId,
  validateUpiPaymentRequest,
  watchForNoUpiApp,
} from '../utils/upi';
import { BarcodeGraphic } from './BarcodeGraphic';
import { BrandedA4Invoice } from './BrandedA4Invoice';
import { SafeImage } from './SafeImage';

interface PublicLine {
  name: string;
  variant?: string;
  qty: number;
  price: number;
  tax: number;
  total: number;
}

function formatInrTwo(amount: number | undefined | null): string {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatSlashDate(value: PublicInvoice['createdAt']): string {
  const d = toDate(value);
  if (!d) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function SlabThumbIcon() {
  return (
    <svg
      viewBox="0 0 40 40"
      className="w-7 h-7"
      fill="none"
      aria-hidden="true"
    >
      <polygon
        points="20,10 34,17 20,24 6,17"
        fill="#CBD5E1"
        stroke="#334155"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <polygon
        points="6,17 20,24 20,28.5 6,21.5"
        fill="#94A3B8"
        stroke="#334155"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <polygon
        points="34,17 20,24 20,28.5 34,21.5"
        fill="#64748B"
        stroke="#334155"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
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
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrRetryNonce, setQrRetryNonce] = useState(0);
  const [copiedField, setCopiedField] = useState<'upi' | 'mobile' | 'amount' | 'link' | null>(null);
  const [sharingImage, setSharingImage] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [payAmountInput, setPayAmountInput] = useState<string>('');
  const [payAmountDirty, setPayAmountDirty] = useState(false);
  const [noUpiAppNotice, setNoUpiAppNotice] = useState(false);
  const [upiLaunchedAt, setUpiLaunchedAt] = useState<number | null>(null);
  const [claimRefInput, setClaimRefInput] = useState('');
  const [claimNotesInput, setClaimNotesInput] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [activeClaimId, setActiveClaimId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.sessionStorage.getItem(`ucw_claim_${token}`) || '';
    } catch {
      return '';
    }
  });
  const [activeClaim, setActiveClaim] = useState<PublicPaymentClaim | null>(null);
  const [viewMode, setViewMode] = useState<'a4' | 'thermal'>('a4');
  const [lang, setLang] = useState<AppLang>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('lang');
      if (param === 'te' || param === 'en') return param;
      const saved = window.localStorage.getItem('ucw_lang');
      if (saved === 'te') return 'te';
    }
    return 'en';
  });

  const handleToggleLang = useCallback(() => {
    setLang((prev) => {
      const next: AppLang = prev === 'en' ? 'te' : 'en';
      try {
        window.localStorage.setItem('ucw_lang', next);
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);

  const hasLoadedRef = useRef(false);
  const isPaidRef = useRef(false);
  const hiddenUpiRef = useRef<{ upiId: string; payeeName: string }>({
    upiId: '',
    payeeName: '',
  });
  const [activeUpiId, setActiveUpiId] = useState('');
  const [canDirectPay, setCanDirectPay] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Track customer's submitted payment verification claim in real time
  useEffect(() => {
    if (!activeClaimId) {
      setActiveClaim(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'publicPaymentClaims', activeClaimId),
      (snap) => {
        if (snap.exists()) {
          setActiveClaim(snap.data() as PublicPaymentClaim);
        }
      },
      () => undefined,
    );
    return () => unsub();
  }, [activeClaimId]);

  const applyInvoiceData = useCallback((data: PublicInvoice) => {
    hasLoadedRef.current = true;
    const due = Math.max(0, Number(data.pendingBalance ?? 0));
    isPaidRef.current =
      data.paymentStatus === 'paid' ||
      (data.paymentStatus !== 'cancelled' &&
        data.paymentStatus !== 'refunded' &&
        due <= 0.01);
    const upiAllowed = data.upiEnabled !== false && !isPaidRef.current;
    if (upiAllowed && data.upiId && isValidUpiId(data.upiId)) {
      const clean = normalizeUpiId(data.upiId);
      hiddenUpiRef.current = {
        upiId: clean,
        payeeName: data.upiName || data.businessName || '',
      };
      setActiveUpiId(clean);
      setCanDirectPay(true);
    } else if (upiAllowed && data.hasUpiPay) {
      setCanDirectPay(true);
    } else {
      hiddenUpiRef.current = { upiId: '', payeeName: '' };
      setActiveUpiId('');
      setCanDirectPay(false);
    }
    const sanitized: PublicInvoice = { ...data, upiId: '' };
    setInvoice(sanitized);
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
  const upiEnabled = invoice?.upiEnabled !== false;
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

  // Sync default payment amount with remaining invoice balance
  useEffect(() => {
    if (!isDue) {
      setPayAmountInput('');
      setPayAmountDirty(false);
      return;
    }
    const parsed = Number(payAmountInput);
    if (!payAmountDirty || !Number.isFinite(parsed) || parsed <= 0 || parsed > dueAmount + 0.01) {
      setPayAmountInput(dueAmount.toFixed(2));
    }
  }, [dueAmount, isDue, payAmountDirty, payAmountInput]);

  const parsedPayAmount = useMemo(() => {
    const num = Number(payAmountInput);
    if (!Number.isFinite(num)) return 0;
    return Math.round(num * 100) / 100;
  }, [payAmountInput]);

  const amountValidationError = useMemo(() => {
    if (!isDue) return null;
    if (!upiEnabled) return tr(lang, 'UPI payments are disabled by the merchant.', 'వ్యాపారి UPI చెల్లింపులను నిలిపివేశారు.');
    if (!Number.isFinite(parsedPayAmount) || parsedPayAmount <= 0) {
      return tr(lang, 'Enter a valid payment amount greater than ₹0.', '₹0 కంటే ఎక్కువ సరైన మొత్తం నమోదు చేయండి.');
    }
    if (parsedPayAmount > Number((dueAmount + 0.01).toFixed(2))) {
      return tr(
        lang,
        `Amount cannot exceed remaining balance of ${formatCurrency(dueAmount)}.`,
        `మొత్తం బాకీ ${formatCurrency(dueAmount)} కంటే ఎక్కువ ఉండకూడదు.`,
      );
    }
    return null;
  }, [dueAmount, isDue, lang, parsedPayAmount, upiEnabled]);

  const dynamicUpiLinks = useMemo(() => {
    if (!isDue || !upiEnabled || !activeUpiId || amountValidationError) {
      return buildUpiPaymentLinks({ upiId: '' });
    }
    return buildUpiPaymentLinks({
      upiId: activeUpiId,
      businessName: invoice?.businessName || hiddenUpiRef.current.payeeName,
      payeeName: hiddenUpiRef.current.payeeName || invoice?.upiName,
      amount: parsedPayAmount,
      invoiceNumber: invoice?.invoiceNumber,
      note: invoice?.invoiceNumber ? `Bill ${invoice.invoiceNumber}` : undefined,
      transactionRef: invoice?.invoiceNumber,
    });
  }, [
    activeUpiId,
    amountValidationError,
    invoice?.businessName,
    invoice?.invoiceNumber,
    invoice?.upiName,
    isDue,
    parsedPayAmount,
    upiEnabled,
  ]);

  const [personalSafeMode, setPersonalSafeMode] = useState<boolean>(false);

  const activePortalQrUri = personalSafeMode ? dynamicUpiLinks.safeQrUri : dynamicUpiLinks.qrUri;
  const activePortalPhonePeUri =
    dynamicUpiLinks.phonePeUrl ||
    `/api/pay/${encodeURIComponent(token)}?app=phonepe&am=${encodeURIComponent((parsedPayAmount || dueAmount).toFixed(2))}`;
  const activePortalLaunchUri =
    dynamicUpiLinks.androidIntentUrl ||
    dynamicUpiLinks.genericUpiUrl ||
    `/api/pay/${encodeURIComponent(token)}?am=${encodeURIComponent((parsedPayAmount || dueAmount).toFixed(2))}`;

  // Generate unique per-invoice dynamic QR code for exact full or partial amount (or Personal-VPA Safe QR)
  useEffect(() => {
    let active = true;
    if (!isDue || !upiEnabled) {
      setUpiQrUrl('');
      setQrError(null);
      setQrLoading(false);
      return;
    }

    if (activePortalQrUri) {
      setQrLoading(true);
      setQrError(null);
      generateAndVerifyUpiQr(activePortalQrUri)
        .then((res) => {
          if (active) {
            setUpiQrUrl(res.dataUrl);
            setQrLoading(false);
          }
        })
        .catch(() => {
          if (active) {
            setUpiQrUrl('');
            setQrError(
              tr(
                lang,
                'Could not generate dynamic UPI QR code. Tap Retry or use Pay with PhonePe.',
                'UPI QR కోడ్ రూపొందించడం విఫలమైంది. మళ్ళీ ప్రయత్నించండి లేదా PhonePe లో చెల్లించండి.',
              ),
            );
            setQrLoading(false);
          }
        });
      return () => {
        active = false;
      };
    }

    if (invoice?.upiQrImage && !amountValidationError) {
      setUpiQrUrl(invoice.upiQrImage);
      setQrError(null);
      setQrLoading(false);
      return;
    }

    setUpiQrUrl('');
    setQrLoading(false);
    return () => {
      active = false;
    };
  }, [
    activePortalQrUri,
    amountValidationError,
    invoice?.upiQrImage,
    isDue,
    lang,
    qrRetryNonce,
    upiEnabled,
  ]);

  const handlePortalUpiAnchorClick = useCallback(() => {
    setNoUpiAppNotice(false);
    setUpiLaunchedAt(Date.now());
    watchForNoUpiApp(() => {
      setNoUpiAppNotice(true);
    }, 2200);
  }, []);

  const handleSubmitPaymentClaim = useCallback(async () => {
    if (!invoice || !isDue || !upiEnabled || submittingClaim) return;
    setClaimError(null);

    if (!isOnline) {
      setClaimError(
        tr(
          lang,
          'You appear to be offline. Reconnect to the internet and try again.',
          'ఇంటర్నెట్ కనెక్షన్ లేదు. కనెక్ట్ చేసి మళ్ళీ ప్రయత్నించండి.',
        ),
      );
      return;
    }
    if (amountValidationError) {
      setClaimError(amountValidationError);
      return;
    }
    if (activeUpiId) {
      const check = validateUpiPaymentRequest({
        upiEnabled,
        upiId: activeUpiId,
        amount: parsedPayAmount,
        maxAmount: dueAmount,
      });
      if (!check.valid) {
        setClaimError(check.errorMessage || 'Invalid payment details.');
        return;
      }
    }

    const cleanRef = claimRefInput.trim();
    if (!cleanRef || !isValidUtrReference(cleanRef)) {
      setClaimError(
        tr(
          lang,
          'Enter a valid 6–40 character UPI Transaction ID / 12-digit UTR reference from your UPI app.',
          'మీ UPI యాప్ నుండి 6–40 అక్షరాల చెల్లుబాటు అయ్యే UTR / లావాదేవీ రిఫరెన్స్ నమోదు చేయండి.',
        ),
      );
      return;
    }

    if (!invoice.billId || !invoice.businessId || !invoice.ownerUid) {
      setClaimError(
        tr(
          lang,
          'Invoice verification metadata is incomplete. Please share your UTR directly with the shop owner.',
          'ఇన్‌వాయిస్ వివరాలు అసంపూర్ణంగా ఉన్నాయి. దయచేసి మీ UTR ను వ్యాపారికి పంపండి.',
        ),
      );
      return;
    }

    setSubmittingClaim(true);
    const claimId = generateId('claim');
    const cleanNotes = claimNotesInput.trim().slice(0, 200);
    const prevClaimId = activeClaimId;
    const prevClaim = activeClaim;
    const nowIso = new Date().toISOString();

    // Optimistic UI: show submitted verification banner immediately before Firestore confirms
    const optimisticClaim: PublicPaymentClaim = {
      id: claimId,
      publicToken: token,
      billId: invoice.billId,
      invoiceNumber: invoice.invoiceNumber,
      businessId: invoice.businessId,
      ownerUid: invoice.ownerUid,
      amount: parsedPayAmount,
      method: 'UPI',
      referenceId: cleanRef,
      notes: cleanNotes || undefined,
      status: 'submitted',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setActiveClaim(optimisticClaim);
    setActiveClaimId(claimId);
    setClaimRefInput('');
    setClaimNotesInput('');

    try {
      const payload: Record<string, unknown> = {
        id: claimId,
        publicToken: token,
        billId: invoice.billId,
        invoiceNumber: invoice.invoiceNumber,
        businessId: invoice.businessId,
        ownerUid: invoice.ownerUid,
        amount: parsedPayAmount,
        method: 'UPI',
        referenceId: cleanRef,
        status: 'submitted',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanNotes) {
        payload.notes = cleanNotes;
      }

      await setDoc(doc(db, 'publicPaymentClaims', claimId), payload);
      try {
        window.sessionStorage.setItem(`ucw_claim_${token}`, claimId);
      } catch {
        // ignore storage restrictions
      }
    } catch (err) {
      // Roll back optimistic state on write failure
      setActiveClaim(prevClaim);
      setActiveClaimId(prevClaimId);
      setClaimRefInput(cleanRef);
      setClaimNotesInput(cleanNotes);
      setClaimError(
        err instanceof Error
          ? err.message
          : tr(
              lang,
              'Could not submit payment reference. Please retry.',
              'రిఫరెన్స్ సమర్పించడం విఫలమైంది. దయచేసి మళ్ళీ ప్రయత్నించండి.',
            ),
      );
    } finally {
      setSubmittingClaim(false);
    }
  }, [
    activeClaim,
    activeClaimId,
    activeUpiId,
    amountValidationError,
    claimNotesInput,
    claimRefInput,
    dueAmount,
    invoice,
    isDue,
    isOnline,
    lang,
    parsedPayAmount,
    submittingClaim,
    token,
    upiEnabled,
  ]);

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
      labourCharge: invoice.labourCharge ?? 0,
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
      address: invoice.businessAddress || '',
      gstin: '',
      logoUrl: logoSrc,
      currency: 'INR',
      taxEnabled: false,
      ownerUid: '',
      authorizedUids: [],
      createdAt: invoice.createdAt || new Date().toISOString(),
    };

    const upiObj: UpiSetting | null =
      activeUpiId || invoice.upiQrImage
        ? {
            id: 'public_upi',
            businessId: invoice.businessId,
            ownerUid: '',
            authorizedUids: [],
            upiId: activeUpiId || '',
            accountHolderName: invoice.upiName || '',
            businessName: invoice.businessName,
            uploadedQrDataUrl: invoice.upiQrImage || '',
            activeMode: activeUpiId ? 'generated' : 'uploaded',
            upiEnabled,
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

  const invoiceDateSlash = formatSlashDate(
    invoice.issuedAtIso || invoice.createdAt || new Date().toISOString(),
  );
  const displayCustomerName = resolveCustomerName(invoice.customerName, lang);
  const displayMethod = translatePaymentMethod(
    invoice.paymentMethod || (isPaid ? 'Cash' : 'Unpaid'),
    lang,
  );
  const displayLines: PublicLine[] =
    lines.length > 0
      ? lines
      : [
          {
            name: invoice.itemsSummary || invoice.invoiceNumber,
            qty: 1,
            price: invoice.grandTotal,
            tax: 0,
            total: invoice.grandTotal,
          },
        ];
  const totalPieceQty = displayLines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
  const labourCharge = Number(invoice.labourCharge ?? 0);
  const autoCharge = Number(invoice.autoCharge ?? 0);
  const discountAmount = Number(invoice.discountAmount ?? 0);
  const subtotalAmount = Number(invoice.subtotal ?? invoice.grandTotal);
  const amountPaidNum = Number(invoice.amountPaid ?? 0);
  const verifyCode = invoice.verificationBarcode || invoice.invoiceNumber;
  const watermarkUrl = WATERMARK_EMBLEM_URL || logoSrc || COMPANY_LOGO_URL;
  const currentYear = new Date().getFullYear();
  const isCancelledOrRefunded =
    invoice.paymentStatus === 'cancelled' || invoice.paymentStatus === 'refunded';

  return (
    <div className="min-h-screen bg-[#FAF6EE] py-5 sm:py-8 px-3 sm:px-5 text-[#0B2241]">
      <div className="max-w-[540px] mx-auto space-y-5">
        {/* === TOP OFFICIAL DIGITAL BILL ACTION CARD === */}
        <section className="rounded-[24px] bg-white border border-[#EAE2D4] shadow-[0_6px_24px_rgba(11,34,65,0.06)] p-4 sm:p-5 space-y-4 no-print">
          {/* Row 1: Circular Logo + Business Name + Official Digital Bill */}
          <div className="flex items-center gap-3.5 pb-4 border-b border-[#EFE8DC]">
            <div className="w-14 h-14 rounded-full border-2 border-[#C8A44D]/70 bg-white p-0.5 shrink-0 overflow-hidden shadow-xs flex items-center justify-center">
              <SafeImage
                src={logoSrc || COMPANY_LOGO_URL}
                alt={bizTitle}
                loading="eager"
                fetchPriority="high"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-[17px] sm:text-lg font-extrabold text-[#0B2241] leading-snug tracking-tight">
                {bizTitle}
              </h1>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#B8860B] mt-0.5">
                {tr(lang, 'OFFICIAL DIGITAL BILL', 'అధికారిక డిజిటల్ బిల్')}
              </p>
            </div>
          </div>

          {/* Row 2: A4 Invoice | Thermal Slip Segmented Control */}
          <div className="flex justify-center">
            <div
              role="tablist"
              aria-label={tr(lang, 'Invoice Format', 'ఇన్‌వాయిస్ ఫార్మాట్')}
              className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[#F3EEE4] border border-[#E7DEC9]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'a4'}
                onClick={() => setViewMode('a4')}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === 'a4'
                    ? 'bg-[#0B2241] text-white shadow-xs'
                    : 'text-[#5A5247] hover:text-[#0B2241]'
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" />
                {tr(lang, 'A4 Invoice', 'A4 ఇన్‌వాయిస్')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'thermal'}
                onClick={() => setViewMode('thermal')}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  viewMode === 'thermal'
                    ? 'bg-[#0B2241] text-white shadow-xs'
                    : 'text-[#5A5247] hover:text-[#0B2241]'
                }`}
              >
                <Receipt className="w-4 h-4 shrink-0" />
                {tr(lang, 'Thermal Slip', 'థర్మల్ స్లిప్')}
              </button>
            </div>
          </div>

          {/* Row 3: Telugu Toggle + Share Link */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleLang}
              className="min-h-[42px] px-4 py-2 rounded-full border border-[#DDD3C3] bg-white hover:bg-[#FAF6EE] text-[#1E293B] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Globe className="w-4 h-4 text-[#B45309] shrink-0" />
              {lang === 'en' ? 'Telugu' : 'English'}
            </button>
            <button
              type="button"
              onClick={() => void handleSharePortalLink()}
              className="min-h-[42px] px-4 py-2 rounded-full border border-[#DDD3C3] bg-white hover:bg-[#FAF6EE] text-[#1E293B] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              {copiedField === 'link' ? (
                <Check className="w-4 h-4 text-[#009966] shrink-0" />
              ) : (
                <Share2 className="w-4 h-4 text-[#B45309] shrink-0" />
              )}
              {copiedField === 'link'
                ? tr(lang, 'Link Copied!', 'లింక్ కాపీ అయింది!')
                : tr(lang, 'Share Link', 'లింక్ షేర్')}
            </button>
          </div>

          {/* Row 4: WhatsApp Image + Print + PDF */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={sharingImage}
              onClick={() => void handleWhatsAppImageShare()}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#009966] hover:bg-[#007D53] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs disabled:opacity-70 transition-colors cursor-pointer"
            >
              {sharingImage ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <ImageIcon className="w-4 h-4 shrink-0" />
              )}
              {sharingImage
                ? tr(lang, 'Rendering...', 'తయారవుతోంది...')
                : tr(lang, 'WhatsApp Image', 'వాట్సాప్ చిత్రం')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#DDD3C3] bg-white hover:bg-[#FAF6EE] text-[#1E293B] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#B45309] shrink-0" />
              {tr(lang, 'Print', 'ప్రింట్')}
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B2241] hover:bg-[#143461] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-colors cursor-pointer"
            >
              <FileDown className="w-4 h-4 shrink-0" />
              PDF
            </button>
          </div>
        </section>

        {/* === INVOICE DOCUMENT CARD === */}
        {viewMode === 'a4' ? (
          <>
          <article className="rounded-[26px] bg-white border border-[#EAE2D4] shadow-[0_10px_32px_rgba(11,34,65,0.08)] overflow-hidden no-print">
            {/* 1. Deep Navy Header with Circular Logo, Gold Accents & Bill Summary */}
            <header className="relative bg-gradient-to-br from-[#071834] via-[#0B254D] to-[#081C3E] text-white p-5 sm:p-6 overflow-hidden">
              {/* Subtle Circular Emblem Watermark in Header */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.12]"
              >
                <img
                  src={watermarkUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-72 h-72 object-contain rounded-full"
                />
              </div>

              <div className="relative z-10 flex items-start gap-4">
                <div className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full border-2 border-[#E4B84A] bg-white p-0.5 shrink-0 shadow-md overflow-hidden flex items-center justify-center">
                  <SafeImage
                    src={logoSrc || COMPANY_LOGO_URL}
                    alt={bizTitle}
                    loading="eager"
                    fetchPriority="high"
                    className="w-full h-full object-contain rounded-full"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl sm:text-[22px] font-extrabold text-white leading-tight tracking-tight">
                    {bizTitle}
                  </h2>
                  <div className="h-[1.5px] w-full bg-gradient-to-r from-[#E4B84A]/80 via-[#E4B84A]/35 to-transparent my-2" />
                  {invoice.businessPhone && (
                    <p className="text-sm font-bold text-[#F5C542] tabular-nums">
                      {tr(lang, 'Ph', 'ఫోన్')}: {invoice.businessPhone}
                    </p>
                  )}
                  {invoice.businessAddress && (
                    <p className="text-xs sm:text-[13px] text-white/85 leading-relaxed mt-0.5">
                      {invoice.businessAddress}
                    </p>
                  )}
                </div>
              </div>

              {/* Bottom Summary Strip inside Navy Header */}
              <div className="relative z-10 mt-6 pt-3 flex items-end justify-between gap-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7DD3FC]">
                    {tr(lang, 'BILL / INVOICE', 'బిల్ / ఇన్‌వాయిస్')}
                  </p>
                  <p className="text-2xl font-extrabold text-white tracking-tight mt-0.5">
                    {invoice.invoiceNumber}
                  </p>
                  <p className="text-xs text-white/80 font-medium tabular-nums mt-0.5">
                    {invoiceDateSlash}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#F5C542]">
                    {tr(lang, 'BILL TOTAL', 'మొత్తం బిల్')}
                  </p>
                  <p className="text-2xl sm:text-[28px] font-extrabold text-[#F5C542] tabular-nums leading-tight mt-0.5">
                    {formatInrTwo(invoice.grandTotal)}
                  </p>
                  {isPaid ? (
                    <p className="text-xs font-bold text-[#34D399] mt-0.5">
                      {tr(lang, 'Paid in Full', 'పూర్తిగా చెల్లించబడింది')}
                    </p>
                  ) : isDue ? (
                    <p className="text-xs font-bold text-[#F5C542] tabular-nums mt-0.5">
                      {tr(lang, 'Due', 'బాకీ')}: {formatInrTwo(dueAmount)}
                    </p>
                  ) : (
                    <p className="text-xs font-bold text-rose-300 uppercase mt-0.5">
                      {invoice.paymentStatus}
                    </p>
                  )}
                </div>
              </div>
            </header>

            {/* 2. White Invoice Body with Centered Company Logo Watermark */}
            <div className="relative p-5 sm:p-6 bg-white">
              {/* Centered Subtle Circular Emblem Watermark */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
              >
                <img
                  src={watermarkUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-[300px] sm:w-[340px] max-w-[85%] h-auto object-contain opacity-[0.10] select-none"
                />
              </div>

              <div className="relative z-10 space-y-5">
                {/* Customer & Live Status */}
                <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#EFE8DC]">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#6B645B]">
                      {tr(lang, 'Customer', 'కస్టమర్')}
                    </p>
                    <p className="text-base sm:text-[17px] font-extrabold text-[#0B2241] mt-1 break-words">
                      {displayCustomerName}
                    </p>
                    {invoice.customerPhoneMasked && (
                      <p className="text-xs text-[#6B645B] tabular-nums mt-0.5">
                        {invoice.customerPhoneMasked}
                      </p>
                    )}
                    {invoice.customerAddress && (
                      <p className="text-xs text-[#6B645B] mt-0.5 leading-snug">
                        {invoice.customerAddress}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-medium text-[#6B645B]">
                      {tr(lang, 'Live Status', 'లైవ్ స్టేటస్')}
                    </p>
                    {isPaid ? (
                      <p className="text-base font-extrabold text-[#15803D] inline-flex items-center justify-end gap-1.5 mt-1">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{tr(lang, 'AMOUNT PAID', 'మొత్తం చెల్లించబడింది')}</span>
                      </p>
                    ) : isDue ? (
                      <p className="text-base font-extrabold text-[#B45309] inline-flex items-center justify-end gap-1.5 mt-1 tabular-nums">
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>
                          {tr(lang, 'DUE', 'బాకీ')} {formatInrTwo(dueAmount)}
                        </span>
                      </p>
                    ) : (
                      <p className="text-base font-extrabold text-rose-700 inline-flex items-center justify-end gap-1.5 mt-1 uppercase">
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>{invoice.paymentStatus}</span>
                      </p>
                    )}
                    <p className="text-xs font-medium text-[#6B645B] mt-0.5">
                      {tr(lang, 'Via', 'విధానం')} {displayMethod}
                    </p>
                  </div>
                </div>

                {/* Items in Bill */}
                <div className="pb-5 border-b border-[#EFE8DC]">
                  <p className="text-xs font-semibold text-[#5A5247] mb-3">
                    {tr(lang, 'Items in Bill', 'బిల్‌లోని వస్తువులు')} ({displayLines.length})
                  </p>
                  <div className="space-y-2.5">
                    {displayLines.map((line, idx) => (
                      <div
                        key={`${token}_line_${idx}`}
                        className="rounded-2xl border border-[#E7E0D3] bg-white/85 px-3.5 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-[#F2F5F9] border border-[#E2E8F0] flex items-center justify-center shrink-0">
                            <SlabThumbIcon />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm sm:text-[15px] font-bold text-[#0B2241] leading-snug">
                              {line.name}{' '}
                              {line.variant && (
                                <span className="font-medium text-[#6B645B]">
                                  ({line.variant})
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-[#6B645B] tabular-nums mt-0.5">
                              {line.qty} × {formatInrTwo(line.price)}
                            </p>
                          </div>
                        </div>
                        <p className="text-sm sm:text-[15px] font-extrabold text-[#0B2241] tabular-nums shrink-0">
                          {formatInrTwo(line.total)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Conditional Center Payment Card (DUE QR & Pay Buttons vs AMOUNT PAID Banner) */}
                {isDue && (
                  <div className="rounded-2xl border border-[#E8D5A8] bg-[#FDF6E4]/90 p-4 sm:p-5 space-y-4">
                    {!isOnline && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                        <WifiOff className="w-4 h-4 shrink-0" />
                        <span>
                          {tr(
                            lang,
                            'Network offline. Reconnect to sync live payment status.',
                            'ఇంటర్నెట్ ఆఫ్‌లైన్‌లో ఉంది. లైవ్ స్టేటస్ కోసం మళ్ళీ కనెక్ట్ అవ్వండి.',
                          )}
                        </span>
                      </div>
                    )}

                    {!upiEnabled ? (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            lang,
                            'UPI payments are currently disabled by the merchant. Please settle this invoice via Cash or Bank Transfer at the counter.',
                            'వ్యాపారి ప్రస్తుతం UPI చెల్లింపులను నిలిపివేశారు. దయచేసి నగదు లేదా బ్యాంక్ బదిలీ ద్వారా చెల్లించండి.',
                          )}
                        </span>
                      </div>
                    ) : (
                      <>
                        {/* QR + Due Instruction Side-by-Side */}
                        <div className="flex items-center gap-4">
                          <div className="w-[122px] h-[122px] sm:w-[136px] sm:h-[136px] rounded-2xl bg-white p-2 border border-[#EDE2C8] shadow-xs shrink-0 flex items-center justify-center">
                            {qrLoading ? (
                              <Loader2 className="w-6 h-6 animate-spin text-[#0B2241]" />
                            ) : upiQrUrl ? (
                              <img
                                src={upiQrUrl}
                                alt={`UPI QR for ${formatInrTwo(parsedPayAmount || dueAmount)}`}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain rounded-lg"
                              />
                            ) : (
                              <div className="text-center space-y-1.5 px-1">
                                <QrCode className="w-7 h-7 text-[#8C6A35] mx-auto" />
                                <button
                                  type="button"
                                  onClick={() => setQrRetryNonce((n) => n + 1)}
                                  className="text-[11px] font-bold text-[#0B2241] underline cursor-pointer"
                                >
                                  {tr(lang, 'Load QR', 'QR లోడ్')}
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xl sm:text-[22px] font-extrabold text-[#7C3A06] tabular-nums leading-tight">
                              {tr(lang, 'Due', 'బాకీ')}: {formatInrTwo(parsedPayAmount || dueAmount)}
                            </p>
                            <p className="text-sm text-[#78532A] leading-snug mt-1.5">
                              {tr(
                                lang,
                                'Scan QR or tap PhonePe / UPI below to pay',
                                'చెల్లించడానికి QR స్కాన్ చేయండి లేదా క్రింది PhonePe / UPI నొక్కండి',
                              )}
                            </p>
                            {qrError && (
                              <button
                                type="button"
                                onClick={() => setQrRetryNonce((n) => n + 1)}
                                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-rose-700 underline cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                {tr(lang, 'Retry QR', 'QR మళ్ళీ')}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Stacked Pill Action Buttons (Matching Screenshot) */}
                        <div className="flex flex-col items-stretch sm:items-start gap-2.5 pt-1">
                          {canDirectPay && !amountValidationError ? (
                            <a
                              href={activePortalPhonePeUri}
                              onClick={handlePortalUpiAnchorClick}
                              className="min-h-[46px] px-6 py-2.5 rounded-full bg-[#5F259F] hover:bg-[#4D1D82] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors sm:min-w-[240px]"
                            >
                              <Smartphone className="w-4 h-4 shrink-0" />
                              <span>{tr(lang, 'Pay with PhonePe', 'PhonePe ద్వారా చెల్లించండి')}</span>
                            </a>
                          ) : (
                            <span className="min-h-[46px] px-6 py-2.5 rounded-full bg-[#5F259F]/50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 sm:min-w-[240px]">
                              <Smartphone className="w-4 h-4 shrink-0" />
                              <span>{tr(lang, 'Pay with PhonePe', 'PhonePe ద్వారా చెల్లించండి')}</span>
                            </span>
                          )}

                          {canDirectPay && !amountValidationError ? (
                            <a
                              href={activePortalLaunchUri}
                              onClick={handlePortalUpiAnchorClick}
                              className="min-h-[46px] px-6 py-2.5 rounded-full bg-[#0B2241] hover:bg-[#13325E] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors sm:min-w-[240px]"
                            >
                              <span>
                                {tr(lang, 'Pay via GPay / Any UPI', 'GPay / ఏదైనా UPI ద్వారా చెల్లించండి')}
                              </span>
                            </a>
                          ) : (
                            <span className="min-h-[46px] px-6 py-2.5 rounded-full bg-[#0B2241]/50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 sm:min-w-[240px]">
                              <span>
                                {tr(lang, 'Pay via GPay / Any UPI', 'GPay / ఏదైనా UPI ద్వారా చెల్లించండి')}
                              </span>
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleSharePortalLink()}
                            className="min-h-[46px] px-6 py-2.5 rounded-full bg-white hover:bg-[#FFFBF0] text-[#7C3A06] border border-[#E5C67E] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer sm:min-w-[240px]"
                          >
                            {copiedField === 'link' ? (
                              <Check className="w-4 h-4 text-[#009966] shrink-0" />
                            ) : (
                              <Copy className="w-4 h-4 shrink-0" />
                            )}
                            <span>
                              {copiedField === 'link'
                                ? tr(lang, 'Payment Link Copied!', 'చెల్లింపు లింక్ కాపీ అయింది!')
                                : tr(lang, 'Share Payment Link', 'చెల్లింపు లింక్ షేర్ చేయండి')}
                            </span>
                          </button>
                        </div>

                        {noUpiAppNotice && (
                          <div className="rounded-xl bg-white/90 border border-amber-300 p-3 text-xs text-amber-950 space-y-1">
                            <p className="font-bold">
                              {tr(lang, 'No UPI app opened automatically', 'UPI యాప్ ఆటోమేటిక్‌గా తెరుచుకోలేదు')}
                            </p>
                            <p>
                              {tr(
                                lang,
                                'Scan the QR above from any UPI app or open More Payment Options below to copy the UPI ID.',
                                'పైనున్న QR స్కాన్ చేయండి లేదా క్రింది మరిన్ని ఎంపికల నుండి UPI ID కాపీ చేసి చెల్లించండి.',
                              )}
                            </p>
                          </div>
                        )}

                        {activeClaim && (
                          <div
                            className={`rounded-xl border p-3 text-xs space-y-1 ${
                              activeClaim.status === 'verified'
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                : activeClaim.status === 'failed' || activeClaim.status === 'cancelled'
                                ? 'bg-rose-50 border-rose-300 text-rose-900'
                                : 'bg-white border-amber-300 text-amber-950'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-extrabold inline-flex items-center gap-1.5">
                                {activeClaim.status === 'verified' ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                ) : activeClaim.status === 'failed' ||
                                  activeClaim.status === 'cancelled' ? (
                                  <XCircle className="w-4 h-4 text-rose-600" />
                                ) : (
                                  <Clock className="w-4 h-4 text-amber-600" />
                                )}
                                {activeClaim.status === 'verified'
                                  ? tr(lang, 'Payment Verified by Owner', 'యజమాని చెల్లింపు ధృవీకరించారు')
                                  : activeClaim.status === 'failed'
                                  ? tr(lang, 'Payment Marked Failed', 'చెల్లింపు విఫలమైనట్లు గుర్తించబడింది')
                                  : activeClaim.status === 'cancelled'
                                  ? tr(lang, 'Payment Claim Cancelled', 'చెల్లింపు రద్దు చేయబడింది')
                                  : tr(lang, 'Pending Owner Verification', 'యజమాని ధృవీకరణ పెండింగ్‌లో ఉంది')}
                              </span>
                              <span className="font-bold tabular-nums">
                                {formatInrTwo(activeClaim.amount)}
                              </span>
                            </div>
                            {activeClaim.referenceId && (
                              <p className="text-[11px] font-mono">
                                UTR / Ref: <strong>{activeClaim.referenceId}</strong>
                              </p>
                            )}
                          </div>
                        )}

                        {/* Clean Collapsible Disclosure for Partial Pay, Copy UPI ID, Save QR & UTR Submission */}
                        <details className="group pt-1 border-t border-[#E8D5A8]/80 no-print">
                          <summary className="list-none flex items-center justify-between py-2 text-xs font-bold text-[#7C3A06] cursor-pointer select-none">
                            <span>
                              {tr(
                                lang,
                                'More payment options / Submit UTR reference',
                                'మరిన్ని చెల్లింపు ఎంపికలు / UTR రిఫరెన్స్ పంపండి',
                              )}
                            </span>
                            <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
                          </summary>

                          <div className="pt-2.5 space-y-3">
                            {/* Partial / Custom Amount Input */}
                            <div className="rounded-xl bg-white border border-[#E7DCC4] p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="text-xs font-bold text-[#0B2241]">
                                  {tr(lang, 'Pay Full or Partial Amount', 'పూర్తి లేదా పాక్షిక మొత్తం')}
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPayAmountDirty(true);
                                      setPayAmountInput(dueAmount.toFixed(2));
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-[#0B2241] text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    {tr(lang, 'Full Due', 'పూర్తి బాకీ')}
                                  </button>
                                  {dueAmount >= 2 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPayAmountDirty(true);
                                        setPayAmountInput(
                                          (Math.round((dueAmount / 2) * 100) / 100).toFixed(2),
                                        );
                                      }}
                                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer hover:bg-slate-50"
                                    >
                                      50%
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="relative flex-1">
                                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                                    ₹
                                  </span>
                                  <input
                                    type="number"
                                    min={0.01}
                                    max={dueAmount}
                                    step="0.01"
                                    value={payAmountInput}
                                    onChange={(e) => {
                                      setPayAmountDirty(true);
                                      setPayAmountInput(e.target.value);
                                    }}
                                    className="w-full pl-7 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 tabular-nums text-sm font-extrabold text-[#0B2241]"
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={Boolean(amountValidationError)}
                                  onClick={() =>
                                    void handleCopyText(parsedPayAmount.toFixed(2), 'amount')
                                  }
                                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  {copiedField === 'amount' ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                                  )}
                                  {copiedField === 'amount'
                                    ? tr(lang, 'Copied', 'కాపీ')
                                    : tr(lang, 'Copy', 'కాపీ')}
                                </button>
                              </div>
                              {amountValidationError && (
                                <p className="text-[11px] font-semibold text-rose-600">
                                  {amountValidationError}
                                </p>
                              )}
                            </div>

                            {/* Individual UPI Apps */}
                            <div className="grid grid-cols-3 gap-1.5">
                              {SUPPORTED_UPI_APPS.map((app) => {
                                const href =
                                  dynamicUpiLinks.appLinks[app.id] || activePortalLaunchUri;
                                return canDirectPay && !amountValidationError ? (
                                  <a
                                    key={app.id}
                                    href={href}
                                    onClick={handlePortalUpiAnchorClick}
                                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg border border-[#E7DCC4] bg-white text-[11px] font-bold text-slate-700 hover:border-slate-400"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: app.accent }}
                                    />
                                    <span className="truncate">{app.short}</span>
                                  </a>
                                ) : (
                                  <span
                                    key={app.id}
                                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-400"
                                  >
                                    <span className="truncate">{app.short}</span>
                                  </span>
                                );
                              })}
                            </div>

                            {/* Utility Buttons */}
                            <div className="flex flex-wrap items-center gap-2">
                              {activeUpiId && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyText(activeUpiId, 'upi')}
                                  className="flex-1 min-w-[125px] min-h-[40px] py-2 px-3 rounded-xl border border-[#E7DCC4] bg-white text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 cursor-pointer"
                                >
                                  {copiedField === 'upi' ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5 text-[#0B2241]" />
                                  )}
                                  {copiedField === 'upi'
                                    ? tr(lang, 'UPI Copied!', 'UPI కాపీ!')
                                    : tr(lang, 'Copy UPI ID', 'UPI ID కాపీ')}
                                </button>
                              )}
                              {upiQrUrl && (
                                <button
                                  type="button"
                                  onClick={handleDownloadQr}
                                  className="flex-1 min-w-[125px] min-h-[40px] py-2 px-3 rounded-xl border border-[#E7DCC4] bg-white text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5 text-[#0B2241]" />
                                  {tr(lang, 'Save QR', 'QR సేవ్')}
                                </button>
                              )}
                              {activeUpiId && (
                                <button
                                  type="button"
                                  onClick={() => setPersonalSafeMode((v) => !v)}
                                  className="min-h-[40px] py-2 px-3 rounded-xl border border-[#E7DCC4] bg-white text-slate-700 text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
                                >
                                  <QrCode className="w-3.5 h-3.5 text-[#0B2241]" />
                                  {personalSafeMode ? 'Auto-Amount QR' : 'No-Amount QR'}
                                </button>
                              )}
                            </div>

                            {(parsedPayAmount || dueAmount) > 2000 &&
                              activeUpiId &&
                              isLikelyPersonalVpa(activeUpiId) && (
                                <p className="text-[11px] leading-snug text-amber-900 bg-white/80 border border-amber-200 rounded-lg px-2.5 py-1.5">
                                  {tr(
                                    lang,
                                    'Above ₹2,000: scan this QR live from screen or use the PhonePe / UPI buttons rather than uploading from phone gallery.',
                                    '₹2,000 కంటే ఎక్కువ: గ్యాలరీ నుండి కాకుండా నేరుగా స్కాన్ చేయండి లేదా PhonePe / UPI బటన్ వాడండి.',
                                  )}
                                </p>
                              )}

                            {/* UTR Submission Form */}
                            <div className="rounded-xl bg-white border border-[#E7DCC4] p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-bold text-[#0B2241]">
                                  {tr(
                                    lang,
                                    'Already paid? Submit 12-digit UTR for Owner Verification',
                                    'చెల్లించారా? ధృవీకరణ కోసం 12-అంకెల UTR పంపండి',
                                  )}
                                </p>
                                {upiLaunchedAt && (
                                  <span className="text-[10px] font-bold text-amber-700 inline-flex items-center gap-1">
                                    <Smartphone className="w-3 h-3" />
                                    {tr(lang, 'App launched', 'యాప్ తెరవబడింది')}
                                  </span>
                                )}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={claimRefInput}
                                  onChange={(e) => setClaimRefInput(e.target.value)}
                                  placeholder={tr(
                                    lang,
                                    '12-digit UTR / UPI Transaction ID *',
                                    '12-అంకెల UTR / UPI రిఫరెన్స్ *',
                                  )}
                                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono"
                                />
                                <input
                                  type="text"
                                  value={claimNotesInput}
                                  onChange={(e) => setClaimNotesInput(e.target.value)}
                                  placeholder={tr(
                                    lang,
                                    'Payer name / note (optional)',
                                    'చెల్లింపుదారు పేరు (ఐచ్ఛికం)',
                                  )}
                                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                                />
                              </div>
                              {claimError && (
                                <p className="text-[11px] font-semibold text-rose-600">
                                  {claimError}
                                </p>
                              )}
                              <button
                                type="button"
                                disabled={
                                  submittingClaim || Boolean(amountValidationError) || !isOnline
                                }
                                onClick={() => void handleSubmitPaymentClaim()}
                                className="w-full min-h-[42px] py-2 px-4 rounded-xl bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                              >
                                {submittingClaim ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                )}
                                {submittingClaim
                                  ? tr(lang, 'Submitting...', 'పంపబడుతోంది...')
                                  : tr(
                                      lang,
                                      `Submit ${formatInrTwo(parsedPayAmount || dueAmount)} UTR Reference`,
                                      `${formatInrTwo(parsedPayAmount || dueAmount)} UTR రిఫరెన్స్ సమర్పించండి`,
                                    )}
                              </button>
                            </div>
                          </div>
                        </details>
                      </>
                    )}
                  </div>
                )}

                {isPaid && (
                  <div className="rounded-2xl border border-[#A7DFC0] bg-[#E8F8EF]/90 px-4 py-4 sm:px-5 sm:py-5 flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full border-2 border-[#16A34A] text-[#16A34A] bg-white/70 flex items-center justify-center shrink-0">
                      <Check className="w-6 h-6 stroke-[2.5]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-lg font-extrabold text-[#166534] tracking-wide leading-tight">
                        {tr(lang, 'AMOUNT PAID', 'మొత్తం చెల్లించబడింది')}
                      </p>
                      <p className="text-sm font-semibold text-[#15803D] tabular-nums mt-0.5">
                        {tr(lang, 'Paid', 'చెల్లించినది')}{' '}
                        {formatInrTwo(amountPaidNum > 0 ? amountPaidNum : invoice.grandTotal)} ·{' '}
                        {displayMethod}
                      </p>
                      <p className="text-xs text-[#166534]/85 mt-0.5">
                        {tr(
                          lang,
                          'No pending balance due on this bill',
                          'ఈ బిల్‌లో ఎటువంటి బాకీ లేదు',
                        )}
                      </p>
                    </div>
                  </div>
                )}

                {isCancelledOrRefunded && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-4 flex items-center gap-3 text-rose-800">
                    <XCircle className="w-6 h-6 shrink-0" />
                    <div>
                      <p className="text-sm font-extrabold uppercase">
                        {invoice.paymentStatus}
                      </p>
                      <p className="text-xs mt-0.5">
                        {tr(
                          lang,
                          'This invoice is no longer active for payment.',
                          'ఈ ఇన్‌వాయిస్ చెల్లింపుకు యాక్టివ్‌గా లేదు.',
                        )}
                      </p>
                    </div>
                  </div>
                )}

                {/* Totals Breakdown */}
                <div className="pt-1 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-4 text-[#5A5247]">
                    <span>{tr(lang, 'Subtotal', 'ఉప మొత్తం')}</span>
                    <span className="font-medium tabular-nums">
                      {formatInrTwo(subtotalAmount)}
                    </span>
                  </div>

                  {discountAmount > 0 && (
                    <div className="flex items-center justify-between gap-4 text-[#5A5247]">
                      <span>{tr(lang, 'Discount', 'డిస్కౌంట్')}</span>
                      <span className="font-medium tabular-nums text-[#15803D]">
                        -{formatInrTwo(discountAmount)}
                      </span>
                    </div>
                  )}

                  {labourCharge > 0 && (
                    <div className="flex items-center justify-between gap-4 text-[#5A5247]">
                      <span>
                        {tr(lang, 'Labour Charges', 'కూలీ ఛార్జీలు')}
                        {totalPieceQty > 0
                          ? ` (${formatInrTwo(labourCharge / totalPieceQty)}/${tr(lang, 'pc', 'పీస్')})`
                          : ''}
                      </span>
                      <span className="font-medium tabular-nums">
                        +{formatInrTwo(labourCharge)}
                      </span>
                    </div>
                  )}

                  {autoCharge > 0 && (
                    <div className="flex items-center justify-between gap-4 text-[#5A5247]">
                      <span>{tr(lang, 'Auto / Transport', 'ఆటో / రవాణా')}</span>
                      <span className="font-medium tabular-nums">
                        +{formatInrTwo(autoCharge)}
                      </span>
                    </div>
                  )}

                  <div className="border-t border-[#EAE2D4] pt-3 mt-2 flex items-center justify-between gap-4">
                    <span className="text-lg font-extrabold text-[#0B2241]">
                      {tr(lang, 'Grand Total', 'మొత్తం బిల్')}
                    </span>
                    <span className="text-xl font-extrabold text-[#0B2241] tabular-nums">
                      {formatInrTwo(invoice.grandTotal)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 text-[#15803D] font-bold">
                    <span>{tr(lang, 'Amount Paid', 'చెల్లించిన మొత్తం')}</span>
                    <span className="tabular-nums">
                      {formatInrTwo(isPaid && amountPaidNum === 0 ? invoice.grandTotal : amountPaidNum)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 text-[#5A5247] font-semibold">
                    <span>{tr(lang, 'Pending Balance', 'మిగిలిన బాకీ')}</span>
                    <span
                      className={`tabular-nums ${
                        isDue ? 'text-[#B45309] font-extrabold' : 'text-[#5A5247]'
                      }`}
                    >
                      {formatInrTwo(isPaid ? 0 : dueAmount)}
                    </span>
                  </div>
                </div>

                {/* Verification Barcode Footer */}
                <div className="pt-5 border-t border-[#EFE8DC] text-center space-y-2">
                  <div className="flex justify-center">
                    <BarcodeGraphic
                      value={verifyCode}
                      height={50}
                      showValue
                      className="max-w-full"
                    />
                  </div>
                  <p className="text-xs text-[#6B645B] leading-relaxed">
                    {tr(lang, 'Verify Code', 'ధృవీకరణ కోడ్')}:{' '}
                    <span className="font-bold text-[#0B2241] font-mono">{verifyCode}</span> ·{' '}
                    {tr(lang, 'Scan at store to verify this bill', 'ఈ బిల్ ధృవీకరించడానికి స్టోర్‌లో స్కాన్ చేయండి')}
                  </p>
                </div>
              </div>
            </div>
          </article>

          {/* Branded Poster A4 Design — Shown ONLY at Print Time */}
          <div className="hidden print-only-area">
            <BrandedA4Invoice
              lang={lang}
              businessName={invoice.businessName}
              businessPhone={invoice.businessPhone}
              businessAddress={invoice.businessAddress}
              logoUrl={logoSrc}
              billNumber={invoice.invoiceNumber}
              createdAt={invoice.issuedAtIso || invoice.createdAt || new Date().toISOString()}
              customerName={invoice.customerName}
              customerMobile={invoice.customerPhoneMasked}
              customerAddress={invoice.customerAddress}
              paymentMethod={invoice.paymentMethod || (isPaid ? 'Cash' : 'Unpaid')}
              paymentStatus={isPaid ? 'paid' : invoice.paymentStatus}
              billStatus={isCancelledOrRefunded ? invoice.paymentStatus : 'active'}
              items={displayLines.map((l, idx) => ({
                id: `${token}_${idx}`,
                description: l.name,
                variant: l.variant,
                quantity: l.qty,
                rate: l.price,
                discount: 0,
                total: l.total,
              }))}
              subtotal={subtotalAmount}
              discountAmount={discountAmount}
              labourCharge={labourCharge}
              autoCharge={autoCharge}
              totalTax={0}
              grandTotal={invoice.grandTotal}
              amountPaid={isPaid && amountPaidNum === 0 ? invoice.grandTotal : amountPaidNum}
              pendingBalance={isPaid ? 0 : dueAmount}
              verificationBarcode={verifyCode}
              upiEnabled={upiEnabled}
              dueQrDataUrl={upiQrUrl}
              duePayeeName={invoice.upiName || invoice.businessName}
            />
          </div>
          </>
        ) : (
          /* === THERMAL SLIP 80MM VIEW === */
          <article className="max-w-[360px] mx-auto rounded-2xl bg-white border border-[#E5DDD0] shadow-[0_10px_28px_rgba(11,34,65,0.08)] p-5 font-mono text-xs text-[#0B2241] space-y-3 print-only-area">
            <div className="text-center space-y-1.5 pb-3 border-b border-dashed border-slate-300">
              <div className="w-12 h-12 mx-auto rounded-full border border-[#C8A44D] bg-white p-0.5 overflow-hidden">
                <SafeImage
                  src={logoSrc || COMPANY_LOGO_URL}
                  alt={bizTitle}
                  loading="eager"
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
              <p className="text-sm font-extrabold uppercase leading-tight">{bizTitle}</p>
              {invoice.businessPhone && (
                <p className="text-[11px] text-slate-600">Ph: {invoice.businessPhone}</p>
              )}
              {invoice.businessAddress && (
                <p className="text-[10px] text-slate-500 leading-snug">
                  {invoice.businessAddress}
                </p>
              )}
            </div>

            <div className="space-y-1 pb-3 border-b border-dashed border-slate-300 text-[11px]">
              <div className="flex justify-between">
                <span>Bill No:</span>
                <strong>{invoice.invoiceNumber}</strong>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{invoiceDateSlash}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer:</span>
                <span className="font-bold text-right">{displayCustomerName}</span>
              </div>
              <div className="flex justify-between">
                <span>Mode / Status:</span>
                <span className="font-bold">
                  {displayMethod} · {isPaid ? 'PAID' : isDue ? 'DUE' : invoice.paymentStatus.toUpperCase()}
                </span>
              </div>
            </div>

            <div className="space-y-2 pb-3 border-b border-dashed border-slate-300">
              <div className="flex justify-between font-bold text-[11px] text-slate-600">
                <span>ITEM</span>
                <span>AMT</span>
              </div>
              {displayLines.map((line, idx) => (
                <div key={`th_${idx}`} className="flex justify-between gap-2 text-[11px]">
                  <div className="min-w-0">
                    <p className="font-bold break-words">
                      {line.name}
                      {line.variant ? ` (${line.variant})` : ''}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {line.qty} × {formatInrTwo(line.price)}
                    </p>
                  </div>
                  <span className="font-bold tabular-nums shrink-0">
                    {formatInrTwo(line.total)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 pb-3 border-b border-dashed border-slate-300 text-[11px]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatInrTwo(subtotalAmount)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span className="tabular-nums">-{formatInrTwo(discountAmount)}</span>
                </div>
              )}
              {labourCharge > 0 && (
                <div className="flex justify-between">
                  <span>Labour</span>
                  <span className="tabular-nums">+{formatInrTwo(labourCharge)}</span>
                </div>
              )}
              {autoCharge > 0 && (
                <div className="flex justify-between">
                  <span>Auto/Transport</span>
                  <span className="tabular-nums">+{formatInrTwo(autoCharge)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-extrabold pt-1 border-t border-dashed border-slate-300">
                <span>GRAND TOTAL</span>
                <span className="tabular-nums">{formatInrTwo(invoice.grandTotal)}</span>
              </div>
              <div className="flex justify-between text-[#15803D] font-bold">
                <span>Paid</span>
                <span className="tabular-nums">
                  {formatInrTwo(isPaid && amountPaidNum === 0 ? invoice.grandTotal : amountPaidNum)}
                </span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Balance Due</span>
                <span className="tabular-nums">{formatInrTwo(isPaid ? 0 : dueAmount)}</span>
              </div>
            </div>

            {isDue && upiEnabled && (
              <div className="text-center space-y-2 pb-3 border-b border-dashed border-slate-300">
                <p className="font-extrabold text-[#B45309]">
                  SCAN TO PAY DUE {formatInrTwo(parsedPayAmount || dueAmount)}
                </p>
                {upiQrUrl && (
                  <img
                    src={upiQrUrl}
                    alt="UPI QR"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-36 h-36 mx-auto rounded-lg border border-slate-200 p-1 bg-white"
                  />
                )}
                {canDirectPay && !amountValidationError && (
                  <div className="flex flex-col gap-2 pt-1 no-print font-sans">
                    <a
                      href={activePortalPhonePeUri}
                      onClick={handlePortalUpiAnchorClick}
                      className="min-h-[42px] px-4 py-2 rounded-full bg-[#5F259F] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      {tr(lang, 'Pay with PhonePe', 'PhonePe ద్వారా చెల్లించండి')}
                    </a>
                    <a
                      href={activePortalLaunchUri}
                      onClick={handlePortalUpiAnchorClick}
                      className="min-h-[42px] px-4 py-2 rounded-full bg-[#0B2241] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      {tr(lang, 'Pay via GPay / Any UPI', 'GPay / ఏదైనా UPI')}
                    </a>
                  </div>
                )}
              </div>
            )}

            {isPaid && (
              <div className="text-center py-2 px-3 rounded-lg bg-[#E8F8EF] border border-[#A7DFC0] text-[#166534] font-extrabold">
                *** AMOUNT PAID IN FULL ***
              </div>
            )}

            <div className="text-center pt-1 space-y-1">
              <div className="flex justify-center">
                <BarcodeGraphic value={verifyCode} height={42} showValue />
              </div>
              <p className="text-[10px] text-slate-500">
                Thank you for your business!
              </p>
            </div>
          </article>
        )}

        {/* === COPYRIGHT FOOTER === */}
        <footer className="text-center text-xs text-[#6B645B] py-2 px-4 leading-relaxed">
          © {currentYear} {bizTitle}. {tr(lang, 'All Rights Reserved.', 'సర్వ హక్కులు ప్రత్యేకించబడినవి.')}
        </footer>
      </div>
    </div>
  );
}
