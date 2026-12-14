import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bluetooth,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Phone,
  Printer,
  Receipt,
  Share2,
  Smartphone,
  Usb,
  X,
} from 'lucide-react';
import { COMPANY_LOGO_URL, WATERMARK_EMBLEM_URL } from '../constants/catalogSeed';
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
  translatePaymentMethod,
  translateStatus,
  translateVariant,
} from '../utils/i18n';
import {
  buildCustomerInvoiceUrl,
  isCustomerLinkPrivateDev,
  normalizeToPublicOrigin,
  probeVerifiedPublicOrigin,
  subscribePublicOriginChange,
} from '../utils/publicUrl';
import {
  generateBillShareImage,
  generateInvoicePdf,
  generateThermalReceiptPdf,
} from '../utils/pdf';
import {
  buildEscPosPayload,
  printViaBluetooth,
  printViaWebUsb,
} from '../utils/thermalPrint';
import {
  buildUpiPaymentLinks,
  normalizeUpiId,
  watchForNoUpiApp,
} from '../utils/upi';
import { BarcodeGraphic } from './BarcodeGraphic';
import { BrandedA4Invoice } from './BrandedA4Invoice';
import { PublicInvoicePortal } from './PublicInvoicePortal';
import { SafeImage } from './SafeImage';
import { UpiPaymentModal } from './UpiPaymentModal';

interface ThermalReceiptModalProps {
  bill: Bill | null;
  items: BillItem[];
  justCreated?: boolean;
  onClose: () => void;
}

function normalizeWhatsAppPhone(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return '';
  const digits = cleaned.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (cleaned.startsWith('+')) return `+${digits}`;
  return `+${digits}`;
}

function isValidWhatsAppPhone(raw: string): boolean {
  const digits = raw.replace(/[^\d]/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

function formatPrettyIndianPhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length >= 10) {
    const last10 = digits.slice(-10);
    return `+91 ${last10.slice(0, 5)} ${last10.slice(5)}`;
  }
  return raw;
}

