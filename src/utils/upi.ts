import jsQR from 'jsqr';
import QRCode from 'qrcode';

export interface QrJsQrVerificationResult {
  passed: boolean;
  payload: string;
  vpa: string;
  payeeName: string;
  isPersonalVpa: boolean;
  error?: string;
}

export interface UpiPayParams {
  upiId: string;
  payeeName?: string;
  businessName?: string;
  amount?: number;
  invoiceNumber?: string;
  note?: string;
  transactionRef?: string;
  /** When false, omits am= and tn= to match official static personal bank QRs (prevents PhonePe "Unable to scan QR" on personal P2P VPAs). Defaults to true. */
  includeAmount?: boolean;
}

export interface UpiValidationResult {
  valid: boolean;
  errorCode?:
    | 'UPI_DISABLED'
    | 'INVALID_UPI_ID'
    | 'INVALID_AMOUNT'
    | 'EXCEEDS_BALANCE';
  errorMessage?: string;
  cleanUpiId: string;
  normalizedAmount: number;
}

export interface UpiPaymentLinks {
  cleanUpiId: string;
  payeeName: string;
  invoiceReference: string;
  formattedAmount: string;
  mobileNumber: string;
  /** Standard NPCI dynamic UPI URI with pa, pn, am, cu, tn */
  qrUri: string;
  /** PhonePe / Personal-VPA safe UPI URI with pa, pn, cu=INR only (no am/tn lock) */
  safeQrUri: string;
  /** Universal upi://pay?... URI (works across all Android browsers & UPI app choosers) */
  genericUpiUrl: string;
  /** Personal-VPA safe upi://pay?... URI without am/tn */
  safeUpiUrl: string;
  /** Android Intent URI with ACTION_VIEW (no single UPI app hardcoded — opens system chooser) */
  androidIntentUrl: string;
  /** Android Intent URI for personal-VPA safe mode */
  safeAndroidIntentUrl: string;
  /** Direct Android Intent / UPI deep links for each supported UPI application */
  appLinks: Record<UpiAppId, string>;
  phonePeUrl: string;
  gpayUrl: string;
  paytmUrl: string;
}

export const SUPPORTED_UPI_APPS = [
  {
    id: 'gpay',
    name: 'Google Pay',
    short: 'GPay',
    accent: '#1A73E8',
    androidPackage: 'com.google.android.apps.nbu.paisa.user',
  },
  {
    id: 'phonepe',
    name: 'PhonePe',
    short: 'PhonePe',
    accent: '#5F259F',
    androidPackage: 'com.phonepe.app',
  },
  {
    id: 'paytm',
    name: 'Paytm',
    short: 'Paytm',
    accent: '#00BAF2',
    androidPackage: 'net.one97.paytm',
  },
  {
    id: 'bhim',
    name: 'BHIM UPI',
    short: 'BHIM',
    accent: '#0F766E',
    androidPackage: 'in.org.npci.upiapp',
  },
  {
    id: 'amazonpay',
    name: 'Amazon Pay',
    short: 'Amazon Pay',
    accent: '#D97706',
    androidPackage: 'in.amazon.mShop.android.shopping',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Pay',
    short: 'WhatsApp',
    accent: '#16A34A',
    androidPackage: 'com.whatsapp',
  },
] as const;

export type UpiAppId = (typeof SUPPORTED_UPI_APPS)[number]['id'];

const UPI_ID_REGEX = /^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/i;
const UTR_REGEX = /^[a-zA-Z0-9._-]{6,40}$/;

export function normalizeUpiId(raw: string | undefined | null): string {
  return (raw || '').trim().replace(/\s+/g, '').toLowerCase();
}

export function isValidUpiId(raw: string | undefined | null): boolean {
  const clean = normalizeUpiId(raw);
  return UPI_ID_REGEX.test(clean);
}

