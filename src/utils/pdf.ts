import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import {
  APP_LOGO_URL,
  COMPANY_LOGO_URL,
  INVOICE_CEMENT_BAGS_URL,
  INVOICE_MIXER_SCENE_URL,
  WATERMARK_EMBLEM_URL,
} from '../constants/catalogSeed';
import type { Bill, BillItem, Business, BusinessSettings, Product, UpiSetting } from '../types';
import { drawCode128OnCanvas, generateCode128DataUrl } from './barcode';
import { formatDateTime } from './format';
import {
  COMPANY_NAME_TE,
  type AppLang,
  resolveAddress,
  resolveCompanyName,
  resolveCustomerName,
  resolveFooterMessage,
  resolveInvoiceNotes,
  resolveOwnerName,
  resolveProductName,
  translatePaymentMethod,
  translateStatus,
  translateVariant,
} from './i18n';
import { buildCustomerInvoiceUrl } from './publicUrl';
import { buildUpiQrUri, normalizeUpiId } from './upi';

function money(val: number | undefined, lang: AppLang = 'en'): string {
  const n = Number(val || 0);
  const formatted = n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return lang === 'te' ? `₹${formatted}` : `Rs. ${formatted}`;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

const TE_FONT = '"Noto Sans Telugu", "DM Sans", sans-serif';

function isBillPaidFull(bill: Bill): boolean {
  return bill.paymentStatus === 'paid' || Number(bill.pendingBalance || 0) <= 0.01;
}

async function buildBillQrDataUrl(
  bill: Bill,
  _business: Business | null,
  upiSettings?: UpiSetting | null,
): Promise<{ dataUrl: string; isUpiDue: boolean }> {
  const isDue = bill.billStatus === 'active' && !isBillPaidFull(bill);
  if (isDue) {
    if (upiSettings?.upiEnabled === false) {
      return { dataUrl: '', isUpiDue: false };
    }
    if (upiSettings?.activeMode === 'uploaded' && upiSettings?.uploadedQrDataUrl) {
      return { dataUrl: upiSettings.uploadedQrDataUrl, isUpiDue: true };
    }
    const cleanUpi = normalizeUpiId(upiSettings?.upiId);
    if (cleanUpi) {
      const uri = buildUpiQrUri({
        upiId: cleanUpi,
        businessName: upiSettings?.businessName || _business?.name || '',
        payeeName: upiSettings?.accountHolderName || _business?.proprietor || '',
        amount: bill.pendingBalance,
        invoiceNumber: bill.billNumber,
        note: `Bill ${bill.billNumber}`,
        transactionRef: bill.billNumber,
      });
      if (uri) {
        const dataUrl = await QRCode.toDataURL(uri, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: 'M',
        });
        return { dataUrl, isUpiDue: true };
      }
    }
    if (upiSettings?.uploadedQrDataUrl) {
      return { dataUrl: upiSettings.uploadedQrDataUrl, isUpiDue: true };
    }
    const link = buildCustomerInvoiceUrl(bill.publicToken);
    const dataUrl = await QRCode.toDataURL(link, { width: 220, margin: 1 });
    return { dataUrl, isUpiDue: false };
  }
  return { dataUrl: '', isUpiDue: false };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string,
): void {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawCircularPaidStamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  amountText: string,
  modeText: string,
  lang: AppLang,
  fontFamily: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.14);

  // Subtle distressed outer green halo
  ctx.fillStyle = 'rgba(240, 253, 244, 0.9)';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Outer textured ring
  ctx.strokeStyle = '#118B22';
  ctx.lineWidth = 10;
  ctx.setLineDash([22, 4, 14, 3, 28, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dashed seal ring
  ctx.strokeStyle = '#149B27';
  ctx.lineWidth = 3.5;
  ctx.setLineDash([9, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, radius - 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Top checkmark badge
  ctx.fillStyle = '#128C22';
  ctx.beginPath();
  ctx.arc(0, -radius * 0.56, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-13, -radius * 0.56);
  ctx.lineTo(-3, -radius * 0.56 + 10);
  ctx.lineTo(15, -radius * 0.56 - 11);
  ctx.stroke();

  // Top flanking stars
  drawStar(ctx, -56, -radius * 0.49, 11, 5, '#128C22');
  drawStar(ctx, -82, -radius * 0.39, 7, 3.2, '#128C22');
  drawStar(ctx, 56, -radius * 0.49, 11, 5, '#128C22');
  drawStar(ctx, 82, -radius * 0.39, 7, 3.2, '#128C22');

  // Ribbon swallowtail ends
  const ribW = radius * 2.26;
  const ribH = 66;
  ctx.fillStyle = '#0A6418';
  ctx.beginPath();
  ctx.moveTo(-ribW / 2 - 24, -ribH / 2 + 12);
  ctx.lineTo(-ribW / 2 + 16, -ribH / 2 + 12);
  ctx.lineTo(-ribW / 2 + 10, ribH / 2 + 12);
  ctx.lineTo(-ribW / 2 - 22, ribH / 2 + 14);
  ctx.lineTo(-ribW / 2 - 8, 12);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(ribW / 2 + 24, -ribH / 2 + 12);
  ctx.lineTo(ribW / 2 - 16, -ribH / 2 + 12);
  ctx.lineTo(ribW / 2 - 10, ribH / 2 + 12);
  ctx.lineTo(ribW / 2 + 22, ribH / 2 + 14);
  ctx.lineTo(ribW / 2 + 8, 12);
  ctx.closePath();
  ctx.fill();

  // Center green ribbon banner
  const ribGrad = ctx.createLinearGradient(-ribW / 2, 0, ribW / 2, 0);
  ribGrad.addColorStop(0, '#0B761C');
  ribGrad.addColorStop(0.5, '#16A328');
  ribGrad.addColorStop(1, '#0B761C');
  drawRoundedRectPath(ctx, -ribW / 2, -ribH / 2, ribW, ribH, 7);
  ctx.fillStyle = ribGrad;
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${lang === 'te' ? 24 : 29}px ${fontFamily}`;
  ctx.fillText(
    lang === 'te' ? 'చెల్లించబడింది - PAID' : 'AMOUNT PAID - PAID',
    0,
    2,
  );

  // Paid amount + mode line
  ctx.fillStyle = '#0B741B';
  ctx.font = `800 24px ${fontFamily}`;
  ctx.fillText(`${amountText} (${modeText})`, 0, radius * 0.42);

  // Bottom star arc
  drawStar(ctx, 0, radius * 0.72, 13, 6, '#128C22');
  drawStar(ctx, -34, radius * 0.67, 9, 4.2, '#128C22');
  drawStar(ctx, -62, radius * 0.58, 6.5, 3, '#128C22');
  drawStar(ctx, 34, radius * 0.67, 9, 4.2, '#128C22');
  drawStar(ctx, 62, radius * 0.58, 6.5, 3, '#128C22');

  ctx.restore();
}

function splitCompanyBrand(name: string, lang: AppLang): { line1: string; line2: string } {
  const clean = name.trim();
  if (!clean) return { line1: 'USHA', line2: 'CEMENT WORK' };
  if (lang === 'te') return { line1: clean, line2: '' };
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { line1: clean.toUpperCase(), line2: '' };
  return {
    line1: parts[0].toUpperCase(),
    line2: parts.slice(1).join(' ').toUpperCase(),
  };
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + ellipsis : ellipsis;
}

/**
 * Unified high-DPI Single-Page A4 Branded Invoice Canvas Renderer (1240 x 1754 exact A4 ratio).
 * Dynamically adapts spacing, typography, and switches to a 2-column items table for large bills
 * so ANY number of items fits cleanly on ONE SINGLE A4 page for PDF, Print, and WhatsApp Image.
 */
async function renderBrandedA4InvoiceCanvas(
  bill: Bill,
  items: BillItem[],
  business: Business | null,
  settings: BusinessSettings | null | undefined,
  lang: AppLang,
  products: Product[],
  upiSettings?: UpiSetting | null,
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const isPaid = isBillPaidFull(bill);
  const [qrInfo, logoPrimary, logoFallback, wmImg, mixerImg, bagsImg] = await Promise.all([
    isPaid
      ? Promise.resolve({ dataUrl: '', isUpiDue: false })
      : buildBillQrDataUrl(bill, business, upiSettings),
    loadImage(business?.logoUrl || COMPANY_LOGO_URL),
    loadImage(APP_LOGO_URL),
    loadImage(WATERMARK_EMBLEM_URL),
    loadImage(INVOICE_MIXER_SCENE_URL),
    loadImage(INVOICE_CEMENT_BAGS_URL),
  ]);
  const logoImg = logoPrimary || logoFallback;
  const dueQrImg = qrInfo.dataUrl ? await loadImage(qrInfo.dataUrl) : null;

  // Fixed exact A4 portrait canvas (210mm x 297mm @ 150 DPI) — ALWAYS 1 single page
  const W = 1240;
  const totalH = 1754;
  const padX = 48;
  const contentW = W - padX * 2;
  const fontFamily =
    lang === 'te' ? TE_FONT : '"Plus Jakarta Sans", "DM Sans", sans-serif';

  const safeItems: BillItem[] =
    items.length > 0
      ? items
      : [
          {
            id: 'fallback_0',
            billId: bill.id,
            businessId: bill.businessId,
            ownerUid: bill.ownerUid,
            authorizedUids: [],
            productId: '',
            productCode: '',
            productName: bill.itemsSummary || bill.billNumber,
            quantity: 1,
            unitPrice: bill.grandTotal,
            discount: 0,
            taxRate: 0,
            taxAmount: 0,
            lineTotal: bill.grandTotal,
          },
        ];

  const itemCount = safeItems.length;
  const isCompact = itemCount >= 8;
  const isDense = itemCount >= 16;
  const useTwoCol = itemCount >= 28;

  // Precompute totals rows so we know exact vertical budget upfront
  const totalsRows: Array<{ label: string; value: string; highlight?: boolean; danger?: boolean }> = [
    { label: lang === 'te' ? 'సబ్‌టోటల్' : 'Subtotal', value: money(bill.subtotal, lang) },
    { label: lang === 'te' ? 'డిస్కౌంట్' : 'Discount', value: `- ${money(bill.discountAmount, lang)}` },
  ];
  if ((bill.labourCharge || 0) > 0) {
    totalsRows.push({
      label: lang === 'te' ? 'లేబర్ ఛార్జీలు' : 'Labour Charges',
      value: money(bill.labourCharge, lang),
    });
  }
  if ((bill.autoCharge || 0) > 0) {
    totalsRows.push({
      label: lang === 'te' ? 'రవాణా ఛార్జ్' : 'Auto / Transport',
      value: money(bill.autoCharge, lang),
    });
  }
  if ((bill.totalTax || 0) > 0) {
    totalsRows.push({
      label: lang === 'te' ? 'పన్ను / GST' : 'GST / Tax',
      value: money(bill.totalTax, lang),
    });
  }
  totalsRows.push({
    label: lang === 'te' ? 'మొత్తం బిల్' : 'Grand Total',
    value: money(bill.grandTotal, lang),
    highlight: true,
  });
  totalsRows.push({
    label: lang === 'te' ? 'చెల్లించిన మొత్తం' : 'Amount Paid',
    value: money(bill.amountPaid, lang),
  });
  totalsRows.push({
    label: lang === 'te' ? 'బాకీ మొత్తం' : 'Pending Balance',
    value: money(isPaid ? 0 : bill.pendingBalance, lang),
    danger: !isPaid,
  });

  // Vertical layout budget across fixed 1754px A4 height
  const headerScale = isDense ? 0.78 : 1;
  const metaTopY = isDense ? 202 : 264;
  const tableTopY = isDense ? 326 : isCompact ? 422 : 472;
  const footerH = isDense ? 154 : 206;
  const footerTopY = totalH - footerH;
  const lowerBlockH = isDense ? 52 : isCompact ? 148 : 310;

  const sumRowH = isDense ? 32 : isCompact ? 41 : 50;
  const sumHighlightH = isDense ? 40 : isCompact ? 48 : 60;
  const totalSumH = totalsRows.reduce((s, r) => s + (r.highlight ? sumHighlightH : sumRowH), 0);
  const stampRadius = isDense ? 86 : isCompact ? 112 : 144;
  const leftStatusMinH = isPaid ? stampRadius * 2 + 6 : isDense ? 174 : isCompact ? 210 : 244;
  const middleBlockH = Math.max(totalSumH, leftStatusMinH);

  const gapAfterTable = isDense ? 14 : isCompact ? 20 : 32;
  const gapBeforeLower = isDense ? 10 : isCompact ? 14 : 20;
  const maxTableAreaH = Math.max(
    220,
    footerTopY - lowerBlockH - gapBeforeLower - middleBlockH - gapAfterTable - tableTopY,
  );

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize invoice canvas');

  // Crisp pure white A4 paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, totalH);

  // === 1. TOP CURVED NAVY & GOLD HERO HEADER ===
  ctx.save();
  const hY = (v: number) => Math.round(v * headerScale);
  const goldWaveGrad = ctx.createLinearGradient(0, 0, W, hY(240));
  goldWaveGrad.addColorStop(0, '#F5B800');
  goldWaveGrad.addColorStop(0.55, '#FFD54F');
  goldWaveGrad.addColorStop(1, '#D99100');
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, hY(244));
  ctx.bezierCurveTo(W * 0.72, hY(232), W * 0.45, hY(310), 0, hY(272));
  ctx.closePath();
  ctx.fillStyle = goldWaveGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, hY(224));
  ctx.bezierCurveTo(W * 0.72, hY(214), W * 0.44, hY(294), 0, hY(248));
  ctx.closePath();
  ctx.clip();

  const headerGrad = ctx.createLinearGradient(0, 0, W, hY(260));
  headerGrad.addColorStop(0, '#061A40');
  headerGrad.addColorStop(0.55, '#0C3172');
  headerGrad.addColorStop(1, '#071D46');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, W, hY(300));

  // Decorative diagonal cyan streaks
  ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.beginPath();
  ctx.moveTo(685, 0);
  ctx.lineTo(745, 0);
  ctx.lineTo(590, hY(270));
  ctx.lineTo(540, hY(270));
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.beginPath();
  ctx.moveTo(760, 0);
  ctx.lineTo(786, 0);
  ctx.lineTo(632, hY(270));
  ctx.lineTo(612, hY(270));
  ctx.closePath();
  ctx.fill();

  // Bold diagonal golden divider ribbon
  const diagGold = ctx.createLinearGradient(680, 0, 840, hY(250));
  diagGold.addColorStop(0, '#FFE066');
  diagGold.addColorStop(0.5, '#F5B800');
  diagGold.addColorStop(1, '#D48C00');
  ctx.fillStyle = diagGold;
  ctx.beginPath();
  ctx.moveTo(815, 0);
  ctx.lineTo(862, 0);
  ctx.lineTo(705, hY(255));
  ctx.lineTo(662, hY(255));
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Top-Left Company Logo
  const logoSize = isDense ? 104 : 136;
  const logoX = padX;
  const logoY = isDense ? 24 : 34;
  if (logoImg) {
    ctx.save();
    drawRoundedRectPath(ctx, logoX, logoY, logoSize, logoSize, isDense ? 20 : 24);
    ctx.fillStyle = '#071836';
    ctx.fill();
    ctx.clip();
    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, logoX, logoY, logoSize, logoSize, isDense ? 20 : 24);
    ctx.strokeStyle = '#F5B800';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  // Brand Title Lockup
  const bizName = resolveCompanyName(business?.name, lang);
  const { line1, line2 } = splitCompanyBrand(bizName, lang);
  const textX = logoImg ? logoX + logoSize + 22 : padX;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${lang === 'te' ? (isDense ? 32 : 40) : isDense ? 44 : 56}px ${fontFamily}`;
  ctx.fillText(line1, textX, isDense ? 66 : 88);

  if (line2) {
    ctx.fillStyle = '#FACC15';
    ctx.font = `800 ${isDense ? 34 : 44}px ${fontFamily}`;
    ctx.fillText(line2, textX, isDense ? 106 : 138);
  }

  ctx.fillStyle = '#F1F5F9';
  ctx.font = `italic 600 ${isDense ? 19 : 23}px ${fontFamily}`;
  ctx.fillText(
    lang === 'te'
      ? 'బలమైన నిర్మాణం... మెరుగైన జీవనం...'
      : 'Build Stronger... Live Better...',
    textX,
    line2 ? (isDense ? 136 : 176) : isDense ? 104 : 134,
  );

  const subContact = [
    business?.proprietor
      ? `${lang === 'te' ? 'ప్రొప్రైటర్' : 'Prop'}: ${resolveOwnerName(business.proprietor, lang)}`
      : '',
    business?.phone ? `${lang === 'te' ? 'ఫోన్' : 'Ph'}: ${business.phone}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (subContact) {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    ctx.font = `500 ${isDense ? 15 : 18}px ${fontFamily}`;
    ctx.fillText(subContact, textX, line2 ? (isDense ? 160 : 206) : isDense ? 130 : 168);
  }

  // Right Header: INVOICE / RECEIPT + Gold Bill Pill + Date
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${isDense ? 26 : 31}px ${fontFamily}`;
  ctx.fillText(
    lang === 'te' ? 'ఇన్‌వాయిస్ / రసీదు' : 'INVOICE / RECEIPT',
    W - padX,
    isDense ? 54 : 74,
  );

  const billLabel = `${lang === 'te' ? 'బిల్ నం' : 'Bill #'}: ${bill.billNumber}`;
  ctx.font = `800 ${isDense ? 20 : 24}px ${fontFamily}`;
  const pillW = Math.max(isDense ? 230 : 265, ctx.measureText(billLabel).width + 48);
  const pillH = isDense ? 38 : 46;
  const pillX = W - padX - pillW;
  const pillY = isDense ? 70 : 94;
  const pillGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
  pillGrad.addColorStop(0, '#F5B800');
  pillGrad.addColorStop(1, '#FFD54F');
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = pillGrad;
  ctx.fill();

  ctx.fillStyle = '#071D46';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(billLabel, pillX + pillW / 2, pillY + pillH / 2 + 1);

  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `600 ${isDense ? 17 : 20}px ${fontFamily}`;
  ctx.fillText(
    `${lang === 'te' ? 'తేదీ' : 'Date'}: ${formatDateTime(bill.createdAt)}`,
    W - padX,
    isDense ? 138 : 176,
  );

  // === 2. CENTERED COMPANY LOGO WATERMARK IN MIDDLE BACKGROUND ===
  const centerWmImg = wmImg || logoImg;
  if (centerWmImg) {
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.globalCompositeOperation = 'multiply';
    const wmW = 720;
    const wmAspect =
      (centerWmImg.naturalHeight || centerWmImg.height || 9) /
      (centerWmImg.naturalWidth || centerWmImg.width || 16);
    const wmH = Math.round(wmW * wmAspect);
    ctx.drawImage(
      centerWmImg,
      (W - wmW) / 2,
      Math.round(totalH * 0.48 - wmH / 2),
      wmW,
      wmH,
    );
    ctx.restore();
  }

  // === 3. UPPER-MIDDLE MIXER TRUCK SCENE + BILLED TO + PAYMENT SUMMARY ===
  if (mixerImg && !isDense) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const mW = isCompact ? 420 : 520;
    const mH = Math.round(
      mW *
        ((mixerImg.naturalHeight || mixerImg.height || 9) /
          (mixerImg.naturalWidth || mixerImg.width || 16)),
    );
    ctx.drawImage(mixerImg, Math.round((W - mW) / 2 + 20), metaTopY - 22, mW, mH);
    ctx.restore();
  }

  // Left: Billed To Card
  const billedW = isDense ? 460 : 368;
  const billedH = isDense
    ? 106
    : isCompact
    ? 130
    : bill.customerMobile || bill.customerAddress
    ? 148
    : 112;
  const billedY = metaTopY + (isDense ? 8 : 20);
  drawRoundedRectPath(ctx, padX, billedY, billedW, billedH, 20);
  ctx.fillStyle = 'rgba(227, 239, 251, 0.92)';
  ctx.fill();
  ctx.strokeStyle = '#C4DCF4';
  ctx.lineWidth = 2;
  ctx.stroke();

  const avatarR = isDense ? 18 : 22;
  ctx.fillStyle = '#0A2B66';
  ctx.beginPath();
  ctx.arc(padX + 36, billedY + (isDense ? 38 : 46), avatarR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(padX + 36, billedY + (isDense ? 33 : 39), avatarR * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + 36, billedY + (isDense ? 50 : 60), avatarR * 0.58, Math.PI, 0);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0A2558';
  ctx.font = `800 ${isDense ? 18 : 22}px ${fontFamily}`;
  ctx.fillText(
    lang === 'te' ? 'కస్టమర్ వివరాలు:' : 'Billed To:',
    padX + 70,
    billedY + (isDense ? 34 : 40),
  );

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${isDense ? 21 : 25}px ${fontFamily}`;
  ctx.fillText(
    truncateCanvasText(ctx, resolveCustomerName(bill.customerName, lang), billedW - 88),
    padX + 70,
    billedY + (isDense ? 64 : 74),
  );
  if (bill.customerMobile || bill.customerAddress) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 ${isDense ? 15 : 17}px ${fontFamily}`;
    const lineMeta = [
      bill.customerMobile ? `${lang === 'te' ? 'ఫోన్' : 'Ph'}: ${bill.customerMobile}` : '',
      bill.customerAddress ? bill.customerAddress : '',
    ]
      .filter(Boolean)
      .join(' · ');
    ctx.fillText(
      truncateCanvasText(ctx, lineMeta, billedW - 88),
      padX + 70,
      billedY + (isDense ? 90 : 106),
    );
  }

  // Right: Payment Summary Card
  const payBoxW = isDense ? 460 : 368;
  const payBoxH = isDense ? 106 : isCompact ? 138 : 162;
  const payBoxX = W - padX - payBoxW;
  const payBoxY = metaTopY + (isDense ? 8 : 12);
  drawRoundedRectPath(ctx, payBoxX, payBoxY, payBoxW, payBoxH, 20);
  ctx.fillStyle = 'rgba(237, 245, 253, 0.94)';
  ctx.fill();
  ctx.strokeStyle = '#B7D3EF';
  ctx.lineWidth = 2;
  ctx.stroke();

  const modeLabel = translatePaymentMethod(bill.paymentMethod, lang);
  const statusText = isPaid
    ? 'PAID ✓'
    : translateStatus(bill.paymentStatus, lang).toUpperCase();
  const stateText =
    bill.billStatus === 'active'
      ? 'ACTIVE ✓'
      : translateStatus(bill.billStatus, lang).toUpperCase();

  if (isDense) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0A2558';
    ctx.font = `800 18px ${fontFamily}`;
    ctx.fillText(
      `${lang === 'te' ? 'చెల్లింపు వివరాలు' : 'Payment Summary'} (${itemCount} ${lang === 'te' ? 'వస్తువులు' : 'items'})`,
      payBoxX + 20,
      payBoxY + 32,
    );
    ctx.fillStyle = '#0F172A';
    ctx.font = `600 18px ${fontFamily}`;
    ctx.fillText(
      `${lang === 'te' ? 'విధానం' : 'Mode'}: ${modeLabel}`,
      payBoxX + 20,
      payBoxY + 62,
    );

    drawRoundedRectPath(ctx, payBoxX + 20, payBoxY + 72, 128, 25, 12);
    ctx.fillStyle = isPaid ? '#128C22' : '#D97706';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 14px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(statusText, payBoxX + 84, payBoxY + 90);

    drawRoundedRectPath(ctx, payBoxX + 160, payBoxY + 72, 132, 25, 12);
    ctx.fillStyle = bill.billStatus === 'active' ? '#1152B8' : '#E11D48';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(stateText, payBoxX + 226, payBoxY + 90);
  } else {
    drawRoundedRectPath(ctx, payBoxX + 22, payBoxY + 18, 32, 22, 5);
    ctx.fillStyle = '#0A2B66';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(payBoxX + 22, payBoxY + 24, 32, 4);

    ctx.fillStyle = '#0A2558';
    ctx.font = `800 ${isCompact ? 20 : 22}px ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      lang === 'te' ? 'చెల్లింపు వివరాలు:' : 'Payment Summary:',
      payBoxX + 64,
      payBoxY + 36,
    );
    ctx.strokeStyle = '#94BCE2';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(payBoxX + 64, payBoxY + 42);
    ctx.lineTo(payBoxX + payBoxW - 22, payBoxY + 42);
    ctx.stroke();

    const rowStep = isCompact ? 30 : 34;
    ctx.fillStyle = '#0F172A';
    ctx.font = `600 ${isCompact ? 19 : 21}px ${fontFamily}`;
    ctx.fillText(
      `${lang === 'te' ? 'విధానం' : 'Mode'}: ${modeLabel}`,
      payBoxX + 22,
      payBoxY + 44 + rowStep,
    );

    ctx.fillText(
      `${lang === 'te' ? 'స్థితి' : 'Status'}:`,
      payBoxX + 22,
      payBoxY + 44 + rowStep * 2,
    );
    drawRoundedRectPath(ctx, payBoxX + 120, payBoxY + 24 + rowStep * 2, 130, 27, 13);
    ctx.fillStyle = isPaid ? '#128C22' : '#D97706';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 16px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(statusText, payBoxX + 185, payBoxY + 43 + rowStep * 2);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = `600 ${isCompact ? 19 : 21}px ${fontFamily}`;
    ctx.fillText(
      `${lang === 'te' ? 'బిల్ స్థితి' : 'Bill State'}:`,
      payBoxX + 22,
      payBoxY + 44 + rowStep * 3,
    );
    drawRoundedRectPath(ctx, payBoxX + 140, payBoxY + 24 + rowStep * 3, 136, 26, 13);
    ctx.fillStyle = bill.billStatus === 'active' ? '#1152B8' : '#E11D48';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 16px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(stateText, payBoxX + 208, payBoxY + 42 + rowStep * 3);
  }

  // === 4. ADAPTIVE SINGLE-PAGE ITEMS TABLE (1-COL OR AUTO 2-COL FOR 28+ ITEMS) ===
  const normalizedItems = safeItems.map((item, idx) => {
    const pName = resolveProductName(
      {
        productId: item.productId,
        productCode: item.productCode,
        productName: item.productName,
      },
      products,
      lang,
    );
    const varLabel = item.variantLabel
      ? ` (${translateVariant(item.variantLabel, lang)})`
      : '';
    return {
      idx: String(idx + 1),
      fullName: `${pName}${varLabel}`,
      qty: String(item.quantity),
      rate: money(item.unitPrice, lang),
      disc: money(item.discount, lang),
      total: money(item.lineTotal, lang),
    };
  });

  let tableRenderedH = 0;

  if (!useTwoCol) {
    // Single-column full-width table auto-fitted into maxTableAreaH
    const tableHeaderH = isDense ? 36 : isCompact ? 46 : 58;
    const availableBodyH = Math.max(140, maxTableAreaH - tableHeaderH);

    // First test natural multi-line layout at standard 22px font
    ctx.font = `700 22px ${fontFamily}`;
    const naturalRows = normalizedItems.map((it) => {
      const descLines = wrapTextLines(ctx, it.fullName, 420);
      return {
        ...it,
        descLines,
        rowH: Math.max(56, descLines.length * 28 + 24),
      };
    });
    const naturalBodyH = naturalRows.reduce((s, r) => s + r.rowH, 0);

    const fitsNaturally = naturalBodyH <= availableBodyH;
    const fittedRowH = fitsNaturally
      ? 0
      : Math.max(18, Math.floor(availableBodyH / itemCount));
    const rowFontSize = fitsNaturally
      ? 22
      : Math.max(11, Math.min(20, Math.floor(fittedRowH * 0.56)));
    const headerFontSize = fitsNaturally ? 22 : Math.max(14, Math.min(20, rowFontSize + 2));

    const finalRows = fitsNaturally
      ? naturalRows
      : normalizedItems.map((it) => ({
          ...it,
          descLines: [it.fullName],
          rowH: fittedRowH,
        }));

    const tableBodyH = finalRows.reduce((s, r) => s + r.rowH, 0);
    const totalTableH = tableHeaderH + tableBodyH;
    tableRenderedH = totalTableH;

    const colBounds = [
      padX,
      padX + 68,
      padX + 528,
      padX + 638,
      padX + 812,
      padX + 964,
      padX + contentW,
    ];

    ctx.save();
    drawRoundedRectPath(ctx, padX, tableTopY, contentW, totalTableH, 14);
    ctx.clip();

    const tblGrad = ctx.createLinearGradient(padX, tableTopY, padX + contentW, tableTopY);
    tblGrad.addColorStop(0, '#07275D');
    tblGrad.addColorStop(0.5, '#0D3B82');
    tblGrad.addColorStop(1, '#07275D');
    ctx.fillStyle = tblGrad;
    ctx.fillRect(padX, tableTopY, contentW, tableHeaderH);

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < colBounds.length - 1; i++) {
      ctx.beginPath();
      ctx.moveTo(colBounds[i], tableTopY);
      ctx.lineTo(colBounds[i], tableTopY + tableHeaderH);
      ctx.stroke();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${headerFontSize}px ${fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('#', (colBounds[0] + colBounds[1]) / 2, tableTopY + tableHeaderH / 2);
    ctx.textAlign = 'left';
    ctx.fillText(
      lang === 'te' ? 'వస్తువు వివరం' : 'Item Description',
      colBounds[1] + 16,
      tableTopY + tableHeaderH / 2,
    );
    ctx.textAlign = 'center';
    ctx.fillText(lang === 'te' ? 'సంఖ్య' : 'Qty', (colBounds[2] + colBounds[3]) / 2, tableTopY + tableHeaderH / 2);
    ctx.fillText(lang === 'te' ? 'ధర' : 'Rate', (colBounds[3] + colBounds[4]) / 2, tableTopY + tableHeaderH / 2);
    ctx.fillText(lang === 'te' ? 'తగ్గింపు' : 'Disc', (colBounds[4] + colBounds[5]) / 2, tableTopY + tableHeaderH / 2);
    ctx.fillText(lang === 'te' ? 'మొత్తం' : 'Total', (colBounds[5] + colBounds[6]) / 2, tableTopY + tableHeaderH / 2);

    let rowY = tableTopY + tableHeaderH;
    finalRows.forEach((r, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? 'rgba(241, 247, 253, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      ctx.fillRect(padX, rowY, contentW, r.rowH);

      ctx.strokeStyle = '#BFD8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, rowY + r.rowH);
      ctx.lineTo(padX + contentW, rowY + r.rowH);
      ctx.stroke();

      for (let i = 1; i < colBounds.length - 1; i++) {
        ctx.beginPath();
        ctx.moveTo(colBounds[i], rowY);
        ctx.lineTo(colBounds[i], rowY + r.rowH);
        ctx.stroke();
      }

      const midY = rowY + r.rowH / 2;
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 ${rowFontSize}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(r.idx, (colBounds[0] + colBounds[1]) / 2, midY);

      ctx.textAlign = 'left';
      ctx.font = `700 ${rowFontSize}px ${fontFamily}`;
      if (fitsNaturally) {
        const lineGap = 28;
        const firstLineY = rowY + (r.rowH - (r.descLines.length - 1) * lineGap) / 2;
        r.descLines.forEach((line, lIdx) => {
          ctx.fillText(line, colBounds[1] + 16, firstLineY + lIdx * lineGap);
        });
      } else {
        const descMaxW = colBounds[2] - colBounds[1] - 26;
        ctx.fillText(truncateCanvasText(ctx, r.fullName, descMaxW), colBounds[1] + 16, midY);
      }

      ctx.font = `600 ${rowFontSize}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(r.qty, (colBounds[2] + colBounds[3]) / 2, midY);

      ctx.textAlign = 'right';
      ctx.fillText(r.rate, colBounds[4] - 14, midY);
      ctx.fillText(r.disc, colBounds[5] - 14, midY);
      ctx.font = `800 ${rowFontSize}px ${fontFamily}`;
      ctx.fillText(r.total, colBounds[6] - 14, midY);

      rowY += r.rowH;
    });
    ctx.restore();

    drawRoundedRectPath(ctx, padX, tableTopY, contentW, totalTableH, 14);
    ctx.strokeStyle = '#9BC0E5';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    // 2-Column Side-by-Side Table for 28+ items (handles 60-120+ items cleanly on ONE A4 page!)
    const colGap = 14;
    const halfW = Math.floor((contentW - colGap) / 2);
    const halfCount = Math.ceil(itemCount / 2);
    const tableHeaderH = 32;
    const availableBodyH = Math.max(160, maxTableAreaH - tableHeaderH);
    const rowH = Math.max(12, Math.floor(availableBodyH / halfCount));
    const rowFontSize = Math.max(8.5, Math.min(15, Math.floor(rowH * 0.62)));
    const headerFontSize = Math.max(11, Math.min(14, rowFontSize + 1));
    const totalTableH = tableHeaderH + halfCount * rowH;
    tableRenderedH = totalTableH;

    const halves = [
      normalizedItems.slice(0, halfCount),
      normalizedItems.slice(halfCount),
    ];

    halves.forEach((sliceItems, sideIdx) => {
      const boxX = padX + sideIdx * (halfW + colGap);
      const c = [
        boxX,
        boxX + 38,
        boxX + Math.round(halfW * 0.54),
        boxX + Math.round(halfW * 0.64),
        boxX + Math.round(halfW * 0.81),
        boxX + halfW,
      ];

      ctx.save();
      drawRoundedRectPath(ctx, boxX, tableTopY, halfW, totalTableH, 10);
      ctx.clip();

      const tblGrad = ctx.createLinearGradient(boxX, tableTopY, boxX + halfW, tableTopY);
      tblGrad.addColorStop(0, '#07275D');
      tblGrad.addColorStop(0.5, '#0D3B82');
      tblGrad.addColorStop(1, '#07275D');
      ctx.fillStyle = tblGrad;
      ctx.fillRect(boxX, tableTopY, halfW, tableHeaderH);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${headerFontSize}px ${fontFamily}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText('#', (c[0] + c[1]) / 2, tableTopY + tableHeaderH / 2);
      ctx.textAlign = 'left';
      ctx.fillText(lang === 'te' ? 'వస్తువు' : 'Item', c[1] + 8, tableTopY + tableHeaderH / 2);
      ctx.textAlign = 'center';
      ctx.fillText(lang === 'te' ? 'సం' : 'Qty', (c[2] + c[3]) / 2, tableTopY + tableHeaderH / 2);
      ctx.fillText(lang === 'te' ? 'ధర' : 'Rate', (c[3] + c[4]) / 2, tableTopY + tableHeaderH / 2);
      ctx.fillText(lang === 'te' ? 'మొత్తం' : 'Total', (c[4] + c[5]) / 2, tableTopY + tableHeaderH / 2);

      let rowY = tableTopY + tableHeaderH;
      for (let i = 0; i < halfCount; i++) {
        const r = sliceItems[i];
        ctx.fillStyle = i % 2 === 0 ? 'rgba(241, 247, 253, 0.88)' : 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(boxX, rowY, halfW, rowH);

        ctx.strokeStyle = '#CBE0F3';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(boxX, rowY + rowH);
        ctx.lineTo(boxX + halfW, rowY + rowH);
        ctx.stroke();

        for (let k = 1; k < c.length - 1; k++) {
          ctx.beginPath();
          ctx.moveTo(c[k], rowY);
          ctx.lineTo(c[k], rowY + rowH);
          ctx.stroke();
        }

        if (r) {
          const midY = rowY + rowH / 2;
          ctx.fillStyle = '#0F172A';
          ctx.font = `600 ${rowFontSize}px ${fontFamily}`;
          ctx.textAlign = 'center';
          ctx.fillText(r.idx, (c[0] + c[1]) / 2, midY);

          ctx.textAlign = 'left';
          ctx.font = `700 ${rowFontSize}px ${fontFamily}`;
          ctx.fillText(truncateCanvasText(ctx, r.fullName, c[2] - c[1] - 12), c[1] + 8, midY);

          ctx.font = `600 ${rowFontSize}px ${fontFamily}`;
          ctx.textAlign = 'center';
          ctx.fillText(r.qty, (c[2] + c[3]) / 2, midY);

          ctx.textAlign = 'right';
          ctx.fillText(r.rate.replace('Rs. ', ''), c[4] - 6, midY);
          ctx.font = `800 ${rowFontSize}px ${fontFamily}`;
          ctx.fillText(r.total.replace('Rs. ', ''), c[5] - 6, midY);
        }
        rowY += rowH;
      }
      ctx.restore();

      drawRoundedRectPath(ctx, boxX, tableTopY, halfW, totalTableH, 10);
      ctx.strokeStyle = '#9BC0E5';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  }

  // === 5. STATUS STAMP / DUE UPI QR (LEFT) + TOTALS BOX (RIGHT) ===
  const maxSectionTopY = footerTopY - lowerBlockH - gapBeforeLower - middleBlockH;
  const sectionTopY = Math.min(tableTopY + tableRenderedH + gapAfterTable, maxSectionTopY);

  // Right: Totals Summary Card
  const sumW = 540;
  const sumX = W - padX - sumW;
  const sumFontSize = isDense ? 17 : isCompact ? 20 : 23;
  const sumGrandFontSize = isDense ? 21 : isCompact ? 24 : 28;

  ctx.save();
  drawRoundedRectPath(ctx, sumX, sectionTopY, sumW, totalSumH, 16);
  ctx.clip();

  let curSumY = sectionTopY;
  totalsRows.forEach((trRow, i) => {
    const rH = trRow.highlight ? sumHighlightH : sumRowH;
    if (trRow.highlight) {
      const gtGrad = ctx.createLinearGradient(sumX, curSumY, sumX + sumW, curSumY);
      gtGrad.addColorStop(0, '#07265A');
      gtGrad.addColorStop(0.5, '#0D397E');
      gtGrad.addColorStop(1, '#07265A');
      ctx.fillStyle = gtGrad;
      ctx.fillRect(sumX, curSumY, sumW, rH);
    } else {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(242, 248, 254, 0.92)' : 'rgba(255, 255, 255, 0.94)';
      ctx.fillRect(sumX, curSumY, sumW, rH);
      ctx.strokeStyle = '#CCE0F3';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sumX, curSumY + rH);
      ctx.lineTo(sumX + sumW, curSumY + rH);
      ctx.stroke();
    }

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = trRow.highlight ? '#FFFFFF' : '#0F172A';
    ctx.font = `${trRow.highlight ? `800 ${sumGrandFontSize}px` : `600 ${sumFontSize}px`} ${fontFamily}`;
    ctx.fillText(trRow.label, sumX + 22, curSumY + rH / 2);

    ctx.textAlign = 'right';
    ctx.fillStyle = trRow.highlight
      ? '#FACC15'
      : trRow.danger
      ? '#BE123C'
      : '#0F172A';
    ctx.font = `${trRow.highlight || trRow.danger ? `800 ${sumGrandFontSize}px` : `700 ${sumFontSize}px`} ${fontFamily}`;
    ctx.fillText(trRow.value, sumX + sumW - 22, curSumY + rH / 2);

    curSumY += rH;
  });
  ctx.restore();

  drawRoundedRectPath(ctx, sumX, sectionTopY, sumW, totalSumH, 16);
  ctx.strokeStyle = '#9BC0E5';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left: Circular Green PAID Rubber Stamp OR Due UPI QR Card
  if (isPaid) {
    const stampScale = stampRadius / 152;
    ctx.save();
    ctx.translate(padX + 275, sectionTopY + middleBlockH / 2);
    ctx.scale(stampScale, stampScale);
    drawCircularPaidStamp(
      ctx,
      0,
      0,
      152,
      money(bill.amountPaid || bill.grandTotal, lang),
      modeLabel,
      lang,
      fontFamily,
    );
    ctx.restore();
  } else {
    const qrCardW = 550;
    const qrCardH = middleBlockH;
    drawRoundedRectPath(ctx, padX, sectionTopY, qrCardW, qrCardH, 20);
    ctx.fillStyle = 'rgba(255, 248, 235, 0.96)';
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const qBox = Math.min(196, qrCardH - 24);
    if (dueQrImg) {
      const qX = padX + 18;
      const qY = sectionTopY + (qrCardH - qBox) / 2;
      drawRoundedRectPath(ctx, qX, qY, qBox, qBox, 12);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#FCD34D';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.drawImage(dueQrImg, qX + 6, qY + 6, qBox - 12, qBox - 12);
    }

    const qTextX = dueQrImg ? padX + qBox + 34 : padX + 26;
    const qrMidY = sectionTopY + qrCardH / 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#92400E';
    ctx.font = `800 ${isDense ? 17 : 21}px ${fontFamily}`;
    ctx.fillText(
      lang === 'te' ? 'బాకీ చెల్లించడానికి స్కాన్' : 'SCAN TO PAY DUE',
      qTextX,
      qrMidY - (isDense ? 32 : 44),
    );

    ctx.fillStyle = '#0A2240';
    ctx.font = `800 ${isDense ? 28 : 34}px ${fontFamily}`;
    ctx.fillText(money(bill.pendingBalance, lang), qTextX, qrMidY + (isDense ? 6 : 6));

    ctx.fillStyle = '#475569';
    ctx.font = `600 ${isDense ? 16 : 18}px ${fontFamily}`;
    ctx.fillText('PhonePe · GPay · Any UPI', qTextX, qrMidY + (isDense ? 34 : 44));

    const payeeLabel = upiSettings?.accountHolderName || business?.proprietor || '';
    if (payeeLabel) {
      ctx.fillStyle = '#64748B';
      ctx.font = `600 ${isDense ? 14 : 16}px ${fontFamily}`;
      ctx.fillText(
        truncateCanvasText(ctx, `${payeeLabel} · ${bill.billNumber}`, qrCardW - (qTextX - padX) - 16),
        qTextX,
        qrMidY + (isDense ? 58 : 74),
      );
    }
  }

  // === 6. LOWER BRAND STORY + CEMENT BAGS & HELMET SCENE (ADAPTIVE TO DENSITY) ===
  const lowerY = footerTopY - lowerBlockH - 6;

  if (!isCompact) {
    // Full lush artwork (1-7 items)
    if (bagsImg) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const bW = 540;
      const bH = Math.round(
        bW *
          ((bagsImg.naturalHeight || bagsImg.height || 3) /
            (bagsImg.naturalWidth || bagsImg.width || 4)),
      );
      ctx.drawImage(bagsImg, W - bW + 10, footerTopY - bH + 44, bW, bH);
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#07225A';
    ctx.font =
      lang === 'te'
        ? `700 44px ${TE_FONT}`
        : 'italic 700 58px "Georgia", "Palatino Linotype", serif';
    if (lang === 'te') {
      ctx.fillText('మీ వ్యాపారానికి', padX + 12, lowerY + 52);
      ctx.fillText('ధన్యవాదాలు!', padX + 12, lowerY + 112);
    } else {
      ctx.fillText('Thank you for', padX + 12, lowerY + 56);
      ctx.fillText('your Business!', padX + 46, lowerY + 120);
    }

    const brushGrad = ctx.createLinearGradient(padX + 110, lowerY + 136, padX + 470, lowerY + 136);
    brushGrad.addColorStop(0, '#F59E0B');
    brushGrad.addColorStop(0.5, '#F97316');
    brushGrad.addColorStop(1, '#FACC15');
    ctx.strokeStyle = brushGrad;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(padX + 120, lowerY + 150);
    ctx.quadraticCurveTo(padX + 295, lowerY + 118, padX + 480, lowerY + 130);
    ctx.stroke();

    const pillarsY = lowerY + 200;
    const pillarW = 176;
    const pillars = [
      { title1: lang === 'te' ? 'నాణ్యమైన' : 'Quality', title2: lang === 'te' ? 'సిమెంట్' : 'Cement', icon: 'shield' as const },
      { title1: lang === 'te' ? 'నమ్మకమైన' : 'Trusted', title2: lang === 'te' ? 'సేవ' : 'Service', icon: 'hand' as const },
      { title1: lang === 'te' ? 'బలమైన' : 'Strong', title2: lang === 'te' ? 'పునాది' : 'Foundation', icon: 'building' as const },
    ];

    pillars.forEach((p, idx) => {
      const px = padX + idx * pillarW;
      const pcx = px + pillarW / 2;

      if (idx > 0) {
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, pillarsY - 20);
        ctx.lineTo(px, pillarsY + 94);
        ctx.stroke();
      }

      ctx.save();
      ctx.strokeStyle = '#0A357A';
      ctx.fillStyle = '#0A357A';
      ctx.lineWidth = 4;
      if (p.icon === 'shield') {
        ctx.beginPath();
        ctx.moveTo(pcx, pillarsY - 16);
        ctx.lineTo(pcx + 22, pillarsY - 6);
        ctx.lineTo(pcx + 18, pillarsY + 16);
        ctx.quadraticCurveTo(pcx, pillarsY + 30, pcx, pillarsY + 30);
        ctx.quadraticCurveTo(pcx, pillarsY + 30, pcx - 18, pillarsY + 16);
        ctx.lineTo(pcx - 22, pillarsY - 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(pcx - 8, pillarsY + 6);
        ctx.lineTo(pcx - 2, pillarsY + 12);
        ctx.lineTo(pcx + 10, pillarsY - 2);
        ctx.stroke();
      } else if (p.icon === 'hand') {
        ctx.beginPath();
        ctx.arc(pcx, pillarsY + 6, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(pcx - 12, pillarsY + 6);
        ctx.lineTo(pcx - 3, pillarsY + 14);
        ctx.lineTo(pcx + 12, pillarsY - 2);
        ctx.stroke();
      } else {
        ctx.fillRect(pcx - 20, pillarsY - 10, 16, 38);
        ctx.fillRect(pcx + 2, pillarsY + 2, 18, 26);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(pcx - 16, pillarsY - 2, 7, 6);
        ctx.fillRect(pcx - 16, pillarsY + 9, 7, 6);
        ctx.fillRect(pcx + 6, pillarsY + 10, 8, 6);
      }
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0A1E42';
      ctx.font = `800 20px ${fontFamily}`;
      ctx.fillText(p.title1, pcx, pillarsY + 64);
      ctx.fillText(p.title2, pcx, pillarsY + 88);
    });
    ctx.restore();
  } else if (!isDense) {
    // Compact single-row brand story (8-15 items)
    if (bagsImg) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const bW = 290;
      const bH = Math.round(
        bW *
          ((bagsImg.naturalHeight || bagsImg.height || 3) /
            (bagsImg.naturalWidth || bagsImg.width || 4)),
      );
      ctx.drawImage(bagsImg, W - bW - 10, footerTopY - bH + 34, bW, bH);
      ctx.restore();
    }
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#07225A';
    ctx.font =
      lang === 'te'
        ? `700 32px ${TE_FONT}`
        : 'italic 700 40px "Georgia", "Palatino Linotype", serif';
    ctx.fillText(
      lang === 'te' ? 'మీ వ్యాపారానికి ధన్యవాదాలు!' : 'Thank you for your Business!',
      padX + 8,
      lowerY + 54,
    );
    ctx.fillStyle = '#0A357A';
    ctx.font = `700 20px ${fontFamily}`;
    ctx.fillText(
      lang === 'te'
        ? '✓ నాణ్యమైన సిమెంట్   ·   ✓ నమ్మకమైన సేవ   ·   ✓ బలమైన పునాది'
        : '✓ Quality Cement   ·   ✓ Trusted Service   ·   ✓ Strong Foundation',
      padX + 8,
      lowerY + 102,
    );
    ctx.restore();
  } else {
    // Ultra-compact single-line trust strip (16+ items)
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#07225A';
    ctx.font =
      lang === 'te'
        ? `700 22px ${TE_FONT}`
        : 'italic 700 26px "Georgia", "Palatino Linotype", serif';
    ctx.fillText(
      lang === 'te' ? 'మీ వ్యాపారానికి ధన్యవాదాలు!' : 'Thank you for your Business!',
      padX,
      lowerY + lowerBlockH / 2,
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0A357A';
    ctx.font = `700 17px ${fontFamily}`;
    ctx.fillText(
      lang === 'te'
        ? '✓ నాణ్యమైన సిమెంట్  ·  ✓ నమ్మకమైన సేవ  ·  ✓ బలమైన పునాది'
        : '✓ Quality Cement  ·  ✓ Trusted Service  ·  ✓ Strong Foundation',
      W - padX,
      lowerY + lowerBlockH / 2,
    );
    ctx.restore();
  }

  // === 7. CURVED NAVY & GOLD FOOTER WAVE WITH BARCODE & SIGNATURE ===
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, footerTopY + 14);
  ctx.bezierCurveTo(W * 0.32, footerTopY - 26, W * 0.56, footerTopY + 56, W, footerTopY + 6);
  ctx.lineTo(W, totalH);
  ctx.lineTo(0, totalH);
  ctx.closePath();
  ctx.fillStyle = '#F5B800';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, footerTopY + 30);
  ctx.bezierCurveTo(W * 0.32, footerTopY - 10, W * 0.56, footerTopY + 72, W, footerTopY + 22);
  ctx.lineTo(W, totalH);
  ctx.lineTo(0, totalH);
  ctx.closePath();
  const ftrGrad = ctx.createLinearGradient(0, footerTopY, W, totalH);
  ftrGrad.addColorStop(0, '#072255');
  ftrGrad.addColorStop(0.55, '#0B3070');
  ftrGrad.addColorStop(1, '#06183A');
  ctx.fillStyle = ftrGrad;
  ctx.fill();
  ctx.restore();

  // Bottom-Left: Crisp White Code 128 Barcode Card
  const verifyCode =
    bill.verificationBarcode || bill.billNumber || `UCW-${bill.billNumber.replace(/\D/g, '') || '0001'}`;
  const bcCardW = isDense ? 360 : 410;
  const bcCardH = isDense ? 92 : 116;
  const bcCardX = padX;
  const bcCardY = totalH - bcCardH - (isDense ? 18 : 24);
  drawRoundedRectPath(ctx, bcCardX, bcCardY, bcCardW, bcCardH, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  drawCode128OnCanvas(ctx, verifyCode, bcCardX + 16, bcCardY + 10, bcCardW - 32, bcCardH - 18, {
    textFont: isDense ? '700 16px monospace' : '700 19px monospace',
  });

  // Bottom-Right: "Thank you for choosing Usha Cement Work!"
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#F1F5F9';
  ctx.font = `italic 600 ${isDense ? 21 : 25}px ${fontFamily}`;
  ctx.fillText(
    settings?.footerMessage
      ? resolveFooterMessage(settings.footerMessage, lang)
      : lang === 'te'
      ? 'మమ్మల్ని ఎంచుకున్నందుకు ధన్యవాదాలు'
      : 'Thank you for choosing',
    W - padX,
    totalH - (isDense ? 72 : 92),
  );

  ctx.fillStyle = '#FACC15';
  ctx.font = `italic 800 ${isDense ? 34 : 42}px ${fontFamily}`;
  ctx.fillText(`${bizName}!`, W - padX, totalH - (isDense ? 32 : 42));

  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W - padX - (isDense ? 300 : 350), totalH - (isDense ? 16 : 20));
  ctx.quadraticCurveTo(W - padX - 160, totalH - (isDense ? 26 : 32), W - padX, totalH - (isDense ? 18 : 24));
  ctx.stroke();
  ctx.restore();

  return canvas;
}

