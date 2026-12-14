import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  Phone,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Bill, BillItem } from '../types';
import { formatCurrency } from '../utils/format';
import { resolveCompanyName, resolveCustomerName, tr } from '../utils/i18n';
import { generateBillShareImage, type GeneratedBillImage } from '../utils/pdf';
import { buildCustomerInvoiceUrl } from '../utils/publicUrl';

interface WhatsAppShareModalProps {
  bill: Bill | null;
  items: BillItem[];
  onClose: () => void;
}

function normalizeWhatsAppPhone(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return '';
  const digits = cleaned.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `+91${digits}`;
  if (cleaned.startsWith('+')) return `+${digits}`;
  return `+${digits}`;
}

function isValidWhatsAppPhone(raw: string): boolean {
  const digits = raw.replace(/[^\d]/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export function WhatsAppShareModal({ bill, items, onClose }: WhatsAppShareModalProps) {
  const {
    bills,
    business,
    businessSettings,
    upiSettings,
    products,
    catalogLanguage,
    sendBillMessage,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;
  const liveBill = bill ? bills.find((b) => b.id === bill.id) || bill : null;

  const [phoneInput, setPhoneInput] = useState('');
  const [messageText, setMessageText] = useState('');
  const [billImage, setBillImage] = useState<GeneratedBillImage | null>(null);
  const [generatingImage, setGeneratingImage] = useState(false);
  const [sending, setSending] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);

  const receiptUrl = useMemo(() => {
    if (!liveBill || typeof window === 'undefined') return '';
    return buildCustomerInvoiceUrl(liveBill.publicToken, lang);
  }, [lang, liveBill]);

  useEffect(() => {
    if (!liveBill) return;
    setPhoneInput(liveBill.customerMobile || '');

    const bizName = resolveCompanyName(business?.name, lang);
    const custName = resolveCustomerName(liveBill.customerName, lang);
    const isDue =
      liveBill.paymentStatus !== 'paid' && Number(liveBill.pendingBalance || 0) > 0.01;
    const defaultMsg =
      lang === 'te'
        ? isDue
          ? `నమస్తే ${custName}, ${bizName} బిల్ నం: ${liveBill.billNumber}\nమొత్తం: ₹${liveBill.grandTotal.toFixed(
              2,
            )} | బాకీ: ₹${liveBill.pendingBalance.toFixed(
              2,
            )}\nబిల్ చిత్రం & PhonePe/UPI చెల్లింపు రసీదు లింక్:\n${receiptUrl}`
          : `నమస్తే ${custName}, ${bizName}‌ను ఎంచుకున్నందుకు ధన్యవాదాలు!\nబిల్ నం: ${liveBill.billNumber} | మొత్తం: ₹${liveBill.grandTotal.toFixed(
              2,
            )} (పూర్తిగా చెల్లించబడింది)\nఆన్‌లైన్ రసీదు లింక్:\n${receiptUrl}`
        : isDue
        ? `Namaste ${custName}, ${bizName} Invoice ${liveBill.billNumber}\nTotal: Rs.${liveBill.grandTotal.toFixed(
            2,
          )} | Balance Due: Rs.${liveBill.pendingBalance.toFixed(
            2,
          )}\nView Bill & Pay via PhonePe / UPI:\n${receiptUrl}`
        : `Namaste ${custName}, thank you for choosing ${bizName}!\nInvoice ${liveBill.billNumber} | Total: Rs.${liveBill.grandTotal.toFixed(
            2,
          )} (PAID IN FULL)\nView Digital Receipt:\n${receiptUrl}`;

    setMessageText(defaultMsg);
  }, [business?.name, lang, liveBill, receiptUrl]);

  useEffect(() => {
    if (!liveBill) {
      setBillImage(null);
      return;
    }
    let active = true;
    setGeneratingImage(true);
    generateBillShareImage(
      liveBill,
      items,
      business,
      businessSettings,
      lang,
      products,
      upiSettings,
    )
      .then((generated) => {
        if (!active) return;
        setBillImage(generated);
        try {
          const supported =
            typeof navigator !== 'undefined' &&
            typeof navigator.share === 'function' &&
            typeof navigator.canShare === 'function' &&
            navigator.canShare({ files: [generated.file] });
          setCanShareFiles(Boolean(supported));
        } catch {
          setCanShareFiles(false);
        }
      })
      .catch(() => {
        if (active) setBillImage(null);
      })
      .finally(() => {
        if (active) setGeneratingImage(false);
      });

    return () => {
      active = false;
    };
  }, [business, businessSettings, items, lang, liveBill, products, upiSettings]);

  const normalizedPhone = normalizeWhatsAppPhone(phoneInput);
  const phoneReady = isValidWhatsAppPhone(phoneInput);
  const waDigits = normalizedPhone.replace(/^\+/, '');
  const waWebUrl = useMemo(() => {
    if (!phoneReady || !waDigits) return '';
    return `https://api.whatsapp.com/send?phone=${waDigits}&text=${encodeURIComponent(messageText)}`;
  }, [messageText, phoneReady, waDigits]);
  const waAppUrl = useMemo(() => {
    if (!phoneReady || !waDigits) return '';
    return `whatsapp://send?phone=${waDigits}&text=${encodeURIComponent(messageText)}`;
  }, [messageText, phoneReady, waDigits]);

  if (!liveBill) return null;

  const triggerImageDownload = () => {
    if (!billImage) return;
    const url = URL.createObjectURL(billImage.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = billImage.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const tryCopyImageToClipboard = async (): Promise<boolean> => {
    if (!billImage) return false;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': billImage.blob }),
        ]);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  };

  const handleCopyImage = async () => {
    if (!billImage) return;
    const copied = await tryCopyImageToClipboard();
    if (copied) {
      pushToast({
        type: 'success',
        title: tr(lang, 'Bill image copied!', 'బిల్ చిత్రం కాపీ అయింది!'),
        message: tr(
          lang,
          'Paste (Ctrl+V) directly inside WhatsApp chat.',
          'వాట్సాప్ చాట్‌లో నేరుగా పేస్ట్ (Paste) చేయండి.',
        ),
      });
    } else {
      triggerImageDownload();
      pushToast({
        type: 'info',
        title: tr(lang, 'Bill image downloaded', 'బిల్ చిత్రం డౌన్‌లోడ్ అయింది'),
        message: tr(
          lang,
          'Attach the saved PNG image in WhatsApp.',
          'సేవ్ అయిన PNG చిత్రాన్ని వాట్సాప్‌లో అటాచ్ చేయండి.',
        ),
      });
    }
  };

  const handleNativeFileAndLinkShare = async () => {
    if (!billImage) return;
    setSending(true);
    try {
      try {
        await navigator.clipboard?.writeText(messageText);
      } catch {
        // Clipboard permission optional
      }

      if (phoneReady && normalizedPhone) {
        void sendBillMessage('whatsapp', normalizedPhone, liveBill, messageText).catch(() => undefined);
      }

      await navigator.share({
        files: [billImage.file],
        title: `${liveBill.billNumber} - ${resolveCompanyName(business?.name, lang)}`,
        text: messageText,
      });

      pushToast({
        type: 'success',
        title: tr(lang, 'Shared bill image & receipt link', 'బిల్ చిత్రం & రసీదు లింక్ షేర్ అయింది'),
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.toLowerCase().includes('abort')) {
        pushToast({
          type: 'error',
          title: tr(lang, 'Share failed', 'షేర్ విఫలమైంది'),
          message: msg || tr(lang, 'Use WhatsApp number link below.', 'క్రింది వాట్సాప్ నంబర్ లింక్ ఉపయోగించండి.'),
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleBeforeDirectWhatsAppLaunch = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!phoneReady || !normalizedPhone) {
      e.preventDefault();
      pushToast({
        type: 'error',
        title: tr(lang, 'Enter valid WhatsApp number', 'సరైన వాట్సాప్ నంబర్ నమోదు చేయండి'),
        message: tr(
          lang,
          'Enter a 10-digit mobile number (e.g. 9876543210).',
          '10 అంకెల మొబైల్ నంబర్ నమోదు చేయండి (ఉదా: 9876543210).',
        ),
      });
      return;
    }

    // Do NOT await before native <a> target="_blank" navigation — preserves user gesture across mobile & iframe!
    if (billImage) {
      void tryCopyImageToClipboard().then((copied) => {
        if (copied) {
          pushToast({
            type: 'success',
            title: tr(lang, 'WhatsApp opened + Bill image copied!', 'వాట్సాప్ తెరవబడింది + బిల్ చిత్రం కాపీ అయింది!'),
            message: tr(
              lang,
              'Receipt link is pre-filled. Paste inside WhatsApp to also attach the bill image.',
              'రసీదు లింక్ సిద్ధంగా ఉంది. చిత్రాన్ని పంపడానికి చాట్‌లో Paste చేయండి.',
            ),
          });
        } else {
          triggerImageDownload();
          pushToast({
            type: 'success',
            title: tr(lang, 'WhatsApp opened + Bill PNG saved', 'వాట్సాప్ తెరవబడింది + బిల్ PNG సేవ్ అయింది'),
            message: tr(
              lang,
              'Receipt link is pre-filled. Attach the downloaded bill PNG if needed.',
              'రసీదు లింక్ సిద్ధంగా ఉంది. అవసరమైతే డౌన్‌లోడ్ అయిన బిల్ చిత్రాన్ని జతచేయండి.',
            ),
          });
        }
      });
    }

    void sendBillMessage('whatsapp', normalizedPhone, liveBill, messageText).catch(() => undefined);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="max-w-3xl w-full rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#0A2240] to-[#123666] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <MessageCircle className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold font-display truncate">
                {tr(lang, 'Share Invoice via WhatsApp', 'వాట్సాప్ ద్వారా బిల్ & రసీదు షేర్')}
              </h3>
              <p className="text-[11px] text-cyan-200 truncate">
                {liveBill.billNumber} · {formatCurrency(liveBill.grandTotal)} ·{' '}
                {liveBill.paymentStatus !== 'paid' && Number(liveBill.pendingBalance || 0) > 0.01
                  ? `${tr(lang, 'Due', 'బాకీ')}: ${formatCurrency(liveBill.pendingBalance)}`
                  : tr(lang, 'PAID', 'చెల్లించబడింది')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Bill Image Preview */}
          <div className="md:col-span-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                {tr(lang, 'Generated Bill Image', 'తయారైన బిల్ చిత్రం')}
              </span>
              {billImage && (
                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  PNG · HD
                </span>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 p-2 flex items-center justify-center min-h-[260px] max-h-[360px] overflow-y-auto">
              {generatingImage ? (
                <div className="flex flex-col items-center gap-2 text-slate-500 py-10">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                  <span className="text-xs font-medium">
                    {tr(lang, 'Generating bill image...', 'బిల్ చిత్రం తయారవుతోంది...')}
                  </span>
                </div>
              ) : billImage ? (
                <img
                  src={billImage.dataUrl}
                  alt={`${liveBill.billNumber} Receipt`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-auto rounded-lg shadow-sm border border-slate-200"
                />
              ) : (
                <p className="text-xs text-slate-500 py-8 text-center">
                  {tr(lang, 'Preview unavailable', 'ప్రివ్యూ అందుబాటులో లేదు')}
                </p>
              )}
            </div>

            {billImage && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={triggerImageDownload}
                  className="py-2 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-indigo-500" />
                  {tr(lang, 'Download PNG', 'చిత్రం డౌన్‌లోడ్')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyImage()}
                  className="py-2 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-emerald-600" />
                  {tr(lang, 'Copy Image', 'చిత్రం కాపీ')}
                </button>
              </div>
            )}
          </div>

          {/* Entered WhatsApp Number, Receipt Link & Send Actions */}
          <div className="md:col-span-7 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {tr(lang, 'Enter WhatsApp Number', 'వాట్సాప్ మొబైల్ నంబర్ నమోదు చేయండి')} *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  inputMode="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder={tr(lang, 'e.g. 9876543210 or +919876543210', 'ఉదా: 9876543210')}
                  className="w-full pl-10 pr-24 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {phoneReady && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {normalizedPhone}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {tr(
                  lang,
                  'Pre-filled from bill if available — enter or edit any number to send directly on WhatsApp.',
                  'బిల్‌లోని నంబర్ లేదా ఏదైనా కొత్త వాట్సాప్ నంబర్ నమోదు చేసి నేరుగా పంపవచ్చు.',
                )}
              </p>
            </div>

            {/* Receipt Link Strip */}
            <div className="p-3 rounded-xl bg-cyan-50/70 dark:bg-cyan-950/25 border border-cyan-200 dark:border-cyan-900/50 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0A2240] dark:text-cyan-300 flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5" />
                  {tr(lang, 'Digital Receipt & Pay Link', 'డిజిటల్ రసీదు & చెల్లింపు లింక్')}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(receiptUrl);
                      pushToast({
                        type: 'success',
                        title: tr(lang, 'Receipt link copied', 'రసీదు లింక్ కాపీ అయింది'),
                      });
                    } catch {
                      pushToast({ type: 'info', title: receiptUrl });
                    }
                  }}
                  className="text-[11px] font-bold text-[#1D4ED8] dark:text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  {tr(lang, 'Copy Link', 'లింక్ కాపీ')}
                </button>
              </div>
              <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
                {receiptUrl}
              </p>
            </div>

            {/* Editable Message with Receipt Link */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {tr(lang, 'WhatsApp Message & Receipt Link', 'వాట్సాప్ సందేశం & రసీదు లింక్')}
              </label>
              <textarea
                rows={4}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs leading-relaxed"
              />
            </div>

            {/* Direct WhatsApp Action Links (target="_blank" avoids iframe blocks!) */}
            <div className="space-y-2 pt-1">
              {canShareFiles && billImage && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleNativeFileAndLinkShare()}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs sm:text-sm font-bold shadow-md hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  {tr(
                    lang,
                    'Share Bill Image + Receipt Link (Mobile Share)',
                    'బిల్ చిత్రం + రసీదు లింక్ షేర్ చేయండి',
                  )}
                </button>
              )}

              <a
                href={waWebUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleBeforeDirectWhatsAppLaunch}
                className={`w-full py-3 px-4 rounded-xl text-white text-xs sm:text-sm font-bold shadow-sm flex items-center justify-center gap-2 transition ${
                  phoneReady
                    ? 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer'
                    : 'bg-slate-400 cursor-not-allowed'
                }`}
              >
                <ExternalLink className="w-4 h-4" />
                {tr(
                  lang,
                  'Open WhatsApp Chat for Entered Number (Image + Link)',
                  'నమోదు చేసిన నంబర్‌కు వాట్సాప్ చాట్ తెరవండి (చిత్రం + లింక్)',
                )}
              </a>

              {phoneReady && waAppUrl && (
                <a
                  href={waAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleBeforeDirectWhatsAppLaunch}
                  className="w-full py-2.5 px-4 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  {tr(
                    lang,
                    'Open Directly in Installed WhatsApp App',
                    'నేరుగా వాట్సాప్ యాప్‌లో తెరవండి',
                  )}
                </a>
              )}

              <p className="text-[11px] text-slate-500 text-center">
                {tr(
                  lang,
                  'Opens in a new window/WhatsApp app with the entered number and receipt link, and copies/saves the HD bill image so you can paste or attach it in one tap.',
                  'నమోదు చేసిన నంబర్ & రసీదు లింక్‌తో వాట్సాప్ కొత్త విండో/యాప్‌లో తెరుస్తుంది మరియు HD బిల్ చిత్రాన్ని కాపీ/సేవ్ చేస్తుంది.',
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