export function isValidUtrReference(raw: string | undefined | null): boolean {
  const clean = (raw || '').trim();
  if (!clean) return false;
  return UTR_REGEX.test(clean);
}

export function extractUpiMobile(raw: string | undefined | null): string {
  const clean = normalizeUpiId(raw);
  const localPart = clean.split('@')[0] || '';
  const match = localPart.match(/(?:^|\D)([6-9]\d{9})(?:\D|$)/);
  return match ? match[1] : '';
}

/**
 * Heuristic check for personal P2P UPI IDs (e.g., mobile@sbi, name@ybl, name@okaxis)
 * vs registered merchant VPAs (e.g., paytmqr...@paytm, q123456@ybl, bharatpe...@fbpe).
 * PhonePe/GPay often reject unsigned browser intents or dynamic am= QRs targeting personal VPAs.
 */
export function isLikelyPersonalVpa(raw: string | undefined | null): boolean {
  const clean = normalizeUpiId(raw);
  if (!clean || !clean.includes('@')) return false;
  const [local, handle] = clean.split('@');
  if (!local || !handle) return false;
  // Known merchant VPA prefixes / handles
  if (
    /^(?:q\d{5,}|paytmqr|paytm-|bharatpe|vyapar\.|merchant|ezypay|pos\.|cf\.|rzp|gpaybusiness|m\d{6,}|mab\.|pinelabs|mswipe)/i.test(
      local,
    ) ||
    /^(?:fbpe|okbizaxis|okbizicici|okbizhdfcbank|okbizsbi|yespay|mairtel|hdfcbankjd|idfcbank|icici|axisb)$/i.test(
      handle,
    )
  ) {
    return false;
  }
  return /^(?:sbi|oksbi|okaxis|okhdfcbank|okicici|ybl|ibl|axl|upi|paytm|apl|yapl|rapl|fbl|kotak|barodampay|cnrb|uboi|pnb|indus|airtel|jio)$/i.test(
    handle,
  );
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

export function isAndroidChromeBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /android/i.test(ua) && /chrome|chromium|edga|samsungbrowser|opr/i.test(ua) && !/firefox/i.test(ua);
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || '');
}