async function renderBrandedA4InvoicePdf(
  bill: Bill,
  items: BillItem[],
  business: Business | null,
  settings: BusinessSettings | null | undefined,
  lang: AppLang,
  products: Product[],
  upiSettings?: UpiSetting | null,
): Promise<void> {
  const canvas = await renderBrandedA4InvoiceCanvas(
    bill,
    items,
    business,
    settings,
    lang,
    products,
    upiSettings,
  );
  // Strictly 1 single A4 page (210mm x 297mm) regardless of item count
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 210, 297);
  doc.save(`${bill.billNumber}.pdf`);
}

async function renderTeluguThermalPdf(
  bill: Bill,
  items: BillItem[],
  business: Business | null,
  settings: BusinessSettings | null | undefined,
  products: Product[],
  upiSettings?: UpiSetting | null,
): Promise<void> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const [qrInfo, logoImg, wmImg] = await Promise.all([
    buildBillQrDataUrl(bill, business, upiSettings),
    loadImage(business?.logoUrl || COMPANY_LOGO_URL),
    loadImage(WATERMARK_EMBLEM_URL),
  ]);
  const qrImg = qrInfo.dataUrl ? await loadImage(qrInfo.dataUrl) : null;

  const widthMm = settings?.paperWidth === '58mm' ? 58 : 80;
  const W = widthMm === 58 ? 440 : 600;
  const pad = 24;

  const tmp = document.createElement('canvas');
  tmp.width = W;
  tmp.height = 100;
  const tCtx = tmp.getContext('2d');
  if (!tCtx) return;

  tCtx.font = `600 ${widthMm === 58 ? 20 : 22}px ${TE_FONT}`;
  const wrappedItems = items.map((it) => {
    const name = resolveProductName(
      { productId: it.productId, productCode: it.productCode, productName: it.productName },
      products,
      'te',
    );
    const v = it.variantLabel ? ` (${translateVariant(it.variantLabel, 'te')})` : '';
    const titleLines = wrapTextLines(tCtx, `${name}${v}`, W - pad * 2);
    return {
      titleLines,
      qtyPrice: `${it.quantity} × ₹${it.unitPrice.toFixed(2)}`,
      total: `₹${it.lineTotal.toFixed(2)}`,
    };
  });

  const extraLines =
    (bill.discountAmount > 0 ? 1 : 0) +
    ((bill.autoCharge || 0) > 0 ? 1 : 0) +
    (bill.pendingBalance > 0 ? 1 : 0);

  const paidFull = isBillPaidFull(bill);
  const itemsPx = wrappedItems.reduce((s, it) => s + it.titleLines.length * 28 + 38, 0);
  const qrBlockPx = paidFull ? 80 : qrImg ? 260 : 60;
  const H = 430 + itemsPx + extraLines * 32 + qrBlockPx + 215;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  const thermalWmImg = wmImg || logoImg;
  if (thermalWmImg) {
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.globalCompositeOperation = 'multiply';
    const wmW = Math.round(W * 0.86);
    const wmH = Math.round(wmW * ((thermalWmImg.naturalHeight || thermalWmImg.height || 9) / (thermalWmImg.naturalWidth || thermalWmImg.width || 16)));
    ctx.drawImage(thermalWmImg, (W - wmW) / 2, (H - wmH) / 2, wmW, wmH);
    ctx.restore();
  }

  const cx = W / 2;
  let y = 42;
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.font = `700 ${widthMm === 58 ? 26 : 30}px ${TE_FONT}`;
  ctx.fillText(resolveCompanyName(business?.name, 'te'), cx, y);
  y += 32;

  ctx.font = `500 ${widthMm === 58 ? 19 : 21}px ${TE_FONT}`;
  ctx.fillText(`ప్రొప్రైటర్: ${resolveOwnerName(business?.proprietor, 'te')}`, cx, y);
  y += 26;
  if (business?.phone) {
    ctx.fillText(`ఫోన్: ${business.phone}`, cx, y);
    y += 26;
  }

  const drawDash = () => {
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#64748B';
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();
    ctx.restore();
    y += 26;
  };

  drawDash();
  ctx.textAlign = 'left';
  ctx.font = `500 ${widthMm === 58 ? 19 : 21}px ${TE_FONT}`;
  ctx.fillText(`బిల్ నం: ${bill.billNumber}`, pad, y);
  y += 28;
  ctx.fillText(`తేదీ: ${formatDateTime(bill.createdAt)}`, pad, y);
  y += 28;
  ctx.fillText(`కస్టమర్: ${resolveCustomerName(bill.customerName, 'te')}`, pad, y);
  y += 26;

  drawDash();

  wrappedItems.forEach((it) => {
    ctx.font = `700 ${widthMm === 58 ? 20 : 22}px ${TE_FONT}`;
    ctx.textAlign = 'left';
    it.titleLines.forEach((line) => {
      ctx.fillText(line, pad, y);
      y += 26;
    });
    ctx.font = `400 ${widthMm === 58 ? 19 : 21}px ${TE_FONT}`;
    ctx.fillText(it.qtyPrice, pad + 6, y);
    ctx.textAlign = 'right';
    ctx.fillText(it.total, W - pad, y);
    y += 34;
  });

  drawDash();

  const row = (label: string, val: string, bold = false) => {
    ctx.font = `${bold ? '700 24px' : '500 20px'} ${TE_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, pad, y);
    ctx.textAlign = 'right';
    ctx.fillText(val, W - pad, y);
    y += bold ? 36 : 28;
  };

  row('సబ్‌టోటల్', `₹${bill.subtotal.toFixed(2)}`);
  if (bill.discountAmount > 0) row('డిస్కౌంట్', `-₹${bill.discountAmount.toFixed(2)}`);
  if ((bill.autoCharge || 0) > 0) row('రవాణా ఛార్జ్', `₹${(bill.autoCharge || 0).toFixed(2)}`);
  y += 4;
  row('మొత్తం బిల్', `₹${bill.grandTotal.toFixed(2)}`, true);
  row(
    `చెల్లించినది (${translatePaymentMethod(bill.paymentMethod, 'te')})`,
    `₹${bill.amountPaid.toFixed(2)}`,
  );
  if (!paidFull) row('బాకీ మొత్తం', `₹${bill.pendingBalance.toFixed(2)}`, true);

  y += 10;
  if (paidFull) {
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad + 20, y, W - (pad + 20) * 2, 48);
    ctx.textAlign = 'center';
    ctx.font = `800 22px ${TE_FONT}`;
    ctx.fillText('✓ చెల్లించబడింది (PAID)', cx, y + 32);
    ctx.restore();
    y += 66;
  } else if (qrImg) {
    const qSize = 180;
    ctx.drawImage(qrImg, cx - qSize / 2, y, qSize, qSize);
    y += qSize + 24;
    ctx.textAlign = 'center';
    ctx.font = `700 18px ${TE_FONT}`;
    ctx.fillText(`బాకీ చెల్లించడానికి స్కాన్: ₹${bill.pendingBalance.toFixed(2)}`, cx, y);
    y += 28;
  }

  drawDash();
  const verifyCode =
    bill.verificationBarcode || `UCPUCW${bill.billNumber.replace(/\D/g, '') || '0001'}`;
  const bWidth = widthMm === 58 ? 290 : 360;
  drawCode128OnCanvas(ctx, verifyCode, cx - bWidth / 2, y, bWidth, 74, {
    textFont: '700 15px monospace',
  });
  y += 92;

  ctx.textAlign = 'center';
  ctx.font = `600 ${widthMm === 58 ? 18 : 20}px ${TE_FONT}`;
  const footerLines = wrapTextLines(ctx, resolveFooterMessage(settings?.footerMessage, 'te'), W - pad * 2);
  footerLines.forEach((line) => {
    ctx.fillText(line, cx, y);
    y += 26;
  });

  const heightMm = Math.max(90, (H / W) * widthMm);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, heightMm],
  });
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, widthMm, heightMm);
  doc.save(`${bill.billNumber}-receipt-${widthMm}mm.pdf`);
}

async function renderTeluguReportPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
): Promise<void> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const W = 1684;
  const pageH = 1190;
  const padX = 54;
  const contentW = W - padX * 2;
  const colW = contentW / Math.max(1, headers.length);
  const rowH = 44;

  const totalH = Math.max(pageH, 280 + rows.length * rowH + 100);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, totalH);

  ctx.fillStyle = '#0A2240';
  ctx.fillRect(0, 0, W, 130);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 32px ${TE_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`${COMPANY_NAME_TE} — ${title}`, padX, 58);

  ctx.fillStyle = '#D4AF37';
  ctx.font = `500 20px ${TE_FONT}`;
  ctx.fillText(subtitle, padX, 98);

  let y = 165;
  ctx.fillStyle = '#0A2240';
  ctx.fillRect(padX, y, contentW, 46);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 20px ${TE_FONT}`;
  headers.forEach((h, i) => {
    ctx.fillText(String(h).slice(0, 26), padX + i * colW + 12, y + 30);
  });

  y += 46;
  ctx.font = `400 19px ${TE_FONT}`;
  rows.forEach((r, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(padX, y, contentW, rowH);
    }
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(padX, y + rowH);
    ctx.lineTo(padX + contentW, y + rowH);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    r.forEach((cell, cIdx) => {
      ctx.fillText(String(cell).slice(0, 32), padX + cIdx * colW + 12, y + 29);
    });
    y += rowH;
  });

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pages = Math.ceil(totalH / pageH);
  for (let p = 0; p < pages; p++) {
    if (p > 0) doc.addPage();
    const sliceH = Math.min(pageH, totalH - p * pageH);
    const slice = document.createElement('canvas');
    slice.width = W;
    slice.height = pageH;
    const sCtx = slice.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#FFFFFF';
      sCtx.fillRect(0, 0, W, pageH);
      sCtx.drawImage(canvas, 0, p * pageH, W, sliceH, 0, 0, W, sliceH);
      doc.addImage(slice.toDataURL('image/png'), 'PNG', 0, 0, 297, 210);
    }
  }
  doc.save(`${filename}.pdf`);
}

