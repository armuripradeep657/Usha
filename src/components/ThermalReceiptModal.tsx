import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bluetooth,
  CheckCircle2,
  Copy,
  FileDown,
  MessageSquare,
  Printer,
  Share2,
  Usb,
  X,
} from 'lucide-react';
import { COMPANY_LOGO_URL } from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import type { Bill, BillItem } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import {
  resolveAddress,
  resolveCompanyName,
  resolveCustomerName,
  resolveFooterMessage,
  resolveOwnerName,
  resolveProductName,
  tr,
  translateGstType,
  translatePaymentMethod,
  translateVariant,
} from '../utils/i18n';
import { generateInvoicePdf, generateThermalReceiptPdf } from '../utils/pdf';
import {
  buildEscPosPayload,
  printViaBluetooth,
  printViaWebUsb,
} from '../utils/thermalPrint';
import { SafeImage } from './SafeImage';

interface ThermalReceiptModalProps {
  bill: Bill | null;
  items: BillItem[];
  onClose: () => void;
}

export function ThermalReceiptModal({ bill, items, onClose }: ThermalReceiptModalProps) {
  const {
    bills,
    business,
    businessSettings,
    upiSettings,
    products,
    catalogLanguage,
    pushToast,
    sendBillMessage,
    recordPayment,
  } = useApp();
  const lang = catalogLanguage;
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>(
    businessSettings?.paperWidth || '80mm',
  );
  const [printingHardware, setPrintingHardware] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);

  // Live reactive bill from context so if owner marks paid inside modal, receipt updates immediately!
  const liveBill = bill ? bills.find((b) => b.id === bill.id) || bill : null;

  useEffect(() => {
    setPaperWidth(businessSettings?.paperWidth || '80mm');
  }, [businessSettings?.paperWidth]);

  useEffect(() => {
    if (!liveBill) return;
    let active = true;
    const isDue = liveBill.pendingBalance > 0;
    if (!isDue) {
      setQrDataUrl('');
      return;
    }

    if (upiSettings?.upiId?.trim()) {
      const qrText = `upi://pay?pa=${encodeURIComponent(upiSettings.upiId.trim())}&pn=${encodeURIComponent(
        upiSettings.accountHolderName || resolveOwnerName(business?.proprietor, lang),
      )}&am=${liveBill.pendingBalance.toFixed(2)}&cu=INR&tn=${encodeURIComponent(liveBill.billNumber)}`;
      QRCode.toDataURL(qrText, { width: 170, margin: 1 })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) setQrDataUrl('');
        });
    } else if (upiSettings?.uploadedQrDataUrl) {
      setQrDataUrl(upiSettings.uploadedQrDataUrl);
    } else {
      const portalUrl = `${window.location.origin}/?invoice=${liveBill.publicToken}${
        lang === 'te' ? '&lang=te' : ''
      }`;
      QRCode.toDataURL(portalUrl, { width: 170, margin: 1 })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) setQrDataUrl('');
        });
    }

    return () => {
      active = false;
    };
  }, [liveBill, business?.proprietor, lang, upiSettings]);

  if (!liveBill) return null;

  const isDue = liveBill.pendingBalance > 0;
  const showLogo = businessSettings?.showThermalLogo ?? true;
  const showQr = (businessSettings?.showQrCode ?? true) && isDue;
  const bizName = resolveCompanyName(business?.name, lang);
  const ownerName = resolveOwnerName(business?.proprietor, lang);
  const bizAddress = resolveAddress(business?.address, lang);
  const shareUrl = `${window.location.origin}/?invoice=${liveBill.publicToken}${
    lang === 'te' ? '&lang=te' : ''
  }`;

  const handleHardwarePrint = async (mode: 'usb' | 'bluetooth') => {
    setPrintingHardware(true);
    try {
      const payload = buildEscPosPayload(
        liveBill,
        items,
        business,
        {
          ...(businessSettings || {
            id: 'default_settings',
            businessId: liveBill.businessId,
            ownerUid: liveBill.ownerUid,
            authorizedUids: liveBill.authorizedUids,
            fontSize: 'md',
            showLogo: true,
            showQrCode: true,
          }),
          paperWidth,
        },
        lang,
        products,
      );
      if (mode === 'usb') {
        await printViaWebUsb(payload);
        pushToast({
          type: 'success',
          title: tr(lang, 'Sent receipt to USB thermal printer', 'USB థర్మల్ ప్రింటర్‌కు పంపబడింది'),
        });
      } else {
        await printViaBluetooth(payload);
        pushToast({
          type: 'success',
          title: tr(
            lang,
            'Sent receipt to Bluetooth thermal printer',
            'బ్లూటూత్ థర్మల్ ప్రింటర్‌కు పంపబడింది',
          ),
        });
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: `${mode.toUpperCase()} ${tr(lang, 'Print Failed', 'ప్రింట్ విఫలమైంది')}`,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setPrintingHardware(false);
    }
  };

  const handleDispatch = async (channel: 'whatsapp' | 'sms') => {
    if (!liveBill.customerMobile) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Customer mobile required', 'కస్టమర్ మొబైల్ నంబర్ అవసరం'),
        message: tr(
          lang,
          'Add a customer mobile number on the bill to send via WhatsApp or SMS.',
          'వాట్సాప్ లేదా SMS పంపడానికి బిల్‌పై కస్టమర్ మొబైల్ నంబర్ నమోదు చేయండి.',
        ),
      });
      return;
    }
    const body =
      lang === 'te'
        ? isDue
          ? `నమస్తే ${resolveCustomerName(liveBill.customerName, 'te')}, ${bizName} బిల్ నం: ${
              liveBill.billNumber
            }. మొత్తం: ₹${liveBill.grandTotal.toFixed(2)}, బాకీ: ₹${liveBill.pendingBalance.toFixed(
              2,
            )}. PhonePe / UPI ద్వారా చెల్లించడానికి మరియు బిల్ చూడటానికి లింక్: ${shareUrl}`
          : `నమస్తే ${resolveCustomerName(liveBill.customerName, 'te')}, ${bizName} బిల్ నం: ${
              liveBill.billNumber
            } (₹${liveBill.grandTotal.toFixed(2)}) పూర్తిగా చెల్లించబడింది. రసీదు చూడండి: ${shareUrl}`
        : isDue
        ? `Namaste ${liveBill.customerName}, ${bizName} Bill ${liveBill.billNumber}: Total Rs.${liveBill.grandTotal.toFixed(
            2,
          )}, Balance Due: Rs.${liveBill.pendingBalance.toFixed(
            2,
          )}. View bill & pay via PhonePe / UPI: ${shareUrl}`
        : `Namaste ${liveBill.customerName}, thank you for visiting ${bizName}. Bill ${liveBill.billNumber} (Rs.${liveBill.grandTotal.toFixed(
            2,
          )}) is PAID. View receipt: ${shareUrl}`;

    try {
      const res = await sendBillMessage(channel, liveBill.customerMobile, liveBill, body);
      if (res.shareUrl) {
        window.location.assign(res.shareUrl);
      }
      pushToast({
        type: 'success',
        title:
          channel === 'whatsapp'
            ? tr(lang, 'WhatsApp invoice prepared', 'వాట్సాప్ ఇన్‌వాయిస్ సిద్ధమైంది')
            : tr(lang, 'SMS notification prepared', 'SMS సందేశం సిద్ధమైంది'),
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Message failed', 'సందేశం పంపడం విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleMarkPaid = async (method: 'Cash' | 'UPI') => {
    if (!isDue) return;
    setMarkingPaid(true);
    try {
      await recordPayment(liveBill.id, liveBill.pendingBalance, method);
    } finally {
      setMarkingPaid(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="max-w-3xl w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3">
            <h3 className="font-bold text-slate-900 dark:text-white font-display">
              {tr(lang, 'Receipt & Invoice', 'రసీదు & ఇన్‌వాయిస్')} — {liveBill.billNumber}
            </h3>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
              {(['58mm', '80mm'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setPaperWidth(w)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    paperWidth === w
                      ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang === 'te' ? (w === '58mm' ? '58మిమీ' : '80మిమీ') : w}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Thermal Paper Preview */}
          <div className="md:col-span-7 bg-slate-100 dark:bg-slate-950 rounded-xl p-4 flex justify-center overflow-x-auto">
            <div
              className={`bg-white text-black p-4 shadow-md border border-slate-200 print-only-area font-mono-num ${
                paperWidth === '58mm'
                  ? 'w-[230px] text-[11px] thermal-paper-58mm'
                  : 'w-[310px] text-xs thermal-paper-80mm'
              }`}
            >
              <div className="text-center space-y-1 border-b border-dashed border-slate-400 pb-2.5">
                {showLogo && (
                  <SafeImage
                    src={business?.logoUrl || COMPANY_LOGO_URL}
                    alt={bizName}
                    className="w-12 h-12 rounded-lg object-cover mx-auto mb-1"
                  />
                )}
                <p className="font-bold text-sm tracking-wide">{bizName}</p>
                <p className="text-[10px]">
                  {tr(lang, 'Prop:', 'ప్రొప్రైటర్:')} {ownerName}
                </p>
                {bizAddress && <p className="text-[10px]">{bizAddress}</p>}
                {business?.phone && (
                  <p className="text-[10px]">
                    {tr(lang, 'Ph:', 'ఫోన్:')} {business.phone}
                  </p>
                )}
                {business?.gstin && (
                  <p className="text-[10px]">
                    {tr(lang, 'GSTIN:', 'జీఎస్‌టీఐఎన్:')} {business.gstin}
                  </p>
                )}
              </div>

              <div className="py-2 space-y-0.5 text-[11px] border-b border-dashed border-slate-400">
                <div className="flex justify-between">
                  <span>{tr(lang, 'Bill:', 'బిల్ నం:')}</span>
                  <span className="font-bold">{liveBill.billNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>{tr(lang, 'Date:', 'తేదీ:')}</span>
                  <span>{formatDateTime(liveBill.createdAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{tr(lang, 'Customer:', 'కస్టమర్:')}</span>
                  <span className="font-semibold text-right">
                    {resolveCustomerName(liveBill.customerName, lang)}
                  </span>
                </div>
                {liveBill.customerMobile && (
                  <div className="flex justify-between">
                    <span>{tr(lang, 'Mobile:', 'మొబైల్:')}</span>
                    <span>{liveBill.customerMobile}</span>
                  </div>
                )}
              </div>

              <div className="py-2 space-y-1.5 border-b border-dashed border-slate-400">
                {items.map((it) => {
                  const itemTitle = resolveProductName(
                    {
                      productId: it.productId,
                      productCode: it.productCode,
                      productName: it.productName,
                    },
                    products,
                    lang,
                  );
                  const varTitle = it.variantLabel
                    ? ` (${translateVariant(it.variantLabel, lang)})`
                    : '';
                  return (
                    <div key={it.id}>
                      <div className="font-semibold">
                        {itemTitle}
                        {varTitle}
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span>
                          {it.quantity} × {formatCurrency(it.unitPrice)}
                        </span>
                        <span>{formatCurrency(it.lineTotal)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="py-2 space-y-1 text-[11px] border-b border-dashed border-slate-400">
                <div className="flex justify-between">
                  <span>{tr(lang, 'Subtotal', 'సబ్‌టోటల్')}</span>
                  <span>{formatCurrency(liveBill.subtotal)}</span>
                </div>
                {liveBill.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>{tr(lang, 'Discount', 'డిస్కౌంట్')}</span>
                    <span>-{formatCurrency(liveBill.discountAmount)}</span>
                  </div>
                )}
                {liveBill.totalTax > 0 && (
                  <div className="flex justify-between">
                    <span>
                      {tr(lang, 'GST', 'జీఎస్‌టీ')} ({translateGstType(liveBill.gstType, lang)})
                    </span>
                    <span>{formatCurrency(liveBill.totalTax)}</span>
                  </div>
                )}
                {(liveBill.autoCharge || 0) > 0 && (
                  <div className="flex justify-between">
                    <span>{tr(lang, 'Auto / Transport', 'రవాణా ఛార్జ్')}</span>
                    <span>{formatCurrency(liveBill.autoCharge)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-300">
                  <span>{tr(lang, 'GRAND TOTAL', 'మొత్తం బిల్')}</span>
                  <span>{formatCurrency(liveBill.grandTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>
                    {tr(lang, 'Paid', 'చెల్లించినది')} (
                    {translatePaymentMethod(liveBill.paymentMethod, lang)})
                  </span>
                  <span>{formatCurrency(liveBill.amountPaid)}</span>
                </div>
                {isDue && (
                  <div className="flex justify-between font-bold text-rose-700">
                    <span>{tr(lang, 'Balance Due', 'బాకీ మొత్తం')}</span>
                    <span>{formatCurrency(liveBill.pendingBalance)}</span>
                  </div>
                )}
              </div>

              {!isDue ? (
                <div className="mt-2.5 py-1.5 border-2 border-emerald-700 text-emerald-800 text-center font-extrabold text-xs tracking-wider rounded">
                  ✓ {tr(lang, 'PAID IN FULL', 'చెల్లించబడింది (PAID)')}
                </div>
              ) : (
                showQr &&
                qrDataUrl && (
                  <div className="pt-2.5 text-center">
                    <img
                      src={qrDataUrl}
                      alt={tr(lang, 'UPI Payment QR', 'యూపీఐ చెల్లింపు QR')}
                      className="w-28 h-28 mx-auto"
                    />
                    <p className="text-[10px] font-bold text-black mt-1">
                      {tr(
                        lang,
                        `Scan to Pay Due: ${formatCurrency(liveBill.pendingBalance)}`,
                        `బాకీ చెల్లించడానికి స్కాన్: ${formatCurrency(liveBill.pendingBalance)}`,
                      )}
                    </p>
                    {upiSettings?.upiId && (
                      <p className="text-[9px] text-slate-600">{upiSettings.upiId}</p>
                    )}
                  </div>
                )
              )}

              <p className="text-center text-[10px] mt-3 pt-2 border-t border-dashed border-slate-400">
                {resolveFooterMessage(businessSettings?.footerMessage, lang)}
              </p>
            </div>
          </div>

          {/* Actions Column */}
          <div className="md:col-span-5 space-y-2.5 no-print">
            {isDue && (
              <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {tr(lang, 'Owner Payment Confirmation', 'చెల్లింపు నిర్ధారణ')}:{' '}
                  {formatCurrency(liveBill.pendingBalance)}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={markingPaid}
                    onClick={() => void handleMarkPaid('Cash')}
                    className="py-2 px-2 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {tr(lang, 'Paid Cash', 'నగదు చెల్లింపు')}
                  </button>
                  <button
                    type="button"
                    disabled={markingPaid}
                    onClick={() => void handleMarkPaid('UPI')}
                    className="py-2 px-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-bold flex items-center justify-center gap-1 hover:opacity-95 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {tr(lang, 'Paid UPI', 'UPI చెల్లింపు')}
                  </button>
                </div>
              </div>
            )}

            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {tr(lang, 'Print & Export', 'ప్రింట్ & ఎక్స్‌పోర్ట్')}
            </p>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-2 hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {tr(
                lang,
                `Browser Print (${paperWidth} Thermal)`,
                `బ్రౌజర్ ప్రింట్ (${paperWidth === '58mm' ? '58మిమీ' : '80మిమీ'} థర్మల్)`,
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                generateThermalReceiptPdf(
                  liveBill,
                  items,
                  business,
                  {
                    ...(businessSettings || {
                      id: 'default_settings',
                      businessId: liveBill.businessId,
                      ownerUid: liveBill.ownerUid,
                      authorizedUids: liveBill.authorizedUids,
                      fontSize: 'md',
                      showLogo: true,
                      showQrCode: true,
                    }),
                    paperWidth,
                  },
                  lang,
                  products,
                  upiSettings,
                )
              }
              className="w-full py-2.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FileDown className="w-4 h-4 text-cyan-500" />
              {tr(
                lang,
                `Download Thermal PDF (${paperWidth})`,
                `థర్మల్ PDF డౌన్‌లోడ్ (${paperWidth === '58mm' ? '58మిమీ' : '80మిమీ'})`,
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                generateInvoicePdf(
                  liveBill,
                  items,
                  business,
                  businessSettings,
                  lang,
                  products,
                  upiSettings,
                )
              }
              className="w-full py-2.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FileDown className="w-4 h-4 text-indigo-500" />
              {tr(lang, 'Download A4 Tax Invoice PDF', 'A4 ట్యాక్స్ ఇన్‌వాయిస్ PDF డౌన్‌లోడ్')}
            </button>

            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 pt-2">
              {tr(lang, 'Direct Thermal Hardware', 'నేరుగా థర్మల్ ప్రింటర్')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={printingHardware}
                onClick={() => void handleHardwarePrint('usb')}
                className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Usb className="w-3.5 h-3.5" />
                {tr(lang, 'USB Printer', 'USB ప్రింటర్')}
              </button>
              <button
                type="button"
                disabled={printingHardware}
                onClick={() => void handleHardwarePrint('bluetooth')}
                className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bluetooth className="w-3.5 h-3.5" />
                {tr(lang, 'Bluetooth', 'బ్లూటూత్')}
              </button>
            </div>

            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 pt-2">
              {tr(lang, 'Share Bill & Payment Link', 'బిల్ & చెల్లింపు లింక్ షేర్')}
            </p>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareUrl);
                  pushToast({
                    type: 'success',
                    title: tr(lang, 'Payment & Bill link copied', 'బిల్ & చెల్లింపు లింక్ కాపీ అయింది'),
                  });
                } catch {
                  pushToast({ type: 'info', title: tr(lang, 'Link', 'లింక్'), message: shareUrl });
                }
              }}
              className="w-full py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Copy className="w-4 h-4 text-slate-500" />
              {tr(lang, 'Copy Customer Bill & Pay Link', 'కస్టమర్ బిల్ & చెల్లింపు లింక్ కాపీ')}
            </button>
            <button
              type="button"
              onClick={() => void handleDispatch('whatsapp')}
              className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-2 hover:bg-emerald-700 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              {tr(lang, 'Send on WhatsApp', 'వాట్సాప్‌లో పంపండి')}
            </button>
            <button
              type="button"
              onClick={() => void handleDispatch('sms')}
              className="w-full py-2.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-sky-500" />
              {tr(lang, 'Send SMS Notification', 'SMS నోటిఫికేషన్ పంపండి')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