export function isInEmbeddedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function sanitizeUpiText(raw: string | undefined | null, maxLen = 60): string {
  return (raw || '')
    .replace(/[^a-zA-Z0-9\s._/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function formatUpiAmountParam(amount: number | undefined): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return '';
  const rounded = Math.round(num * 100) / 100;
  return rounded.toFixed(2);
}

export function validateUpiPaymentRequest(input: {
  upiEnabled?: boolean;
  upiId?: string | null;
  amount: number;
  maxAmount?: number;
}): UpiValidationResult {
  const cleanUpiId = normalizeUpiId(input.upiId);
  const rawAmt = Number(input.amount);
  const normalizedAmount = Number.isFinite(rawAmt) ? Math.round(rawAmt * 100) / 100 : 0;

  if (input.upiEnabled === false) {
    return {
      valid: false,
      errorCode: 'UPI_DISABLED',
      errorMessage: 'UPI payments are currently disabled in Admin Settings.',
      cleanUpiId,
      normalizedAmount,
    };
  }

  if (!cleanUpiId || !UPI_ID_REGEX.test(cleanUpiId)) {
    return {
      valid: false,
      errorCode: 'INVALID_UPI_ID',
      errorMessage:
        'Business UPI ID is missing or invalid. Please configure a valid VPA (e.g., name@bank) in Admin Settings.',
      cleanUpiId,
      normalizedAmount,
    };
  }

  if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0 || normalizedAmount > 10000000) {
    return {
      valid: false,
      errorCode: 'INVALID_AMOUNT',
      errorMessage: 'Enter a valid payment amount greater than ₹0.00.',
      cleanUpiId,
      normalizedAmount,
    };
  }

  if (
    typeof input.maxAmount === 'number' &&
    Number.isFinite(input.maxAmount) &&
    input.maxAmount > 0 &&
    normalizedAmount > Number((input.maxAmount + 0.01).toFixed(2))
  ) {
    return {
      valid: false,
      errorCode: 'EXCEEDS_BALANCE',
      errorMessage: `Payment amount cannot exceed remaining balance of ₹${input.maxAmount.toFixed(2)}.`,
      cleanUpiId,
      normalizedAmount,
    };
  }

  return {
    valid: true,
    cleanUpiId,
    normalizedAmount,
  };
}

/**
 * Builds the standard NPCI UPI 2.0 payment query string compatible with all UPI apps
 * (PhonePe, Google Pay, Paytm, BHIM, Amazon Pay, WhatsApp Pay, Bank UPI):
 *   upi://pay?pa=UPI_ID&pn=ACCOUNT_HOLDER_NAME&tn=Bill%20SLP-1&am=1.00&tr=SLP-1&cu=INR
 */
function buildStandardUpiParts(params: UpiPayParams): {
  query: string;
  safeQuery: string;
  cleanUpiId: string;
  payeeName: string;
  invoiceReference: string;
  formattedAmount: string;
} {
  const cleanUpiId = normalizeUpiId(params.upiId);
  if (!cleanUpiId || !UPI_ID_REGEX.test(cleanUpiId)) {
    return {
      query: '',
      safeQuery: '',
      cleanUpiId: '',
      payeeName: '',
      invoiceReference: '',
      formattedAmount: '',
    };
  }

  const includeAmount = params.includeAmount !== false;
  // Always prioritize the UPI account holder's actual bank person name (pn) so PhonePe/GPay
  // match the VPA holder cleanly without security/QR mismatch errors.
  const rawPayee =
    sanitizeUpiText(params.payeeName || params.businessName, 50) || cleanUpiId;
  const rawNote = sanitizeUpiText(
    params.note || (params.invoiceNumber ? `Bill ${params.invoiceNumber}` : ''),
    60,
  );
  const rawTr = (params.transactionRef || params.invoiceNumber || '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 35);
  const formattedAmount = formatUpiAmountParam(params.amount);

  const encodedPa = encodeURIComponent(cleanUpiId);
  const safeParts: string[] = [
    `pa=${encodedPa}`,
    `pn=${encodeURIComponent(rawPayee)}`,
    'cu=INR',
  ];

  const parts: string[] = [
    `pa=${encodedPa}`,
    `pn=${encodeURIComponent(rawPayee)}`,
  ];

  if (includeAmount && rawNote) {
    parts.push(`tn=${encodeURIComponent(rawNote)}`);
  }

  if (includeAmount && formattedAmount) {
    parts.push(`am=${encodeURIComponent(formattedAmount)}`);
  }

  if (includeAmount && rawTr) {
    parts.push(`tr=${encodeURIComponent(rawTr)}`);
  }

  parts.push('cu=INR');

  return {
    query: parts.join('&'),
    safeQuery: safeParts.join('&'),
    cleanUpiId,
    payeeName: rawPayee,
    invoiceReference: rawNote,
    formattedAmount,
  };
}

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount?: number;
  note?: string;
  billNumber?: string;
}): string {
  const cleanId = normalizeUpiId(params.upiId);
  if (!cleanId || !UPI_ID_REGEX.test(cleanId)) return '';
  const pa = encodeURIComponent(cleanId);
  const pn = encodeURIComponent(
    sanitizeUpiText(params.payeeName, 50) || 'Usha Cement Work',
  );
  const tn = encodeURIComponent(
    sanitizeUpiText(
      params.note || (params.billNumber ? `Bill ${params.billNumber}` : 'Cement Work Payment'),
      60,
    ),
  );
  const am =
    params.amount && Number.isFinite(params.amount) && params.amount > 0
      ? `&am=${(Math.round(params.amount * 100) / 100).toFixed(2)}`
      : '';
  const cleanTr = (params.billNumber || '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 35);
  const tr = cleanTr ? `&tr=${encodeURIComponent(cleanTr)}` : '';
  return `upi://pay?pa=${pa}&pn=${pn}&tn=${tn}${am}${tr}&cu=INR`;
}

export function buildPhonePeUri(params: {
  upiId: string;
  payeeName: string;
  amount?: number;
  note?: string;
  billNumber?: string;
}): string {
  const upi = buildUpiUri(params);
  return upi ? upi.replace(/^upi:\/\/pay\?/, 'phonepe://pay?') : '';
}

export function buildUpiQrUri(params: UpiPayParams): string {
  const built = buildStandardUpiParts(params);
  return built.query ? `upi://pay?${built.query}` : '';
}

export function buildUpiPaymentLinks(params: UpiPayParams): UpiPaymentLinks {
  const built = buildStandardUpiParts(params);
  const mobileNumber = extractUpiMobile(built.cleanUpiId);

  const emptyAppLinks: Record<UpiAppId, string> = {
    gpay: '',
    phonepe: '',
    paytm: '',
    bhim: '',
    amazonpay: '',
    whatsapp: '',
  };

  if (!built.query) {
    return {
      cleanUpiId: '',
      payeeName: '',
      invoiceReference: '',
      formattedAmount: '',
      mobileNumber: '',
      qrUri: '',
      safeQrUri: '',
      genericUpiUrl: '',
      safeUpiUrl: '',
      androidIntentUrl: '',
      safeAndroidIntentUrl: '',
      appLinks: emptyAppLinks,
      phonePeUrl: '',
      gpayUrl: '',
      paytmUrl: '',
    };
  }

  const qrUri = `upi://pay?${built.query}`;
  const safeQrUri = `upi://pay?${built.safeQuery}`;
  const genericUpiUrl = qrUri;
  const safeUpiUrl = safeQrUri;
  // Direct NPCI upi://pay and phonepe://pay links work cleanly across mobile browsers & embedded previews
  const androidIntentUrl = genericUpiUrl;
  const safeAndroidIntentUrl = safeUpiUrl;
  const phonePeUrl = `phonepe://pay?${built.query}`;
  const gpayUrl = genericUpiUrl;
  const paytmUrl = `paytmmp://pay?${built.query}`;

  const appLinks: Record<UpiAppId, string> = {
    gpay: gpayUrl,
    phonepe: phonePeUrl,
    paytm: paytmUrl,
    bhim: genericUpiUrl,
    amazonpay: genericUpiUrl,
    whatsapp: genericUpiUrl,
  };

  return {
    cleanUpiId: built.cleanUpiId,
    payeeName: built.payeeName,
    invoiceReference: built.invoiceReference,
    formattedAmount: built.formattedAmount,
    mobileNumber,
    qrUri,
    safeQrUri,
    genericUpiUrl,
    safeUpiUrl,
    androidIntentUrl,
    safeAndroidIntentUrl,
    appLinks,
    phonePeUrl,
    gpayUrl,
    paytmUrl,
  };
}

/**
 * Generates a dynamic UPI QR PNG and verifies it immediately by decoding the rendered image with jsQR.
 */
export async function generateAndVerifyUpiQr(upiUri: string): Promise<{
  dataUrl: string;
  verifiedDecodedText: string | null;
  isValid: boolean;
}> {
  if (!upiUri || !upiUri.startsWith('upi://pay?')) {
    throw new Error('Cannot generate QR code: invalid UPI payment URI.');
  }
  const dataUrl = await QRCode.toDataURL(upiUri, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0A2240', light: '#FFFFFF' },
  });

  if (typeof document === 'undefined') {
    return { dataUrl, verifiedDecodedText: upiUri, isValid: true };
  }

  try {
    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('QR image decode failed'));
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { dataUrl, verifiedDecodedText: null, isValid: false };
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
      inversionAttempts: 'attemptBoth',
    });
    const decodedText = decoded?.data || null;
    const isValid = Boolean(decodedText && decodedText.startsWith('upi://pay?'));
    return { dataUrl, verifiedDecodedText: decodedText, isValid };
  } catch {
    return { dataUrl, verifiedDecodedText: null, isValid: false };
  }
}

