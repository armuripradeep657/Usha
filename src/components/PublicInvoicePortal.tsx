import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Printer,
  QrCode,
  Smartphone,
} from 'lucide-react';
import { db } from '../firebase';
import { APP_LOGO_URL } from '../constants/catalogSeed';
import type { PublicInvoice } from '../types';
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
import { AnimatedLogoWatermark } from './AnimatedLogoWatermark';
import { SafeImage } from './SafeImage';

interface PublicLine {
  name: string;
  variant?: string;
  qty: number;
  price: number;
  tax: number;
  total: number;
}

export function PublicInvoicePortal({ token }: { token: string }) {
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upiQrUrl, setUpiQrUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'upi' | 'amount' | null>(null);
  const [lang, setLang] = useState<AppLang>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('lang');
      if (param === 'te' || param === 'en') return param;
      const saved = window.localStorage.getItem('ucw_lang');
      if (saved === 'te') return 'te';
    }
    return 'en';
  });

  // Real-time subscription: updates automatically when the owner marks payment received!
  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = onSnapshot(
      doc(db, 'publicInvoices', token),
      async (snap) => {
        if (!snap.exists()) {
          setInvoice(null);
          setError(
            lang === 'te'
              ? 'ఇన్‌వాయిస్ లింక్ కనుగొనబడలేదు లేదా గడువు ముగిసింది.'
              : 'Invoice link not found or has expired.',
          );
          setLoading(false);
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

        setInvoice(data);
        setError(null);
        setLoading(false);

        const due = Number(data.pendingBalance ?? 0);
        if (data.upiId && due > 0) {
          const upiUri = `upi://pay?pa=${encodeURIComponent(data.upiId)}&pn=${encodeURIComponent(
            data.upiName || data.businessName,
          )}&am=${due.toFixed(2)}&cu=INR&tn=${encodeURIComponent(data.invoiceNumber)}`;
          try {
            const qr = await QRCode.toDataURL(upiUri, { width: 260, margin: 1 });
            setUpiQrUrl(qr);
          } catch {
            setUpiQrUrl('');
          }
        } else {
          setUpiQrUrl('');
        }
      },
      (err) => {
        setError(
          err instanceof Error
            ? err.message
            : tr(lang, 'Unable to load invoice.', 'ఇన్‌వాయిస్ లోడ్ కాలేదు.'),
        );
        setLoading(false);
      },
    );

    return () => unsub();
  }, [lang, token]);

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
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 shadow-lg">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white font-display">
            {tr(lang, 'Invoice Unavailable', 'ఇన్‌వాయిస్ అందుబాటులో లేదు')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {error || tr(lang, 'Invalid invoice link.', 'చెల్లని ఇన్‌వాయిస్ లింక్.')}
          </p>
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
  const dueAmount = Number(invoice.pendingBalance ?? 0);
  const isPaid = dueAmount <= 0.01 && invoice.paymentStatus === 'paid';
  const cleanUpiId = (invoice.upiId || '').trim();
  const upiQuery =
    cleanUpiId && dueAmount > 0
      ? `pa=${encodeURIComponent(cleanUpiId)}&pn=${encodeURIComponent(
          invoice.upiName || invoice.businessName,
        )}&am=${dueAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(
          `Bill ${invoice.invoiceNumber}`,
        )}`
      : '';

  const genericUpiUrl = upiQuery ? `upi://pay?${upiQuery}` : '';
  const phonePeUrl = upiQuery ? `phonepe://pay?${upiQuery}` : '';
  const gpayUrl = upiQuery ? `tez://upi/pay?${upiQuery}` : '';
  const paytmUrl = upiQuery ? `paytmmp://pay?${upiQuery}` : '';

  const handleDownloadQr = () => {
    if (!upiQrUrl) return;
    const a = document.createElement('a');
    a.href = upiQrUrl;
    a.download = `${invoice.invoiceNumber}-UPI-Due-${dueAmount.toFixed(0)}.png`;
    a.click();
  };

  const handleCopyText = async (text: string, field: 'upi' | 'amount') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-slate-950 py-8 px-4 relative">
      {/* Centered Animated Logo Watermark */}
      <AnimatedLogoWatermark src={logoSrc} />

      <div className="max-w-2xl mx-auto relative z-10 space-y-4">
        <div className="flex items-center justify-between gap-3 no-print">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {tr(lang, 'Verified Customer Invoice', 'ధృవీకరించబడిన కస్టమర్ ఇన్‌వాయిస్')} ·{' '}
            {invoice.invoiceNumber}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'te' ? 'en' : 'te'))}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold cursor-pointer"
            >
              {lang === 'te' ? 'తెలుగు' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A2240] text-white text-xs font-semibold hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {tr(lang, 'Print / Save PDF', 'ప్రింట్ / PDF సేవ్')}
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 shadow-xl overflow-hidden print-only-area">
          <div className="bg-[#0A2240] text-white p-6 flex flex-wrap items-center justify-between gap-4">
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
                {invoice.businessGstin && (
                  <p className="text-xs text-[#D4AF37]">
                    {tr(lang, 'GSTIN:', 'జీఎస్‌టీఐఎన్:')} {invoice.businessGstin}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-wider text-cyan-300 font-semibold">
                {tr(lang, 'Tax Invoice', 'ట్యాక్స్ ఇన్‌వాయిస్')}
              </p>
              <p className="text-lg font-bold font-mono-num">{invoice.invoiceNumber}</p>
              <p className="text-xs text-slate-300">
                {formatDateTime(invoice.issuedAtIso || invoice.createdAt)}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Live Payment Status Banner */}
            {isPaid ? (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-6 h-6 shrink-0" />
                  <div>
                    <p className="text-sm font-extrabold uppercase tracking-wide">
                      {tr(lang, 'PAID IN FULL', 'పూర్తిగా చెల్లించబడింది (PAID)')}
                    </p>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      {tr(lang, 'Paid via', 'చెల్లింపు విధానం:')}{' '}
                      {translatePaymentMethod(invoice.paymentMethod, lang)} ·{' '}
                      {formatCurrency(invoice.amountPaid ?? invoice.grandTotal)}
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-extrabold uppercase">
                  {tr(lang, 'PAID', 'చెల్లించబడింది')}
                </span>
              </div>
            ) : (
              dueAmount > 0 && (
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

                  {invoice.upiId ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                      {upiQrUrl && (
                        <div className="sm:col-span-5 flex flex-col items-center bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                          <img
                            src={upiQrUrl}
                            alt="UPI Payment QR"
                            className="w-40 h-40 rounded-lg"
                          />
                          <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-1 text-center break-all">
                            {invoice.upiId}
                          </p>
                          <button
                            type="button"
                            onClick={handleDownloadQr}
                            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] dark:text-cyan-400 hover:underline cursor-pointer no-print"
                          >
                            <Download className="w-3 h-3" />
                            {tr(lang, 'Save QR Image', 'QR చిత్రం సేవ్')}
                          </button>
                        </div>
                      )}

                      <div className="sm:col-span-7 space-y-2.5 no-print">
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
                          {tr(
                            lang,
                            'Pay directly using PhonePe, GPay, Paytm or any UPI App:',
                            'PhonePe, GPay, Paytm లేదా ఏదైనా UPI యాప్ ద్వారా చెల్లించండి:',
                          )}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <a
                            href={phonePeUrl}
                            className="py-2.5 px-3 rounded-xl bg-[#5F259F] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 shadow-sm"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            {tr(lang, 'PhonePe', 'PhonePe')}
                          </a>
                          <a
                            href={gpayUrl}
                            className="py-2.5 px-3 rounded-xl bg-[#1A73E8] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 shadow-sm"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            {tr(lang, 'Google Pay', 'GPay')}
                          </a>
                          <a
                            href={paytmUrl}
                            className="py-2.5 px-3 rounded-xl bg-[#00BAF2] text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 shadow-sm"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            {tr(lang, 'Paytm', 'Paytm')}
                          </a>
                        </div>

                        <a
                          href={genericUpiUrl}
                          className="w-full py-2.5 px-3 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 shadow-sm"
                        >
                          <QrCode className="w-4 h-4" />
                          {tr(
                            lang,
                            `Open Any UPI App (Pay ${formatCurrency(dueAmount)})`,
                            `ఏదైనా UPI యాప్ తెరవండి (${formatCurrency(dueAmount)})`,
                          )}
                        </a>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyText(cleanUpiId, 'upi')}
                            className="py-2 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            {copiedField === 'upi' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-slate-500" />
                            )}
                            {copiedField === 'upi'
                              ? tr(lang, 'UPI Copied!', 'UPI కాపీ అయింది!')
                              : tr(lang, 'Copy UPI ID', 'UPI ID కాపీ')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyText(dueAmount.toFixed(2), 'amount')}
                            className="py-2 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            {copiedField === 'amount' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-slate-500" />
                            )}
                            {copiedField === 'amount'
                              ? tr(lang, 'Amount Copied!', 'మొత్తం కాపీ అయింది!')
                              : tr(lang, `Copy ₹${dueAmount.toFixed(0)}`, `₹${dueAmount.toFixed(0)} కాపీ`)}
                          </button>
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {tr(
                            lang,
                            'Tip: If your UPI app restricts direct links, tap "Save QR Image" and use Scan from Gallery inside PhonePe/GPay, or pay directly to the copied UPI ID. Once owner marks received, this page turns PAID automatically.',
                            'సూచన: నేరుగా యాప్ తెరుచుకోకపోతే "QR చిత్రం సేవ్" నొక్కి PhonePe/GPay లో గ్యాలరీ నుండి స్కాన్ చేయండి లేదా UPI ID కాపీ చేసి చెల్లించండి. యజమాని అందినట్లు నమోదు చేయగానే ఈ బిల్ PAID గా మారుతుంది.',
                          )}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-rose-700 dark:text-rose-300">
                      {tr(
                        lang,
                        'Owner UPI ID is not configured yet. Please pay Cash or ask owner for UPI QR.',
                        'యజమాని UPI ID ఇంకా సెట్ చేయబడలేదు. దయచేసి నగదు లేదా యజమాని QR ద్వారా చెల్లించండి.',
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
                    ? translateStatus(invoice.paymentStatus, 'te')
                    : invoice.paymentStatus.toUpperCase()}
                </p>
                {invoice.paymentMethod && (
                  <p className="text-xs text-slate-500">
                    {tr(lang, 'Mode:', 'విధానం:')} {translatePaymentMethod(invoice.paymentMethod, lang)}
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
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <FileDown className="w-4 h-4 text-slate-400" />
                <span>
                  {tr(lang, 'Digital Verified Receipt', 'ధృవీకరించబడిన డిజిటల్ రసీదు')} ·{' '}
                  {invoice.verificationBarcode || invoice.invoiceNumber}
                </span>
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
                {(invoice.totalTax ?? 0) > 0 && (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>{tr(lang, 'GST Tax', 'జీఎస్‌టీ')}</span>
                    <span className="font-mono-num">{formatCurrency(invoice.totalTax)}</span>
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
                {dueAmount > 0 && (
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
  );
}
