// Standard ISO/IEC 15417 Code 128B patterns (bar/space module widths)
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_CODE_B = 104;
const STOP_CODE = 106;

/**
 * Generates a unique slip verification barcode starting with "UCP",
 * followed by uppercase alphabets, and ending with the invoice number ID.
 * Example: UCW-1005 -> UCPKMRX1005
 */
export function generateVerificationBarcode(billNumber: string): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const randBytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randBytes);
  } else {
    for (let i = 0; i < 4; i++) {
      randBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let alphaSegment = '';
  for (let i = 0; i < 4; i++) {
    alphaSegment += letters[randBytes[i] % letters.length];
  }

  const invoiceDigitsMatch = billNumber.match(/(\d+)$/);
  const cleanedAlphaNum = billNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const invoiceSuffix = invoiceDigitsMatch
    ? invoiceDigitsMatch[1]
    : cleanedAlphaNum.slice(-6) || '0001';

  return `UCP${alphaSegment}${invoiceSuffix}`.slice(0, 48);
}

/**
 * Encodes printable ASCII text into Code 128 Set B bar/space module widths.
 */
export function encodeCode128B(rawText: string): { widths: number[]; totalModules: number; value: string } {
  const clean = (rawText || 'UCP0001')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, 64) || 'UCP0001';

  const codes: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < clean.length; i++) {
    const val = clean.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const widths: number[] = [];
  let totalModules = 0;
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let j = 0; j < pattern.length; j++) {
      const w = Number(pattern[j]);
      widths.push(w);
      totalModules += w;
    }
  }

  return { widths, totalModules, value: clean };
}

/**
 * Draws a crisp Code 128B barcode onto an HTML5 canvas context.
 */
export function drawCode128OnCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  options?: { showText?: boolean; background?: string; barColor?: string; textFont?: string },
): void {
  const { widths, totalModules, value } = encodeCode128B(text);
  const showText = options?.showText ?? true;
  const bg = options?.background ?? '#FFFFFF';
  const fg = options?.barColor ?? '#000000';
  const quietModules = 10;
  const fullModules = totalModules + quietModules * 2;
  const moduleW = width / fullModules;
  const textAreaH = showText ? 22 : 0;
  const barH = Math.max(24, height - textAreaH - 6);

  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, width, height);

  ctx.fillStyle = fg;
  let cursorX = x + quietModules * moduleW;
  for (let i = 0; i < widths.length; i++) {
    const barW = widths[i] * moduleW;
    if (i % 2 === 0) {
      ctx.fillRect(cursorX, y + 4, Math.max(0.8, barW), barH);
    }
    cursorX += barW;
  }

  if (showText) {
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.font = options?.textFont || '700 15px "DM Mono", monospace, sans-serif';
    ctx.fillText(value, x + width / 2, y + height - 5);
  }
  ctx.restore();
}

/**
 * Generates a PNG data URL of a Code 128B barcode (for jsPDF / <img>).
 */
export function generateCode128DataUrl(
  text: string,
  width = 440,
  height = 100,
  showText = true,
): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawCode128OnCanvas(ctx, text, 0, 0, width, height, {
    showText,
    textFont: '700 16px monospace',
  });
  return canvas.toDataURL('image/png');
}