export function ThermalReceiptModal({
  bill,
  items,
  justCreated = false,
  onClose,
}: ThermalReceiptModalProps) {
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
    ensurePublicInvoice,
    updateBusinessSettings,
    isAdmin,
  } = useApp();

  const lang = catalogLanguage;
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [previewTab, setPreviewTab] = useState<'a4' | 'thermal'>('a4');
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>(
    businessSettings?.paperWidth || '80mm',
  );
  const [printingHardware, setPrintingHardware] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [previewPortalOpen, setPreviewPortalOpen] = useState(false);
  const [originVersion, setOriginVersion] = useState(0);
  const [showPublicUrlInput, setShowPublicUrlInput] = useState(false);
  const [publicUrlDraft, setPublicUrlDraft] = useState(businessSettings?.publicAppUrl || '');
  const [savingPublicUrl, setSavingPublicUrl] = useState(false);

  // Unified WhatsApp Share & Preview controls
  const [phoneInput, setPhoneInput] = useState('');
  const [waMode, setWaMode] = useState<'thankyou' | 'itemized'>('thankyou');
  const [showWaPreview, setShowWaPreview] = useState(false);
  const [renderingPng, setRenderingPng] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'wa' | 'link' | 'upi' | 'amount' | null>(null);
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const [upiModalOpen, setUpiModalOpen] = useState(false);

  // Live reactive bill from context so marking paid updates receipt & A4 preview immediately
  const liveBill = bill ? bills.find((b) => b.id === bill.id) || bill : null;

  useEffect(() => {
    setPaperWidth(businessSettings?.paperWidth || '80mm');
  }, [businessSettings?.paperWidth]);

  useEffect(() => {
    if (!liveBill) return;
    setPhoneInput(liveBill.customerMobile || '');
    setWaMode('thankyou');
    setShowWaPreview(false);
    setPrintMenuOpen(false);
  }, [liveBill?.id]);

  useEffect(() => {
    const unsub = subscribePublicOriginChange(() => setOriginVersion((v) => v + 1));
    void probeVerifiedPublicOrigin();
    return unsub;
  }, []);

  useEffect(() => {
    if (!liveBill) return;
    void ensurePublicInvoice(liveBill);
  }, [ensurePublicInvoice, liveBill?.id, liveBill?.paymentStatus, liveBill?.pendingBalance]);

  const isDueBill = Boolean(
    liveBill &&
      liveBill.billStatus === 'active' &&
      liveBill.paymentStatus !== 'paid' &&
      Number(liveBill.pendingBalance || 0) > 0.01,
  );

  const bizName = resolveCompanyName(business?.name, lang);
  const ownerName = resolveOwnerName(business?.proprietor, lang);
  const bizAddress = resolveAddress(business?.address, lang);

  const upiEnabled = upiSettings?.upiEnabled !== false;
  const cleanUpiId = normalizeUpiId(upiSettings?.upiId);

  const upiLinks = useMemo(() => {
    if (!liveBill || !isDueBill || !upiEnabled || !cleanUpiId) {
      return buildUpiPaymentLinks({ upiId: '' });
    }
    return buildUpiPaymentLinks({
      upiId: cleanUpiId,
      businessName: upiSettings?.businessName || resolveCompanyName(business?.name, 'en'),
      payeeName: upiSettings?.accountHolderName || resolveOwnerName(business?.proprietor, 'en'),
      amount: liveBill.pendingBalance,
      invoiceNumber: liveBill.billNumber,
      note: `Bill ${liveBill.billNumber}`,
      transactionRef: liveBill.billNumber,
    });
  }, [
    business?.name,
    business?.proprietor,
    cleanUpiId,
    isDueBill,
    liveBill,
    upiEnabled,
    upiSettings?.accountHolderName,
    upiSettings?.businessName,
  ]);

  const activeReceiptQrUri = upiLinks.qrUri;
  const activeReceiptPhonePeUri = upiLinks.phonePeUrl;
  const activeReceiptLaunchUri = upiLinks.androidIntentUrl || upiLinks.genericUpiUrl;

  useEffect(() => {
    if (!liveBill) return;
    let active = true;
    if (!isDueBill) {
      setQrDataUrl('');
      return;
    }

    if (upiSettings?.activeMode === 'uploaded' && upiSettings?.uploadedQrDataUrl) {
      setQrDataUrl(upiSettings.uploadedQrDataUrl);
    } else if (activeReceiptQrUri) {
      QRCode.toDataURL(activeReceiptQrUri, {
        width: 280,
        margin: 3,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#FFFFFF' },
      })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) setQrDataUrl('');
        });
    } else if (upiSettings?.uploadedQrDataUrl) {
      setQrDataUrl(upiSettings.uploadedQrDataUrl);
    } else {
      const portalUrl = buildCustomerInvoiceUrl(liveBill.publicToken, lang);
      QRCode.toDataURL(portalUrl, { width: 200, margin: 1 })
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
  }, [
    activeReceiptQrUri,
    isDueBill,
    lang,
    liveBill,
    upiSettings?.activeMode,
    upiSettings?.uploadedQrDataUrl,
  ]);
  const shareUrl = useMemo(() => {
    if (!liveBill || typeof window === 'undefined') return '';
    return buildCustomerInvoiceUrl(liveBill.publicToken, lang);
  }, [businessSettings?.publicAppUrl, lang, liveBill, originVersion]);
  const isPrivatePreviewLink = isCustomerLinkPrivateDev();

  const whatsappMessage = useMemo(() => {
    if (!liveBill) return '';
    const custName = resolveCustomerName(liveBill.customerName, lang);
    const isDue = liveBill.pendingBalance > 0;

    if (waMode === 'itemized') {
      const linesText = items
        .map((it, idx) => {
          const itemTitle = resolveProductName(
            { productId: it.productId, productCode: it.productCode, productName: it.productName },
            products,
            lang,
          );
          const varLabel = it.variantLabel ? ` (${translateVariant(it.variantLabel, lang)})` : '';
          return `${idx + 1}. ${itemTitle}${varLabel} — ${it.quantity} × ₹${it.unitPrice.toFixed(
            0,
          )} = ₹${it.lineTotal.toFixed(2)}`;
        })
        .join('\n');

      if (lang === 'te') {
        return [
          `నమస్తే ${custName}, *${bizName}*`,
          `బిల్ నం: *${liveBill.billNumber}*`,
          linesText,
          `----------------`,
          `మొత్తం బిల్: *₹${liveBill.grandTotal.toFixed(2)}*`,
          `చెల్లించినది: ₹${liveBill.amountPaid.toFixed(2)}`,
          isDue
            ? `బాకీ మొత్తం: *₹${liveBill.pendingBalance.toFixed(2)}*`
            : `స్థితి: ✓ పూర్తిగా చెల్లించబడింది (PAID)`,
          isDue
            ? `బిల్ చూడండి & PhonePe/UPI ద్వారా చెల్లించండి:\n${shareUrl}`
            : `డిజిటల్ రసీదు చూడండి:\n${shareUrl}`,
        ]
          .filter(Boolean)
          .join('\n');
      }

      return [
        `Namaste ${custName}, *${bizName}*`,
        `Invoice: *${liveBill.billNumber}*`,
        linesText,
        `----------------`,
        `Grand Total: *Rs.${liveBill.grandTotal.toFixed(2)}*`,
        `Paid: Rs.${liveBill.amountPaid.toFixed(2)} (${liveBill.paymentMethod})`,
        isDue
          ? `Balance Due: *Rs.${liveBill.pendingBalance.toFixed(2)}*`
          : `Status: PAID IN FULL`,
        isDue
          ? `View Invoice & Pay via PhonePe/UPI:\n${shareUrl}`
          : `View Digital Receipt:\n${shareUrl}`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    if (lang === 'te') {
      return isDue
        ? `నమస్తే ${custName}, ${bizName} బిల్ నం: ${liveBill.billNumber}\nమొత్తం: ₹${liveBill.grandTotal.toFixed(
            2,
          )} | బాకీ: ₹${liveBill.pendingBalance.toFixed(
            2,
          )}\nబిల్ చూడటానికి & PhonePe/UPI ద్వారా చెల్లించడానికి లింక్:\n${shareUrl}`
        : `నమస్తే ${custName}, ${bizName}‌ను ఎంచుకున్నందుకు ధన్యవాదాలు!\nబిల్ నం: ${liveBill.billNumber} | మొత్తం: ₹${liveBill.grandTotal.toFixed(
            2,
          )} (పూర్తిగా చెల్లించబడింది)\nఆన్‌లైన్ రసీదు లింక్:\n${shareUrl}`;
    }

    return isDue
      ? `Namaste ${custName}, ${bizName} Invoice ${liveBill.billNumber}\nTotal: Rs.${liveBill.grandTotal.toFixed(
          2,
        )} | Balance Due: Rs.${liveBill.pendingBalance.toFixed(
          2,
        )}\nView Bill & Pay via PhonePe / UPI:\n${shareUrl}`
      : `Namaste ${custName}, thank you for choosing ${bizName}!\nInvoice ${liveBill.billNumber} | Total: Rs.${liveBill.grandTotal.toFixed(
          2,
        )} (PAID IN FULL)\nView Digital Receipt:\n${shareUrl}`;
  }, [bizName, items, lang, liveBill, products, shareUrl, waMode]);

  const normalizedPhone = normalizeWhatsAppPhone(phoneInput);
  const phoneReady = isValidWhatsAppPhone(phoneInput);
  const waDigits = normalizedPhone.replace(/^\+/, '');
  const waWebUrl = useMemo(() => {
    if (!phoneReady || !waDigits) return '';
    return `https://api.whatsapp.com/send?phone=${waDigits}&text=${encodeURIComponent(
      whatsappMessage,
    )}`;
  }, [phoneReady, waDigits, whatsappMessage]);

  if (!liveBill) return null;

  const isDue = isDueBill;
  const showLogo = businessSettings?.showThermalLogo ?? true;
  const showQr = (businessSettings?.showQrCode ?? true) && isDue;
  const verifyCode =
    liveBill.verificationBarcode ||
    `UCPUCW${liveBill.billNumber.replace(/\D/g, '') || '0001'}`;

  const handleCopy = async (
    text: string,
    key: 'wa' | 'link' | 'upi' | 'amount',
    successMsg: string,
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
      pushToast({ type: 'success', title: successMsg });
    } catch {
      pushToast({ type: 'info', title: text });
    }
  };

  const handleBeforeWhatsAppLaunch = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!phoneReady || !normalizedPhone) {
      e.preventDefault();
      pushToast({
        type: 'error',
        title: tr(lang, 'Enter valid 10-digit WhatsApp number', '10 అంకెల వాట్సాప్ నంబర్ నమోదు చేయండి'),
      });
      return;
    }
    void sendBillMessage('whatsapp', normalizedPhone, liveBill, whatsappMessage).catch(() => undefined);
    pushToast({
      type: 'success',
      title: tr(
        lang,
        `Opening WhatsApp for ${formatPrettyIndianPhone(normalizedPhone)}`,
        `${formatPrettyIndianPhone(normalizedPhone)} కోసం వాట్సాప్ తెరవబడుతోంది`,
      ),
    });
  };

  const handleShareBillImagePng = async () => {
    if (renderingPng) return;
    setRenderingPng(true);
    try {
      const generated = await generateBillShareImage(
        liveBill,
        items,
        business,
        businessSettings,
        lang,
        products,
        upiSettings,
      );

      if (phoneReady && normalizedPhone) {
        void sendBillMessage('whatsapp', normalizedPhone, liveBill, whatsappMessage).catch(
          () => undefined,
        );
      }

      const canNativeFileShare =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [generated.file] });

      if (canNativeFileShare) {
        await navigator.share({
          files: [generated.file],
          title: `${liveBill.billNumber} - ${bizName}`,
          text: whatsappMessage,
        });
        pushToast({
          type: 'success',
          title: tr(lang, 'Bill PNG + Link shared!', 'బిల్ PNG + లింక్ షేర్ చేయబడింది!'),
        });
        return;
      }

      // Desktop fallback: copy PNG to clipboard if supported, and always download crisp PNG
      let copiedImg = false;
      try {
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': generated.blob }),
          ]);
          copiedImg = true;
        }
      } catch {
        copiedImg = false;
      }

      const objUrl = URL.createObjectURL(generated.blob);
      const dl = document.createElement('a');
      dl.href = objUrl;
      dl.download = generated.fileName;
      document.body.appendChild(dl);
      dl.click();
      dl.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 4000);

      pushToast({
        type: 'success',
        title: copiedImg
          ? tr(lang, 'Bill PNG downloaded & copied to clipboard', 'బిల్ PNG డౌన్‌లోడ్ & కాపీ అయింది')
          : tr(lang, 'Bill PNG downloaded', 'బిల్ PNG డౌన్‌లోడ్ అయింది'),
        message: tr(
          lang,
          'Attach or paste the PNG inside WhatsApp chat.',
          'వాట్సాప్ చాట్‌లో PNG చిత్రాన్ని జతచేయండి లేదా పేస్ట్ చేయండి.',
        ),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.toLowerCase().includes('abort')) {
        pushToast({
          type: 'error',
          title: tr(lang, 'PNG Share Failed', 'PNG షేర్ విఫలమైంది'),
          message: msg || tr(lang, 'Try downloading PDF instead.', 'PDF డౌన్‌లోడ్ చేసి చూడండి.'),
        });
      }
    } finally {
      setRenderingPng(false);
    }
  };

  const handleSharePayLink = async () => {
    const payCaption = isDue
      ? tr(
          lang,
          `${bizName} Bill ${liveBill.billNumber} — Balance Due: ${formatCurrency(
            liveBill.pendingBalance,
          )}. Pay via PhonePe / UPI: ${shareUrl}`,
          `${bizName} బిల్ ${liveBill.billNumber} — బాకీ: ${formatCurrency(
            liveBill.pendingBalance,
          )}. PhonePe / UPI చెల్లింపు లింక్: ${shareUrl}`,
        )
      : `${bizName} ${liveBill.billNumber}: ${shareUrl}`;

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `${liveBill.billNumber} - ${bizName}`,
          text: payCaption,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // fallback to copy below
    }

    await handleCopy(
      shareUrl,
      'link',
      tr(
        lang,
        'PhonePe / UPI Pay & Bill link copied!',
        'PhonePe / UPI పే & బిల్ లింక్ కాపీ అయింది!',
      ),
    );
  };

  const handleSmsDispatch = () => {
    const target = normalizedPhone || liveBill.customerMobile || '';
    const digits = target.replace(/[^\d+]/g, '');
    const cleanTarget = digits.startsWith('+')
      ? digits
      : digits.length === 10
      ? `+91${digits}`
      : digits
      ? `+${digits}`
      : '';
    if (!cleanTarget || cleanTarget.length < 8) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Enter mobile number first', 'ముందుగా మొబైల్ నంబర్ నమోదు చేయండి'),
      });
      return;
    }
    const smsHref = `sms:${cleanTarget}?body=${encodeURIComponent(whatsappMessage)}`;
    const a = document.createElement('a');
    a.href = smsHref;
    document.body.appendChild(a);
    a.click();
    a.remove();

    void sendBillMessage('sms', cleanTarget, liveBill, whatsappMessage).catch(() => undefined);
    pushToast({
      type: 'success',
      title: tr(lang, 'Opening SMS app', 'SMS యాప్ తెరవబడుతోంది'),
    });
  };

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

  const handleMarkPaid = async (method: 'Cash' | 'UPI' | 'Bank Transfer') => {
    if (!isDue || markingPaid) return;
    setMarkingPaid(true);
    try {
      await recordPayment(liveBill.id, liveBill.pendingBalance, method);
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Could not mark bill as paid', 'బిల్ చెల్లింపు నమోదు విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setMarkingPaid(false);
    }
  };

  const handleReceiptUpiAnchorClick = () => {
    watchForNoUpiApp(() => {
      pushToast({
        type: 'info',
        title: tr(lang, 'No UPI app opened', 'UPI యాప్ తెరుచుకోలేదు'),
        message: tr(
          lang,
          'Scan the QR code from a phone or tap Pay by UPI to copy UPI ID & amount.',
          'ఫోన్‌తో QR స్కాన్ చేయండి లేదా UPI ID & మొత్తం కాపీ చేయండి.',
        ),
      });
    }, 2200);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="max-w-3xl w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        {/* Dark Navy Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 no-print bg-[#0A2240] text-white">
          <div className="min-w-0">
            <h3 className="font-bold text-sm sm:text-base text-white font-display truncate">
              {tr(lang, 'Invoice & Receipt', 'ఇన్‌వాయిస్ & రసీదు')} · {liveBill.billNumber}
            </h3>
            <p className="text-xs text-slate-200/90 truncate mt-0.5">
              {resolveCustomerName(liveBill.customerName, lang)} ·{' '}
              {formatCurrency(liveBill.grandTotal)} ·{' '}
              {isDue ? (
                <span className="text-amber-300 font-bold">
                  {tr(lang, 'DUE', 'బాకీ')} {formatCurrency(liveBill.pendingBalance)}
                </span>
              ) : (
                <span className="text-emerald-300 font-bold">
                  {tr(lang, 'AMOUNT PAID', 'చెల్లించబడింది')}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 sm:p-5 space-y-4 max-h-[85vh] overflow-y-auto bg-[#FAF7F2]/40 dark:bg-slate-950/30">
          {justCreated && (
            <div className="no-print rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {tr(
                  lang,
                  `Invoice ${liveBill.billNumber} saved! Ready to share on WhatsApp.`,
                  `ఇన్‌వాయిస్ ${liveBill.billNumber} సేవ్ అయింది! వాట్సాప్‌లో పంపడానికి సిద్ధంగా ఉంది.`,
                )}
              </span>
            </div>
          )}

          {/* Streamlined WhatsApp 1-Click Share Block */}
          <div className="no-print rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 space-y-2.5">
            <div className="relative">
              <MessageCircle className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                inputMode="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder={tr(lang, 'Enter 10-digit WhatsApp number', '10 అంకెల వాట్సాప్ నంబర్')}
                className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <a
              href={waWebUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleBeforeWhatsAppLaunch}
              className={`w-full py-3 px-4 rounded-xl text-white text-sm font-bold shadow-sm flex items-center justify-center gap-2 transition ${
                phoneReady
                  ? 'bg-[#16A34A] hover:bg-emerald-700 cursor-pointer'
                  : 'bg-emerald-600/70 cursor-pointer'
              }`}
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {phoneReady
                  ? tr(
                      lang,
                      `Send Receipt (${formatPrettyIndianPhone(normalizedPhone)})`,
                      `రసీదు పంపండి (${formatPrettyIndianPhone(normalizedPhone)})`,
                    )
                  : tr(lang, 'Send on WhatsApp (1-Click)', 'వాట్సాప్‌లో పంపండి (1-క్లిక్)')}
              </span>
            </a>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
              <div className="inline-flex rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setWaMode('thankyou')}
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer ${
                    waMode === 'thankyou'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr(lang, 'Thank You + Link', 'థ్యాంక్యూ + లింక్')}
                </button>
                <button
                  type="button"
                  onClick={() => setWaMode('itemized')}
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer ${
                    waMode === 'itemized'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr(lang, 'Itemized', 'వివరంగా')}
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowWaPreview((v) => !v)}
                  className="font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-0.5 hover:underline cursor-pointer"
                >
                  {showWaPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {tr(lang, 'Preview', 'ప్రివ్యూ')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      whatsappMessage,
                      'wa',
                      tr(lang, 'WhatsApp message copied!', 'వాట్సాప్ సందేశం కాపీ అయింది!'),
                    )
                  }
                  className="font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 hover:text-emerald-700 cursor-pointer"
                >
                  {copiedKey === 'wa' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'wa' ? tr(lang, 'Copied!', 'కాపీ!') : tr(lang, 'Copy', 'కాపీ')}
                </button>
              </div>
            </div>

            {showWaPreview && (
              <div className="rounded-xl bg-[#E7FCEB] dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 p-3 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed font-sans">
                {whatsappMessage}
              </div>
            )}
          </div>

          {/* Action Buttons Row (PhonePe/UPI button ONLY when Due!) */}
          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setPrintMenuOpen((v) => !v)}
                className="py-2.5 px-3.5 rounded-xl bg-[#0A2240] dark:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(lang, 'Print / PDF', 'ప్రింట్ / PDF')}</span>
              </button>
              {printMenuOpen && (
                <div className="absolute left-0 top-full mt-1.5 z-30 w-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPrintMenuOpen(false);
                      window.print();
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    {tr(lang, 'Browser Print (Current View)', 'బ్రౌజర్ ప్రింట్')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintMenuOpen(false);
                      generateInvoicePdf(
                        liveBill,
                        items,
                        business,
                        businessSettings,
                        lang,
                        products,
                        upiSettings,
                      );
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 text-indigo-500" />
                    {tr(lang, 'Download A4 Invoice PDF', 'A4 ఇన్‌వాయిస్ PDF')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrintMenuOpen(false);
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
                      );
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-500" />
                    {tr(lang, `Thermal PDF (${paperWidth})`, `థర్మల్ PDF (${paperWidth})`)}
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={renderingPng}
              onClick={() => void handleShareBillImagePng()}
              className="py-2.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-70 cursor-pointer shadow-xs"
            >
              {renderingPng ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{tr(lang, 'Rendering PNG...', 'PNG తయారవుతోంది...')}</span>
                </>
              ) : (
                <>
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tr(lang, 'Share Bill Image (PNG)', 'బిల్ చిత్రం షేర్ (PNG)')}</span>
                </>
              )}
            </button>

            {isDue && upiEnabled && (
              <button
                type="button"
                onClick={() => setUpiModalOpen(true)}
                className="py-2.5 px-3.5 rounded-xl bg-[#0A2240] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(lang, 'Pay by UPI', 'UPI చెల్లించు')}</span>
              </button>
            )}

            {isDue && (
              <button
                type="button"
                onClick={() => void handleSharePayLink()}
                className="py-2.5 px-3.5 rounded-xl bg-[#5F259F] hover:opacity-95 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>{tr(lang, 'Share UPI Pay Link', 'UPI పే లింక్ షేర్')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSmsDispatch}
              className="py-2.5 px-3.5 rounded-xl bg-[#0A2240] dark:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>{tr(lang, 'SMS', 'SMS')}</span>
            </button>
          </div>

          {/* Customer Bill Link Card */}
          <div className="no-print rounded-xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {tr(lang, 'Customer Bill Link:', 'కస్టమర్ బిల్ లింక్:')}
              </span>
              {isPrivatePreviewLink && isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setPublicUrlDraft(businessSettings?.publicAppUrl || '');
                    setShowPublicUrlInput((v) => !v);
                  }}
                  className="text-[11px] font-bold text-[#1D4ED8] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Link2 className="w-3 h-3" />
                  {tr(lang, 'Set Public URL', 'పబ్లిక్ URL సెట్')}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-[#F4EFE8] dark:bg-slate-800 text-xs font-mono text-slate-700 dark:text-slate-300 truncate">
                {shareUrl}
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleCopy(
                    shareUrl,
                    'link',
                    tr(lang, 'Customer bill link copied!', 'కస్టమర్ బిల్ లింక్ కాపీ అయింది!'),
                  )
                }
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {copiedKey === 'link' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {tr(lang, 'Copy', 'కాపీ')}
              </button>
              {isPrivatePreviewLink ? (
                <button
                  type="button"
                  onClick={() => setPreviewPortalOpen(true)}
                  className="px-3 py-1.5 rounded-lg border border-amber-300/80 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1 hover:bg-amber-50 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {tr(lang, 'Open Link', 'లింక్ తెరువు')}
                </button>
              ) : (
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg border border-amber-300/80 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1 hover:bg-amber-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {tr(lang, 'Open Link', 'లింక్ తెరువు')}
                </a>
              )}
            </div>
            {isPrivatePreviewLink && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 rounded-lg px-2.5 py-1.5 leading-relaxed">
                  {tr(
                    lang,
                    'This app is currently running in unpublished preview (ais-dev). Tap "Open Link" to test the customer bill live right now, or Share/Deploy the app (or tap "Set Public URL") so WhatsApp links open directly on customer phones with no login.',
                    'ఈ యాప్ ప్రస్తుతం ప్రివ్యూ (ais-dev) లో ఉంది. ఇప్పుడే కస్టమర్ బిల్ చూడటానికి "లింక్ తెరువు" నొక్కండి; కస్టమర్ల ఫోన్‌లో నేరుగా తెరుచుకోవడానికి యాప్‌ను Share/Deploy చేయండి లేదా "పబ్లిక్ URL సెట్" లో మీ లైవ్ URL సేవ్ చేయండి.',
                  )}
                </p>
                {showPublicUrlInput && isAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="url"
                      value={publicUrlDraft}
                      onChange={(e) => setPublicUrlDraft(e.target.value)}
                      placeholder="https://your-live-app-url.com"
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
                    />
                    <button
                      type="button"
                      disabled={savingPublicUrl}
                      onClick={async () => {
                        const normalized = normalizeToPublicOrigin(publicUrlDraft);
                        if (publicUrlDraft.trim() && !normalized) {
                          pushToast({
                            type: 'error',
                            title: tr(lang, 'Enter a valid https:// URL', 'సరైన https:// URL నమోదు చేయండి'),
                          });
                          return;
                        }
                        setSavingPublicUrl(true);
                        try {
                          await updateBusinessSettings({ publicAppUrl: normalized });
                          setShowPublicUrlInput(false);
                        } finally {
                          setSavingPublicUrl(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#0A2240] text-white text-xs font-bold hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                    >
                      {savingPublicUrl ? tr(lang, 'Saving...', 'సేవ్...') : tr(lang, 'Save URL', 'URL సేవ్')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Owner Quick Payment Confirmation Strip for Due Bills (Admin Only) */}
          {isDue && isAdmin && (
            <div className="no-print p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <p className="text-xs font-bold text-amber-900 dark:text-amber-300">
                  {tr(lang, 'Mark Due as Paid', 'బాకీ చెల్లింపు నమోదు')}:{' '}
                  <span className="font-mono-num">{formatCurrency(liveBill.pendingBalance)}</span>
                </p>
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  {tr(
                    lang,
                    'Removes QR & flips the shared bill link to AMOUNT PAID automatically.',
                    'QR తొలగించి షేర్ చేసిన లింక్‌ను AMOUNT PAID గా మారుస్తుంది.',
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={markingPaid}
                  onClick={() => void handleMarkPaid('Cash')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {tr(lang, 'Paid Cash', 'నగదు')}
                </button>
                <button
                  type="button"
                  disabled={markingPaid}
                  onClick={() => void handleMarkPaid('UPI')}
                  className="px-3 py-1.5 rounded-lg bg-[#5F259F] text-white text-xs font-bold inline-flex items-center gap-1 hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {tr(lang, 'Paid UPI', 'UPI')}
                </button>
                <button
                  type="button"
                  disabled={markingPaid}
                  onClick={() => void handleMarkPaid('Bank Transfer')}
                  className="px-3 py-1.5 rounded-lg bg-[#0A2240] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {tr(lang, 'Paid Bank', 'బ్యాంక్')}
                </button>
              </div>
            </div>
          )}

          {/* A4 Invoice vs Thermal Slip Switcher */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-[#F4EFE8] dark:bg-slate-800 p-1 text-xs">
              <button
                type="button"
                onClick={() => setPreviewTab('a4')}
                className={`px-3.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  previewTab === 'a4'
                    ? 'bg-white dark:bg-slate-900 text-[#0A2240] dark:text-cyan-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                {tr(lang, 'A4 Invoice', 'A4 ఇన్‌వాయిస్')}
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('thermal')}
                className={`px-3.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  previewTab === 'thermal'
                    ? 'bg-white dark:bg-slate-900 text-[#0A2240] dark:text-cyan-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                {tr(lang, 'Thermal Slip', 'థర్మల్ స్లిప్')}
              </button>
            </div>

            {previewTab === 'thermal' && (
              <div className="flex flex-wrap items-center gap-2">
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
                <button
                  type="button"
                  disabled={printingHardware}
                  onClick={() => void handleHardwarePrint('usb')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Usb className="w-3.5 h-3.5" />
                  {tr(lang, 'USB', 'USB')}
                </button>
                <button
                  type="button"
                  disabled={printingHardware}
                  onClick={() => void handleHardwarePrint('bluetooth')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Bluetooth className="w-3.5 h-3.5" />
                  {tr(lang, 'Bluetooth', 'బ్లూటూత్')}
                </button>
              </div>
            )}
          </div>

          {/* Live Document Preview Area */}
          {previewTab === 'a4' ? (
            <>
              {/* Normal On-Screen Owner Bill Preview */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white text-slate-900 overflow-hidden shadow-sm no-print">
                {/* Navy Header */}
                <div className="bg-[#0A2240] text-white p-4 sm:p-5 space-y-4">
                  <div className="flex items-start gap-3.5">
                    {showLogo && (
                      <div className="w-14 h-14 rounded-2xl bg-white p-1 shrink-0 shadow-sm overflow-hidden flex items-center justify-center">
                        <SafeImage
                          src={business?.logoUrl || COMPANY_LOGO_URL}
                          alt={bizName}
                          loading="eager"
                          className="w-full h-full object-contain rounded-xl"
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base sm:text-lg font-extrabold leading-snug tracking-tight text-white">
                        {bizName}
                      </h3>
                      <p className="text-xs text-slate-200 mt-1">
                        {tr(lang, 'Prop:', 'ప్రొప్రైటర్:')} {ownerName}
                        {business?.phone ? ` · ${tr(lang, 'Ph:', 'ఫోన్:')} ${business.phone}` : ''}
                      </p>
                      {bizAddress && (
                        <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                          {bizAddress}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/15 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-300">
                        {tr(lang, 'INVOICE', 'ఇన్‌వాయిస్')}
                      </p>
                      <p className="text-xl font-extrabold text-white tracking-tight mt-0.5">
                        {liveBill.billNumber}
                      </p>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        {formatDateTime(liveBill.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">
                        {tr(lang, 'BILL TOTAL', 'మొత్తం బిల్')}
                      </p>
                      <p className="text-2xl font-extrabold text-amber-300 font-mono-num mt-0.5">
                        {formatCurrency(liveBill.grandTotal)}
                      </p>
                      <p
                        className={`text-[11px] font-bold mt-0.5 ${
                          isDue ? 'text-amber-200' : 'text-emerald-300'
                        }`}
                      >
                        {isDue
                          ? `${tr(lang, 'Due:', 'బాకీ:')} ${formatCurrency(liveBill.pendingBalance)}`
                          : tr(lang, 'Paid in Full', 'పూర్తిగా చెల్లించబడింది')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Body with Centered Watermark */}
                <div className="relative p-4 sm:p-5 bg-white">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
                  >
                    <img
                      src={WATERMARK_EMBLEM_URL}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-64 max-w-[78%] h-auto object-contain opacity-[0.08]"
                    />
                  </div>

                  <div className="relative z-10 space-y-4">
                    {/* Customer & Mode / Status */}
                    <div className="flex items-start justify-between gap-4 pb-3.5 border-b border-slate-200">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          {tr(lang, 'Billed To', 'కస్టమర్')}
                        </p>
                        <p className="text-sm sm:text-base font-bold text-[#0A2240] mt-0.5">
                          {resolveCustomerName(liveBill.customerName, lang)}
                        </p>
                        {liveBill.customerMobile && (
                          <p className="text-xs text-slate-600 font-mono-num mt-0.5">
                            {liveBill.customerMobile}
                          </p>
                        )}
                        {liveBill.customerAddress && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            {liveBill.customerAddress}
                          </p>
                        )}
                      </div>
                      <div className="text-right text-xs space-y-1 shrink-0">
                        <p className="text-slate-600">
                          {tr(lang, 'Mode:', 'విధానం:')}{' '}
                          <strong className="text-[#0A2240]">
                            {translatePaymentMethod(liveBill.paymentMethod, lang)}
                          </strong>
                        </p>
                        <p className="text-slate-600">
                          {tr(lang, 'Status:', 'స్థితి:')}{' '}
                          <strong
                            className={
                              isDue
                                ? 'text-amber-700'
                                : liveBill.billStatus === 'cancelled' ||
                                    liveBill.paymentStatus === 'refunded'
                                  ? 'text-rose-700'
                                  : 'text-emerald-700'
                            }
                          >
                            {translateStatus(liveBill.paymentStatus, lang).toUpperCase()}
                          </strong>
                        </p>
                      </div>
                    </div>

                    {/* Item Cards */}
                    <div className="space-y-2">
                      {items.map((it, idx) => {
                        const matchedProduct = products.find((p) => p.id === it.productId);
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
                          <div
                            key={it.id}
                            className="rounded-xl border border-slate-200 bg-white/90 px-3 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {matchedProduct?.imageUrl ? (
                                <SafeImage
                                  src={matchedProduct.imageUrl}
                                  alt={itemTitle}
                                  loading="lazy"
                                  className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-bold text-slate-500 shrink-0">
                                  {idx + 1}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#0A2240] leading-snug">
                                  {idx + 1}. {itemTitle}
                                  {varTitle && (
                                    <span className="font-medium text-slate-500">{varTitle}</span>
                                  )}
                                </p>
                                <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                                  {it.quantity} × {formatCurrency(it.unitPrice)}
                                  {it.discount > 0
                                    ? ` · -${formatCurrency(it.discount)}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                            <p className="text-sm font-extrabold text-[#0A2240] font-mono-num shrink-0">
                              {formatCurrency(it.lineTotal)}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Conditional Due QR Box OR Amount Paid Banner */}
                    {isDue ? (
                      upiEnabled && showQr && (
                        <div className="rounded-2xl border border-amber-300 bg-amber-50/75 p-4 space-y-3.5">
                          <div className="flex items-center gap-4">
                            {qrDataUrl && (
                              <div className="w-28 h-28 rounded-xl bg-white p-1.5 border border-amber-200 shadow-xs shrink-0 flex items-center justify-center">
                                <img
                                  src={qrDataUrl}
                                  alt={tr(lang, 'UPI Payment QR', 'యూపీఐ చెల్లింపు QR')}
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-contain"
                                />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-lg font-extrabold text-amber-900 font-mono-num leading-tight">
                                {tr(lang, 'Due Balance:', 'బాకీ మొత్తం:')}{' '}
                                {formatCurrency(liveBill.pendingBalance)}
                              </p>
                              <p className="text-xs text-amber-800 mt-1 leading-snug">
                                {tr(
                                  lang,
                                  'Scan QR with PhonePe / GPay / Any UPI',
                                  'PhonePe / GPay / ఏదైనా UPI తో QR స్కాన్ చేయండి',
                                )}
                              </p>
                              {upiLinks.payeeName && (
                                <p className="text-[11px] font-semibold text-amber-900/80 uppercase truncate mt-1">
                                  {upiLinks.payeeName}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            {activeReceiptPhonePeUri ? (
                              <a
                                href={activeReceiptPhonePeUri}
                                onClick={handleReceiptUpiAnchorClick}
                                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#5F259F] hover:bg-[#4E1D84] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 text-center"
                              >
                                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                                <span>{tr(lang, 'Pay via PhonePe', 'PhonePe లో చెల్లించండి')}</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setUpiModalOpen(true)}
                                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#5F259F] hover:bg-[#4E1D84] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                                <span>{tr(lang, 'Pay via PhonePe', 'PhonePe లో చెల్లించండి')}</span>
                              </button>
                            )}

                            {activeReceiptLaunchUri ? (
                              <a
                                href={activeReceiptLaunchUri}
                                onClick={handleReceiptUpiAnchorClick}
                                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0A2240] hover:bg-[#143461] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 text-center"
                              >
                                <span>{tr(lang, 'Pay Any UPI App', 'ఏదైనా UPI యాప్')}</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setUpiModalOpen(true)}
                                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0A2240] hover:bg-[#143461] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <span>{tr(lang, 'Pay Any UPI App', 'ఏదైనా UPI యాప్')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3.5 flex items-center gap-3">
                        <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-emerald-800 tracking-wide">
                            {tr(lang, 'AMOUNT PAID', 'మొత్తం చెల్లించబడింది')}
                          </p>
                          <p className="text-xs font-semibold text-emerald-700 font-mono-num mt-0.5">
                            {tr(lang, 'Paid', 'చెల్లించినది')}{' '}
                            {formatCurrency(liveBill.amountPaid || liveBill.grandTotal)} ·{' '}
                            {translatePaymentMethod(liveBill.paymentMethod, lang)}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Totals Summary */}
                    <div className="pt-2 border-t border-slate-200 space-y-1.5 text-xs sm:text-sm">
                      <div className="flex justify-between text-slate-600">
                        <span>{tr(lang, 'Subtotal', 'సబ్‌టోటల్')}</span>
                        <span className="font-mono-num font-medium">
                          {formatCurrency(liveBill.subtotal)}
                        </span>
                      </div>
                      {liveBill.discountAmount > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>{tr(lang, 'Discount', 'డిస్కౌంట్')}</span>
                          <span className="font-mono-num font-medium">
                            -{formatCurrency(liveBill.discountAmount)}
                          </span>
                        </div>
                      )}
                      {(liveBill.labourCharge || 0) > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span>{tr(lang, 'Labour Charges', 'కూలీ ఛార్జీలు')}</span>
                          <span className="font-mono-num font-medium">
                            +{formatCurrency(liveBill.labourCharge)}
                          </span>
                        </div>
                      )}
                      {(liveBill.autoCharge || 0) > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span>{tr(lang, 'Auto / Transport', 'రవాణా ఛార్జ్')}</span>
                          <span className="font-mono-num font-medium">
                            +{formatCurrency(liveBill.autoCharge)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-base font-extrabold text-[#0A2240]">
                        <span>{tr(lang, 'Grand Total', 'మొత్తం బిల్')}</span>
                        <span className="font-mono-num">
                          {formatCurrency(liveBill.grandTotal)}
                        </span>
                      </div>
                      <div className="flex justify-between text-emerald-700 font-bold">
                        <span>{tr(lang, 'Amount Paid', 'చెల్లించిన మొత్తం')}</span>
                        <span className="font-mono-num">
                          {formatCurrency(liveBill.amountPaid)}
                        </span>
                      </div>
                      <div
                        className={`flex justify-between font-bold ${
                          isDue ? 'text-rose-700' : 'text-slate-600'
                        }`}
                      >
                        <span>{tr(lang, 'Balance Due', 'బాకీ మొత్తం')}</span>
                        <span className="font-mono-num">
                          {formatCurrency(liveBill.pendingBalance)}
                        </span>
                      </div>
                    </div>

                    {/* Barcode & Footer */}
                    <div className="pt-3 border-t border-slate-200 text-center space-y-1.5">
                      <BarcodeGraphic
                        value={verifyCode}
                        height={44}
                        showValue
                        className="mx-auto"
                      />
                      <p className="text-[11px] text-slate-500">
                        {resolveFooterMessage(businessSettings?.footerMessage, lang)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Branded Poster A4 Design — Shown ONLY at Print Time */}
              <div className="hidden print-only-area">
                <BrandedA4Invoice
                  lang={lang}
                  businessName={business?.name}
                  businessProprietor={business?.proprietor}
                  businessPhone={business?.phone}
                  businessAddress={bizAddress}
                  logoUrl={business?.logoUrl || COMPANY_LOGO_URL}
                  billNumber={liveBill.billNumber}
                  createdAt={liveBill.createdAt}
                  customerName={liveBill.customerName}
                  customerMobile={liveBill.customerMobile}
                  customerAddress={liveBill.customerAddress}
                  paymentMethod={liveBill.paymentMethod}
                  paymentStatus={liveBill.paymentStatus}
                  billStatus={liveBill.billStatus}
                  items={items.map((it) => ({
                    id: it.id,
                    description: resolveProductName(
                      {
                        productId: it.productId,
                        productCode: it.productCode,
                        productName: it.productName,
                      },
                      products,
                      lang,
                    ),
                    variant: it.variantLabel,
                    quantity: it.quantity,
                    rate: it.unitPrice,
                    discount: it.discount || 0,
                    total: it.lineTotal,
                  }))}
                  subtotal={liveBill.subtotal}
                  discountAmount={liveBill.discountAmount}
                  labourCharge={liveBill.labourCharge || 0}
                  autoCharge={liveBill.autoCharge || 0}
                  totalTax={liveBill.totalTax || 0}
                  grandTotal={liveBill.grandTotal}
                  amountPaid={liveBill.amountPaid}
                  pendingBalance={liveBill.pendingBalance}
                  verificationBarcode={verifyCode}
                  footerMessage={businessSettings?.footerMessage}
                  upiEnabled={upiEnabled}
                  dueQrDataUrl={qrDataUrl}
                  duePayeeName={upiLinks.payeeName}
                  phonePeUri={activeReceiptPhonePeUri}
                  genericUpiUri={activeReceiptLaunchUri}
                  onUpiAnchorClick={handleReceiptUpiAnchorClick}
                  onFallbackOpenUpiModal={() => setUpiModalOpen(true)}
                />
              </div>
            </>
          ) : (
            /* Thermal Paper Preview */
            <div className="bg-slate-100 dark:bg-slate-950 rounded-xl p-4 flex justify-center overflow-x-auto">
              <div
                className={`relative overflow-hidden bg-white text-black p-4 shadow-md border border-slate-200 print-only-area font-mono-num ${
                  paperWidth === '58mm'
                    ? 'w-[230px] text-[11px] thermal-paper-58mm'
                    : 'w-[310px] text-xs thermal-paper-80mm'
                }`}
              >
                {/* Centered Company Logo Watermark in middle background of Thermal Slip */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
                >
                  <img
                    src={WATERMARK_EMBLEM_URL}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="w-[92%] h-auto object-contain mix-blend-multiply opacity-[0.16]"
                  />
                </div>
                <div className="relative z-10">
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
                    ✓ {tr(lang, 'AMOUNT PAID · PAID', 'చెల్లించిన మొత్తం · PAID')} (
                    {formatCurrency(liveBill.amountPaid || liveBill.grandTotal)})
                  </div>
                ) : (
                  showQr &&
                  qrDataUrl && (
                    <div className="pt-2.5 text-center">
                      <img
                        src={qrDataUrl}
                        alt={tr(lang, 'UPI Payment QR', 'యూపీఐ చెల్లింపు QR')}
                        loading="lazy"
                        decoding="async"
                        className="w-28 h-28 mx-auto"
                      />
                      <p className="text-[10px] font-bold text-black mt-1">
                        {tr(
                          lang,
                          `Scan to Pay Due: ${formatCurrency(liveBill.pendingBalance)}`,
                          `బాకీ చెల్లించడానికి స్కాన్: ${formatCurrency(liveBill.pendingBalance)}`,
                        )}
                      </p>
                    </div>
                  )
                )}

                <div className="pt-2.5 mt-2 border-t border-dashed border-slate-400 text-center">
                  <BarcodeGraphic
                    value={verifyCode}
                    height={40}
                    label={tr(lang, 'Slip Verification Barcode', 'స్లిప్ తనిఖీ బార్‌కోడ్')}
                    className="mx-auto"
                  />
                </div>

                <p className="text-center text-[10px] mt-2 pt-2 border-t border-dashed border-slate-400">
                  {resolveFooterMessage(businessSettings?.footerMessage, lang)}
                </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Standalone Customer Link Test Viewer (used ONLY in unpublished ais-dev preview to prevent 404/403) */}
      {previewPortalOpen && liveBill.publicToken && (
        <div className="fixed inset-0 z-[70] bg-[#FAF8F5] dark:bg-slate-950 overflow-y-auto">
          <div className="sticky top-0 z-20 flex justify-end p-3 pointer-events-none">
            <button
              type="button"
              onClick={() => setPreviewPortalOpen(false)}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/85 text-white text-xs font-bold shadow-lg hover:bg-slate-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              {tr(lang, 'Close Preview', 'ప్రివ్యూ మూయి')}
            </button>
          </div>
          <div className="-mt-10">
            <PublicInvoicePortal token={liveBill.publicToken} />
          </div>
        </div>
      )}
      {/* Universal UPI Payment & Verification Modal */}
      <UpiPaymentModal
        bill={upiModalOpen ? liveBill : null}
        onClose={() => setUpiModalOpen(false)}
      />
    </div>
  );
}