/**
 * Generates a high-contrast dynamic QR data URL with explicit error reporting.
 */
export async function generateDynamicUpiQrDataUrl(
  qrUri: string,
  width = 320,
): Promise<string> {
  if (!qrUri || !qrUri.startsWith('upi://pay?')) {
    throw new Error('Cannot generate QR code: invalid UPI payment URI.');
  }
  return QRCode.toDataURL(qrUri, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0A2240',
      light: '#FFFFFF',
    },
  });
}

/**
 * Produces a high-contrast, generously white-bordered 512x512 QR PNG for crisp scanning
 * across all UPI camera and gallery scanners.
 */
export async function buildScannableQrPng(
  qrUri: string,
  fallbackDataUrl: string,
  fileName: string,
): Promise<{ dataUrl: string; blob: Blob; file: File } | null> {
  try {
    let dataUrl = '';
    if (qrUri) {
      dataUrl = await generateDynamicUpiQrDataUrl(qrUri, 512);
    } else if (fallbackDataUrl) {
      dataUrl = await new Promise<string>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const size = 560;
          const pad = 40;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(fallbackDataUrl);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
          try {
            resolve(canvas.toDataURL('image/png'));
          } catch {
            resolve(fallbackDataUrl);
          }
        };
        img.onerror = () => resolve(fallbackDataUrl);
        img.src = fallbackDataUrl;
      });
    }

    if (!dataUrl) return null;
    const resp = await fetch(dataUrl);
    const blob = await resp.blob();
    const safeName = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
    const file = new File([blob], safeName, { type: 'image/png' });
    return { dataUrl, blob, file };
  } catch {
    return null;
  }
}

