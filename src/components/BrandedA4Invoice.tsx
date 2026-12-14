import type React from 'react';
import {
  Building2,
  Calendar,
  Check,
  CreditCard,
  Handshake,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  APP_LOGO_URL,
  COMPANY_LOGO_URL,
  INVOICE_CEMENT_BAGS_URL,
  INVOICE_MIXER_SCENE_URL,
  WATERMARK_EMBLEM_URL,
} from '../constants/catalogSeed';
import { formatDateTime } from '../utils/format';
import {
  type AppLang,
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
import type { TimestampLike } from '../types';
import { BarcodeGraphic } from './BarcodeGraphic';
import { SafeImage } from './SafeImage';

export interface BrandedA4InvoiceItem {
  id: string;
  description: string;
  variant?: string;
  quantity: number;
  rate: number;
  discount: number;
  total: number;
}

export interface BrandedA4InvoiceProps {
  lang: AppLang;
  businessName?: string;
  businessProprietor?: string;
  businessPhone?: string;
  businessAddress?: string;
  logoUrl?: string;
  billNumber: string;
  createdAt: TimestampLike;
  customerName: string;
  customerMobile?: string;
  customerAddress?: string;
  paymentMethod: string;
  paymentStatus: string;
  billStatus?: string;
  items: BrandedA4InvoiceItem[];
  subtotal: number;
  discountAmount: number;
  labourCharge?: number;
  autoCharge?: number;
  totalTax?: number;
  grandTotal: number;
  amountPaid: number;
  pendingBalance: number;
  verificationBarcode?: string;
  footerMessage?: string;
  /** Due QR & Pay actions (shown on left when unpaid) */
  upiEnabled?: boolean;
  dueQrDataUrl?: string;
  duePayeeName?: string;
  phonePeUri?: string;
  genericUpiUri?: string;
  onUpiAnchorClick?: () => void;
  onFallbackOpenUpiModal?: () => void;
  /** Optional interactive payment tools slot (e.g. Customer Portal partial pay / UTR claim) */
  extraDueSlot?: React.ReactNode;
}

function formatRs(val: number | undefined, lang: AppLang): string {
  const n = Number(val || 0);
  const formatted = n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return lang === 'te' ? `₹${formatted}` : `Rs. ${formatted}`;
}

function formatCompactMoney(val: number | undefined): string {
  const n = Number(val || 0);
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function splitBrandLines(name: string): { line1: string; line2: string } {
  const clean = name.trim();
  if (!clean) return { line1: 'USHA', line2: 'CEMENT WORK' };
  const words = clean.split(/\s+/);
  if (words.length === 1) return { line1: clean.toUpperCase(), line2: '' };
  return {
    line1: words[0].toUpperCase(),
    line2: words.slice(1).join(' ').toUpperCase(),
  };
}

function PaidRubberStampSvg({
  amountLabel,
  modeLabel,
  lang,
  compact,
  dense,
}: {
  amountLabel: string;
  modeLabel: string;
  lang: AppLang;
  compact: boolean;
  dense: boolean;
}) {
  const widthClass = dense
    ? 'w-[140px]'
    : compact
    ? 'w-[168px]'
    : 'w-[215px]';

  return (
    <div className={`relative mx-auto ${widthClass} select-none -rotate-[8deg]`}>
      <svg
        viewBox="0 0 280 240"
        className="w-full h-auto drop-shadow-sm"
        role="img"
        aria-label={`Amount Paid ${amountLabel}`}
      >
        <defs>
          <linearGradient id="ucwStampRibbon" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0C7A1E" />
            <stop offset="50%" stopColor="#16A328" />
            <stop offset="100%" stopColor="#0B6D1A" />
          </linearGradient>
        </defs>

        <circle
          cx="140"
          cy="120"
          r="98"
          fill="#F4FBF5"
          fillOpacity="0.88"
          stroke="#108822"
          strokeWidth="7"
          strokeDasharray="14 3 9 2 18 3"
        />
        <circle
          cx="140"
          cy="120"
          r="86"
          fill="none"
          stroke="#139426"
          strokeWidth="2.5"
          strokeDasharray="6 3"
        />

        <circle cx="140" cy="60" r="21" fill="#138E24" />
        <path
          d="M130 60 L137 67 L151 52"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x="103" y="68" fill="#128722" fontSize="15" textAnchor="middle">
          ★
        </text>
        <text x="86" y="75" fill="#128722" fontSize="10" textAnchor="middle">
          ★
        </text>
        <text x="177" y="68" fill="#128722" fontSize="15" textAnchor="middle">
          ★
        </text>
        <text x="194" y="75" fill="#128722" fontSize="10" textAnchor="middle">
          ★
        </text>

        <polygon points="8,104 40,104 34,142 14,146 22,126" fill="#0A6418" />
        <polygon points="272,104 240,104 246,142 266,146 258,126" fill="#0A6418" />

        <rect
          x="26"
          y="92"
          width="228"
          height="46"
          rx="4"
          fill="url(#ucwStampRibbon)"
          stroke="#FFFFFF"
          strokeWidth="2.5"
        />
        <text
          x="140"
          y="122"
          fill="#FFFFFF"
          fontSize={lang === 'te' ? '15.5' : '19'}
          fontWeight="900"
          textAnchor="middle"
          letterSpacing="0.5"
        >
          {lang === 'te' ? 'చెల్లించబడింది - PAID' : 'AMOUNT PAID - PAID'}
        </text>

        <text
          x="140"
          y="163"
          fill="#0B741B"
          fontSize="16.5"
          fontWeight="800"
          textAnchor="middle"
        >
          {amountLabel} ({modeLabel})
        </text>

        <text x="140" y="193" fill="#138E24" fontSize="18" textAnchor="middle">
          ★
        </text>
        <text x="118" y="188" fill="#138E24" fontSize="13" textAnchor="middle">
          ★
        </text>
        <text x="100" y="180" fill="#138E24" fontSize="10" textAnchor="middle">
          ★
        </text>
        <text x="162" y="188" fill="#138E24" fontSize="13" textAnchor="middle">
          ★
        </text>
        <text x="180" y="180" fill="#138E24" fontSize="10" textAnchor="middle">
          ★
        </text>
      </svg>
    </div>
  );
}

export function BrandedA4Invoice({
  lang,
  businessName,
  businessProprietor,
  businessPhone,
  businessAddress,
  logoUrl,
  billNumber,
  createdAt,
  customerName,
  customerMobile,
  customerAddress,
  paymentMethod,
  paymentStatus,
  billStatus = 'active',
  items,
  subtotal,
  discountAmount,
  labourCharge = 0,
  autoCharge = 0,
  totalTax = 0,
  grandTotal,
  amountPaid,
  pendingBalance,
  verificationBarcode,
  footerMessage,
  upiEnabled = true,
  dueQrDataUrl,
  duePayeeName,
  phonePeUri,
  genericUpiUri,
  onUpiAnchorClick,
  onFallbackOpenUpiModal,
  extraDueSlot,
}: BrandedA4InvoiceProps) {
  const isPaid =
    paymentStatus === 'paid' || Number(pendingBalance || 0) <= 0.01;
  const isDue = billStatus === 'active' && !isPaid;
  const displayBizName = resolveCompanyName(businessName, lang);
  const { line1, line2 } =
    lang === 'te'
      ? { line1: displayBizName, line2: '' }
      : splitBrandLines(displayBizName);
  const ownerName = resolveOwnerName(businessProprietor, lang);
  const resolvedLogo = logoUrl || COMPANY_LOGO_URL || APP_LOGO_URL;
  const barcodeValue = verificationBarcode || billNumber || 'UCW-0001';
  const modeLabel = translatePaymentMethod(paymentMethod, lang);
  const statusLabel = isPaid
    ? tr(lang, 'PAID', 'చెల్లించబడింది')
    : translateStatus(paymentStatus, lang).toUpperCase();
  const stateLabel = translateStatus(billStatus, lang).toUpperCase();

  // Adaptive Single-Page A4 Density Tiers — guarantees ANY item count fits on 1 A4 sheet
  const itemCount = items.length;
  const isCompact = itemCount >= 8;
  const isDense = itemCount >= 16;
  const useTwoCol = itemCount >= 28 && itemCount < 96;
  const isUltraDense = itemCount >= 54;
  const useThreeCol = itemCount >= 96;
  const isMultiCol = useTwoCol || useThreeCol;

  const indexedItems = items.map((it, idx) => {
    const resolvedName = resolveProductName(
      { productName: it.description },
      [],
      lang,
    );
    const varLabel = it.variant
      ? ` (${translateVariant(it.variant, lang)})`
      : '';
    return {
      ...it,
      index: idx + 1,
      displayName: resolvedName,
      varLabel,
    };
  });

  // Partition items into 2 or 3 balanced columns for large bills
  const columnChunks = (() => {
    if (useThreeCol) {
      const perCol = Math.ceil(indexedItems.length / 3);
      return [
        indexedItems.slice(0, perCol),
        indexedItems.slice(perCol, perCol * 2),
        indexedItems.slice(perCol * 2),
      ].filter((c) => c.length > 0);
    }
    if (useTwoCol) {
      const perCol = Math.ceil(indexedItems.length / 2);
      return [
        indexedItems.slice(0, perCol),
        indexedItems.slice(perCol),
      ].filter((c) => c.length > 0);
    }
    return [indexedItems];
  })();

  const totalsRowPad = isDense
    ? 'px-2.5 py-1 text-[11px]'
    : isCompact
    ? 'px-3 py-1.5 text-xs'
    : 'px-3.5 py-1.5 text-xs';

  return (
    <article className="a4-single-page-print relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#C7DCF0] bg-white text-[#0A1E42] shadow-xl print-only-area">
      {/* === 1. CURVED NAVY & GOLD HERO HEADER === */}
      <header
        className={`relative shrink-0 overflow-hidden bg-gradient-to-br from-[#061A40] via-[#0B2D6B] to-[#081F4A] text-white ${
          isDense
            ? 'pb-5 pt-2.5 px-5'
            : isCompact
            ? 'pb-6 pt-3.5 px-6'
            : 'pb-8 pt-4 px-6'
        }`}
      >
        {/* Diagonal Cyan/Gold Architectural Ribbons */}
        <svg
          aria-hidden="true"
          viewBox="0 0 900 190"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <linearGradient id="ucwGoldRib" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFE066" />
              <stop offset="50%" stopColor="#F5B800" />
              <stop offset="100%" stopColor="#D99100" />
            </linearGradient>
            <linearGradient id="ucwCyanStreak" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#0284C7" stopOpacity="0.08" />
            </linearGradient>
          </defs>
          <polygon points="480,0 535,0 415,175 370,175" fill="url(#ucwCyanStreak)" />
          <polygon points="545,0 568,0 448,175 432,175" fill="url(#ucwCyanStreak)" />
          <polygon points="585,0 622,0 492,168 455,168" fill="url(#ucwGoldRib)" />
          <path
            d="M0,132 Q220,202 470,148 T900,136 L900,190 L0,190 Z"
            fill="url(#ucwGoldRib)"
          />
          <path
            d="M0,144 Q225,212 475,156 T900,146 L900,190 L0,190 Z"
            fill="#FFFFFF"
          />
        </svg>

        <div className="relative z-10 flex flex-row items-center justify-between gap-3">
          {/* Left: Company Logo + Brand Lockup */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`relative shrink-0 rounded-xl border-2 border-[#F5B800] bg-[#071836] p-0.5 shadow-lg overflow-hidden ${
                isDense
                  ? 'h-12 w-12'
                  : isCompact
                  ? 'h-14 w-14'
                  : 'h-16 w-16'
              }`}
            >
              <SafeImage
                src={resolvedLogo}
                alt={displayBizName}
                loading="eager"
                fetchPriority="high"
                className="h-full w-full rounded-[9px] object-cover"
              />
            </div>
            <div className="min-w-0">
              <h1
                className={`font-display font-extrabold tracking-tight leading-none text-white drop-shadow-xs ${
                  isDense ? 'text-xl' : isCompact ? 'text-2xl' : 'text-[26px]'
                }`}
              >
                {line1}
              </h1>
              {line2 && (
                <p
                  className={`font-display font-extrabold tracking-tight leading-tight text-[#FACC15] drop-shadow-xs ${
                    isDense ? 'text-base' : isCompact ? 'text-lg' : 'text-xl'
                  }`}
                >
                  {line2}
                </p>
              )}
              <p
                className={`italic font-medium text-white/95 tracking-wide ${
                  isDense ? 'text-[10px]' : 'mt-0.5 text-xs'
                }`}
              >
                {tr(
                  lang,
                  'Build Stronger... Live Better...',
                  'బలమైన నిర్మాణం... మెరుగైన జీవనం...',
                )}
              </p>
              {(businessProprietor || businessPhone) && (
                <p className="text-[10px] text-slate-200/90 truncate">
                  {businessProprietor
                    ? `${tr(lang, 'Prop:', 'ప్రొప్రైటర్:')} ${ownerName}`
                    : ''}
                  {businessProprietor && businessPhone ? ' · ' : ''}
                  {businessPhone
                    ? `${tr(lang, 'Ph:', 'ఫోన్:')} ${businessPhone}`
                    : ''}
                </p>
              )}
            </div>
          </div>

          {/* Right: INVOICE / RECEIPT + Gold Bill # Pill + Date */}
          <div className="flex flex-col items-end shrink-0">
            <p
              className={`font-display font-extrabold tracking-wide text-white ${
                isDense ? 'text-sm' : 'text-base'
              }`}
            >
              {tr(lang, 'INVOICE / RECEIPT', 'ఇన్‌వాయిస్ / రసీదు')}
            </p>
            <div
              className={`mt-1 inline-flex items-center rounded-full bg-gradient-to-r from-[#F5B800] to-[#FFD54F] font-extrabold text-[#071D46] shadow-sm font-mono-num ${
                isDense
                  ? 'px-3 py-0.5 text-xs'
                  : 'px-3.5 py-0.5 text-xs'
              }`}
            >
              {tr(lang, 'Bill #:', 'బిల్ నం:')} {billNumber}
            </div>
            <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-100">
              <Calendar className="h-3 w-3 text-[#FACC15] shrink-0" />
              <span>
                {tr(lang, 'Date:', 'తేదీ:')} {formatDateTime(createdAt)}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* === 2. MAIN WHITE A4 BODY WITH CENTERED LOGO WATERMARK === */}
      <div
        className={`relative flex-1 flex flex-col justify-between ${
          isDense
            ? 'px-5 pt-1 pb-2 gap-1.5'
            : isCompact
            ? 'px-6 pt-1 pb-2.5 gap-2.5'
            : 'px-6 pt-1 pb-3 gap-3.5'
        }`}
      >
        {/* Centered Company Logo Watermark in Middle Background */}
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
        >
          <img
            src={WATERMARK_EMBLEM_URL}
            alt=""
            loading="eager"
            decoding="sync"
            className="w-[75%] max-w-[420px] h-auto object-contain mix-blend-multiply opacity-[0.13]"
          />
        </div>

        {/* === 2A. BILLED TO + CONCRETE MIXER SCENE + PAYMENT SUMMARY === */}
        <section
          className={`relative z-10 flex flex-row items-center justify-between gap-3 ${
            isDense
              ? 'min-h-[56px] py-0'
              : isCompact
              ? 'min-h-[82px] py-0.5'
              : 'min-h-[112px] py-1'
          }`}
        >
          {/* Mixer Truck & Construction Scene Center Backdrop (shown when not dense) */}
          {!isDense && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none flex absolute inset-0 items-center justify-center overflow-hidden z-0"
            >
              <img
                src={INVOICE_MIXER_SCENE_URL}
                alt=""
                loading="eager"
                decoding="sync"
                className={`${
                  isCompact ? 'h-[94px] max-w-[240px]' : 'h-[126px] max-w-[300px]'
                } w-auto object-contain mix-blend-multiply opacity-95`}
              />
            </div>
          )}

          {/* Left: Billed To Card */}
          <div
            className={`relative z-10 max-w-[265px] rounded-xl bg-[#E3EFFB]/92 border border-[#C6DDF5] shadow-2xs ${
              isDense ? 'px-2.5 py-1.5' : 'px-3 py-2'
            }`}
          >
            <div className="flex items-start gap-2">
              <div
                className={`mt-0.5 flex shrink-0 items-center justify-center rounded-full bg-[#0A2B66] text-white ${
                  isDense ? 'h-6 w-6' : 'h-7 w-7'
                }`}
              >
                <User className={isDense ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
              </div>
              <div className="min-w-0">
                <p className="text-[10.5px] font-extrabold text-[#0A2558] leading-tight">
                  {tr(lang, 'Billed To:', 'కస్టమర్ వివరాలు:')}
                </p>
                <p
                  className={`font-bold text-[#0F172A] leading-tight truncate ${
                    isDense ? 'text-xs' : 'text-sm'
                  }`}
                >
                  {resolveCustomerName(customerName, lang)}
                </p>
                {customerMobile && (
                  <p className="text-[10px] font-mono-num text-slate-600 leading-tight">
                    {tr(lang, 'Ph:', 'ఫోన్:')} {customerMobile}
                  </p>
                )}
                {!isDense && customerAddress && (
                  <p className="text-[10px] text-slate-600 leading-tight truncate">
                    {customerAddress}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Right: Payment Summary Card */}
          <div
            className={`relative z-10 min-w-[210px] rounded-xl bg-[#EDF5FD]/95 border border-[#B8D4F0] shadow-2xs ${
              isDense ? 'px-2.5 py-1.5 space-y-0.5' : 'px-3 py-2 space-y-1'
            }`}
          >
            <div className="flex items-center gap-1.5 border-b border-[#B8D4F0]/80 pb-0.5">
              <CreditCard className="h-3.5 w-3.5 text-[#0A2B66] shrink-0" />
              <p className="text-[11px] font-extrabold text-[#0A2558] underline decoration-[#0A2558]/60 underline-offset-2">
                {tr(lang, 'Payment Summary:', 'చెల్లింపు వివరాలు:')}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#0F172A]">
              <span>
                <span className="font-semibold text-slate-700">
                  {tr(lang, 'Mode:', 'విధానం:')}
                </span>{' '}
                <span className="font-bold">{modeLabel}</span>
              </span>
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[9px] font-extrabold text-white ${
                  isPaid ? 'bg-[#128C22]' : 'bg-[#D97706]'
                }`}
              >
                {statusLabel}
                {isPaid && <Check className="h-2.5 w-2.5 stroke-[3]" />}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className="font-semibold text-slate-700">
                {tr(lang, 'Items:', 'వస్తువులు:')}{' '}
                <strong className="text-[#0A1E42] font-mono-num">{itemCount}</strong>
              </span>
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[9px] font-extrabold text-white ${
                  billStatus === 'active' ? 'bg-[#1152B8]' : 'bg-rose-600'
                }`}
              >
                {stateLabel}
                {billStatus === 'active' && <Check className="h-2.5 w-2.5 stroke-[3]" />}
              </span>
            </div>
          </div>
        </section>

        {/* === 2B. ITEMS TABLE (AUTO SINGLE / 2-COL / 3-COL TO FIT 1 A4 PAGE) === */}
        <section className="relative z-10 flex-1 min-h-0 flex flex-col justify-start">
          {!isMultiCol ? (
            <div className="overflow-hidden rounded-xl border border-[#A6C7E8] bg-white/88 shadow-2xs">
              <table
                className={`w-full border-collapse ${
                  isDense
                    ? 'text-[10px] leading-tight'
                    : isCompact
                    ? 'text-[11px] leading-tight'
                    : 'text-xs leading-snug'
                }`}
              >
                <thead>
                  <tr className="bg-gradient-to-r from-[#07275D] via-[#0C387D] to-[#07275D] text-white">
                    <th
                      className={`${
                        isDense ? 'py-1 px-1.5' : isCompact ? 'py-1.5 px-2' : 'py-2 px-2'
                      } text-center font-bold border-r border-white/15 w-8`}
                    >
                      #
                    </th>
                    <th
                      className={`${
                        isDense ? 'py-1 px-2' : isCompact ? 'py-1.5 px-2.5' : 'py-2 px-3'
                      } text-left font-bold border-r border-white/15`}
                    >
                      {tr(lang, 'Item Description', 'వస్తువు వివరం')}
                    </th>
                    <th
                      className={`${
                        isDense ? 'py-1 px-1.5' : isCompact ? 'py-1.5 px-2' : 'py-2 px-2'
                      } text-center font-bold border-r border-white/15 w-12`}
                    >
                      {tr(lang, 'Qty', 'సంఖ్య')}
                    </th>
                    <th
                      className={`${
                        isDense ? 'py-1 px-1.5' : isCompact ? 'py-1.5 px-2' : 'py-2 px-2'
                      } text-right font-bold border-r border-white/15 whitespace-nowrap`}
                    >
                      {tr(lang, 'Rate', 'ధర')}
                    </th>
                    <th
                      className={`${
                        isDense ? 'py-1 px-1.5' : isCompact ? 'py-1.5 px-2' : 'py-2 px-2'
                      } text-right font-bold border-r border-white/15 whitespace-nowrap`}
                    >
                      {tr(lang, 'Disc', 'తగ్గింపు')}
                    </th>
                    <th
                      className={`${
                        isDense ? 'py-1 px-2' : isCompact ? 'py-1.5 px-2.5' : 'py-2 px-2.5'
                      } text-right font-bold whitespace-nowrap`}
                    >
                      {tr(lang, 'Total', 'మొత్తం')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {indexedItems.map((it, idx) => {
                    const cellPy = isDense
                      ? 'py-[2.5px]'
                      : isCompact
                      ? 'py-1'
                      : 'py-2';
                    return (
                      <tr
                        key={it.id}
                        className={`border-t border-[#C4DBF2] ${
                          idx % 2 === 0 ? 'bg-[#F2F7FD]/85' : 'bg-white/90'
                        }`}
                      >
                        <td
                          className={`${cellPy} px-1.5 text-center font-semibold text-slate-700 border-r border-[#C4DBF2] tabular-nums`}
                        >
                          {it.index}
                        </td>
                        <td
                          className={`${cellPy} px-2.5 font-bold text-[#0A1E42] border-r border-[#C4DBF2] max-w-[300px] truncate`}
                        >
                          {it.displayName}
                          {it.varLabel && (
                            <span className="font-medium text-slate-600">
                              {it.varLabel}
                            </span>
                          )}
                        </td>
                        <td
                          className={`${cellPy} px-1.5 text-center font-semibold text-slate-800 border-r border-[#C4DBF2] font-mono-num tabular-nums`}
                        >
                          {it.quantity}
                        </td>
                        <td
                          className={`${cellPy} px-2 text-right font-medium text-slate-800 border-r border-[#C4DBF2] font-mono-num tabular-nums whitespace-nowrap`}
                        >
                          {formatRs(it.rate, lang)}
                        </td>
                        <td
                          className={`${cellPy} px-2 text-right font-medium text-slate-700 border-r border-[#C4DBF2] font-mono-num tabular-nums whitespace-nowrap`}
                        >
                          {formatRs(it.discount, lang)}
                        </td>
                        <td
                          className={`${cellPy} px-2.5 text-right font-extrabold text-[#0A1E42] font-mono-num tabular-nums whitespace-nowrap`}
                        >
                          {formatRs(it.total, lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Multi-Column High-Density Table (2-col for 28-95 items, 3-col for 96+ items) */
            <div
              className={`grid items-start ${
                useThreeCol ? 'grid-cols-3 gap-1' : 'grid-cols-2 gap-1.5'
              }`}
            >
              {columnChunks.map((chunk, colIdx) => (
                <div
                  key={colIdx}
                  className="overflow-hidden rounded-lg border border-[#A6C7E8] bg-white/90"
                >
                  <table
                    className={`w-full border-collapse table-fixed ${
                      useThreeCol
                        ? 'text-[7px] leading-[1.08]'
                        : isUltraDense
                        ? 'text-[8px] leading-[1.12]'
                        : 'text-[9.5px] leading-[1.18]'
                    }`}
                  >
                    <thead>
                      <tr className="bg-gradient-to-r from-[#07275D] via-[#0C387D] to-[#07275D] text-white">
                        <th className="py-1 px-1 text-center font-bold border-r border-white/15 w-[10%]">
                          #
                        </th>
                        <th className="py-1 px-1 text-left font-bold border-r border-white/15">
                          {tr(lang, 'Item', 'వస్తువు')}
                        </th>
                        <th className="py-1 px-0.5 text-center font-bold border-r border-white/15 w-[11%]">
                          {tr(lang, 'Qty', 'సం')}
                        </th>
                        {!useThreeCol && (
                          <th className="py-1 px-1 text-right font-bold border-r border-white/15 w-[19%]">
                            {tr(lang, 'Rate', 'ధర')}
                          </th>
                        )}
                        <th className="py-1 px-1 text-right font-bold w-[22%]">
                          {tr(lang, 'Total', 'మొత్తం')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {chunk.map((it, rIdx) => {
                        const rowPy = useThreeCol
                          ? 'py-[0.5px]'
                          : isUltraDense
                          ? 'py-[1px]'
                          : 'py-[2px]';
                        return (
                          <tr
                            key={it.id}
                            className={`border-t border-[#C4DBF2] ${
                              rIdx % 2 === 0 ? 'bg-[#F2F7FD]/85' : 'bg-white/95'
                            }`}
                          >
                            <td
                              className={`${rowPy} px-0.5 text-center font-semibold text-slate-600 border-r border-[#C4DBF2] tabular-nums`}
                            >
                              {it.index}
                            </td>
                            <td
                              className={`${rowPy} px-1 font-bold text-[#0A1E42] border-r border-[#C4DBF2] truncate`}
                            >
                              {it.displayName}
                              {it.varLabel && (
                                <span className="font-normal text-slate-600">
                                  {it.varLabel}
                                </span>
                              )}
                            </td>
                            <td
                              className={`${rowPy} px-0.5 text-center font-semibold text-slate-800 border-r border-[#C4DBF2] font-mono-num tabular-nums`}
                            >
                              {it.quantity}
                            </td>
                            {!useThreeCol && (
                              <td
                                className={`${rowPy} px-1 text-right font-medium text-slate-700 border-r border-[#C4DBF2] font-mono-num tabular-nums whitespace-nowrap`}
                              >
                                {formatCompactMoney(it.rate)}
                              </td>
                            )}
                            <td
                              className={`${rowPy} px-1 text-right font-extrabold text-[#0A1E42] font-mono-num tabular-nums whitespace-nowrap`}
                            >
                              {formatCompactMoney(it.total)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* === 2C. TWO-COLUMN STATUS (STAMP OR DUE QR) + TOTALS BOX === */}
        <section className="relative z-10 grid grid-cols-12 gap-3 items-center shrink-0">
          {/* Left Column: Circular Green Paid Stamp OR Due UPI QR Card */}
          <div className="col-span-6 flex flex-col items-center justify-center">
            {isPaid ? (
              <PaidRubberStampSvg
                amountLabel={formatRs(amountPaid || grandTotal, lang)}
                modeLabel={modeLabel}
                lang={lang}
                compact={isCompact}
                dense={isDense}
              />
            ) : (
              <div
                className={`w-full rounded-xl border border-amber-300/90 bg-[#FFF9ED]/95 shadow-xs ${
                  isDense ? 'p-2 space-y-1.5' : 'p-3 space-y-2'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {upiEnabled && dueQrDataUrl && (
                    <img
                      src={dueQrDataUrl}
                      alt={`Due UPI QR for ${billNumber}`}
                      loading="eager"
                      decoding="sync"
                      className={`${
                        isDense
                          ? 'h-16 w-16'
                          : isCompact
                          ? 'h-20 w-20'
                          : 'h-24 w-24'
                      } rounded-lg border border-amber-200 bg-white p-0.5 shrink-0 shadow-2xs`}
                    />
                  )}
                  <div className="min-w-0 text-left space-y-0.5">
                    <p
                      className={`font-extrabold font-mono-num text-amber-950 leading-tight ${
                        isDense ? 'text-xs' : 'text-sm'
                      }`}
                    >
                      {tr(lang, 'Due Balance:', 'బాకీ మొత్తం:')}{' '}
                      {formatRs(pendingBalance, lang)}
                    </p>
                    <p
                      className={`font-semibold text-amber-900/90 leading-snug ${
                        isDense ? 'text-[10px]' : 'text-[11px]'
                      }`}
                    >
                      {upiEnabled
                        ? tr(
                            lang,
                            'Scan QR with PhonePe / GPay / Any UPI',
                            'PhonePe / GPay / ఏదైనా UPI తో QR స్కాన్ చేయండి',
                          )
                        : tr(
                            lang,
                            'UPI payments are disabled. Pay via Cash or Bank Transfer.',
                            'UPI నిలిపివేయబడింది. నగదు లేదా బ్యాంక్ ద్వారా చెల్లించండి.',
                          )}
                    </p>
                    {upiEnabled && duePayeeName && (
                      <p className="text-[10px] font-medium text-amber-800/85 truncate">
                        {duePayeeName} · Bill {billNumber}
                      </p>
                    )}
                  </div>
                </div>

                {upiEnabled && (
                  <div className="grid grid-cols-2 gap-2 no-print">
                    {phonePeUri ? (
                      <a
                        href={phonePeUri}
                        onClick={onUpiAnchorClick}
                        className="py-2 px-2 rounded-xl bg-[#5F259F] text-white text-xs font-extrabold flex items-center justify-center gap-1 hover:opacity-95 shadow-sm"
                      >
                        {tr(lang, 'Pay via PhonePe', 'PhonePe లో చెల్లించు')}
                      </a>
                    ) : onFallbackOpenUpiModal ? (
                      <button
                        type="button"
                        onClick={onFallbackOpenUpiModal}
                        className="py-2 px-2 rounded-xl bg-[#5F259F] text-white text-xs font-extrabold flex items-center justify-center gap-1 hover:opacity-95 shadow-sm cursor-pointer"
                      >
                        {tr(lang, 'Pay via PhonePe', 'PhonePe లో చెల్లించు')}
                      </button>
                    ) : null}

                    {genericUpiUri ? (
                      <a
                        href={genericUpiUri}
                        onClick={onUpiAnchorClick}
                        className="py-2 px-2 rounded-xl bg-[#0A2240] text-white text-xs font-extrabold flex items-center justify-center gap-1 hover:bg-[#1D4ED8] shadow-sm"
                      >
                        {tr(lang, 'Pay Any UPI App', 'ఏదైనా UPI యాప్')}
                      </a>
                    ) : onFallbackOpenUpiModal ? (
                      <button
                        type="button"
                        onClick={onFallbackOpenUpiModal}
                        className="py-2 px-2 rounded-xl bg-[#0A2240] text-white text-xs font-extrabold flex items-center justify-center gap-1 hover:bg-[#1D4ED8] shadow-sm cursor-pointer"
                      >
                        {tr(lang, 'Pay Any UPI App', 'ఏదైనా UPI యాప్')}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Bordered Totals Card with Navy/Gold Grand Total Row */}
          <div className="col-span-6">
            <div className="overflow-hidden rounded-xl border border-[#9CC0E4] bg-white/92 shadow-2xs">
              <div
                className={`flex items-center justify-between border-b border-[#D2E3F4] bg-[#F5F9FE]/80 ${totalsRowPad}`}
              >
                <span className="font-semibold text-[#0F172A]">
                  {tr(lang, 'Subtotal', 'సబ్‌టోటల్')}
                </span>
                <span className="font-bold font-mono-num tabular-nums text-[#0F172A]">
                  {formatRs(subtotal, lang)}
                </span>
              </div>

              <div
                className={`flex items-center justify-between border-b border-[#D2E3F4] ${totalsRowPad}`}
              >
                <span className="font-semibold text-[#0F172A]">
                  {tr(lang, 'Discount', 'డిస్కౌంట్')}
                </span>
                <span className="font-bold font-mono-num tabular-nums text-[#0F172A]">
                  - {formatRs(discountAmount, lang)}
                </span>
              </div>

              {labourCharge > 0 && (
                <div
                  className={`flex items-center justify-between border-b border-[#D2E3F4] bg-[#F5F9FE]/60 ${totalsRowPad}`}
                >
                  <span className="font-semibold text-[#0F172A]">
                    {tr(lang, 'Labour Charges', 'లేబర్ ఛార్జీలు')}
                  </span>
                  <span className="font-bold font-mono-num tabular-nums text-[#0F172A]">
                    {formatRs(labourCharge, lang)}
                  </span>
                </div>
              )}

              {autoCharge > 0 && (
                <div
                  className={`flex items-center justify-between border-b border-[#D2E3F4] ${totalsRowPad}`}
                >
                  <span className="font-semibold text-[#0F172A]">
                    {tr(lang, 'Auto / Transport', 'రవాణా ఛార్జ్')}
                  </span>
                  <span className="font-bold font-mono-num tabular-nums text-[#0F172A]">
                    {formatRs(autoCharge, lang)}
                  </span>
                </div>
              )}

              {totalTax > 0 && (
                <div
                  className={`flex items-center justify-between border-b border-[#D2E3F4] ${totalsRowPad}`}
                >
                  <span className="font-semibold text-[#0F172A]">
                    {tr(lang, 'GST / Tax', 'పన్ను')}
                  </span>
                  <span className="font-bold font-mono-num tabular-nums text-[#0F172A]">
                    {formatRs(totalTax, lang)}
                  </span>
                </div>
              )}

              {/* Navy + Gold Grand Total Highlight Bar */}
              <div
                className={`flex items-center justify-between bg-gradient-to-r from-[#07265A] via-[#0D397E] to-[#07265A] ${
                  isDense ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
                }`}
              >
                <span className="font-extrabold text-white">
                  {tr(lang, 'Grand Total', 'మొత్తం బిల్')}
                </span>
                <span className="font-extrabold font-mono-num tabular-nums text-[#FACC15]">
                  {formatRs(grandTotal, lang)}
                </span>
              </div>

              <div
                className={`flex items-center justify-between border-b border-[#D2E3F4] bg-[#F5F9FE]/70 ${totalsRowPad}`}
              >
                <span className="font-semibold text-[#0F172A]">
                  {tr(lang, 'Amount Paid', 'చెల్లించిన మొత్తం')}
                </span>
                <span className="font-bold font-mono-num tabular-nums text-[#0B741B]">
                  {formatRs(amountPaid, lang)}
                </span>
              </div>

              <div className={`flex items-center justify-between ${totalsRowPad}`}>
                <span className="font-semibold text-[#0F172A]">
                  {tr(lang, 'Pending Balance', 'బాకీ మొత్తం')}
                </span>
                <span
                  className={`font-extrabold font-mono-num tabular-nums ${
                    isDue ? 'text-rose-600' : 'text-[#0F172A]'
                  }`}
                >
                  {formatRs(isDue ? pendingBalance : 0, lang)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Optional Customer Portal Interactive Controls (Hidden on Print) */}
        {isDue && extraDueSlot && (
          <div className="relative z-10 no-print">{extraDueSlot}</div>
        )}

        {/* === 2D. THANK YOU MESSAGE + 3 TRUST PILLARS + CEMENT BAGS VISUAL === */}
        {!isDense ? (
          <section className="relative z-10 grid grid-cols-12 gap-3 items-end shrink-0">
            <div className={`col-span-7 ${isCompact ? 'space-y-2 pb-0.5' : 'space-y-3 pb-1'}`}>
              <div>
                <p
                  className={`font-serif italic font-bold leading-tight text-[#08245C] ${
                    isCompact ? 'text-xl' : 'text-2xl'
                  }`}
                >
                  {tr(
                    lang,
                    'Thank you for your Business!',
                    'మీ వ్యాపారానికి ధన్యవాదాలు!',
                  )}
                </p>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 240 16"
                  className="mt-0.5 h-2.5 w-44"
                >
                  <path
                    d="M4,12 Q115,2 234,6"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              <div className="grid grid-cols-3 divide-x divide-[#1E3A6E]/35 text-center">
                <div className="px-1 flex flex-col items-center gap-0.5">
                  <ShieldCheck className={isCompact ? 'h-4 w-4 text-[#0A357A]' : 'h-5 w-5 text-[#0A357A]'} />
                  <span className="text-[10px] font-extrabold leading-tight text-[#0A1E42]">
                    {tr(lang, 'Quality Cement', 'నాణ్యమైన సిమెంట్')}
                  </span>
                </div>
                <div className="px-1 flex flex-col items-center gap-0.5">
                  <Handshake className={isCompact ? 'h-4 w-4 text-[#0A357A]' : 'h-5 w-5 text-[#0A357A]'} />
                  <span className="text-[10px] font-extrabold leading-tight text-[#0A1E42]">
                    {tr(lang, 'Trusted Service', 'నమ్మకమైన సేవ')}
                  </span>
                </div>
                <div className="px-1 flex flex-col items-center gap-0.5">
                  <Building2 className={isCompact ? 'h-4 w-4 text-[#0A357A]' : 'h-5 w-5 text-[#0A357A]'} />
                  <span className="text-[10px] font-extrabold leading-tight text-[#0A1E42]">
                    {tr(lang, 'Strong Foundation', 'బలమైన పునాది')}
                  </span>
                </div>
              </div>
            </div>

            <div className="col-span-5 flex justify-end items-end overflow-hidden">
              <img
                src={INVOICE_CEMENT_BAGS_URL}
                alt="Cement bags and construction helmet"
                loading="eager"
                decoding="sync"
                className={`${
                  isCompact ? 'max-h-[96px] max-w-[180px]' : 'max-h-[135px] max-w-[235px]'
                } w-auto object-contain mix-blend-multiply`}
              />
            </div>
          </section>
        ) : !isUltraDense ? (
          /* Compact Single-Line Thank You + Trust Strip for 16–53 item bills */
          <section className="relative z-10 flex items-center justify-between gap-2 border-t border-[#D2E3F4] pt-1 shrink-0">
            <p className="font-serif italic font-bold text-sm text-[#08245C]">
              {tr(lang, 'Thank you for your Business!', 'మీ వ్యాపారానికి ధన్యవాదాలు!')}
            </p>
            <div className="flex items-center gap-3 text-[9.5px] font-extrabold text-[#0A1E42]">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0A357A]" />
                {tr(lang, 'Quality Cement', 'నాణ్యమైన సిమెంట్')}
              </span>
              <span className="inline-flex items-center gap-1">
                <Handshake className="h-3.5 w-3.5 text-[#0A357A]" />
                {tr(lang, 'Trusted Service', 'నమ్మకమైన సేవ')}
              </span>
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-[#0A357A]" />
                {tr(lang, 'Strong Foundation', 'బలమైన పునాది')}
              </span>
            </div>
          </section>
        ) : null}

        {businessAddress && !isUltraDense && (
          <p className="relative z-10 text-center text-[9.5px] text-slate-500 leading-tight truncate shrink-0">
            {businessAddress}
          </p>
        )}
      </div>

      {/* === 3. CURVED NAVY & GOLD FOOTER WITH BARCODE & SIGNATURE === */}
      <footer
        className={`relative shrink-0 overflow-hidden bg-gradient-to-r from-[#071D46] via-[#0B2D6B] to-[#06183A] text-white ${
          isDense
            ? 'pt-5 pb-2 px-5'
            : isCompact
            ? 'pt-6 pb-2.5 px-6'
            : 'pt-7 pb-3 px-6'
        }`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 900 72"
          preserveAspectRatio="none"
          className={`pointer-events-none absolute top-0 left-0 w-full ${
            isDense ? 'h-6' : 'h-8'
          }`}
        >
          <path d="M0,0 L900,0 L900,12 Q660,70 430,28 T0,22 Z" fill="#FFFFFF" />
          <path
            d="M0,18 Q210,0 435,28 T900,10 L900,24 Q660,76 430,38 T0,30 Z"
            fill="#F5B800"
          />
        </svg>

        <div className="relative z-10 flex flex-row items-center justify-between gap-4">
          {/* Bottom Left: Crisp White Code 128 Barcode Card */}
          <div className="rounded-md bg-white px-2.5 py-1 shadow-md">
            <BarcodeGraphic
              value={barcodeValue}
              height={isDense ? 26 : isCompact ? 32 : 38}
            />
          </div>

          {/* Bottom Right: Thank you for choosing Business! */}
          <div className="text-right">
            <p className="text-[11px] italic font-medium text-slate-100 leading-tight">
              {footerMessage
                ? resolveFooterMessage(footerMessage, lang)
                : tr(lang, 'Thank you for choosing', 'మమ్మల్ని ఎంచుకున్నందుకు ధన్యవాదాలు')}
            </p>
            <p
              className={`font-display italic font-extrabold text-[#FACC15] tracking-tight leading-tight ${
                isDense ? 'text-base' : 'text-xl'
              }`}
            >
              {displayBizName}!
            </p>
            <div className="mt-0.5 ml-auto h-0.5 w-32 rounded-full bg-gradient-to-r from-transparent via-[#FACC15] to-[#F59E0B]" />
          </div>
        </div>
      </footer>
    </article>
  );
}
