export interface UpiPayParams {
  upiId: string;
  payeeName?: string;
  amount?: number;
  note?: string;
  transactionRef?: string;
}

export interface UpiPaymentLinks {
  cleanUpiId: string;
  mobileNumber: string;
  qrUri: string;
  genericUpiUrl: string;
  genericUpiManualUrl: string;
  phonePeUrl: string;
  phonePeManualUrl: string;
  gpayUrl: string;
  paytmUrl: string;
}

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;

export function normalizeUpiId(raw: string | undefined | null): string {
  return (raw || '').trim().replace(/\s+/g, '');
}

export function isValidUpiId(raw: string | undefined | null): boolean {
  const clean = normalizeUpiId(raw);
  return UPI_ID_REGEX.test(clean);
}

/**
 * Extracts a 10-digit Indian mobile number if the UPI handle starts with one
 * (e.g. "9059179771@sbi" or "9876543210@ybl" -> "9059179771").
 */
export function extractUpiMobile(raw: string | undefined | null): string {
  const clean = normalizeUpiId(raw);
  const localPart = clean.split('@')[0] || '';
  const match = localPart.match(/(?:^|\D)([6-9]\d{9})(?:\D|$)/);
  return match ? match[1] : '';
}

function sanitizeUpiText(raw: string | undefined, fallback: string, maxLen: number): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

function formatUpiAmount(amount: number | undefined): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return '';
  const rounded = Math.round(num * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

/**
 * Builds a clean UPI query string that pays the UPI ID holder directly:
 * - Keeps literal `@` in `pa=` (PhonePe & bank apps reject `%40`).
 * - Omits `pn=` (company name) so PhonePe/GPay resolve the verified UPI ID
 *   account holder name directly from NPCI without name-mismatch interruptions.
 * - Includes exact `am=` (when > 0), `cu=INR`, and short `tn=` bill reference.
 * - Omits merchant-only `tr=` / `mc=` / `mode=` params.
 */
function buildDirectUpiQuery(params: UpiPayParams): string {
  const cleanUpiId = normalizeUpiId(params.upiId);
  if (!cleanUpiId) return '';

  const parts: string[] = [`pa=${cleanUpiId}`];
  const amt = formatUpiAmount(params.amount);
  if (amt) {
    parts.push(`am=${amt}`);
  }
  parts.push('cu=INR');
  const safeNote = sanitizeUpiText(params.note, '', 40);
  if (safeNote) {
    parts.push(`tn=${encodeURIComponent(safeNote)}`);
  }
  return parts.join('&');
}

function buildDirectUpiManualQuery(params: UpiPayParams): string {
  const cleanUpiId = normalizeUpiId(params.upiId);
  if (!cleanUpiId) return '';
  return `pa=${cleanUpiId}&cu=INR`;
}

export function buildUpiQrUri(params: UpiPayParams): string {
  const query = buildDirectUpiQuery(params);
  return query ? `upi://pay?${query}` : '';
}

export function buildUpiPaymentLinks(params: UpiPayParams): UpiPaymentLinks {
  const cleanUpiId = normalizeUpiId(params.upiId);
  const mobileNumber = extractUpiMobile(cleanUpiId);
  if (!cleanUpiId) {
    return {
      cleanUpiId: '',
      mobileNumber: '',
      qrUri: '',
      genericUpiUrl: '',
      genericUpiManualUrl: '',
      phonePeUrl: '',
      phonePeManualUrl: '',
      gpayUrl: '',
      paytmUrl: '',
    };
  }

  const directQuery = buildDirectUpiQuery(params);
  const manualQuery = buildDirectUpiManualQuery(params);
  const android = isAndroidDevice();

  const qrUri = `upi://pay?${directQuery}`;
  const genericUpiUrl = `upi://pay?${directQuery}`;
  const genericUpiManualUrl = `upi://pay?${manualQuery}`;

  // Opens PhonePe / GPay / Paytm directly to the UPI ID holder with exact amount prefilled
  const phonePeUrl = android
    ? `intent://pay?${directQuery}#Intent;scheme=upi;package=com.phonepe.app;end`
    : `phonepe://pay?${directQuery}`;

  const phonePeManualUrl = android
    ? `intent://pay?${manualQuery}#Intent;scheme=upi;package=com.phonepe.app;end`
    : `phonepe://pay?${manualQuery}`;

  const gpayUrl = android
    ? `intent://pay?${directQuery}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end`
    : `tez://upi/pay?${directQuery}`;

  const paytmUrl = android
    ? `intent://pay?${directQuery}#Intent;scheme=upi;package=net.one97.paytm;end`
    : `paytmmp://pay?${directQuery}`;

  return {
    cleanUpiId,
    mobileNumber,
    qrUri,
    genericUpiUrl,
    genericUpiManualUrl,
    phonePeUrl,
    phonePeManualUrl,
    gpayUrl,
    paytmUrl,
  };
}
