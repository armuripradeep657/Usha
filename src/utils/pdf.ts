import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { COMPANY_LOGO_URL, WATERMARK_EMBLEM_URL } from '../constants/catalogSeed';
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
): Promise<{ dataUrl: string; isUpiDue: boolean; upiId?: string }> {
  const isDue = bill.billStatus === 'active' && !isBillPaidFull(bill);
  if (isDue) {
    if (upiSettings?.activeMode === 'uploaded' && upiSettings?.uploadedQrDataUrl) {
      return { dataUrl: upiSettings.uploadedQrDataUrl, isUpiDue: true };
    }
    const cleanUpi = normalizeUpiId(upiSettings?.upiId);
    if (cleanUpi) {
      const uri = buildUpiQrUri({
        upiId: cleanUpi,
        amount: bill.pendingBalance,
        note: `Bill ${bill.billNumber}`,
      });
      const dataUrl = await QRCode.toDataURL(uri, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      return { dataUrl, isUpiDue: true, upiId: cleanUpi };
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

async function renderTeluguA4Invoice(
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

  const W = 1240;
  const pageH = 1754;
  const padX = 56;
  const contentW = W - padX * 2;

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = pageH;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return;

  mCtx.font = `600 22px ${TE_FONT}`;
  const itemRowsData = items.map((item, idx) => {
    const pName = resolveProductName(
      { productId: item.productId, productCode: item.productCode, productName: item.productName },
      products,
      'te',
    );
    const varTe = item.variantLabel ? ` (${translateVariant(item.variantLabel, 'te')})` : '';
    const descLines = wrapTextLines(mCtx, `${pName}${varTe}`, 420);
    return {
      idx: String(idx + 1),
      descLines,
      qty: String(item.quantity),
      rate: money(item.unitPrice, 'te'),
      disc: money(item.discount, 'te'),
      total: money(item.lineTotal, 'te'),
      rowH: Math.max(48, descLines.length * 28 + 20),
    };
  });

  const tableBodyH = itemRowsData.reduce((s, r) => s + r.rowH, 0);
  const totalH = Math.max(pageH, 620 + tableBodyH + 460);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, totalH);

  // Centered Golden Emblem Watermark in background
  const a4WmImg = wmImg || logoImg;
  if (a4WmImg) {
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.globalCompositeOperation = 'multiply';
    const wmW = 760;
    const wmH = Math.round(wmW * ((a4WmImg.naturalHeight || a4WmImg.height || 9) / (a4WmImg.naturalWidth || a4WmImg.width || 16)));
    ctx.drawImage(a4WmImg, (W - wmW) / 2, (totalH - wmH) / 2 + 50, wmW, wmH);
    ctx.restore();
  }

  // Header
  ctx.fillStyle = '#0A2240';
  ctx.fillRect(0, 0, W, 200);

  const bizName = resolveCompanyName(business?.name, 'te');
  const bizProp = `ప్రొప్రైటర్: ${resolveOwnerName(business?.proprietor, 'te')}`;
  const bizAddr = resolveAddress(business?.address, 'te');

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 42px ${TE_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(bizName, padX, 74);

  ctx.fillStyle = '#D4AF37';
  ctx.font = `600 24px ${TE_FONT}`;
  ctx.fillText(bizProp, padX, 114);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = `400 20px ${TE_FONT}`;
  const contact = business?.phone ? `ఫోన్: ${business.phone}` : '';
  if (contact) ctx.fillText(contact, padX, 148);
  if (bizAddr) ctx.fillText(bizAddr.slice(0, 80), padX, 178);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 34px ${TE_FONT}`;
  ctx.fillText('ఇన్‌వాయిస్ / రసీదు', W - padX, 74);

  ctx.font = `500 22px ${TE_FONT}`;
  ctx.fillText(`బిల్ నం: ${bill.billNumber}`, W - padX, 118);
  ctx.fillText(`తేదీ: ${formatDateTime(bill.createdAt)}`, W - padX, 152);

  // Customer & Payment metadata
  let y = 258;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0A2240';
  ctx.font = `700 24px ${TE_FONT}`;
  ctx.fillText('కస్టమర్ వివరాలు:', padX, y);

  ctx.fillStyle = '#0F172A';
  ctx.font = `600 22px ${TE_FONT}`;
  ctx.fillText(resolveCustomerName(bill.customerName, 'te'), padX, y + 36);
  ctx.font = `400 20px ${TE_FONT}`;
  ctx.fillStyle = '#475569';
  if (bill.customerMobile) ctx.fillText(`మొబైల్: ${bill.customerMobile}`, padX, y + 68);
  if (bill.customerAddress) ctx.fillText(`చిరునామా: ${bill.customerAddress.slice(0, 65)}`, padX, y + 98);

  const rightColX = 760;
  ctx.fillStyle = '#0A2240';
  ctx.font = `700 24px ${TE_FONT}`;
  ctx.fillText('చెల్లింపు వివరాలు:', rightColX, y);

  ctx.fillStyle = '#0F172A';
  ctx.font = `400 21px ${TE_FONT}`;
  ctx.fillText(`విధానం: ${translatePaymentMethod(bill.paymentMethod, 'te')}`, rightColX, y + 36);
  ctx.fillText(`చెల్లింపు స్థితి: ${translateStatus(bill.paymentStatus, 'te')}`, rightColX, y + 68);
  ctx.fillText(`బిల్ స్థితి: ${translateStatus(bill.billStatus, 'te')}`, rightColX, y + 100);

  // Table Header
  y = 405;
  ctx.fillStyle = '#0A2240';
  ctx.fillRect(padX, y, contentW, 50);

  const colX = {
    idx: padX + 24,
    desc: padX + 68,
    qty: padX + 600,
    rate: padX + 755,
    disc: padX + 900,
    total: padX + contentW - 18,
  };

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 21px ${TE_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('#', colX.idx, y + 32);
  ctx.textAlign = 'left';
  ctx.fillText('వస్తువు వివరం', colX.desc, y + 32);
  ctx.textAlign = 'right';
  ctx.fillText('సంఖ్య', colX.qty, y + 32);
  ctx.fillText('ధర', colX.rate, y + 32);
  ctx.fillText('తగ్గింపు', colX.disc, y + 32);
  ctx.fillText('మొత్తం', colX.total, y + 32);

  y += 50;
  itemRowsData.forEach((row, i) => {
    if (i % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(padX, y, contentW, row.rowH);
    }
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y + row.rowH);
    ctx.lineTo(padX + contentW, y + row.rowH);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = `500 21px ${TE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(row.idx, colX.idx, y + 32);

    ctx.textAlign = 'left';
    row.descLines.forEach((line, lIdx) => {
      ctx.fillText(line, colX.desc, y + 32 + lIdx * 28);
    });

    ctx.textAlign = 'right';
    ctx.fillText(row.qty, colX.qty, y + 32);
    ctx.fillText(row.rate, colX.rate, y + 32);
    ctx.fillText(row.disc, colX.disc, y + 32);
    ctx.font = `700 21px ${TE_FONT}`;
    ctx.fillText(row.total, colX.total, y + 32);

    y += row.rowH;
  });

  // Summary + QR / PAID Stamp block
  y += 38;
  const blockTopY = y;

  if (isBillPaidFull(bill)) {
    // Draw PAID Stamp on Left
    ctx.save();
    ctx.strokeStyle = '#059669';
    ctx.fillStyle = '#ECFDF5';
    ctx.lineWidth = 4;
    ctx.fillRect(padX, blockTopY, 340, 120);
    ctx.strokeRect(padX, blockTopY, 340, 120);
    ctx.fillStyle = '#059669';
    ctx.font = `800 32px ${TE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('✓ చెల్లించబడింది (PAID)', padX + 170, blockTopY + 56);
    ctx.font = `600 20px ${TE_FONT}`;
    ctx.fillText(
      `మొత్తం: ${money(bill.amountPaid || bill.grandTotal, 'te')} · ${translatePaymentMethod(bill.paymentMethod, 'te')}`,
      padX + 170,
      blockTopY + 92,
    );
    ctx.restore();
  } else if (qrImg) {
    ctx.save();
    ctx.fillStyle = '#FFF1F2';
    ctx.strokeStyle = '#FDA4AF';
    ctx.lineWidth = 2;
    ctx.fillRect(padX, blockTopY, 540, 210);
    ctx.strokeRect(padX, blockTopY, 540, 210);
    ctx.drawImage(qrImg, padX + 16, blockTopY + 16, 178, 178);
    ctx.fillStyle = '#9F1239';
    ctx.textAlign = 'left';
    ctx.font = `700 22px ${TE_FONT}`;
    ctx.fillText('బాకీ చెల్లించడానికి స్కాన్ చేయండి', padX + 212, blockTopY + 56);
    ctx.fillStyle = '#0A2240';
    ctx.font = `800 28px ${TE_FONT}`;
    ctx.fillText(`బాకీ: ${money(bill.pendingBalance, 'te')}`, padX + 212, blockTopY + 104);
    ctx.fillStyle = '#475569';
    ctx.font = `500 18px ${TE_FONT}`;
    ctx.fillText('PhonePe / GPay / ఏదైనా UPI యాప్', padX + 212, blockTopY + 152);
    ctx.restore();
  }

  const summary: Array<[string, string, boolean?]> = [
    ['సబ్‌టోటల్', money(bill.subtotal, 'te')],
    ['డిస్కౌంట్', `- ${money(bill.discountAmount, 'te')}`],
  ];
  if ((bill.autoCharge || 0) > 0) {
    summary.push(['ఆటో / రవాణా ఛార్జ్', money(bill.autoCharge, 'te')]);
  }
  summary.push(['మొత్తం బిల్', money(bill.grandTotal, 'te'), true]);
  summary.push(['చెల్లించిన మొత్తం', money(bill.amountPaid, 'te')]);
  summary.push(['బాకీ మొత్తం', money(bill.pendingBalance, 'te')]);

  const sumX = 720;
  summary.forEach(([label, val, bold]) => {
    if (bold) {
      ctx.strokeStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.moveTo(sumX, y - 24);
      ctx.lineTo(W - padX, y - 24);
      ctx.stroke();
    }
    ctx.fillStyle = bold ? '#0A2240' : '#334155';
    ctx.font = `${bold ? '700 26px' : '500 22px'} ${TE_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, sumX, y);
    ctx.textAlign = 'right';
    ctx.fillText(val, W - padX, y);
    y += bold ? 42 : 34;
  });

  const bottomBlockY = Math.max(y, blockTopY + 230);
  const noteText = bill.notes || resolveInvoiceNotes(settings?.invoiceNotes, 'te');
  if (noteText) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `400 20px ${TE_FONT}`;
    ctx.fillText(`గమనికలు: ${noteText}`, padX, bottomBlockY + 24);
  }

  const verifyCode =
    bill.verificationBarcode || `UCPUCW${bill.billNumber.replace(/\D/g, '') || '0001'}`;
  drawCode128OnCanvas(ctx, verifyCode, padX, totalH - 160, 340, 82, {
    textFont: '700 16px monospace',
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0A2240';
  ctx.font = `700 22px ${TE_FONT}`;
  ctx.fillText(resolveFooterMessage(settings?.footerMessage, 'te'), W / 2, totalH - 46);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const totalPages = Math.ceil(totalH / pageH);
  for (let p = 0; p < totalPages; p++) {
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
      doc.addImage(slice.toDataURL('image/png'), 'PNG', 0, 0, 210, 297);
    }
  }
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
  if (lang === 'te') {
    void renderTeluguA4Invoice(bill, items, business, settings, products, upiSettings);
    return;
  }

  void (async () => {
    const [qrInfo, wmImg] = await Promise.all([
      buildBillQrDataUrl(bill, business, upiSettings),
      loadImage(WATERMARK_EMBLEM_URL),
    ]);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const bizName = business?.name || 'Usha Cement Work';
    const bizProp = business?.proprietor ? `Prop: ${business.proprietor}` : 'Prop: Sri Hari';

    // Centered background golden emblem watermark
    if (wmImg) {
      try {
        const aspect = (wmImg.naturalHeight || wmImg.height || 9) / (wmImg.naturalWidth || wmImg.width || 16);
        const wmCanvas = document.createElement('canvas');
        wmCanvas.width = 640;
        wmCanvas.height = Math.round(640 * aspect);
        const wmCtx = wmCanvas.getContext('2d');
        if (wmCtx) {
          wmCtx.fillStyle = '#FFFFFF';
          wmCtx.fillRect(0, 0, wmCanvas.width, wmCanvas.height);
          wmCtx.globalAlpha = 0.14;
          wmCtx.drawImage(wmImg, 0, 0, wmCanvas.width, wmCanvas.height);
          const wmMmW = 148;
          const wmMmH = Number((wmMmW * aspect).toFixed(2));
          doc.addImage(
            wmCanvas.toDataURL('image/jpeg', 0.9),
            'JPEG',
            (210 - wmMmW) / 2,
            (297 - wmMmH) / 2 + 6,
            wmMmW,
            wmMmH,
          );
        }
      } catch {
        // ignore watermark canvas failure
      }
    }

    // Header band
    doc.setFillColor(10, 34, 64);
    doc.rect(0, 0, 210, 34, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text(bizName.toUpperCase(), 14, 15);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(212, 175, 55);
    doc.text(bizProp, 14, 21);

    doc.setTextColor(226, 232, 240);
    const contactLine = business?.phone ? `Ph: ${business.phone}` : '';
    if (contactLine) doc.text(contactLine, 14, 26.5);
    if (business?.address) doc.text(business.address.slice(0, 90), 14, 31);

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('INVOICE / RECEIPT', 196, 15, { align: 'right' });
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Bill #: ${bill.billNumber}`, 196, 21, { align: 'right' });
    doc.text(`Date: ${formatDateTime(bill.createdAt)}`, 196, 26.5, { align: 'right' });

    // Customer block
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Billed To:', 14, 44);
    doc.setFont('helvetica', 'normal');
    doc.text(bill.customerName, 14, 50);
    if (bill.customerMobile) doc.text(`Mobile: ${bill.customerMobile}`, 14, 55);
    if (bill.customerAddress) doc.text(`Address: ${bill.customerAddress.slice(0, 70)}`, 14, 60);

    doc.setFont('helvetica', 'bold');
    doc.text('Payment Summary:', 135, 44);
    doc.setFont('helvetica', 'normal');
    doc.text(`Mode: ${bill.paymentMethod}`, 135, 50);
    doc.text(`Status: ${bill.paymentStatus.toUpperCase()}`, 135, 55);
    doc.text(`Bill State: ${bill.billStatus.toUpperCase()}`, 135, 60);

    const tableRows = items.map((item, idx) => [
      String(idx + 1),
      item.variantLabel ? `${item.productName} (${item.variantLabel})` : item.productName,
      String(item.quantity),
      money(item.unitPrice, 'en'),
      money(item.discount, 'en'),
      money(item.lineTotal, 'en'),
    ]);

    autoTable(doc, {
      startY: 68,
      head: [['#', 'Item Description', 'Qty', 'Rate', 'Disc', 'Total']],
      body: tableRows,
      headStyles: { fillColor: [10, 34, 64], textColor: [255, 255, 255], fontSize: 9 },
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        2: { halign: 'right', cellWidth: 18 },
        3: { halign: 'right', cellWidth: 26 },
        4: { halign: 'right', cellWidth: 22 },
        5: { halign: 'right', cellWidth: 30 },
      },
    });

    const finalY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 8;

    // PAID stamp or Due Payment QR on left side
    if (isBillPaidFull(bill)) {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(5, 150, 105);
      doc.setLineWidth(0.7);
      doc.roundedRect(14, finalY, 64, 24, 2, 2, 'FD');
      doc.setTextColor(5, 150, 105);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('AMOUNT PAID · PAID', 46, finalY + 9.5, { align: 'center' });
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      doc.text(
        `${money(bill.amountPaid || bill.grandTotal, 'en')} (${bill.paymentMethod})`,
        46,
        finalY + 17,
        { align: 'center' },
      );
    } else if (qrInfo.dataUrl) {
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(253, 164, 175);
      doc.setLineWidth(0.4);
      doc.roundedRect(14, finalY, 92, 36, 2, 2, 'FD');
      doc.addImage(qrInfo.dataUrl, 'PNG', 17, finalY + 3, 30, 30);
      doc.setTextColor(159, 18, 57);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.text('SCAN TO PAY DUE AMOUNT', 50, finalY + 10);
      doc.setTextColor(10, 34, 64);
      doc.setFontSize(11);
      doc.text(money(bill.pendingBalance, 'en'), 50, finalY + 18);
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text('PhonePe / GPay / Any UPI App', 50, finalY + 26);
    }

    const summaryLines: Array<[string, string]> = [
      ['Subtotal', money(bill.subtotal, 'en')],
      ['Discount', `- ${money(bill.discountAmount, 'en')}`],
    ];
    if ((bill.autoCharge || 0) > 0) {
      summaryLines.push(['Auto / Transport Charge', money(bill.autoCharge, 'en')]);
    }
    summaryLines.push(['Grand Total', money(bill.grandTotal, 'en')]);
    summaryLines.push(['Amount Paid', money(bill.amountPaid, 'en')]);
    summaryLines.push(['Pending Balance', money(bill.pendingBalance, 'en')]);

    doc.setTextColor(15, 23, 42);
    let y = finalY;
    doc.setFontSize(9.5);
    summaryLines.forEach(([label, val]) => {
      const isTotal = label === 'Grand Total';
      if (isTotal) {
        doc.setDrawColor(203, 213, 225);
        doc.line(130, y - 3.5, 196, y - 3.5);
      }
      doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
      doc.text(label, 130, y);
      doc.text(val, 196, y, { align: 'right' });
      y += isTotal ? 6.5 : 5.2;
    });

    const notesY = Math.max(finalY + 42, y + 6);
    if (settings?.invoiceNotes || bill.notes) {
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(71, 85, 105);
      doc.text(`Notes: ${bill.notes || settings?.invoiceNotes || ''}`, 14, notesY);
    }

    const verifyCode =
      bill.verificationBarcode || `UCPUCW${bill.billNumber.replace(/\D/g, '') || '0001'}`;
    const verifyBarcodeImg = generateCode128DataUrl(verifyCode, 440, 100, true);
    if (verifyBarcodeImg) {
      doc.addImage(verifyBarcodeImg, 'PNG', 14, 250, 56, 15);
    }

    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(10, 34, 64);
    doc.text(
      settings?.footerMessage || 'Thank you for choosing Usha Cement Work!',
      105,
      284,
      { align: 'center' },
    );

    doc.save(`${bill.billNumber}.pdf`);
  })();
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
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const receiptUrl = buildCustomerInvoiceUrl(bill.publicToken, lang);
  const isPaidFull = isBillPaidFull(bill);

  const [qrInfo, linkQrUrl, logoImg, wmImg] = await Promise.all([
    isPaidFull
      ? Promise.resolve({ dataUrl: '', isUpiDue: false, upiId: undefined as string | undefined })
      : buildBillQrDataUrl(bill, business, upiSettings),
    isPaidFull ? Promise.resolve('') : QRCode.toDataURL(receiptUrl, { width: 180, margin: 1 }).catch(() => ''),
    loadImage(business?.logoUrl || COMPANY_LOGO_URL),
    loadImage(WATERMARK_EMBLEM_URL),
  ]);

  const [dueQrImg, linkQrImg] = await Promise.all([
    qrInfo.dataUrl ? loadImage(qrInfo.dataUrl) : Promise.resolve(null),
    linkQrUrl ? loadImage(linkQrUrl) : Promise.resolve(null),
  ]);

  const W = 1080;
  const pad = 48;
  const contentW = W - pad * 2;
  const fontFamily = lang === 'te' ? TE_FONT : '"DM Sans", "Plus Jakarta Sans", sans-serif';

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 120;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Unable to initialize canvas for bill image');
  }

  mCtx.font = `600 22px ${fontFamily}`;
  const preparedRows = items.map((item, idx) => {
    const pName = resolveProductName(
      { productId: item.productId, productCode: item.productCode, productName: item.productName },
      products,
      lang,
    );
    const varLabel = item.variantLabel ? ` (${translateVariant(item.variantLabel, lang)})` : '';
    const descLines = wrapTextLines(mCtx, `${pName}${varLabel}`, 450);
    return {
      idx: String(idx + 1),
      descLines,
      qty: String(item.quantity),
      rate: money(item.unitPrice, lang),
      total: money(item.lineTotal, lang),
      rowH: Math.max(54, descLines.length * 30 + 24),
    };
  });

  const extraTotalLines =
    (bill.discountAmount > 0 ? 1 : 0) +
    ((bill.autoCharge || 0) > 0 ? 1 : 0) +
    (bill.pendingBalance > 0 ? 1 : 0);

  const tableBodyH = preparedRows.reduce((acc, r) => acc + r.rowH, 0);
  const summarySectionH = 260 + extraTotalLines * 36;
  const totalH = Math.max(1220, 485 + tableBodyH + summarySectionH + 230);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas for bill image');
  }

  // Crisp Light Card Background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, W, totalH);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, totalH);

  // Centered Golden Emblem Watermark in background
  const shareWmImg = wmImg || logoImg;
  if (shareWmImg) {
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.globalCompositeOperation = 'multiply';
    const wmW = 700;
    const wmH = Math.round(wmW * ((shareWmImg.naturalHeight || shareWmImg.height || 9) / (shareWmImg.naturalWidth || shareWmImg.width || 16)));
    ctx.drawImage(shareWmImg, (W - wmW) / 2, (totalH - wmH) / 2 + 50, wmW, wmH);
    ctx.restore();
  }

  // Top Navy + Gold Header
  ctx.fillStyle = '#0A2240';
  ctx.fillRect(0, 0, W, 215);
  ctx.fillStyle = '#D4AF37';
  ctx.fillRect(0, 210, W, 6);

  // Company Seal / Logo
  const logoX = pad;
  const logoY = 38;
  const logoSize = 116;
  if (logoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(logoX, logoY, logoSize, logoSize);
    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
    ctx.restore();
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  const textStartX = logoImg ? pad + logoSize + 24 : pad;
  const bizName = resolveCompanyName(business?.name, lang);
  const ownerName = resolveOwnerName(business?.proprietor, lang);
  const bizAddr = resolveAddress(business?.address, lang);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 34px ${fontFamily}`;
  ctx.fillText(bizName, textStartX, 74);

  ctx.fillStyle = '#FACC15';
  ctx.font = `600 21px ${fontFamily}`;
  ctx.fillText(
    lang === 'te' ? `ప్రొప్రైటర్: ${ownerName}` : `Prop: ${ownerName}`,
    textStartX,
    112,
  );

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `400 18px ${fontFamily}`;
  const contactParts = business?.phone
    ? `${lang === 'te' ? 'ఫోన్' : 'Ph'}: ${business.phone}`
    : '';
  if (contactParts) ctx.fillText(contactParts, textStartX, 145);
  if (bizAddr) ctx.fillText(bizAddr.slice(0, 62), textStartX, 176);

  // Right Invoice Header
  ctx.textAlign = 'right';
  ctx.fillStyle = '#38BDF8';
  ctx.font = `800 22px ${fontFamily}`;
  ctx.fillText(lang === 'te' ? 'బిల్ & రసీదు' : 'INVOICE / RECEIPT', W - pad, 66);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 28px ${fontFamily}`;
  ctx.fillText(bill.billNumber, W - pad, 108);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `400 18px ${fontFamily}`;
  ctx.fillText(formatDateTime(bill.createdAt), W - pad, 144);

  // Customer & Payment Card
  let y = 248;
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.fillRect(pad, y, contentW, 134);
  ctx.strokeRect(pad, y, contentW, 134);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `700 16px ${fontFamily}`;
  ctx.fillText(lang === 'te' ? 'కస్టమర్ వివరాలు' : 'BILLED TO', pad + 22, y + 32);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 24px ${fontFamily}`;
  ctx.fillText(resolveCustomerName(bill.customerName, lang), pad + 22, y + 66);

  ctx.fillStyle = '#475569';
  ctx.font = `500 18px ${fontFamily}`;
  const custMeta = [
    bill.customerMobile ? `${lang === 'te' ? 'మొబైల్' : 'Mobile'}: ${bill.customerMobile}` : '',
    bill.customerAddress ? bill.customerAddress.slice(0, 38) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (custMeta) ctx.fillText(custMeta, pad + 22, y + 100);

  // Status Pill on Right side of Customer Card
  const pillW = 240;
  const pillH = 44;
  const pillX = W - pad - pillW - 22;
  const pillY = y + 22;
  ctx.fillStyle = isPaidFull ? '#DCFCE7' : '#FFE4E6';
  ctx.strokeStyle = isPaidFull ? '#16A34A' : '#E11D48';
  ctx.lineWidth = 2;
  ctx.fillRect(pillX, pillY, pillW, pillH);
  ctx.strokeRect(pillX, pillY, pillW, pillH);

  ctx.textAlign = 'center';
  ctx.fillStyle = isPaidFull ? '#15803D' : '#BE123C';
  ctx.font = `800 19px ${fontFamily}`;
  ctx.fillText(
    isPaidFull
      ? lang === 'te'
        ? '✓ చెల్లించబడింది'
        : '✓ PAID IN FULL'
      : lang === 'te'
      ? 'బాకీ / DUE'
      : `DUE: ${money(bill.pendingBalance, lang)}`,
    pillX + pillW / 2,
    pillY + 29,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `600 18px ${fontFamily}`;
  ctx.fillText(
    `${lang === 'te' ? 'చెల్లింపు' : 'Mode'}: ${translatePaymentMethod(bill.paymentMethod, lang)}`,
    W - pad - 22,
    y + 104,
  );

  // Table Header
  y += 162;
  ctx.fillStyle = '#0A2240';
  ctx.fillRect(pad, y, contentW, 50);

  const cols = {
    idx: pad + 24,
    desc: pad + 62,
    qty: pad + 590,
    rate: pad + 755,
    total: W - pad - 20,
  };

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 20px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.fillText('#', cols.idx, y + 32);
  ctx.textAlign = 'left';
  ctx.fillText(lang === 'te' ? 'వస్తువు వివరం' : 'Item Description', cols.desc, y + 32);
  ctx.textAlign = 'right';
  ctx.fillText(lang === 'te' ? 'సంఖ్య' : 'Qty', cols.qty, y + 32);
  ctx.fillText(lang === 'te' ? 'ధర' : 'Rate', cols.rate, y + 32);
  ctx.fillText(lang === 'te' ? 'మొత్తం' : 'Total', cols.total, y + 32);

  y += 50;
  preparedRows.forEach((r, i) => {
    if (i % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(pad, y, contentW, r.rowH);
    }
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, y + r.rowH);
    ctx.lineTo(W - pad, y + r.rowH);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = `600 20px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(r.idx, cols.idx, y + 34);

    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'left';
    r.descLines.forEach((line, lIdx) => {
      ctx.fillText(line, cols.desc, y + 34 + lIdx * 30);
    });

    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.fillText(r.qty, cols.qty, y + 34);
    ctx.fillText(r.rate, cols.rate, y + 34);
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 20px ${fontFamily}`;
    ctx.fillText(r.total, cols.total, y + 34);

    y += r.rowH;
  });

  // Bottom Dual Section: Left = Paid Stamp or Due Payment QR, Right = Totals
  y += 32;
  const blockY = y;

  if (isPaidFull) {
    ctx.fillStyle = '#ECFDF5';
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 3;
    ctx.fillRect(pad, blockY, 450, 152);
    ctx.strokeRect(pad, blockY, 450, 152);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#047857';
    ctx.font = `800 26px ${fontFamily}`;
    ctx.fillText(
      lang === 'te' ? '✓ పూర్తిగా చెల్లించబడింది' : '✓ AMOUNT PAID · PAID',
      pad + 225,
      blockY + 56,
    );
    ctx.font = `800 24px ${fontFamily}`;
    ctx.fillStyle = '#064E3B';
    ctx.fillText(money(bill.amountPaid || bill.grandTotal, lang), pad + 225, blockY + 96);
    ctx.font = `600 18px ${fontFamily}`;
    ctx.fillStyle = '#065F46';
    ctx.fillText(
      `${lang === 'te' ? 'చెల్లింపు' : 'Paid via'}: ${translatePaymentMethod(bill.paymentMethod, lang)}`,
      pad + 225,
      blockY + 130,
    );
  } else {
    ctx.fillStyle = '#FFF1F2';
    ctx.strokeStyle = '#FB7185';
    ctx.lineWidth = 2;
    ctx.fillRect(pad, blockY, 480, 185);
    ctx.strokeRect(pad, blockY, 480, 185);

    if (dueQrImg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(pad + 14, blockY + 14, 156, 156);
      ctx.drawImage(dueQrImg, pad + 18, blockY + 18, 148, 148);
    }

    const qTextX = dueQrImg ? pad + 188 : pad + 22;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9F1239';
    ctx.font = `700 19px ${fontFamily}`;
    ctx.fillText(
      lang === 'te' ? 'బాకీ చెల్లించడానికి స్కాన్ చేయండి' : 'SCAN TO PAY DUE AMOUNT',
      qTextX,
      blockY + 48,
    );
    ctx.fillStyle = '#0A2240';
    ctx.font = `800 28px ${fontFamily}`;
    ctx.fillText(money(bill.pendingBalance, lang), qTextX, blockY + 96);
    ctx.fillStyle = '#64748B';
    ctx.font = `600 17px ${fontFamily}`;
    ctx.fillText('PhonePe · Google Pay · Paytm', qTextX, blockY + 144);
  }

  // Right Totals Breakdown
  const totalsRows: Array<{ label: string; value: string; highlight?: boolean; danger?: boolean }> = [
    { label: lang === 'te' ? 'సబ్‌టోటల్' : 'Subtotal', value: money(bill.subtotal, lang) },
  ];
  if (bill.discountAmount > 0) {
    totalsRows.push({
      label: lang === 'te' ? 'డిస్కౌంట్' : 'Discount',
      value: `- ${money(bill.discountAmount, lang)}`,
    });
  }
  if ((bill.autoCharge || 0) > 0) {
    totalsRows.push({
      label: lang === 'te' ? 'ఆటో / రవాణా' : 'Transport / Auto',
      value: money(bill.autoCharge, lang),
    });
  }
  totalsRows.push({
    label: lang === 'te' ? 'మొత్తం బిల్' : 'Grand Total',
    value: money(bill.grandTotal, lang),
    highlight: true,
  });
  totalsRows.push({
    label: lang === 'te' ? 'చెల్లించినది' : 'Amount Paid',
    value: money(bill.amountPaid, lang),
  });
  if (!isPaidFull) {
    totalsRows.push({
      label: lang === 'te' ? 'బాకీ మొత్తం' : 'Balance Due',
      value: money(bill.pendingBalance, lang),
      danger: true,
    });
  }

  const sumX = 590;
  let sumY = blockY + 24;
  totalsRows.forEach((trRow) => {
    if (trRow.highlight) {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sumX, sumY - 22);
      ctx.lineTo(W - pad, sumY - 22);
      ctx.stroke();
      sumY += 8;
    }
    ctx.fillStyle = trRow.danger ? '#BE123C' : trRow.highlight ? '#0A2240' : '#334155';
    ctx.font = `${trRow.highlight || trRow.danger ? '800 25px' : '500 20px'} ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.fillText(trRow.label, sumX, sumY);
    ctx.textAlign = 'right';
    ctx.fillText(trRow.value, W - pad, sumY);
    sumY += trRow.highlight ? 42 : 34;
  });

  // Receipt Portal Link Footer Box
  const footerBoxY = totalH - 185;
  ctx.fillStyle = '#0A2240';
  ctx.fillRect(pad, footerBoxY, contentW, 138);

  if (linkQrImg) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(pad + 16, footerBoxY + 15, 108, 108);
    ctx.drawImage(linkQrImg, pad + 20, footerBoxY + 19, 100, 100);
  }

  const linkTextX = linkQrImg ? pad + 144 : pad + 24;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#38BDF8';
  ctx.font = `700 17px ${fontFamily}`;
  ctx.fillText(
    lang === 'te'
      ? 'ఆన్‌లైన్ రసీదు & చెల్లింపు లింక్ (స్కాన్ లేదా క్లిక్ చేయండి):'
      : 'DIGITAL RECEIPT & PAYMENT PORTAL LINK:',
    linkTextX,
    footerBoxY + 42,
  );

  const verifyCode =
    bill.verificationBarcode || `UCPUCW${bill.billNumber.replace(/\D/g, '') || '0001'}`;
  drawCode128OnCanvas(ctx, verifyCode, W - pad - 295, footerBoxY + 24, 278, 90, {
    textFont: '700 15px monospace',
  });

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 16px "DM Mono", monospace, ${fontFamily}`;
  const shortUrl = receiptUrl.length > 44 ? `${receiptUrl.slice(0, 41)}...` : receiptUrl;
  ctx.fillText(shortUrl, linkTextX, footerBoxY + 75);

  ctx.fillStyle = '#FACC15';
  ctx.font = `600 17px ${fontFamily}`;
  ctx.fillText(resolveFooterMessage(settings?.footerMessage, lang), linkTextX, footerBoxY + 112);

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
  const fileName = `${safeBillNo}-receipt.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  return {
    blob,
    dataUrl,
    file,
    fileName,
    receiptUrl,
  };
}