export function generateInvoicePdf(
  bill: Bill,
  items: BillItem[],
  business: Business | null,
  settings?: BusinessSettings | null,
  lang: AppLang = settings?.catalogLanguage || 'en',
  products: Product[] = [],
  upiSettings?: UpiSetting | null,
): void {
  void renderBrandedA4InvoicePdf(
    bill,
    items,
    business,
    settings,
    lang,
    products,
    upiSettings,
  );
}

export function generateThermalReceiptPdf(
  bill: Bill,
  items: BillItem[],
  business: Business | null,
  settings?: BusinessSettings | null,
  lang: AppLang = settings?.catalogLanguage || 'en',
  products: Product[] = [],
  upiSettings?: UpiSetting | null,
): void {
  if (lang === 'te') {
    void renderTeluguThermalPdf(bill, items, business, settings, products, upiSettings);
    return;
  }

  void (async () => {
    const [qrInfo, wmImg] = await Promise.all([
      buildBillQrDataUrl(bill, business, upiSettings),
      loadImage(WATERMARK_EMBLEM_URL),
    ]);
    const paidFull = isBillPaidFull(bill);
    const widthMm = settings?.paperWidth === '58mm' ? 58 : 80;
    const qrExtraMm = !paidFull && qrInfo.dataUrl ? 34 : 12;
    const heightMm = Math.max(170, 115 + items.length * 10 + qrExtraMm);
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [widthMm, heightMm],
    });

    if (wmImg) {
      try {
        const aspect = (wmImg.naturalHeight || wmImg.height || 9) / (wmImg.naturalWidth || wmImg.width || 16);
        const wmCanvas = document.createElement('canvas');
        wmCanvas.width = 480;
        wmCanvas.height = Math.round(480 * aspect);
        const wmCtx = wmCanvas.getContext('2d');
        if (wmCtx) {
          wmCtx.fillStyle = '#FFFFFF';
          wmCtx.fillRect(0, 0, wmCanvas.width, wmCanvas.height);
          wmCtx.globalAlpha = 0.14;
          wmCtx.drawImage(wmImg, 0, 0, wmCanvas.width, wmCanvas.height);
          const wmMmW = widthMm === 58 ? 48 : 66;
          const wmMmH = Number((wmMmW * aspect).toFixed(2));
          doc.addImage(
            wmCanvas.toDataURL('image/jpeg', 0.9),
            'JPEG',
            (widthMm - wmMmW) / 2,
            (heightMm - wmMmH) / 2,
            wmMmW,
            wmMmH,
          );
        }
      } catch {
        // ignore watermark failure
      }
    }

    const cx = widthMm / 2;
    let y = 7;

    doc.setFont('courier', 'bold');
    doc.setFontSize(widthMm === 58 ? 9.5 : 11);
    doc.text((business?.name || 'Usha Cement Work').toUpperCase(), cx, y, { align: 'center' });
    y += 4;

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    if (business?.proprietor) {
      doc.text(`Prop: ${business.proprietor}`, cx, y, { align: 'center' });
      y += 3.5;
    }
    if (business?.phone) {
      doc.text(`Ph: ${business.phone}`, cx, y, { align: 'center' });
      y += 3.5;
    }

    doc.text('-'.repeat(widthMm === 58 ? 30 : 42), cx, y, { align: 'center' });
    y += 4;

    doc.text(`Bill: ${bill.billNumber}`, 3, y);
    y += 3.5;
    doc.text(`Date: ${formatDateTime(bill.createdAt)}`, 3, y);
    y += 3.5;
    doc.text(`Cust: ${bill.customerName.slice(0, 26)}`, 3, y);
    y += 3.5;
    doc.text('-'.repeat(widthMm === 58 ? 30 : 42), cx, y, { align: 'center' });
    y += 4;

    items.forEach((item) => {
      const label = item.variantLabel
        ? `${item.productName} (${item.variantLabel})`
        : item.productName;
      doc.setFont('courier', 'bold');
      doc.text(label.slice(0, widthMm === 58 ? 26 : 36), 3, y);
      y += 3.5;
      doc.setFont('courier', 'normal');
      doc.text(`${item.quantity} x ${item.unitPrice.toFixed(2)}`, 4, y);
      doc.text(`${item.lineTotal.toFixed(2)}`, widthMm - 3, y, { align: 'right' });
      y += 4;
    });

    doc.text('-'.repeat(widthMm === 58 ? 30 : 42), cx, y, { align: 'center' });
    y += 4;

    const lines: Array<[string, number]> = [
      ['Subtotal', bill.subtotal],
      ['Discount', -bill.discountAmount],
    ];
    if ((bill.autoCharge || 0) > 0) lines.push(['Transport', bill.autoCharge || 0]);

    lines.forEach(([k, v]) => {
      doc.text(k, 3, y);
      doc.text(v.toFixed(2), widthMm - 3, y, { align: 'right' });
      y += 3.6;
    });

    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.text('GRAND TOTAL', 3, y + 1);
    doc.text(`Rs.${bill.grandTotal.toFixed(2)}`, widthMm - 3, y + 1, { align: 'right' });
    y += 6;

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.text(`Paid: Rs.${bill.amountPaid.toFixed(2)} (${bill.paymentMethod})`, 3, y);
    y += 4;

    if (paidFull) {
      doc.setFont('courier', 'bold');
      doc.setFontSize(9);
      doc.text('*** AMOUNT PAID - PAID ***', cx, y + 2, { align: 'center' });
      y += 7;
    } else {
      doc.setFont('courier', 'bold');
      doc.text(`Balance Due: Rs.${bill.pendingBalance.toFixed(2)}`, 3, y);
      y += 4;
      if (qrInfo.dataUrl) {
        const qrSize = widthMm === 58 ? 22 : 26;
        doc.addImage(qrInfo.dataUrl, 'PNG', cx - qrSize / 2, y, qrSize, qrSize);
        y += qrSize + 3;
        doc.setFont('courier', 'normal');
        doc.setFontSize(6.8);
        doc.text(`Scan to Pay Due Rs.${bill.pendingBalance.toFixed(2)}`, cx, y, { align: 'center' });
        y += 4;
      }
    }

    const verifyCode =
      bill.verificationBarcode || `UCPUCW${bill.billNumber.replace(/\D/g, '') || '0001'}`;
    const verifyBarcodeImg = generateCode128DataUrl(verifyCode, 420, 96, true);
    if (verifyBarcodeImg) {
      const bW = widthMm === 58 ? 42 : 52;
      doc.addImage(verifyBarcodeImg, 'PNG', cx - bW / 2, y + 1, bW, 12);
      y += 16;
    }

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.text(settings?.footerMessage || 'Thank you! Visit Again.', cx, y + 2, { align: 'center' });
    doc.save(`${bill.billNumber}-receipt-${widthMm}mm.pdf`);
  })();
}