export function downloadQrPng(dataUrl: string, fileName: string): boolean {
  if (!dataUrl || typeof document === 'undefined') return false;
  try {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      try {
        a.remove();
      } catch {
        // ignore cleanup failure
      }
    }, 150);
    return true;
  } catch {
    return false;
  }
}

/**
 * Monitors page blur/visibility after tapping a native <a href="intent://..."> or <a href="upi://...">
 * link and fires `onNoAppDetected` if no external UPI app took foreground focus.
 */
export function watchForNoUpiApp(
  onNoAppDetected?: () => void,
  timeoutMs = 2200,
): void {
  if (!onNoAppDetected || typeof window === 'undefined' || typeof document === 'undefined') return;
  let appOpened = false;
  const markOpened = () => {
    appOpened = true;
  };
  const handleVisibility = () => {
    if (document.hidden) appOpened = true;
  };
  window.addEventListener('blur', markOpened, { once: true });
  document.addEventListener('visibilitychange', handleVisibility);
  window.setTimeout(() => {
    window.removeEventListener('blur', markOpened);
    document.removeEventListener('visibilitychange', handleVisibility);
    if (!appOpened && !document.hidden) {
      onNoAppDetected();
    }
  }, timeoutMs);
}

/**
 * Invokes a UPI Intent (`intent://pay?...` or `upi://pay?...`) cleanly without double-navigating.
 * Prefer native <a href={...}> elements wherever possible so Chrome Android preserves user activation.
 */
