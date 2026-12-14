import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
  IndianRupee,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Bill, Payment, PublicPaymentClaim, TimestampLike } from '../types';
import { formatCurrency, formatDateTime, todayYmd } from '../utils/format';
import {
  resolveCustomerName,
  tr,
  translatePaymentMethod,
  translateStatus,
} from '../utils/i18n';
import {
  isPendingVerificationStatus,
  isVerifiedPaymentStatus,
} from '../utils/upi';
import { UpiPaymentModal } from './UpiPaymentModal';

type DashboardTab = 'transactions' | 'invoices' | 'customers' | 'reports';

interface PendingQueueItem {
  kind: 'payment' | 'claim';
  id: string;
  billId: string;
  billNumber: string;
  customerName: string;
  amount: number;
  status: string;
  referenceId: string;
  notes: string;
  createdAt: TimestampLike;
  createdAtSort: number;
  sourceLabel: string;
  staleMinutes: number;
}

function toDateObj(val: TimestampLike): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'object') {
    if ('toDate' in val && typeof val.toDate === 'function') {
      const d = val.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if ('seconds' in val && typeof val.seconds === 'number') {
      const d = new Date(val.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  return null;
}

function toYmd(val: TimestampLike): string {
  const d = toDateObj(val);
  if (!d) return typeof val === 'string' ? val.slice(0, 10) : '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getAgeMinutes(val: TimestampLike): number {
  const d = toDateObj(val);
  if (!d) return 0;
  const ms = Date.now() - d.getTime();
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.floor(ms / 60000);
}

function statusBadgeClass(status: string): string {
  if (isVerifiedPaymentStatus(status)) {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
  if (isPendingVerificationStatus(status)) {
    return 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300';
  }
  if (status === 'failed' || status === 'cancelled') {
    return 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300';
  }
  return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
}

function formatVerificationSource(src: string | undefined, lang: 'en' | 'te'): string {
  switch (src) {
    case 'manual_owner':
      return tr(lang, 'Owner Verified', 'యజమాని ధృవీకరణ');
    case 'webhook':
      return tr(lang, 'Gateway Webhook', 'గేట్‌వే వెబ్‌హుక్');
    case 'pos_counter':
      return tr(lang, 'Counter Verified', 'కౌంటర్ ధృవీకరణ');
    case 'customer_submitted':
      return tr(lang, 'Customer Submitted', 'కస్టమర్ సమర్పించినది');
    default:
      return tr(lang, 'Unverified', 'ధృవీకరించబడలేదు');
  }
}

export function PaymentsView() {
  const {
    payments,
    publicPaymentClaims,
    bills,
    customers,
    upiSettings,
    isAdmin,
    catalogLanguage,
    recordPaymentAtomic,
    updateUpiPaymentAttempt,
    verifyPaymentRecord,
    verifyPublicPaymentClaim,
    rejectPublicPaymentClaim,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;
  const [activeTab, setActiveTab] = useState<DashboardTab>('transactions');
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Date-wise report range (defaults to last 30 days through today)
  const [reportToDate, setReportToDate] = useState<string>(todayYmd());
  const [reportFromDate, setReportFromDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toYmd(d.toISOString());
  });

  // Quick collector & modals
  const [collectingBillId, setCollectingBillId] = useState<string>('');
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Other'>('Cash');
  const [payRef, setPayRef] = useState<string>('');
  const [payNotes, setPayNotes] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [upiModalBill, setUpiModalBill] = useState<Bill | null>(null);

  // Per-pending-item UTR / bank verification notes
  const [verifyDrafts, setVerifyDrafts] = useState<Record<string, string>>({});

  const upiEnabled = upiSettings?.upiEnabled !== false;
  const todayStr = todayYmd();

  const billById = useMemo(() => {
    const map = new Map<string, Bill>();
    bills.forEach((b) => map.set(b.id, b));
    return map;
  }, [bills]);

  const pendingBills = useMemo(
    () =>
      bills.filter(
        (b) =>
          !b.isDeleted &&
          b.billStatus === 'active' &&
          b.paymentStatus !== 'paid' &&
          Number(b.pendingBalance || 0) > 0.01,
      ),
    [bills],
  );

  // Unified pending verification queue (staff/counter UPI attempts + public portal claims)
  const pendingQueue = useMemo<PendingQueueItem[]>(() => {
    const items: PendingQueueItem[] = [];

    payments.forEach((p: Payment) => {
      if (p.type === 'refund') return;
      if (isPendingVerificationStatus(p.status)) {
        items.push({
          kind: 'payment',
          id: p.id,
          billId: p.billId,
          billNumber: p.billNumber,
          customerName: p.customerName,
          amount: Number(p.amount || 0),
          status: p.status,
          referenceId: p.referenceId || '',
          notes: p.notes || '',
          createdAt: p.createdAt,
          createdAtSort: toDateObj(p.createdAt)?.getTime() ?? 0,
          sourceLabel:
            p.verificationSource === 'customer_submitted'
              ? tr(lang, 'Customer Submitted', 'కస్టమర్ సమర్పించినది')
              : `${tr(lang, 'Counter / Staff', 'కౌంటర్ / సిబ్బంది')}${
                  p.recordedByName ? ` (${p.recordedByName})` : ''
                }`,
          staleMinutes: getAgeMinutes(p.createdAt),
        });
      }
    });

    publicPaymentClaims.forEach((c: PublicPaymentClaim) => {
      if (c.status === 'initiated' || c.status === 'submitted') {
        const linkedBill = billById.get(c.billId);
        items.push({
          kind: 'claim',
          id: c.id,
          billId: c.billId,
          billNumber: c.invoiceNumber || linkedBill?.billNumber || c.billId,
          customerName: linkedBill?.customerName || tr(lang, 'Customer Portal', 'కస్టమర్ పోర్టల్'),
          amount: Number(c.amount || 0),
          status: c.status,
          referenceId: c.referenceId || '',
          notes: c.notes || '',
          createdAt: c.createdAt,
          createdAtSort: toDateObj(c.createdAt)?.getTime() ?? 0,
          sourceLabel: tr(lang, 'Customer Portal Claim', 'కస్టమర్ పోర్టల్ క్లెయిమ్'),
          staleMinutes: getAgeMinutes(c.createdAt),
        });
      }
    });

    items.sort((a, b) => b.createdAtSort - a.createdAtSort);
    return items;
  }, [billById, lang, payments, publicPaymentClaims]);

  // Owner Analytics KPI Summary (strictly separates Verified vs Pending vs Failed)
  const analytics = useMemo(() => {
    let todayUpiVerified = 0;
    let todayUpiCount = 0;
    let totalUpiVerified = 0;
    let totalUpiCount = 0;
    let cashVerified = 0;
    let bankVerified = 0;
    let refunds = 0;
    let failedCount = 0;
    let failedAmount = 0;

    payments.forEach((p) => {
      const amt = Number(p.amount || 0);
      if (p.type === 'refund' || p.status === 'refunded') {
        refunds += amt;
        return;
      }
      if (p.status === 'failed' || p.status === 'cancelled') {
        failedCount += 1;
        failedAmount += amt;
        return;
      }
      if (!isVerifiedPaymentStatus(p.status)) {
        return;
      }
      if (p.method === 'UPI') {
        totalUpiVerified += amt;
        totalUpiCount += 1;
        const verifiedDate = toYmd(p.verifiedAt || p.createdAt);
        if (verifiedDate === todayStr) {
          todayUpiVerified += amt;
          todayUpiCount += 1;
        }
      } else if (p.method === 'Cash') {
        cashVerified += amt;
      } else {
        bankVerified += amt;
      }
    });

    publicPaymentClaims.forEach((c) => {
      if (c.status === 'failed' || c.status === 'cancelled') {
        failedCount += 1;
        failedAmount += Number(c.amount || 0);
      }
    });

    const pendingConfirmCount = pendingQueue.length;
    const pendingConfirmAmount = pendingQueue.reduce((s, item) => s + item.amount, 0);
    const outstandingTotal = pendingBills.reduce((s, b) => s + Number(b.pendingBalance || 0), 0);

    return {
      todayUpiVerified,
      todayUpiCount,
      totalUpiVerified,
      totalUpiCount,
      cashVerified,
      bankVerified,
      refunds,
      pendingConfirmCount,
      pendingConfirmAmount,
      failedCount,
      failedAmount,
      outstandingTotal,
    };
  }, [payments, pendingBills, pendingQueue, publicPaymentClaims, todayStr]);

  // Filtered payment ledger
  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'verified_group') {
          if (!isVerifiedPaymentStatus(p.status)) return false;
        } else if (statusFilter === 'pending_group') {
          if (!isPendingVerificationStatus(p.status)) return false;
        } else if (p.status !== statusFilter) {
          return false;
        }
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        p.id.toLowerCase().includes(q) ||
        p.billNumber.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        (p.referenceId || '').toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
      );
    });
  }, [methodFilter, payments, search, statusFilter]);

  // Invoice-wise payment history
  const invoiceHistory = useMemo(() => {
    const payByBill = new Map<string, Payment[]>();
    payments.forEach((p) => {
      const list = payByBill.get(p.billId) || [];
      list.push(p);
      payByBill.set(p.billId, list);
    });

    const pendingClaimByBill = new Map<string, number>();
    publicPaymentClaims.forEach((c) => {
      if (c.status === 'initiated' || c.status === 'submitted') {
        pendingClaimByBill.set(c.billId, (pendingClaimByBill.get(c.billId) || 0) + Number(c.amount || 0));
      }
    });

    const q = search.toLowerCase().trim();
    return bills
      .filter((b) => !b.isDeleted && b.billStatus === 'active')
      .filter((b) => {
        if (!q) return true;
        return (
          b.billNumber.toLowerCase().includes(q) ||
          b.customerName.toLowerCase().includes(q) ||
          (b.customerMobile || '').toLowerCase().includes(q)
        );
      })
      .map((b) => {
        const list = payByBill.get(b.id) || [];
        const pendingPayAmt = list
          .filter((p) => p.type !== 'refund' && isPendingVerificationStatus(p.status))
          .reduce((s, p) => s + Number(p.amount || 0), 0);
        const pendingClaimAmt = pendingClaimByBill.get(b.id) || 0;
        const verifiedCount = list.filter((p) => p.type !== 'refund' && isVerifiedPaymentStatus(p.status)).length;
        return {
          bill: b,
          paymentCount: list.length,
          verifiedCount,
          pendingVerificationTotal: Number((pendingPayAmt + pendingClaimAmt).toFixed(2)),
          latestRef: list.find((p) => p.referenceId)?.referenceId || '',
        };
      });
  }, [bills, payments, publicPaymentClaims, search]);

  // Customer outstanding balances
  const customerBalances = useMemo(() => {
    const dueBillsByCustKey = new Map<string, Bill[]>();
    pendingBills.forEach((b) => {
      const key = b.customerId || `name:${b.customerName.toLowerCase().trim()}`;
      const list = dueBillsByCustKey.get(key) || [];
      list.push(b);
      dueBillsByCustKey.set(key, list);
    });

    const rows: Array<{
      id: string;
      name: string;
      mobile: string;
      totalPurchases: number;
      outstanding: number;
      dueBillCount: number;
      latestDueBill: Bill | null;
    }> = [];

    const seenKeys = new Set<string>();
    customers.forEach((c) => {
      const dueList = dueBillsByCustKey.get(c.id) || [];
      const activeDueSum = dueList.reduce((s, b) => s + Number(b.pendingBalance || 0), 0);
      const effectiveOutstanding = Math.max(Number(c.outstandingBalance || 0), activeDueSum);
      seenKeys.add(c.id);
      if (effectiveOutstanding > 0.01) {
        rows.push({
          id: c.id,
          name: c.name,
          mobile: c.mobile || '',
          totalPurchases: Number(c.totalPurchases || 0),
          outstanding: Number(effectiveOutstanding.toFixed(2)),
          dueBillCount: dueList.length,
          latestDueBill: dueList[0] || null,
        });
      }
    });

    // Include walk-in / ad-hoc bills with dues not linked to a saved customer
    dueBillsByCustKey.forEach((list, key) => {
      if (seenKeys.has(key)) return;
      const sum = list.reduce((s, b) => s + Number(b.pendingBalance || 0), 0);
      if (sum <= 0.01) return;
      const first = list[0];
      rows.push({
        id: key,
        name: first.customerName,
        mobile: first.customerMobile || '',
        totalPurchases: list.reduce((s, b) => s + Number(b.grandTotal || 0), 0),
        outstanding: Number(sum.toFixed(2)),
        dueBillCount: list.length,
        latestDueBill: first,
      });
    });

    const q = search.toLowerCase().trim();
    return rows
      .filter((r) => {
        if (!q) return true;
        return r.name.toLowerCase().includes(q) || r.mobile.toLowerCase().includes(q);
      })
      .sort((a, b) => b.outstanding - a.outstanding);
  }, [customers, pendingBills, search]);

  // Date-wise payment report
  const dateReportRows = useMemo(() => {
    const byDay = new Map<
      string,
      {
        date: string;
        upiVerified: number;
        cashVerified: number;
        bankVerified: number;
        refunds: number;
        failedCount: number;
        txCount: number;
      }
    >();

    payments.forEach((p) => {
      const day = toYmd(p.verifiedAt || p.createdAt);
      if (!day) return;
      if (reportFromDate && day < reportFromDate) return;
      if (reportToDate && day > reportToDate) return;

      const row = byDay.get(day) || {
        date: day,
        upiVerified: 0,
        cashVerified: 0,
        bankVerified: 0,
        refunds: 0,
        failedCount: 0,
        txCount: 0,
      };

      const amt = Number(p.amount || 0);
      if (p.type === 'refund' || p.status === 'refunded') {
        row.refunds += amt;
      } else if (p.status === 'failed' || p.status === 'cancelled') {
        row.failedCount += 1;
      } else if (isVerifiedPaymentStatus(p.status)) {
        row.txCount += 1;
        if (p.method === 'UPI') row.upiVerified += amt;
        else if (p.method === 'Cash') row.cashVerified += amt;
        else row.bankVerified += amt;
      }
      byDay.set(day, row);
    });

    return Array.from(byDay.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [payments, reportFromDate, reportToDate]);

  const dateReportTotals = useMemo(() => {
    return dateReportRows.reduce(
      (acc, r) => ({
        upiVerified: acc.upiVerified + r.upiVerified,
        cashVerified: acc.cashVerified + r.cashVerified,
        bankVerified: acc.bankVerified + r.bankVerified,
        refunds: acc.refunds + r.refunds,
        failedCount: acc.failedCount + r.failedCount,
        txCount: acc.txCount + r.txCount,
      }),
      { upiVerified: 0, cashVerified: 0, bankVerified: 0, refunds: 0, failedCount: 0, txCount: 0 },
    );
  }, [dateReportRows]);

  const handleExportDateReportCsv = () => {
    const header = [
      'Date',
      'Verified UPI (INR)',
      'Verified Cash (INR)',
      'Verified Bank/Other (INR)',
      'Refunds (INR)',
      'Net Verified Total (INR)',
      'Verified Count',
      'Failed/Cancelled Count',
    ];
    const lines = dateReportRows.map((r) => {
      const net = r.upiVerified + r.cashVerified + r.bankVerified - r.refunds;
      return [
        r.date,
        r.upiVerified.toFixed(2),
        r.cashVerified.toFixed(2),
        r.bankVerified.toFixed(2),
        r.refunds.toFixed(2),
        net.toFixed(2),
        String(r.txCount),
        String(r.failedCount),
      ].join(',');
    });
    const csv = [header.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payment-report-${reportFromDate || 'start'}-to-${reportToDate || 'today'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  const handleCollect = async (
    billId: string,
    amount: number,
    method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other',
    resetForm = false,
    reference?: string,
    notes?: string,
  ) => {
    if (busyId) return;
    setBusyId(billId);
    try {
      await recordPaymentAtomic({
        billId,
        amount,
        method,
        referenceId: reference,
        notes,
      });
      if (resetForm) {
        setCollectingBillId('');
        setPayAmount('');
        setPayRef('');
        setPayNotes('');
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Payment recording failed', 'చెల్లింపు నమోదు విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handlePendingDecision = async (
    item: PendingQueueItem,
    decision: 'verified' | 'failed' | 'cancelled',
  ) => {
    if (!isAdmin || busyId) return;
    setBusyId(item.id);
    const draftRefOrNote = (verifyDrafts[item.id] || '').trim();
    try {
      if (item.kind === 'payment') {
        if (decision === 'verified') {
          await verifyPaymentRecord(
            item.id,
            draftRefOrNote ||
              (item.referenceId
                ? `Verified bank credit · UTR ${item.referenceId}`
                : 'Owner verified bank credit in Payments dashboard'),
          );
        } else {
          await updateUpiPaymentAttempt(item.id, {
            status: decision,
            failureReason: draftRefOrNote || `Owner marked ${decision}`,
            notes: draftRefOrNote || `Marked ${decision} by owner`,
          });
        }
      } else if (decision === 'verified') {
        await verifyPublicPaymentClaim(
          item.id,
          draftRefOrNote ||
            (item.referenceId
              ? `Verified portal claim · UTR ${item.referenceId}`
              : 'Owner verified portal claim bank credit'),
        );
      } else {
        await rejectPublicPaymentClaim(
          item.id,
          decision,
          draftRefOrNote || `Marked ${decision} by owner`,
        );
      }
      setVerifyDrafts((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Verification action failed', 'ధృవీకరణ చర్య విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Verification Mode Status Banner */}
      <div className="rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-50 dark:bg-slate-900 border-[#EAE2D7] dark:border-slate-800 text-slate-700 dark:text-slate-300">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-[#0A2240] dark:text-white">
              {tr(
                lang,
                'Payment Verification Mode: Manual Owner Bank Verification',
                'చెల్లింపు ధృవీకరణ విధానం: యజమాని బ్యాంక్ ధృవీకరణ',
              )}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                lang,
                'Anti-fraud guard active: Customer UPI app returns or screenshots never auto-verify invoices. Balances update strictly after owner bank confirmation.',
                'భద్రతా నియమం: కస్టమర్ UPI యాప్ రిటర్న్ లేదా స్క్రీన్‌షాట్ ఆధారంగా బిల్ ఆటోమేటిక్‌గా PAID కాదు. యజమాని బ్యాంక్ నిర్ధారణ తర్వాతే బాకీ అప్‌డేట్ అవుతుంది.',
              )}
            </p>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wide ${
            upiEnabled
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
          }`}
        >
          {upiEnabled ? tr(lang, 'UPI Active', 'UPI యాక్టివ్') : tr(lang, 'UPI Disabled', 'UPI ఆఫ్')}
        </span>
      </div>

      {/* 5 Owner Analytics KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-[11px] font-semibold text-slate-500">
            {tr(lang, "Today's UPI Collections", 'నేటి UPI వసూలు')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-[#1D4ED8] dark:text-cyan-400 mt-1">
            {formatCurrency(analytics.todayUpiVerified)}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            {analytics.todayUpiCount} {tr(lang, 'verified today', 'నేడు ధృవీకరించబడినవి')}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-[11px] font-semibold text-slate-500">
            {tr(lang, 'Total Verified UPI', 'మొత్తం ధృవీకరించిన UPI')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-emerald-600 mt-1">
            {formatCurrency(analytics.totalUpiVerified)}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            {analytics.totalUpiCount} {tr(lang, 'verified txns', 'లావాదేవీలు')} ·{' '}
            {tr(lang, 'Cash:', 'నగదు:')} {formatCurrency(analytics.cashVerified)}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-4">
          <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            {tr(lang, 'Pending Confirmations', 'ధృవీకరణ పెండింగ్')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-amber-700 dark:text-amber-300 mt-1">
            {analytics.pendingConfirmCount} · {formatCurrency(analytics.pendingConfirmAmount)}
          </p>
          <p className="text-[10px] text-amber-700/80 dark:text-amber-400 mt-0.5">
            {tr(lang, 'Awaiting owner bank check', 'యజమాని బ్యాంక్ తనిఖీ కోసం')}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-[11px] font-semibold text-slate-500">
            {tr(lang, 'Failed / Cancelled', 'విఫలం / రద్దు')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-rose-600 mt-1">
            {analytics.failedCount} · {formatCurrency(analytics.failedAmount)}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            {tr(lang, 'Refunds:', 'రీఫండ్లు:')} {formatCurrency(analytics.refunds)}
          </p>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-[11px] font-semibold text-slate-500">
            {tr(lang, 'Customer Outstanding', 'కస్టమర్ బాకీలు')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-[#0A2240] dark:text-white mt-1">
            {formatCurrency(analytics.outstandingTotal)}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            {pendingBills.length} {tr(lang, 'open due invoices', 'బాకీ బిల్లులు')}
          </p>
        </div>
      </div>

      {/* Pending Payment Confirmations Queue */}
      {pendingQueue.length > 0 && (
        <div className="rounded-2xl border-2 border-amber-300 dark:border-amber-800 bg-amber-50/75 dark:bg-amber-950/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-amber-950 dark:text-amber-200 flex items-center gap-2 font-display">
              <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              {tr(lang, 'Pending UPI Payment Confirmations', 'పెండింగ్ UPI చెల్లింపు ధృవీకరణలు')} (
              {pendingQueue.length})
            </h3>
            {!isAdmin && (
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                {tr(
                  lang,
                  'Owner-only approval required to credit balances',
                  'ధృవీకరించడానికి యజమాని అనుమతి అవసరం',
                )}
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {pendingQueue.map((item) => {
              const isStale = item.staleMinutes >= 15;
              const isBusy = busyId === item.id;
              return (
                <div
                  key={`${item.kind}_${item.id}`}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-800 p-3.5 space-y-2.5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-extrabold text-xs text-[#0A2240] dark:text-white">
                          {item.billNumber}
                        </span>
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          · {resolveCustomerName(item.customerName, lang)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${statusBadgeClass(
                            item.status,
                          )}`}
                        >
                          {item.status}
                        </span>
                        {isStale && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            {tr(lang, `Pending ${item.staleMinutes}m`, `${item.staleMinutes} నిమి. పెండింగ్`)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {item.sourceLabel} · {formatDateTime(item.createdAt)}
                      </p>
                      {item.referenceId && (
                        <p className="text-[11px] font-mono text-[#0A2240] dark:text-cyan-300">
                          UTR / Ref: <strong>{item.referenceId}</strong>
                        </p>
                      )}
                      {item.notes && (
                        <p className="text-[11px] text-slate-500 italic">{item.notes}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-base font-extrabold font-mono-num text-amber-800 dark:text-amber-300">
                        {formatCurrency(item.amount)}
                      </p>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        {tr(lang, 'Not credited yet', 'ఇంకా క్రెడిట్ కాలేదు')}
                      </p>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <input
                        type="text"
                        value={verifyDrafts[item.id] || ''}
                        onChange={(e) =>
                          setVerifyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder={
                          item.referenceId
                            ? tr(lang, 'Optional bank note / reason', 'గమనిక / కారణం (ఐచ్ఛికం)')
                            : tr(lang, 'Bank UTR / Ref (recommended)', 'బ్యాంక్ UTR / రిఫరెన్స్')
                        }
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePendingDecision(item, 'verified')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {tr(lang, 'Verify Bank Credit', 'బ్యాంక్ క్రెడిట్ ధృవీకరించు')}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePendingDecision(item, 'failed')}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        {tr(lang, 'Mark Failed', 'విఫలం')}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePendingDecision(item, 'cancelled')}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        {tr(lang, 'Cancel', 'రద్దు')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Collect Due / Pay by UPI Panel */}
      {pendingBills.length > 0 && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#0A2240] dark:text-white flex items-center gap-1.5">
              <IndianRupee className="w-4 h-4 text-amber-600" />
              {tr(lang, 'Collect Due Balance / Pay by UPI', 'బాకీ వసూలు / UPI చెల్లింపు')} (
              {pendingBills.length} {tr(lang, 'open invoices', 'బాకీ బిల్లులు')})
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {pendingBills.slice(0, 6).map((b) => (
              <div
                key={b.id}
                className="p-3 rounded-xl bg-[#FAF7F2]/60 dark:bg-slate-800/60 border border-[#EAE2D7] dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#0A2240] dark:text-white truncate">
                    {b.billNumber} · {resolveCustomerName(b.customerName, lang)}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-500">
                    {tr(lang, 'Total:', 'మొత్తం:')} {formatCurrency(b.grandTotal)} ·{' '}
                    <span className="font-bold text-rose-600 dark:text-rose-400">
                      {tr(lang, 'Due:', 'బాకీ:')} {formatCurrency(b.pendingBalance)}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {upiEnabled && (
                    <button
                      type="button"
                      onClick={() => setUpiModalBill(b)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0A2240] hover:bg-[#1D4ED8] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Smartphone className="w-3 h-3" />
                      {tr(lang, 'Pay UPI', 'UPI')}
                    </button>
                  )}
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => void handleCollect(b.id, b.pendingBalance, 'Cash')}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                      >
                        ✓ {tr(lang, 'Cash', 'నగదు')}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => void handleCollect(b.id, b.pendingBalance, 'Bank Transfer')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                      >
                        ✓ {tr(lang, 'Bank', 'బ్యాంక్')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
              <select
                value={collectingBillId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCollectingBillId(id);
                  const found = pendingBills.find((b) => b.id === id);
                  setPayAmount(found ? String(found.pendingBalance) : '');
                }}
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">
                  {tr(lang, 'Record verified partial/full payment for invoice...', 'ధృవీకరించిన పాక్షిక/పూర్తి చెల్లింపు నమోదు...')}
                </option>
                {pendingBills.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.billNumber} — {resolveCustomerName(b.customerName, lang)} (
                    {tr(lang, 'Due:', 'బాకీ:')} {formatCurrency(b.pendingBalance)})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0.01}
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder={tr(lang, 'Amount ₹', 'మొత్తం ₹')}
                className="w-28 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num"
              />
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="Cash">{translatePaymentMethod('Cash', lang)}</option>
                <option value="UPI">{tr(lang, 'UPI (Bank Verified)', 'UPI (బ్యాంక్ ధృవీకరించినది)')}</option>
                <option value="Bank Transfer">{translatePaymentMethod('Bank Transfer', lang)}</option>
                <option value="Other">{translatePaymentMethod('Other', lang)}</option>
              </select>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder={tr(lang, 'UTR / Bank Ref', 'UTR / బ్యాంక్ రిఫరెన్స్')}
                className="w-36 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder={tr(lang, 'Notes (optional)', 'గమనిక (ఐచ్ఛికం)')}
                className="w-40 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <button
                type="button"
                disabled={!collectingBillId || Number(payAmount) <= 0 || Boolean(busyId)}
                onClick={() =>
                  void handleCollect(
                    collectingBillId,
                    Number(payAmount),
                    payMethod,
                    true,
                    payRef.trim() || undefined,
                    payNotes.trim() || undefined,
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                {tr(lang, 'Record Verified Payment', 'ధృవీకరించిన చెల్లింపు నమోదు')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Owner Analytics Sub-Tabs */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 overflow-hidden shadow-xs">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                {
                  id: 'transactions' as DashboardTab,
                  label: tr(lang, 'Transactions', 'లావాదేవీలు'),
                  icon: CreditCard,
                },
                {
                  id: 'invoices' as DashboardTab,
                  label: tr(lang, 'Invoice History', 'ఇన్‌వాయిస్ చరిత్ర'),
                  icon: FileText,
                },
                {
                  id: 'customers' as DashboardTab,
                  label: tr(lang, 'Customer Dues', 'కస్టమర్ బాకీలు'),
                  icon: Users,
                },
                {
                  id: 'reports' as DashboardTab,
                  label: tr(lang, 'Date Reports', 'తేదీ నివేదికలు'),
                  icon: Calendar,
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeTab === t.id
                      ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {activeTab !== 'reports' ? (
            <div className="flex flex-wrap gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tr(lang, 'Search invoice, customer, UTR...', 'ఇన్‌వాయిస్, కస్టమర్, UTR...')}
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              {activeTab === 'transactions' && (
                <>
                  <select
                    value={methodFilter}
                    onChange={(e) => setMethodFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                  >
                    <option value="ALL">{tr(lang, 'All Methods', 'అన్ని విధానాలు')}</option>
                    <option value="UPI">UPI</option>
                    <option value="Cash">{translatePaymentMethod('Cash', lang)}</option>
                    <option value="Bank Transfer">{translatePaymentMethod('Bank Transfer', lang)}</option>
                    <option value="Other">{translatePaymentMethod('Other', lang)}</option>
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                  >
                    <option value="ALL">{tr(lang, 'All Statuses', 'అన్ని స్థితులు')}</option>
                    <option value="verified_group">{tr(lang, 'Verified / Completed', 'ధృవీకరించబడినవి')}</option>
                    <option value="pending_group">{tr(lang, 'Pending Verification', 'ధృవీకరణ పెండింగ్')}</option>
                    <option value="initiated">{tr(lang, 'Initiated', 'ప్రారంభించబడింది')}</option>
                    <option value="submitted">{tr(lang, 'Submitted', 'సమర్పించబడింది')}</option>
                    <option value="failed">{tr(lang, 'Failed', 'విఫలం')}</option>
                    <option value="cancelled">{tr(lang, 'Cancelled', 'రద్దు')}</option>
                    <option value="refunded">{tr(lang, 'Refunded', 'రీఫండ్')}</option>
                  </select>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                value={reportFromDate}
                onChange={(e) => setReportFromDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={reportToDate}
                onChange={(e) => setReportToDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
              <button
                type="button"
                onClick={handleExportDateReportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A2240] text-white font-bold hover:bg-[#1D4ED8] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {tr(lang, 'Export CSV', 'CSV ఎగుమతి')}
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: All Transactions */}
        {activeTab === 'transactions' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
                <tr>
                  <th className="py-3 px-4">{tr(lang, 'Created', 'తేదీ & సమయం')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Invoice #', 'బిల్ నం')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Customer', 'కస్టమర్')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Method / UTR', 'విధానం / UTR')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Status', 'స్థితి')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Verification', 'ధృవీకరణ')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Amount', 'మొత్తం')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      {tr(lang, 'No matching payment records found.', 'సరిపోయే చెల్లింపు రికార్డులు కనుగొనబడలేదు.')}
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                        <p>{formatDateTime(p.createdAt)}</p>
                        <p className="text-[10px] font-mono text-slate-400">{p.id.slice(0, 14)}</p>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-[#0A2240] dark:text-white whitespace-nowrap">
                        {p.billNumber}
                      </td>
                      <td className="py-2.5 px-4 font-semibold">
                        {resolveCustomerName(p.customerName, lang)}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-semibold">{translatePaymentMethod(p.method, lang)}</span>
                        {p.referenceId && (
                          <span className="block text-[10px] font-mono text-slate-500">
                            UTR: {p.referenceId}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${statusBadgeClass(
                            p.status,
                          )}`}
                        >
                          {p.type === 'refund' ? translateStatus('refund', lang) : p.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-slate-500">
                        <p className="font-semibold text-slate-700 dark:text-slate-300">
                          {formatVerificationSource(p.verificationSource, lang)}
                        </p>
                        {p.verifiedAt && (
                          <p className="text-[10px] text-slate-400">
                            {formatDateTime(p.verifiedAt)}
                          </p>
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                          p.type === 'refund'
                            ? 'text-amber-600'
                            : p.status === 'failed' || p.status === 'cancelled'
                            ? 'text-rose-500 line-through'
                            : isPendingVerificationStatus(p.status)
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-600'
                        }`}
                      >
                        {p.type === 'refund' ? '-' : '+'}
                        {formatCurrency(p.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: Invoice-wise Payment History */}
        {activeTab === 'invoices' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
                <tr>
                  <th className="py-3 px-4">{tr(lang, 'Invoice #', 'బిల్ నం')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Customer', 'కస్టమర్')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Total', 'మొత్తం')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Verified Paid', 'చెల్లించినది')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Pending Verify', 'ధృవీకరణ పెండింగ్')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Remaining', 'బాకీ')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Action', 'చర్య')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoiceHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      {tr(lang, 'No invoices found.', 'ఇన్‌వాయిస్‌లు కనుగొనబడలేదు.')}
                    </td>
                  </tr>
                ) : (
                  invoiceHistory.map((row) => {
                    const b = row.bill;
                    const isDue = Number(b.pendingBalance || 0) > 0.01 && b.paymentStatus !== 'paid';
                    return (
                      <tr key={b.id}>
                        <td className="py-2.5 px-4">
                          <p className="font-mono font-bold text-[#0A2240] dark:text-white">
                            {b.billNumber}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {formatDateTime(b.createdAt)} · {row.verifiedCount}{' '}
                            {tr(lang, 'verified', 'ధృవీకరించినవి')}
                          </p>
                        </td>
                        <td className="py-2.5 px-4 font-semibold">
                          {resolveCustomerName(b.customerName, lang)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold">
                          {formatCurrency(b.grandTotal)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold text-emerald-600">
                          {formatCurrency(b.amountPaid)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold text-amber-600">
                          {row.pendingVerificationTotal > 0
                            ? formatCurrency(row.pendingVerificationTotal)
                            : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono-num font-bold ${
                            isDue ? 'text-rose-600' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(b.pendingBalance)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {isDue && upiEnabled ? (
                            <button
                              type="button"
                              onClick={() => setUpiModalBill(b)}
                              className="px-2.5 py-1 rounded-lg bg-[#0A2240] hover:bg-[#1D4ED8] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Smartphone className="w-3 h-3" />
                              {tr(lang, 'Pay by UPI', 'UPI చెల్లించు')}
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase">
                              {tr(lang, 'Settled', 'పూర్తి')}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: Customer Outstanding Balances */}
        {activeTab === 'customers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
                <tr>
                  <th className="py-3 px-4">{tr(lang, 'Customer', 'కస్టమర్')}</th>
                  <th className="py-3 px-4">{tr(lang, 'Mobile', 'మొబైల్')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Open Bills', 'బాకీ బిల్లులు')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Total Billed', 'మొత్తం కొనుగోళ్లు')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Outstanding Due', 'బాకీ మొత్తం')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Collect', 'వసూలు')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {customerBalances.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      {tr(lang, 'No outstanding customer balances.', 'కస్టమర్ బాకీలు ఏవీ లేవు.')}
                    </td>
                  </tr>
                ) : (
                  customerBalances.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 px-4 font-bold text-[#0A2240] dark:text-white">
                        {resolveCustomerName(c.name, lang)}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-500">
                        {c.mobile || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{c.dueBillCount}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {formatCurrency(c.totalPurchases)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-extrabold text-rose-600">
                        {formatCurrency(c.outstanding)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {c.latestDueBill && upiEnabled ? (
                          <button
                            type="button"
                            onClick={() => setUpiModalBill(c.latestDueBill)}
                            className="px-2.5 py-1 rounded-lg bg-[#0A2240] hover:bg-[#1D4ED8] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Smartphone className="w-3 h-3" />
                            {tr(lang, 'Pay by UPI', 'UPI చెల్లించు')}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: Date-wise Payment Reports */}
        {activeTab === 'reports' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
                <tr>
                  <th className="py-3 px-4">{tr(lang, 'Date', 'తేదీ')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Verified UPI', 'ధృవీకరించిన UPI')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Cash', 'నగదు')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Bank / Other', 'బ్యాంక్ / ఇతరం')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Refunds', 'రీఫండ్లు')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Failed', 'విఫలం')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Net Verified', 'నికర మొత్తం')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {dateReportRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      {tr(lang, 'No payment activity in this date range.', 'ఈ తేదీ పరిధిలో చెల్లింపులు లేవు.')}
                    </td>
                  </tr>
                ) : (
                  <>
                    {dateReportRows.map((r) => {
                      const net = r.upiVerified + r.cashVerified + r.bankVerified - r.refunds;
                      return (
                        <tr key={r.date}>
                          <td className="py-2.5 px-4 font-mono font-bold text-[#0A2240] dark:text-white">
                            {r.date}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-bold text-[#1D4ED8] dark:text-cyan-400">
                            {formatCurrency(r.upiVerified)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-emerald-600 font-semibold">
                            {formatCurrency(r.cashVerified)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num">
                            {formatCurrency(r.bankVerified)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-amber-600">
                            {r.refunds > 0 ? `-${formatCurrency(r.refunds)}` : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-rose-600">
                            {r.failedCount}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-extrabold text-[#0A2240] dark:text-white">
                            {formatCurrency(net)}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-50 dark:bg-slate-800/70 font-extrabold">
                      <td className="py-3 px-4 uppercase text-[#0A2240] dark:text-white">
                        {tr(lang, 'Period Total', 'మొత్తం')} ({dateReportTotals.txCount})
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#1D4ED8] dark:text-cyan-400">
                        {formatCurrency(dateReportTotals.upiVerified)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-600">
                        {formatCurrency(dateReportTotals.cashVerified)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {formatCurrency(dateReportTotals.bankVerified)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-amber-600">
                        {dateReportTotals.refunds > 0 ? `-${formatCurrency(dateReportTotals.refunds)}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-rose-600">
                        {dateReportTotals.failedCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#0A2240] dark:text-white">
                        {formatCurrency(
                          dateReportTotals.upiVerified +
                            dateReportTotals.cashVerified +
                            dateReportTotals.bankVerified -
                            dateReportTotals.refunds,
                        )}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Universal UPI Payment & Verification Modal */}
      <UpiPaymentModal bill={upiModalBill} onClose={() => setUpiModalBill(null)} />
    </div>
  );
}