export function generateReportPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
  lang: AppLang = 'en',
): void {
  if (lang === 'te') {
    void renderTeluguReportPdf(title, subtitle, headers, rows, filename);
    return;
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(10, 34, 64);
  doc.rect(0, 0, 297, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`USHA CEMENT WORK — ${title.toUpperCase()}`, 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(212, 175, 55);
  doc.text(subtitle, 14, 18);

  autoTable(doc, {
    startY: 30,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c))),
    headStyles: { fillColor: [10, 34, 64], textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.2 },
  });

  doc.save(`${filename}.pdf`);
}

export interface GeneratedBillImage {
  blob: Blob;
  dataUrl: string;
  file: File;
  fileName: string;
  receiptUrl: string;
}

export async function generateBillShareImage(
  bill: Bill,
  items: BillItem[],
  business: Business | null,
  settings?: BusinessSettings | null,
  lang: AppLang = settings?.catalogLanguage || 'en',
  products: Product[] = [],
  upiSettings?: UpiSetting | null,
): Promise<GeneratedBillImage> {
  const receiptUrl = buildCustomerInvoiceUrl(bill.publicToken, lang);
  const canvas = await renderBrandedA4InvoiceCanvas(
    bill,
    items,
    business,
    settings,
    lang,
    products,
    upiSettings,
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode bill PNG image'));
      },
      'image/png',
      0.95,
    );
  });

  const dataUrl = canvas.toDataURL('image/png', 0.95);
  const safeBillNo = bill.billNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `${safeBillNo}-invoice.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  return {
    blob,
    dataUrl,
    file,
    fileName,
    receiptUrl,
  };
}