export function openUpiDeepLink(
  url: string,
  options?: {
    onNoAppDetected?: () => void;
    timeoutMs?: number;
  },
): boolean {
  if (!url || typeof document === 'undefined') return false;
  const allowed =
    url.startsWith('upi://') ||
    url.startsWith('phonepe://') ||
    url.startsWith('paytmmp://') ||
    url.startsWith('tez://') ||
    url.startsWith('gpay://') ||
    url.startsWith('intent://') ||
    url.startsWith('/api/pay/');
  if (!allowed) return false;

  watchForNoUpiApp(options?.onNoAppDetected, options?.timeoutMs ?? 2200);

  // Navigate directly in the current frame (never target="_top", which Chrome blocks for custom schemes inside iframes)
  try {
    window.location.href = url;
    return true;
  } catch {
    try {
      const a = document.createElement('a');
      a.href = url;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      window.setTimeout(() => {
        try {
          a.remove();
        } catch {
          // ignore cleanup failure
        }
      }, 150);
      return true;
    } catch {
      return false;
    }
  }
}

export function isVerifiedPaymentStatus(status: string | undefined): boolean {
  return status === 'verified' || status === 'completed';
}

export function isPendingVerificationStatus(status: string | undefined): boolean {
  return status === 'pending' || status === 'initiated' || status === 'submitted';
}

/**
 * Decodes an actual QR image (generated PNG or uploaded merchant standee QR) via jsQR
 * and verifies that the encoded payload is a valid NPCI upi://pay URI with a valid VPA.
 */
export async function verifyQrImageWithJsQr(
  imageDataUrl: string,
): Promise<QrJsQrVerificationResult> {
  if (!imageDataUrl || typeof document === 'undefined') {
    return {
      passed: false,
      payload: '',
      vpa: '',
      payeeName: '',
      isPersonalVpa: false,
      error: 'No QR image available to verify.',
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxDim = 600;
        const naturalW = img.naturalWidth || img.width || 300;
        const naturalH = img.naturalHeight || img.height || 300;
        const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
        const w = Math.max(64, Math.round(naturalW * scale));
        const h = Math.max(64, Math.round(naturalH * scale));
        const pad = 24;
        const canvas = document.createElement('canvas');
        canvas.width = w + pad * 2;
        canvas.height = h + pad * 2;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve({
            passed: false,
            payload: '',
            vpa: '',
            payeeName: '',
            isPersonalVpa: false,
            error: 'Canvas context unavailable for jsQR decoding.',
          });
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, pad, pad, w, h);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });

        if (!decoded?.data) {
          resolve({
            passed: false,
            payload: '',
            vpa: '',
            payeeName: '',
            isPersonalVpa: false,
            error: 'jsQR could not detect a readable QR code in this image. Upload a sharper, uncropped QR.',
          });
          return;
        }

        const payload = decoded.data.trim();
        if (!/^upi:\/\/pay\?/i.test(payload)) {
          resolve({
            passed: false,
            payload,
            vpa: '',
            payeeName: '',
            isPersonalVpa: false,
            error: 'Decoded QR is not a valid NPCI upi://pay payment QR.',
          });
          return;
        }

        const queryPart = payload.slice(payload.indexOf('?') + 1);
        const params = new URLSearchParams(queryPart);
        const pa = normalizeUpiId(params.get('pa'));
        const pn = (params.get('pn') || '').trim();
        if (!isValidUpiId(pa)) {
          resolve({
            passed: false,
            payload,
            vpa: pa,
            payeeName: pn,
            isPersonalVpa: false,
            error: 'QR payload is missing a valid UPI ID (pa parameter).',
          });
          return;
        }

        resolve({
          passed: true,
          payload,
          vpa: pa,
          payeeName: pn,
          isPersonalVpa: isLikelyPersonalVpa(pa),
        });
      } catch {
        resolve({
          passed: false,
          payload: '',
          vpa: '',
          payeeName: '',
          isPersonalVpa: false,
          error: 'Failed to run jsQR verification on QR image.',
        });
      }
    };
    img.onerror = () => {
      resolve({
        passed: false,
        payload: '',
        vpa: '',
        payeeName: '',
        isPersonalVpa: false,
        error: 'Could not load QR image for jsQR verification.',
      });
    };
    img.src = imageDataUrl;
  });
}
