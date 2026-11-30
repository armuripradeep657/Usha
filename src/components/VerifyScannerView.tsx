import { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileDown,
  Printer,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Bill } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import {
  resolveCustomerName,
  resolveProductName,
  tr,
  translateStatus,
  translateVariant,
} from '../utils/i18n';
import { generateInvoicePdf } from '../utils/pdf';
import { BarcodeGraphic } from './BarcodeGraphic';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface VerifyScannerViewProps {
  onPrintReceipt: (bill: Bill) => void;
}

export function VerifyScannerView({ onPrintReceipt }: VerifyScannerViewProps) {
  const { bills, billItems, products, business, businessSettings, upiSettings, catalogLanguage } =
    useApp();
  const lang = catalogLanguage;
  const [queryText, setQueryText] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const matchedBill = useMemo(() => {
    const raw = queryText.trim();
    if (!raw) return null;

    let tokenCandidate = raw;
    try {
      if (raw.includes('invoice=')) {
        const parsed = new URL(raw);
        tokenCandidate = parsed.searchParams.get('invoice') || raw;
      }
    } catch {
      // ignore URL parse failure
    }

    const q = tokenCandidate.toLowerCase();
    return (
      bills.find(
        (b) =>
          b.billNumber.toLowerCase() === q ||
          b.publicToken.toLowerCase() === q ||
          (b.verificationBarcode || '').toLowerCase() === q ||
          b.id.toLowerCase() === q,
      ) || null
    );
  }, [bills, queryText]);

  const matchedItems = useMemo(
    () => (matchedBill ? billItems.filter((i) => i.billId === matchedBill.id) : []),
    [billItems, matchedBill],
  );

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#1D4ED8] dark:text-cyan-400" />
              {tr(lang, 'Invoice & Receipt Verification Scanner', 'ఇన్‌వాయిస్ & రసీదు తనిఖీ స్కానర్')}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {tr(
                lang,
                'Scan the QR code or barcode on any printed thermal receipt or A4 invoice, or type the Bill Number (e.g. UCW-1001) to verify authenticity in real time.',
                'ప్రింట్ చేసిన థర్మల్ రసీదు లేదా A4 ఇన్‌వాయిస్‌పై ఉన్న QR కోడ్ / బార్‌కోడ్‌ను స్కాన్ చేయండి లేదా బిల్ నంబర్ (ఉదా. UCW-1001) నమోదు చేసి తనిఖీ చేయండి.',
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={tr(
                lang,
                'Enter Bill # (UCW-...), verification code, or paste invoice URL...',
                'బిల్ నంబర్ (UCW-...), వెరిఫికేషన్ కోడ్ లేదా లింక్ నమోదు చేయండి...',
              )}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            {tr(lang, 'Scan Receipt QR / Barcode', 'రసీదు QR / బార్‌కోడ్ స్కాన్')}
          </button>
        </div>

        {bills.length > 0 && !queryText.trim() && (
          <div className="pt-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              {tr(lang, 'Quick Verify Recent Bills', 'ఇటీవలి బిల్లుల తక్షణ తనిఖీ')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {bills.slice(0, 6).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setQueryText(b.billNumber)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-semibold hover:border-cyan-500 cursor-pointer"
                >
                  {b.billNumber}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {queryText.trim() && !matchedBill && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-6 flex items-center gap-3 text-rose-700 dark:text-rose-300">
          <ShieldAlert className="w-6 h-6 shrink-0" />
          <div>
            <p className="text-sm font-bold">
              {tr(lang, 'No Matching Official Invoice Found', 'సరిపోయే అధికారిక ఇన్‌వాయిస్ కనుగొనబడలేదు')}
            </p>
            <p className="text-xs mt-0.5">
              &ldquo;{queryText}&rdquo;{' '}
              {tr(
                lang,
                'does not match any active or archived record in this cloud ledger.',
                'ఈ క్లౌడ్ ఖాతాలో ఏ యాక్టివ్ లేదా ఆర్కైవ్ రికార్డుతో సరిపోలలేదు.',
              )}
            </p>
          </div>
        </div>
      )}

      {matchedBill && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                  matchedBill.billStatus === 'active' && !matchedBill.isDeleted
                    ? 'bg-emerald-500/15 text-emerald-600'
                    : 'bg-amber-500/15 text-amber-600'
                }`}
              >
                {matchedBill.billStatus === 'active' ? (
                  <ShieldCheck className="w-6 h-6" />
                ) : (
                  <ShieldAlert className="w-6 h-6" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-base font-bold text-[#0A2240] dark:text-white font-display">
                    {matchedBill.billNumber}
                  </h4>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <CheckCircle2 className="w-3 h-3" />
                    {tr(lang, 'Verified Genuine', 'ధృవీకరించబడింది')}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {tr(lang, 'Issued', 'జారీ చేసిన తేదీ')} {formatDateTime(matchedBill.createdAt)} ·{' '}
                  {tr(lang, 'Billed by', 'బిల్ తయారు చేసినది:')} {matchedBill.createdByName}
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onPrintReceipt(matchedBill)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {tr(lang, 'Thermal Receipt', 'థర్మల్ రసీదు')}
              </button>
              <button
                type="button"
                onClick={() =>
                  generateInvoicePdf(
                    matchedBill,
                    matchedItems,
                    business,
                    businessSettings,
                    lang,
                    products,
                    upiSettings,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                {tr(lang, 'Download PDF', 'PDF డౌన్‌లోడ్')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <span className="text-slate-400 block">{tr(lang, 'Customer', 'కస్టమర్')}</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {resolveCustomerName(matchedBill.customerName, lang)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <span className="text-slate-400 block">{tr(lang, 'Grand Total', 'మొత్తం బిల్')}</span>
              <span className="font-bold font-mono-num text-[#0A2240] dark:text-cyan-400">
                {formatCurrency(matchedBill.grandTotal)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <span className="text-slate-400 block">{tr(lang, 'Paid / Due', 'చెల్లింపు / బాకీ')}</span>
              <span className="font-bold font-mono-num">
                {formatCurrency(matchedBill.amountPaid)} /{' '}
                {formatCurrency(matchedBill.pendingBalance)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <span className="text-slate-400 block">{tr(lang, 'Status', 'స్థితి')}</span>
              <span className="font-bold uppercase">
                {matchedBill.isDeleted
                  ? tr(lang, 'In Recycle Bin', 'రీసైకిల్ బిన్‌లో ఉంది')
                  : translateStatus(
                      matchedBill.billStatus !== 'active'
                        ? matchedBill.billStatus
                        : matchedBill.paymentStatus,
                      lang,
                    )}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                {tr(lang, 'Slip Verification Barcode', 'స్లిప్ తనిఖీ బార్‌కోడ్')}
              </span>
              <span className="text-sm font-mono font-bold text-[#0A2240] dark:text-cyan-300">
                {matchedBill.verificationBarcode || matchedBill.billNumber}
              </span>
            </div>
            <BarcodeGraphic
              value={matchedBill.verificationBarcode || matchedBill.billNumber}
              height={36}
              className="border border-slate-200"
            />
          </div>

          <div className="space-y-1.5 text-xs">
            <p className="font-bold text-slate-500 uppercase tracking-wider text-[11px]">
              {tr(lang, 'Verified Line Items', 'ధృవీకరించబడిన వస్తువులు')} ({matchedItems.length})
            </p>
            {matchedItems.map((it) => (
              <div
                key={it.id}
                className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800"
              >
                <span>
                  {resolveProductName(
                    { productId: it.productId, productCode: it.productCode, productName: it.productName },
                    products,
                    lang,
                  )}{' '}
                  {it.variantLabel ? `(${translateVariant(it.variantLabel, lang)})` : ''} ×{' '}
                  {it.quantity}
                </span>
                <span className="font-mono-num font-bold">{formatCurrency(it.lineTotal)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={(code) => setQueryText(code)}
      />
    </div>
  );
}
