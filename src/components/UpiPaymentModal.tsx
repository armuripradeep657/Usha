import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { COMPANY_NAME, OWNER_NAME } from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import type { Bill, Payment } from '../types';
import { formatCurrency, formatDateTime, generateId } from '../utils/format';
import {
  SUPPORTED_UPI_APPS,
  buildUpiPaymentLinks,
  generateDynamicUpiQrDataUrl,
  isInEmbeddedFrame,
  isLikelyPersonalVpa,
  isPendingVerificationStatus,
  isValidUtrReference,
  isVerifiedPaymentStatus,
  normalizeUpiId,
  validateUpiPaymentRequest,
  watchForNoUpiApp,
} from '../utils/upi';

interface UpiPaymentModalProps {
  bill: Bill | null;
  onClose: () => void;
  onVerified?: () => void;
}

export function UpiPaymentModal({ bill, onClose, onVerified }: UpiPaymentModalProps) {
  const {
    upiSettings,
    business,
    payments,
    isAdmin,
    createUpiPaymentAttempt,
    updateUpiPaymentAttempt,
    verifyPaymentRecord,
    pushToast,
  } = useApp();

  const effectiveDue = useMemo(() => {
    if (!bill) return 0;
    return Math.max(
      0,
      Number((bill.pendingBalance ?? Math.max(0, bill.grandTotal - bill.amountPaid)).toFixed(2)),
    );
  }, [bill]);

  const [payAmountInput, setPayAmountInput] = useState<string>('');
  const [utrInput, setUtrInput] = useState<string>('');
  const [notesInput, setNotesInput] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrLoading, setQrLoading] = useState<boolean>(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrRetryTick, setQrRetryTick] = useState<number>(0);

  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateId('upi'));
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noAppNotice, setNoAppNotice] = useState<boolean>(false);
  const [copiedField, setCopiedField] = useState<'upi' | 'amount' | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [ownerBankConfirmed, setOwnerBankConfirmed] = useState<boolean>(false);
  const [personalSafeMode, setPersonalSafeMode] = useState<boolean>(false);

  // Sync default amount when bill opens or balance changes
  useEffect(() => {
    if (!bill) return;
    setPayAmountInput(effectiveDue > 0 ? effectiveDue.toFixed(2) : '');
    setUtrInput('');
    setNotesInput('');
    setErrorMsg(null);
    setNoAppNotice(false);
    setOwnerBankConfirmed(false);
    setIdempotencyKey(generateId('upi'));
    setActiveAttemptId(null);
    setPersonalSafeMode(false);
  }, [bill?.id, effectiveDue]);

  // Network online/offline listeners
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const billPayments = useMemo(() => {
    if (!bill) return [] as Payment[];
    return payments.filter((p) => p.billId === bill.id && p.type === 'payment');
  }, [bill, payments]);

  const activeAttempt = useMemo(() => {
    if (activeAttemptId) {
      return billPayments.find((p) => p.id === activeAttemptId) || null;
    }
    return (
      billPayments.find((p) => p.method === 'UPI' && isPendingVerificationStatus(p.status)) ||
      null
    );
  }, [activeAttemptId, billPayments]);

  const parsedAmount = useMemo(() => {
    const n = Number(payAmountInput);
    return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
  }, [payAmountInput]);

  const isUpiEnabled = upiSettings?.upiEnabled !== false;
  const cleanUpiId = normalizeUpiId(upiSettings?.upiId);
  const businessDisplayName = (
    upiSettings?.businessName ||
    business?.name ||
    upiSettings?.accountHolderName ||
    COMPANY_NAME
  ).trim();
  const invoiceReference = bill ? `Bill ${bill.billNumber}` : 'Bill Payment';

  const validationError = useMemo<string | null>(() => {
    if (!bill) return null;
    if (effectiveDue <= 0.009) return 'This invoice is already fully paid.';
    const res = validateUpiPaymentRequest({
      upiEnabled: isUpiEnabled,
      upiId: cleanUpiId,
      amount: parsedAmount,
      maxAmount: effectiveDue,
    });
    return res.valid ? null : res.errorMessage || 'Invalid UPI payment request.';
  }, [bill, cleanUpiId, effectiveDue, isUpiEnabled, parsedAmount]);

  const upiLinks = useMemo(() => {
    if (!bill || validationError || !cleanUpiId) return null;
    return buildUpiPaymentLinks({
      upiId: cleanUpiId,
      businessName: businessDisplayName,
      payeeName: upiSettings?.accountHolderName || OWNER_NAME,
      amount: parsedAmount,
      invoiceNumber: bill.billNumber,
      note: invoiceReference,
      transactionRef: bill.billNumber,
    });
  }, [
    bill,
    businessDisplayName,
    cleanUpiId,
    invoiceReference,
    parsedAmount,
    upiSettings?.accountHolderName,
    validationError,
  ]);

  const inEmbeddedFrame = useMemo(() => isInEmbeddedFrame(), []);

  const activeQrUri = useMemo(() => {
    if (!upiLinks) return '';
    return personalSafeMode ? upiLinks.safeQrUri : upiLinks.qrUri;
  }, [personalSafeMode, upiLinks]);

  const activeLaunchUri = useMemo(() => {
    if (!upiLinks) return '';
    // App deep links MUST include am= (omitting am= causes PhonePe to drop/ignore the payment intent)
    return upiLinks.androidIntentUrl || upiLinks.genericUpiUrl;
  }, [upiLinks]);

  // Dynamic per-invoice & per-amount QR generation with explicit error + retry handling
  useEffect(() => {
    if (!bill || !isUpiEnabled || validationError) {
      setQrDataUrl('');
      setQrError(null);
      setQrLoading(false);
      return;
    }
    if (upiSettings?.activeMode === 'uploaded' && upiSettings.uploadedQrDataUrl) {
      setQrDataUrl(upiSettings.uploadedQrDataUrl);
      setQrError(null);
      setQrLoading(false);
      return;
    }
    if (!activeQrUri) {
      setQrDataUrl('');
      setQrError('Unable to build UPI payment URI. Verify UPI ID in Admin Settings.');
      setQrLoading(false);
      return;
    }
    let cancelled = false;
    setQrLoading(true);
    setQrError(null);
    generateDynamicUpiQrDataUrl(activeQrUri, 260)
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          setQrError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQrDataUrl('');
          setQrError(err instanceof Error ? err.message : 'Failed to generate UPI QR code.');
        }
      })
      .finally(() => {
        if (!cancelled) setQrLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeQrUri,
    bill,
    isUpiEnabled,
    qrRetryTick,
    upiSettings?.activeMode,
    upiSettings?.uploadedQrDataUrl,
    validationError,
  ]);

  const handleCopy = useCallback(
    async (value: string, field: 'upi' | 'amount') => {
      if (!value) return;
      try {
        await navigator.clipboard.writeText(value);
        setCopiedField(field);
        pushToast({
          type: 'success',
          title: field === 'upi' ? 'UPI ID copied' : `Amount ₹${value} copied`,
        });
        window.setTimeout(() => setCopiedField(null), 1800);
      } catch {
        setErrorMsg('Clipboard access blocked. Please copy the value manually.');
      }
    },
    [pushToast],
  );

  // Called on native <a href="intent://..."> / <a href="upi://..."> click.
  // Does NOT block browser navigation when valid; validates & logs initiated attempt in background (NEVER auto-verified).
  const handleUpiLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, appLabel = 'UPI App') => {
    if (!bill || !upiLinks || !activeLaunchUri) {
      e.preventDefault();
      return;
    }
    setErrorMsg(null);
    setNoAppNotice(false);
    if (isOffline) {
      e.preventDefault();
      setErrorMsg('You appear to be offline. Connect to the internet before initiating UPI payment.');
      return;
    }
    const syncCheck = validateUpiPaymentRequest({
      upiEnabled: isUpiEnabled,
      upiId: cleanUpiId,
      amount: parsedAmount,
      maxAmount: effectiveDue,
    });
    if (!syncCheck.valid) {
      e.preventDefault();
      setErrorMsg(syncCheck.errorMessage || 'Invalid UPI payment request.');
      return;
    }

    // Monitor whether Android/OS handed off to a UPI app
    watchForNoUpiApp(() => {
      setNoAppNotice(true);
    }, 2200);

    // Validate on backend + log initiated payment attempt asynchronously (NEVER marks bill paid)
    setBusyAction('open');
    void (async () => {
      try {
        const resp = await fetch('/api/payments/validate-intent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            billId: bill.id,
            invoiceNumber: bill.billNumber,
            amount: parsedAmount,
            maxBalance: effectiveDue,
            upiId: cleanUpiId,
            businessName: businessDisplayName,
            upiEnabled: isUpiEnabled,
          }),
        });
        const json = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          idempotencyKey?: string;
        } | null;
        if (!resp.ok || !json?.ok) {
          throw new Error(json?.error || 'Backend payment validation failed.');
        }

        const nextKey = json.idempotencyKey || idempotencyKey;
        setIdempotencyKey(nextKey);

        const attempt = await createUpiPaymentAttempt({
          billId: bill.id,
          amount: parsedAmount,
          status: 'initiated',
          idempotencyKey: nextKey,
          notes: `Opened ${appLabel} for ${bill.billNumber} — awaiting bank verification`,
        });
        setActiveAttemptId(attempt.id);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to record UPI payment attempt.');
      } finally {
        setBusyAction(null);
      }
    })();
  };

  // Submit UTR / payment claim — strictly stays PENDING OWNER VERIFICATION!
  const handleSubmitForVerification = async () => {
    if (!bill) return;
    setErrorMsg(null);
    if (isOffline) {
      setErrorMsg('No internet connection. Please reconnect to submit payment details.');
      return;
    }
    const cleanRef = utrInput.trim();
    if (cleanRef && !isValidUtrReference(cleanRef)) {
      setErrorMsg('UTR / Transaction Reference should be 6–40 letters or digits (no spaces).');
      return;
    }
    setBusyAction('submit');
    try {
      if (activeAttempt && (activeAttempt.status === 'initiated' || activeAttempt.status === 'pending')) {
        await updateUpiPaymentAttempt(activeAttempt.id, {
          status: 'submitted',
          ...(cleanRef ? { referenceId: cleanRef } : {}),
          notes:
            notesInput.trim() ||
            `Customer/staff submitted UPI payment for ${bill.billNumber} — pending owner verification`,
        });
      } else {
        const created = await createUpiPaymentAttempt({
          billId: bill.id,
          amount: parsedAmount,
          status: 'submitted',
          ...(cleanRef ? { referenceId: cleanRef } : {}),
          idempotencyKey,
          notes:
            notesInput.trim() ||
            `UPI payment submitted for ${bill.billNumber} — pending owner verification`,
        });
        setActiveAttemptId(created.id);
      }
      pushToast({
        type: 'info',
        title: 'Submitted — Pending Owner Verification',
        message: 'Invoice balance will update only after bank credit is verified.',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit payment claim.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkStatus = async (status: 'cancelled' | 'failed') => {
    if (!activeAttempt) return;
    setErrorMsg(null);
    setBusyAction(status);
    try {
      await updateUpiPaymentAttempt(activeAttempt.id, {
        status,
        failureReason:
          status === 'cancelled'
            ? 'Customer cancelled UPI payment'
            : 'UPI transaction failed or timed out',
      });
      setActiveAttemptId(null);
      setIdempotencyKey(generateId('upi'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Could not mark payment as ${status}.`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleOwnerVerify = async () => {
    if (!bill || !isAdmin) return;
    if (!ownerBankConfirmed) {
      setErrorMsg('Confirm that you checked the actual credit in your bank/UPI app first.');
      return;
    }
    setErrorMsg(null);
    setBusyAction('verify');
    try {
      let targetPaymentId = activeAttempt?.id;
      if (!targetPaymentId) {
        const cleanRef = utrInput.trim();
        const created = await createUpiPaymentAttempt({
          billId: bill.id,
          amount: parsedAmount,
          status: 'submitted',
          ...(cleanRef ? { referenceId: cleanRef } : {}),
          idempotencyKey,
          notes: notesInput.trim() || `UPI payment for ${bill.billNumber}`,
        });
        targetPaymentId = created.id;
      }
      await verifyPaymentRecord(
        targetPaymentId,
        notesInput.trim() || `Owner verified bank credit for ${bill.billNumber}`,
      );
      setOwnerBankConfirmed(false);
      setActiveAttemptId(null);
      onVerified?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment verification failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl || !bill) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `UPI-QR-${bill.billNumber}-INR-${parsedAmount.toFixed(2)}.png`;
    link.click();
  };

  if (!bill) return null;

  const isStalePending =
    activeAttempt &&
    isPendingVerificationStatus(activeAttempt.status) &&
    (() => {
      const ts = activeAttempt.createdAt as { seconds?: number } | Date | undefined;
      const ms =
        ts instanceof Date
          ? ts.getTime()
          : ts && typeof ts === 'object' && typeof ts.seconds === 'number'
            ? ts.seconds * 1000
            : Date.now();
      return Date.now() - ms > 15 * 60 * 1000;
    })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#FAF7F2] shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between bg-[#0A2240] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4AF37]/20 text-[#D4AF37]">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">
                Pay by UPI · {bill.billNumber}
              </h2>
              <p className="text-xs text-slate-300">
                {bill.customerName} · {businessDisplayName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            aria-label="Close UPI modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Network Offline Banner */}
          {isOffline && (
            <div className="flex items-center gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                You are offline. Reconnect to validate amounts, sync payment status, or verify payments.
              </span>
            </div>
          )}

          {/* Owner Verification Banner */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-bold">Verification Mode: Pending Owner Confirmation</p>
              <p className="mt-0.5 text-[11px] opacity-90">
                Returning from Google Pay, PhonePe, Paytm, or uploading a screenshot never auto-marks a bill paid. Payments stay PENDING VERIFICATION until the owner checks bank credit and confirms.
              </p>
            </div>
          </div>

          {/* Bill Summary Strip */}
          <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Total Bill
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                {formatCurrency(bill.grandTotal)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600">
                Verified Paid
              </p>
              <p className="mt-0.5 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {formatCurrency(bill.amountPaid)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                Remaining Due
              </p>
              <p className="mt-0.5 text-sm font-bold text-amber-700 dark:text-amber-400">
                {formatCurrency(effectiveDue)}
              </p>
            </div>
          </div>

          {effectiveDue <= 0.009 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center dark:border-emerald-800 dark:bg-emerald-950/40">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <p className="mt-2 text-base font-bold text-emerald-900 dark:text-emerald-100">
                Invoice Fully Paid
              </p>
              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
                All dues for {bill.billNumber} have been verified and settled.
              </p>
            </div>
          ) : !isUpiEnabled ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-center dark:border-rose-800 dark:bg-rose-950/40">
              <AlertTriangle className="mx-auto h-9 w-9 text-rose-600" />
              <p className="mt-2 text-sm font-bold text-rose-900 dark:text-rose-100">
                UPI Payments Currently Disabled
              </p>
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">
                Enable UPI payments in Admin Settings → UPI Payment Configuration to accept UPI transfers.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {/* Left Column: Amount, QR Code, Quick Copy & App Launcher */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Payment Amount (Full or Partial)
                    </label>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPayAmountInput(effectiveDue.toFixed(2))}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Full
                      </button>
                      {effectiveDue >= 2 && (
                        <button
                          type="button"
                          onClick={() => setPayAmountInput((effectiveDue / 2).toFixed(2))}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                        >
                          50%
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      min="1"
                      max={effectiveDue}
                      step="0.01"
                      value={payAmountInput}
                      onChange={(e) => setPayAmountInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-7 pr-3 text-sm font-bold text-slate-900 focus:border-[#0A2240] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      placeholder={effectiveDue.toFixed(2)}
                    />
                  </div>
                  {validationError && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600">{validationError}</p>
                  )}
                </div>

                {/* QR Compatibility Mode Toggle (Solves PhonePe "Unable to scan QR" on Personal VPAs) */}
                {upiSettings?.activeMode !== 'uploaded' && (
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setPersonalSafeMode(true)}
                      className={`rounded-md px-2 py-1.5 text-[10px] font-bold transition ${
                        personalSafeMode
                          ? 'bg-[#0A2240] text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      PhonePe / Personal-VPA Safe
                    </button>
                    <button
                      type="button"
                      onClick={() => setPersonalSafeMode(false)}
                      className={`rounded-md px-2 py-1.5 text-[10px] font-bold transition ${
                        !personalSafeMode
                          ? 'bg-[#0A2240] text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      Exact Amount (Merchant VPA)
                    </button>
                  </div>
                )}

                {/* Dynamic QR Code Box */}
                <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-900/60">
                  {qrLoading ? (
                    <div className="flex h-48 w-48 flex-col items-center justify-center gap-2 text-slate-500">
                      <Loader2 className="h-7 w-7 animate-spin text-[#0A2240] dark:text-[#D4AF37]" />
                      <span className="text-xs font-medium">Generating UPI QR…</span>
                    </div>
                  ) : qrError ? (
                    <div className="flex h-48 w-48 flex-col items-center justify-center gap-2 text-center">
                      <AlertTriangle className="h-7 w-7 text-rose-500" />
                      <p className="text-xs font-medium text-rose-600">{qrError}</p>
                      <button
                        type="button"
                        onClick={() => setQrRetryTick((n) => n + 1)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0A2240] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#13335C]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Retry QR
                      </button>
                    </div>
                  ) : qrDataUrl ? (
                    <>
                      <img
                        src={qrDataUrl}
                        alt={`UPI QR for ${bill.billNumber}`}
                        loading="lazy"
                        decoding="async"
                        className="h-48 w-48 rounded-lg bg-white p-1.5 shadow-sm"
                      />
                      <p className="mt-2 text-center text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {personalSafeMode
                          ? `Scan & enter ${formatCurrency(parsedAmount)} in UPI app`
                          : `Scan with any UPI app · ${formatCurrency(parsedAmount)}`}
                      </p>
                      <p className="text-[10px] text-slate-500">Ref: {invoiceReference}</p>
                    </>
                  ) : (
                    <div className="flex h-48 w-48 flex-col items-center justify-center text-center text-xs text-slate-500">
                      Configure a valid UPI ID in Admin Settings to generate QR.
                    </div>
                  )}
                </div>

                {isLikelyPersonalVpa(cleanUpiId) && (
                  <p className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[10px] leading-relaxed text-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                    {personalSafeMode
                      ? 'Personal-VPA Safe Mode is ON: matches your bank static QR so PhonePe/GPay will not show "Unable to scan QR". Enter the shown amount after scanning.'
                      : 'Tip: Personal UPI IDs (e.g. @sbi) may show "Unable to scan QR" in PhonePe with pre-filled amount. Switch to PhonePe / Personal-VPA Safe or use a Merchant UPI ID.'}
                  </p>
                )}

                {/* Copy UPI ID + Copy Amount + Save QR */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!cleanUpiId}
                    onClick={() => void handleCopy(cleanUpiId, 'upi')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {copiedField === 'upi' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy UPI ID
                  </button>
                  <button
                    type="button"
                    disabled={parsedAmount <= 0}
                    onClick={() => void handleCopy(parsedAmount.toFixed(2), 'amount')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {copiedField === 'amount' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy Amount
                  </button>
                </div>

                {cleanUpiId && (
                  <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-500">Business UPI:</span>
                      <span className="truncate font-mono font-bold text-slate-900 dark:text-white">
                        {cleanUpiId}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-500">Account Holder:</span>
                      <span className="truncate font-semibold">
                        {upiSettings?.accountHolderName || OWNER_NAME}
                      </span>
                    </div>
                  </div>
                )}

                {/* Native Anchor Direct PhonePe + Universal Open UPI App (Preserves Android Chrome User Gesture) */}
                <div className="flex gap-2">
                  {upiLinks?.phonePeUrl && !validationError && !isOffline ? (
                    <a
                      href={upiLinks.phonePeUrl}
                      onClick={(e) => handleUpiLinkClick(e, 'PhonePe')}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#5F259F] px-3 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:opacity-95"
                    >
                      Pay via PhonePe
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#5F259F] px-3 py-2.5 text-xs font-extrabold text-white shadow-sm opacity-50"
                    >
                      Pay via PhonePe
                    </button>
                  )}
                  {activeLaunchUri && !validationError && !isOffline ? (
                    <a
                      href={activeLaunchUri}
                      onClick={(e) => handleUpiLinkClick(e, 'Any UPI App')}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0A2240] px-3 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#13335C]"
                    >
                      {busyAction === 'open' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Smartphone className="h-3.5 w-3.5 text-[#D4AF37]" />
                      )}
                      Pay Any UPI App
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0A2240] px-3 py-2.5 text-xs font-extrabold text-white shadow-sm opacity-50"
                    >
                      <Smartphone className="h-3.5 w-3.5 text-[#D4AF37]" />
                      Pay Any UPI App
                    </button>
                  )}
                  {qrDataUrl && (
                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      title="Download QR image"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Direct App Links for All Supported UPI Apps */}
                <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                  {SUPPORTED_UPI_APPS.map((app) => {
                    const href = upiLinks?.appLinks[app.id] || activeLaunchUri;
                    return href && !validationError && !isOffline ? (
                      <a
                        key={app.id}
                        href={href}
                        onClick={(e) => handleUpiLinkClick(e, app.name)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-700 shadow-2xs transition hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: app.accent }}
                        />
                        <span className="truncate">{app.short}</span>
                      </a>
                    ) : (
                      <span
                        key={app.id}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-400 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full opacity-50"
                          style={{ backgroundColor: app.accent }}
                        />
                        <span className="truncate">{app.short}</span>
                      </span>
                    );
                  })}
                </div>

                {inEmbeddedFrame && typeof window !== 'undefined' && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-[11px] text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                    <span>Inside preview frame? Open in full Chrome tab to launch UPI apps directly.</span>
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 rounded-md bg-blue-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-blue-800"
                    >
                      Open Tab
                    </a>
                  </div>
                )}

                {noAppNotice && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                    No compatible UPI app opened automatically (common on desktop, preview frames, or when the chosen app is not installed). Scan the QR code above or use <strong>Copy UPI ID</strong> and <strong>Copy Amount</strong>.
                  </div>
                )}
              </div>

              {/* Right Column: Payment Status Lifecycle & Owner Verification */}
              <div className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      Payment Status & Verification
                    </h3>
                    {activeAttempt && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                        <Clock className="h-3 w-3" />
                        {activeAttempt.status}
                      </span>
                    )}
                  </div>

                  {isStalePending && (
                    <div className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-[11px] font-medium text-orange-900 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200">
                      This UPI payment has been pending for over 15 minutes. Check your bank statement before verifying, or mark it Failed/Cancelled and retry.
                    </div>
                  )}

                  {errorMsg && (
                    <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      UPI Transaction Reference / UTR (12-digit)
                    </label>
                    <input
                      type="text"
                      value={utrInput}
                      onChange={(e) => setUtrInput(e.target.value)}
                      placeholder="e.g. 434712345678"
                      maxLength={40}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-[#0A2240] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Payment Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={notesInput}
                      onChange={(e) => setNotesInput(e.target.value)}
                      placeholder="e.g. Paid from customer's GPay / PhonePe"
                      maxLength={200}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0A2240] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  {/* Submit as Pending Verification (Available to Staff & Owner) */}
                  <button
                    type="button"
                    disabled={Boolean(validationError) || busyAction !== null || isOffline}
                    onClick={() => void handleSubmitForVerification()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-950 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200"
                  >
                    {busyAction === 'submit' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Clock className="h-4 w-4" />
                    )}
                    Submit as Pending Owner Verification
                  </button>

                  {activeAttempt && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleMarkStatus('cancelled')}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel Attempt
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleMarkStatus('failed')}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Mark Failed
                      </button>
                    </div>
                  )}

                  {/* Owner-Only Bank Verification Section */}
                  {isAdmin && (
                    <div className="mt-2 space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        Owner Bank Verification
                      </div>
                      <label className="flex cursor-pointer items-start gap-2 text-[11px] text-emerald-900 dark:text-emerald-200">
                        <input
                          type="checkbox"
                          checked={ownerBankConfirmed}
                          onChange={(e) => setOwnerBankConfirmed(e.target.checked)}
                          className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>
                          I have confirmed ₹{parsedAmount.toFixed(2)} is actually credited in the business bank account (not relying on customer screenshot).
                        </span>
                      </label>
                      <button
                        type="button"
                        disabled={
                          !ownerBankConfirmed ||
                          Boolean(validationError) ||
                          busyAction !== null ||
                          isOffline
                        }
                        onClick={() => void handleOwnerVerify()}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {busyAction === 'verify' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        Verify & Credit {formatCurrency(parsedAmount)}
                      </button>
                    </div>
                  )}
                </div>

                {/* Recent Invoice Payment History */}
                {billPayments.length > 0 && (
                  <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Invoice Payment Activity ({billPayments.length})
                    </p>
                    <div className="mt-1.5 max-h-28 space-y-1.5 overflow-y-auto pr-1">
                      {billPayments.slice(0, 5).map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-900"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {formatCurrency(p.amount)}
                            </span>
                            <span className="ml-1.5 text-slate-500">{p.method}</span>
                            {p.referenceId && (
                              <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                #{p.referenceId}
                              </span>
                            )}
                            <p className="text-[10px] text-slate-400">
                              {formatDateTime(p.createdAt)}
                            </p>
                          </div>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              isVerifiedPaymentStatus(p.status)
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                                : isPendingVerificationStatus(p.status)
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                                  : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
