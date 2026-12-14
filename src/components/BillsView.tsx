import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Barcode,
  Camera,
  CheckCircle,
  CheckSquare,
  Clock,
  Copy,
  Edit3,
  FileDown,
  HardHat,
  IndianRupee,
  Link2Off,
  Loader2,
  MessageCircle,
  PlusCircle,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Share2,
  Smartphone,
  Square,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useApp } from '../context/AppContext';
import type { Bill, BillItem } from '../types';
import { formatCurrency, formatDateTime, todayYmd } from '../utils/format';
import {
  resolveCompanyName,
  resolveCustomerName,
  resolveOwnerName,
  resolveProductName,
  tr,
  translatePaymentMethod,
  translateStatus,
  translateVariant,
} from '../utils/i18n';
import { generateInvoicePdf } from '../utils/pdf';
import { buildCustomerInvoiceUrl } from '../utils/publicUrl';
import { buildUpiQrUri, isPendingVerificationStatus } from '../utils/upi';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { UpiPaymentModal } from './UpiPaymentModal';

interface BillsViewProps {
  mode?: 'history' | 'invoices' | 'receipts';
  onPrintReceipt: (bill: Bill) => void;
  onEditBill: (bill: Bill, items: BillItem[], approvalId?: string) => void;
}

type HistoryCategoryTab = 'all' | 'bills' | 'labour' | 'cashbook';
type OwnershipFilter = 'all' | 'staff' | 'mine';
type BillLifecycleTab = 'active' | 'cancelled' | 'trash';

export function BillsView({ mode = 'history', onPrintReceipt, onEditBill }: BillsViewProps) {
  const {
    bills,
    billItems,
    payments,
    publicPaymentClaims,
    products,
    labourWorks,
    shopEntries,
    business,
    businessSettings,
    upiSettings,
    userAccount,
    isAdmin,
    approvalRequests,
    catalogLanguage,
    recordPayment,
    cancelBill,
    issueRefund,
    togglePublicLinkRevoke,
    softDeleteBill,
    bulkSoftDeleteBills,
    restoreBill,
    purgeBill,
    upsertLabourWork,
    deleteLabourWork,
    deleteShopEntry,
    submitApprovalRequest,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;

  const [categoryTab, setCategoryTab] = useState<HistoryCategoryTab>(
    mode === 'history' ? 'all' : 'bills',
  );
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('all');
  const [lifecycleTab, setLifecycleTab] = useState<BillLifecycleTab>('active');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'pending'>('all');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Selected Bill Modal (Barcode Lookup / Details), Focused Record Payment Modal & Universal UPI Modal
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [payModalBill, setPayModalBill] = useState<Bill | null>(null);
  const [upiModalBill, setUpiModalBill] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Other'>('Cash');
  const [payNotes, setPayNotes] = useState<string>('');
  const [cancelReason, setCancelReason] = useState('');
  const [editRequestReason, setEditRequestReason] = useState('');
  const [dueQrUrl, setDueQrUrl] = useState('');

  const pendingUpiByBillId = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    payments.forEach((p) => {
      if (p.method === 'UPI' && isPendingVerificationStatus(p.status)) {
        const cur = map.get(p.billId) || { count: 0, total: 0 };
        cur.count += 1;
        cur.total += Number(p.amount || 0);
        map.set(p.billId, cur);
      }
    });
    publicPaymentClaims.forEach((c) => {
      if (c.status === 'initiated' || c.status === 'submitted') {
        const cur = map.get(c.billId) || { count: 0, total: 0 };
        cur.count += 1;
        cur.total += Number(c.amount || 0);
        map.set(c.billId, cur);
      }
    });
    return map;
  }, [payments, publicPaymentClaims]);

  // In-app Confirm Dialogs for Cancel & Delete
  const [confirmDeleteBill, setConfirmDeleteBill] = useState<Bill | null>(null);
  const [confirmCancelBill, setConfirmCancelBill] = useState<Bill | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Long-press multi-select state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  // Quick Labour Add state
  const [showAddLabour, setShowAddLabour] = useState(false);
  const [workerName, setWorkerName] = useState('');
  const [workDone, setWorkDone] = useState('');
  const [workDate, setWorkDate] = useState(todayYmd());
  const [wageAmount, setWageAmount] = useState('');
  const [wageMethod, setWageMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Unpaid'>('Cash');

  const activeBillsCount = useMemo(
    () => bills.filter((b) => !b.isDeleted && b.billStatus === 'active').length,
    [bills],
  );
  const cancelledCount = useMemo(
    () => bills.filter((b) => !b.isDeleted && b.billStatus !== 'active').length,
    [bills],
  );
  const trashCount = useMemo(() => bills.filter((b) => Boolean(b.isDeleted)).length, [bills]);

  const billsById = useMemo(() => new Map(bills.map((b) => [b.id, b])), [bills]);

  const billItemsByBillId = useMemo(() => {
    const map = new Map<string, BillItem[]>();
    for (const item of billItems) {
      const list = map.get(item.billId);
      if (list) list.push(item);
      else map.set(item.billId, [item]);
    }
    return map;
  }, [billItems]);

  const selectedBill = useMemo(
    () => (selectedBillId ? billsById.get(selectedBillId) || null : null),
    [billsById, selectedBillId],
  );

  const effectiveCategoryTab: HistoryCategoryTab = isAdmin ? categoryTab : 'bills';
  const effectiveOwnershipFilter: OwnershipFilter = isAdmin ? ownershipFilter : 'mine';
  const effectiveLifecycleTab: BillLifecycleTab = isAdmin ? lifecycleTab : 'active';

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (!isAdmin && userAccount?.uid && b.createdByUid !== userAccount.uid) {
        return false;
      }

      if (effectiveLifecycleTab === 'trash') {
        if (!b.isDeleted) return false;
      } else if (effectiveLifecycleTab === 'cancelled') {
        if (b.isDeleted || b.billStatus === 'active') return false;
      } else {
        if (b.isDeleted || b.billStatus !== 'active') return false;
      }

      if (effectiveOwnershipFilter === 'mine' && userAccount?.uid) {
        if (b.createdByUid !== userAccount.uid) return false;
      } else if (effectiveOwnershipFilter === 'staff' && userAccount?.uid) {
        if (b.createdByUid === userAccount.uid) return false;
      }

      if (statusFilter !== 'all' && b.paymentStatus !== statusFilter) return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        b.billNumber.toLowerCase().includes(q) ||
        (b.verificationBarcode || '').toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        (b.customerMobile || '').toLowerCase().includes(q) ||
        (b.itemsSummary || '').toLowerCase().includes(q) ||
        (b.createdByName || '').toLowerCase().includes(q)
      );
    });
  }, [bills, effectiveLifecycleTab, effectiveOwnershipFilter, isAdmin, search, statusFilter, userAccount?.uid]);

  const filteredLabour = useMemo(() => {
    if (!search.trim()) return labourWorks;
    const q = search.toLowerCase().trim();
    return labourWorks.filter(
      (l) =>
        l.workerName.toLowerCase().includes(q) ||
        l.workDone.toLowerCase().includes(q) ||
        l.workDate.includes(q),
    );
  }, [labourWorks, search]);

  const filteredCashbook = useMemo(() => {
    if (!search.trim()) return shopEntries;
    const q = search.toLowerCase().trim();
    return shopEntries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        (e.category || '').toLowerCase().includes(q) ||
        e.entryDate.includes(q),
    );
  }, [shopEntries, search]);

  const selectedItems = useMemo(
    () => (selectedBill ? billItemsByBillId.get(selectedBill.id) || [] : []),
    [billItemsByBillId, selectedBill],
  );

  const selectedBillIsPaid = Boolean(
    selectedBill &&
      selectedBill.billStatus === 'active' &&
      (selectedBill.paymentStatus === 'paid' || Number(selectedBill.pendingBalance || 0) <= 0.01),
  );
  const selectedBillIsDue = Boolean(
    selectedBill && selectedBill.billStatus === 'active' && !selectedBillIsPaid,
  );

  useEffect(() => {
    let active = true;
    if (!selectedBill || !selectedBillIsDue) {
      setDueQrUrl('');
      return;
    }

    const buildQr = async () => {
      try {
        if (upiSettings?.activeMode === 'uploaded' && upiSettings?.uploadedQrDataUrl) {
          if (active) setDueQrUrl(upiSettings.uploadedQrDataUrl);
          return;
        }
        if (upiSettings?.upiEnabled !== false && upiSettings?.upiId?.trim()) {
          const pn =
            upiSettings.accountHolderName ||
            resolveOwnerName(business?.proprietor, lang) ||
            resolveCompanyName(business?.name, lang);
          const upiUri = buildUpiQrUri({
            upiId: upiSettings.upiId,
            businessName: upiSettings.businessName || resolveCompanyName(business?.name, 'en'),
            payeeName: pn,
            amount: selectedBill.pendingBalance,
            invoiceNumber: selectedBill.billNumber,
            note: `Invoice ${selectedBill.billNumber}`,
          });
          const dataUrl = await QRCode.toDataURL(upiUri, {
            width: 220,
            margin: 2,
            errorCorrectionLevel: 'M',
          });
          if (active) setDueQrUrl(dataUrl);
          return;
        }
        if (upiSettings?.uploadedQrDataUrl) {
          if (active) setDueQrUrl(upiSettings.uploadedQrDataUrl);
          return;
        }
        const portalLink = buildCustomerInvoiceUrl(selectedBill.publicToken, lang);
        const dataUrl = await QRCode.toDataURL(portalLink, { width: 200, margin: 1 });
        if (active) setDueQrUrl(dataUrl);
      } catch {
        if (active) setDueQrUrl('');
      }
    };
    void buildQr();
    return () => {
      active = false;
    };
  }, [business?.name, business?.proprietor, lang, selectedBill, selectedBillIsDue, upiSettings]);

  const handleCopyLink = async (bill: Bill) => {
    const url = buildCustomerInvoiceUrl(bill.publicToken, lang);
    try {
      await navigator.clipboard.writeText(url);
      pushToast({
        type: 'success',
        title: tr(lang, 'Customer invoice & pay link copied', 'కస్టమర్ బిల్ & పేమెంట్ లింక్ కాపీ అయింది'),
      });
    } catch {
      pushToast({
        type: 'info',
        title: tr(lang, 'Invoice Link', 'ఇన్‌వాయిస్ లింక్'),
        message: url,
      });
    }
  };

  const handleEditAction = async (bill: Bill) => {
    if (!isAdmin) return;
    const items = billItemsByBillId.get(bill.id) || [];
    onEditBill(bill, items);
  };

  const toggleSelectBill = (billId: string) => {
    if (!isAdmin) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(billId)) next.delete(billId);
      else next.add(billId);
      return next;
    });
  };

  const handleCardPointerDown = (billId: string) => {
    if (!isAdmin) return;
    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      toggleSelectBill(billId);
    }, 450);
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleScanLookup = (code: string) => {
    const clean = code.trim();
    setSearch(clean);
    const q = clean.toLowerCase();
    const match = bills.find(
      (b) =>
        !b.isDeleted &&
        ((b.verificationBarcode || '').toLowerCase() === q ||
          b.billNumber.toLowerCase() === q),
    );
    if (match) {
      setCategoryTab('bills');
      setLifecycleTab(match.billStatus === 'active' ? 'active' : 'cancelled');
      setSelectedBillId(match.id);
      setPayAmount(String(match.pendingBalance || ''));
      return { matched: true, label: `${match.billNumber} · ${match.customerName}` };
    }
    return {
      matched: false,
      label: tr(lang, `Filtered by: ${clean}`, `ఫిల్టర్: ${clean}`),
    };
  };

  const handleBulkMarkPaid = async (method: 'Cash' | 'UPI') => {
    const payableBills = Array.from(selectedIds)
      .map((id) => billsById.get(id))
      .filter(
        (b): b is Bill =>
          Boolean(
            b &&
              b.billStatus === 'active' &&
              !b.isDeleted &&
              b.paymentStatus !== 'paid' &&
              Number(b.pendingBalance || 0) > 0.01,
          ),
      );
    if (payableBills.length === 0) {
      setSelectedIds(new Set());
      return;
    }
    setActionBusy(true);
    try {
      await Promise.all(payableBills.map((b) => recordPayment(b.id, b.pendingBalance, method)));
      setSelectedIds(new Set());
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Payment update failed', 'చెల్లింపు అప్‌డేట్ విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkBillPaid = async (
    billId: string,
    amount: number,
    method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other',
    notes?: string,
  ): Promise<boolean> => {
    if (actionBusy) return false;
    setActionBusy(true);
    try {
      await recordPayment(billId, amount, method, notes);
      return true;
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Could not record payment', 'చెల్లింపు నమోదు కాలేదు'),
        message: err instanceof Error ? err.message : String(err),
      });
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleBulkTrash = async () => {
    if (!isAdmin) return;
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setActionBusy(true);
    setSelectedIds(new Set());
    try {
      await bulkSoftDeleteBills(ids);
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Delete failed', 'తొలగింపు విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setActionBusy(false);
    }
  };

  const openPayModal = (bill: Bill) => {
    setPayModalBill(bill);
    setPayAmount(String(bill.pendingBalance || ''));
    setPayMethod('Cash');
    setPayNotes('');
  };

  const resolveItemsLine = (b: Bill): string => {
    const items = billItemsByBillId.get(b.id) || [];
    if (items.length > 0) {
      return items
        .map((it) => {
          const name = resolveProductName(
            { productId: it.productId, productCode: it.productCode, productName: it.productName },
            products,
            lang,
          );
          const v = it.variantLabel ? ` (${translateVariant(it.variantLabel, lang)})` : '';
          return `${name}${v} x${it.quantity}`;
        })
        .join(', ');
    }
    return b.itemsSummary || `${b.itemCount} ${tr(lang, 'items', 'వస్తువులు')}`;
  };

  const showBillsSection = effectiveCategoryTab === 'all' || effectiveCategoryTab === 'bills';
  const showLabourSection = isAdmin && mode === 'history' && (effectiveCategoryTab === 'all' || effectiveCategoryTab === 'labour');
  const showCashbookSection = isAdmin && mode === 'history' && (effectiveCategoryTab === 'all' || effectiveCategoryTab === 'cashbook');

  return (
    <div className="space-y-4">
      {mode !== 'history' && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-xs flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#0A2240] dark:text-white">
              {mode === 'invoices'
                ? tr(lang, 'Invoices, Due QR & Pay Links', 'ఇన్‌వాయిస్‌లు, బాకీ QR & పే లింకులు')
                : tr(lang, 'Thermal Receipts Archive', 'థర్మల్ రసీదుల ఆర్కైవ్')}
            </p>
            <p className="text-xs text-slate-500">
              {mode === 'invoices'
                ? tr(
                    lang,
                    'Paid bills show a PAID badge; due bills display exact-amount UPI QR & PhonePe/UPI payment links.',
                    'చెల్లించిన బిల్లులకు PAID బ్యాడ్జ్, బాకీ బిల్లులకు ఖచ్చితమైన బాకీ QR & PhonePe/UPI లింకులు ఉంటాయి.',
                  )
                : tr(
                    lang,
                    'Select any bill below to open the 58mm / 80mm thermal receipt print preview.',
                    '58మిమీ / 80మిమీ థర్మల్ రసీదు ప్రింట్ చూడటానికి క్రింది బిల్‌ను ఎంచుకోండి.',
                  )}
            </p>
          </div>
        </div>
      )}

      {/* Top Segmented History Category Tabs: All | Bills | Labour | Income & Exp (Admin Only) */}
      {isAdmin && mode === 'history' && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/90 dark:bg-slate-900 p-1.5 shadow-2xs grid grid-cols-4 gap-1">
          {(
            [
              { id: 'all', label: tr(lang, 'All', 'అన్నీ') },
              {
                id: 'bills',
                label: `${tr(lang, 'Bills', 'బిల్లులు')} (${activeBillsCount})`,
              },
              {
                id: 'labour',
                label: `${tr(lang, 'Labour', 'లేబర్')} (${labourWorks.length})`,
              },
              {
                id: 'cashbook',
                label: tr(lang, 'Income & Exp', 'ఆదాయం & ఖర్చు'),
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCategoryTab(t.id)}
              className={`py-2 px-2 rounded-xl text-xs font-bold truncate transition cursor-pointer ${
                categoryTab === t.id
                  ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* Search + Scan Barcode + Ownership Switcher Card */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-3.5 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr(
                lang,
                'Search barcode, customer, mobile...',
                'బార్‌కోడ్, కస్టమర్, మొబైల్ వెతకండి...',
              )}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
          >
            <Camera className="w-4 h-4" />
            {tr(lang, 'Scan Barcode', 'బార్‌కోడ్ స్కాన్')}
          </button>
        </div>

        {/* All Bills | Staff Bills | My Bills (Admin Only) */}
        {showBillsSection && (
          <>
            {isAdmin && (
              <div className="rounded-xl bg-[#F4EFE8] dark:bg-slate-800 p-1 grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'all', label: tr(lang, 'All Bills', 'అన్ని బిల్లులు') },
                    { id: 'staff', label: tr(lang, 'Staff Bills', 'సిబ్బంది బిల్లులు') },
                    { id: 'mine', label: tr(lang, 'My Bills', 'నా బిల్లులు') },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setOwnershipFilter(o.id)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                      ownershipFilter === o.id
                        ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}

            {/* Secondary Lifecycle & Payment Status Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {isAdmin ? (
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'active', label: `${tr(lang, 'Active', 'యాక్టివ్')} (${activeBillsCount})` },
                      {
                        id: 'cancelled',
                        label: `${tr(lang, 'Cancelled', 'రద్దు')} (${cancelledCount})`,
                      },
                      { id: 'trash', label: `${tr(lang, 'Trash', 'ట్రాష్')} (${trashCount})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setLifecycleTab(t.id)}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        lifecycleTab === t.id
                          ? 'bg-[#0A2240]/10 text-[#0A2240] dark:bg-cyan-500/20 dark:text-cyan-300 border border-[#0A2240]/20 dark:border-cyan-500/30'
                          : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {tr(lang, 'My Created Bills', 'నేను తయారు చేసిన బిల్లులు')} ({activeBillsCount})
                </span>
              )}

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
              >
                <option value="all">{tr(lang, 'All Payments', 'అన్ని చెల్లింపులు')}</option>
                <option value="paid">{translateStatus('paid', lang)}</option>
                <option value="partial">{translateStatus('partial', lang)}</option>
                <option value="pending">{translateStatus('pending', lang)}</option>
              </select>
            </div>
          </>
        )}
      </div>

      {/* Multi-select Bulk Actions Bar (Admin Only) */}
      {isAdmin && selectedIds.size > 0 && (
        <div className="rounded-2xl bg-[#0A2240] text-white p-3 shadow-lg flex flex-wrap items-center justify-between gap-2 sticky top-16 z-20">
          <span className="text-xs font-bold">
            {selectedIds.size} {tr(lang, 'selected', 'ఎంచుకోబడ్డాయి')}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleBulkMarkPaid('Cash')}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
            >
              {tr(lang, 'Mark Paid (Cash)', 'నగదు అందింది')}
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleBulkMarkPaid('UPI')}
              className="px-2.5 py-1 rounded-lg bg-cyan-500 text-slate-950 text-[11px] font-bold cursor-pointer"
            >
              {tr(lang, 'Mark Paid (UPI)', 'UPI అందింది')}
            </button>
            {isAdmin && lifecycleTab !== 'trash' && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleBulkTrash()}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
              >
                {tr(lang, 'Delete Selected', 'తొలగించు')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2.5 py-1 rounded-lg bg-white/15 text-white text-[11px] font-semibold cursor-pointer"
            >
              {tr(lang, 'Clear', 'రద్దు')}
            </button>
          </div>
        </div>
      )}

      {/* Bills History Container */}
      {showBillsSection && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 p-3.5 sm:p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h3 className="font-bold text-sm text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Bills History', 'బిల్లుల చరిత్ర')} ({filteredBills.length})
              </h3>
            </div>
            {isAdmin && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr(lang, 'Long-press any bill to select', 'ఎంచుకోవడానికి బిల్‌ను నొక్కి ఉంచండి')}
              </span>
            )}
          </div>

          {filteredBills.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              {tr(lang, 'No matching bills found.', 'సరిపోయే బిల్లులు కనుగొనబడలేదు.')}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBills.map((b) => {
                const isPaidFull =
                  b.billStatus === 'active' &&
                  (b.paymentStatus === 'paid' || Number(b.pendingBalance || 0) <= 0.01);
                const isDueActive = b.billStatus === 'active' && !isPaidFull;
                const isSelected = selectedIds.has(b.id);
                const verifyLabel = b.verificationBarcode || b.billNumber;
                const itemsLine = resolveItemsLine(b);

                return (
                  <div
                    key={b.id}
                    onPointerDown={() => handleCardPointerDown(b.id)}
                    onPointerUp={clearLongPress}
                    onPointerLeave={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onClick={() => {
                      if (longPressTriggeredRef.current) return;
                      if (selectedIds.size > 0) {
                        toggleSelectBill(b.id);
                      } else {
                        onPrintReceipt(b);
                      }
                    }}
                    className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 transition cursor-pointer ${
                      isSelected
                        ? 'border-cyan-500 ring-2 ring-cyan-500/40 bg-cyan-50/40 dark:bg-cyan-950/20'
                        : 'border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    {/* Top Line: Barcode / Bill # + Status Badge + Price & Due */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedIds.size > 0 && (
                            <span className="text-[#0A2240] dark:text-cyan-400">
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400" />
                              )}
                            </span>
                          )}
                          <Barcode className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                          <span className="font-mono-num font-extrabold text-xs sm:text-sm text-[#0A2240] dark:text-white tracking-wide truncate">
                            {verifyLabel}
                          </span>
                          {isPaidFull ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                              {tr(lang, 'PAID', 'చెల్లించబడింది')}
                            </span>
                          ) : b.billStatus !== 'active' ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {translateStatus(b.billStatus, lang)}
                            </span>
                          ) : b.paymentStatus === 'partial' ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                              {tr(lang, 'PARTIAL', 'పాక్షికం')}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-amber-100 text-amber-800 dark:bg-rose-950/50 dark:text-rose-300">
                              {tr(lang, 'PENDING', 'బాకీ')}
                            </span>
                          )}
                          {isDueActive && pendingUpiByBillId.has(b.id) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300/70">
                              <Clock className="w-2.5 h-2.5" />
                              {tr(lang, 'UPI Pending Verification', 'UPI ధృవీకరణ పెండింగ్')}
                            </span>
                          )}
                        </div>
                        {b.verificationBarcode && b.verificationBarcode !== b.billNumber && (
                          <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {b.billNumber}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-mono-num font-extrabold text-sm sm:text-base text-[#0A2240] dark:text-white">
                          {formatCurrency(b.grandTotal)}
                        </p>
                        {isDueActive && (
                          <p className="text-xs font-bold font-mono-num text-rose-600 dark:text-rose-400">
                            {tr(lang, 'Due', 'బాకీ')} {formatCurrency(b.pendingBalance)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Customer & Items */}
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {resolveCustomerName(b.customerName, lang)}
                        {b.customerMobile && (
                          <span className="font-mono-num font-medium text-slate-500 dark:text-slate-400">
                            {' '}
                            · {b.customerMobile}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                        {itemsLine}
                      </p>
                    </div>

                    {/* Date & Creator */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{formatDateTime(b.createdAt)}</span>
                      <span>
                        {tr(lang, 'By:', 'ద్వారా:')}{' '}
                        <strong className="text-slate-700 dark:text-slate-200 font-semibold">
                          {b.createdByName}
                        </strong>
                      </span>
                    </div>

                    {/* Action Buttons matching mobile History design */}
                    <div
                      className="flex flex-wrap items-center gap-2 pt-1"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!b.isDeleted && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPrintReceipt(b)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            {tr(lang, 'WhatsApp', 'వాట్సాప్')}
                          </button>

                          <button
                            type="button"
                            onClick={() => onPrintReceipt(b)}
                            className="px-3 py-1.5 rounded-xl bg-[#0A2240] hover:bg-[#1D4ED8] dark:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            {tr(lang, 'Share / Receipt', 'షేర్ / రసీదు')}
                          </button>

                          {isAdmin && b.billStatus === 'active' && (
                            <button
                              type="button"
                              onClick={() => void handleEditAction(b)}
                              className="px-3 py-1.5 rounded-xl bg-[#1E293B] hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              {tr(lang, 'Edit Bill', 'బిల్ సవరణ')}
                            </button>
                          )}

                          {isDueActive && upiSettings?.upiEnabled !== false && (
                            <button
                              type="button"
                              onClick={() => setUpiModalBill(b)}
                              className="px-3 py-1.5 rounded-xl bg-[#0A2240] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                            >
                              <Smartphone className="w-3.5 h-3.5" />
                              {tr(lang, 'Pay by UPI', 'UPI చెల్లించు')}
                            </button>
                          )}

                          {isAdmin && isDueActive && (
                            <button
                              type="button"
                              onClick={() => openPayModal(b)}
                              className="px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-emerald-100 cursor-pointer"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              {tr(lang, 'Pay', 'చెల్లించు')}
                            </button>
                          )}

                          {isAdmin && b.billStatus === 'active' && (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelBill(b)}
                              className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-50 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              {tr(lang, 'Cancel', 'రద్దు')}
                            </button>
                          )}

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBill(b)}
                              className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {tr(lang, 'Delete', 'తొలగించు')}
                            </button>
                          )}
                        </>
                      )}

                      {b.isDeleted && isAdmin && (
                        <>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={async () => {
                              setActionBusy(true);
                              try {
                                await restoreBill(b.id);
                              } catch (err) {
                                pushToast({
                                  type: 'error',
                                  title: tr(lang, 'Restore failed', 'పునరుద్ధరణ విఫలమైంది'),
                                  message: err instanceof Error ? err.message : String(err),
                                });
                              } finally {
                                setActionBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {tr(lang, 'Restore', 'పునరుద్ధరించు')}
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={async () => {
                              setActionBusy(true);
                              try {
                                await purgeBill(b.id);
                                if (selectedBillId === b.id) setSelectedBillId(null);
                              } catch (err) {
                                pushToast({
                                  type: 'error',
                                  title: tr(lang, 'Delete failed', 'తొలగింపు విఫలమైంది'),
                                  message: err instanceof Error ? err.message : String(err),
                                });
                              } finally {
                                setActionBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {tr(lang, 'Delete Forever', 'శాశ్వతంగా తొలగించు')}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Labour History Section */}
      {showLabourSection && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardHat className="w-4 h-4 text-[#0A2240] dark:text-cyan-400" />
              <h3 className="font-bold text-sm text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Labour History', 'లేబర్ చరిత్ర')} ({filteredLabour.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowAddLabour((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              {showAddLabour ? tr(lang, 'Close', 'మూయి') : tr(lang, 'Add Labour', 'లేబర్ జోడించు')}
            </button>
          </div>

          {showAddLabour && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!workerName.trim() || !workDone.trim() || Number(wageAmount) <= 0) return;
                await upsertLabourWork({
                  workerName: workerName.trim(),
                  workDone: workDone.trim(),
                  workDate,
                  wageAmount: Number(wageAmount),
                  paymentMethod: wageMethod,
                });
                setWorkerName('');
                setWorkDone('');
                setWageAmount('');
                setShowAddLabour(false);
              }}
              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs"
            >
              <input
                type="text"
                required
                value={workerName}
                onChange={(e) => setWorkerName(e.target.value)}
                placeholder={tr(lang, 'Worker Name *', 'కార్మికుని పేరు *')}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                type="text"
                required
                value={workDone}
                onChange={(e) => setWorkDone(e.target.value)}
                placeholder={tr(lang, 'Work Done *', 'చేసిన పని *')}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                type="date"
                required
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={wageAmount}
                  onChange={(e) => setWageAmount(e.target.value)}
                  placeholder={tr(lang, 'Wage ₹ *', 'కూలి ₹ *')}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num"
                />
                <select
                  value={wageMethod}
                  onChange={(e) => setWageMethod(e.target.value as typeof wageMethod)}
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="Cash">{translatePaymentMethod('Cash', lang)}</option>
                  <option value="UPI">{translatePaymentMethod('UPI', lang)}</option>
                  <option value="Bank Transfer">{translatePaymentMethod('Bank Transfer', lang)}</option>
                  <option value="Unpaid">{translatePaymentMethod('Unpaid', lang)}</option>
                </select>
              </div>
              <button
                type="submit"
                className="sm:col-span-2 py-2 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
              >
                {tr(lang, 'Save Labour Entry', 'లేబర్ నమోదు సేవ్ చేయండి')}
              </button>
            </form>
          )}

          {filteredLabour.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">
              {tr(lang, 'No labour records found.', 'లేబర్ రికార్డులు లేవు.')}
            </p>
          ) : (
            <div className="space-y-2">
              {filteredLabour.map((lw) => (
                <div
                  key={lw.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white truncate">
                      {lw.workerName}
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 truncate">{lw.workDone}</p>
                    <p className="text-[11px] text-slate-400">
                      {lw.workDate} · {translatePaymentMethod(lw.paymentMethod, lang)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-num font-bold text-sm text-[#0A2240] dark:text-cyan-400">
                      {formatCurrency(lw.wageAmount)}
                    </span>
                    {(isAdmin || lw.recordedByUid === userAccount?.uid) && (
                      <button
                        type="button"
                        onClick={() => void deleteLabourWork(lw.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                        title={tr(lang, 'Delete', 'తొలగించు')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Income & Expense History Section */}
      {showCashbookSection && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-4 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#0A2240] dark:text-cyan-400" />
            <h3 className="font-bold text-sm text-[#0A2240] dark:text-white font-display">
              {tr(lang, 'Income & Expense History', 'ఆదాయం & ఖర్చుల చరిత్ర')} ({filteredCashbook.length})
            </h3>
          </div>

          {filteredCashbook.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">
              {tr(lang, 'No income or expense entries yet.', 'ఇంకా ఆదాయం / ఖర్చుల నమోదులు లేవు.')}
            </p>
          ) : (
            <div className="space-y-2">
              {filteredCashbook.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          entry.type === 'income'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {entry.type === 'income'
                          ? tr(lang, 'Income', 'ఆదాయం')
                          : tr(lang, 'Expense', 'ఖర్చు')}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {entry.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {entry.entryDate} · {entry.category || '—'} ·{' '}
                      {translatePaymentMethod(entry.paymentMethod, lang)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono-num font-bold text-sm ${
                        entry.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {entry.type === 'income' ? '+' : '-'}
                      {formatCurrency(entry.amount)}
                    </span>
                    {(isAdmin || entry.recordedByUid === userAccount?.uid) && (
                      <button
                        type="button"
                        onClick={() => void deleteShopEntry(entry.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                        title={tr(lang, 'Delete', 'తొలగించు')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Selected Bill Detail / Due Payment / Mark as Paid Modal */}
      {selectedBill && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-2xl w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-[#0A2240] dark:text-white font-display">
                  {selectedBill.billNumber} — {resolveCustomerName(selectedBill.customerName, lang)}
                </h3>
                <p className="text-xs text-slate-500">
                  {tr(lang, 'Created by', 'తయారు చేసినది:')} {selectedBill.createdByName} ·{' '}
                  {formatDateTime(selectedBill.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBillId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Close', 'మూసివేయి')}
              </button>
            </div>

            <div className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
              {selectedItems.map((it) => (
                <div
                  key={it.id}
                  className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800"
                >
                  <span>
                    {resolveProductName(
                      {
                        productId: it.productId,
                        productCode: it.productCode,
                        productName: it.productName,
                      },
                      products,
                      lang,
                    )}{' '}
                    {it.variantLabel ? `(${translateVariant(it.variantLabel, lang)})` : ''} ×{' '}
                    {it.quantity}
                  </span>
                  <span className="font-mono-num font-bold">{formatCurrency(it.lineTotal)}</span>
                </div>
              ))}
            </div>

            {/* Paid Banner OR Due QR Scanner + Mark as Paid */}
            {selectedBillIsPaid && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle className="w-6 h-6 shrink-0" />
                  <div>
                    <p className="text-sm font-extrabold uppercase tracking-wide">
                      {tr(lang, 'AMOUNT PAID IN FULL', 'పూర్తిగా చెల్లించబడింది')}
                    </p>
                    <p className="text-xs">
                      {formatCurrency(selectedBill.amountPaid)} ·{' '}
                      {translatePaymentMethod(selectedBill.paymentMethod, lang)}
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold">
                  ✓ {tr(lang, 'PAID', 'చెల్లించబడింది')}
                </span>
              </div>
            )}

            {selectedBillIsDue && (
              <div className="space-y-3">
                {/* Due UPI QR Scanner */}
                <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 flex flex-col sm:flex-row items-center gap-4">
                  {dueQrUrl && (
                    <img
                      src={dueQrUrl}
                      alt={tr(lang, 'Due Payment QR', 'బాకీ చెల్లింపు QR')}
                      loading="lazy"
                      decoding="async"
                      className="w-32 h-32 rounded-xl border border-rose-200 dark:border-rose-800 bg-white p-1.5 shrink-0"
                    />
                  )}
                  <div className="flex-1 text-center sm:text-left space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center justify-center sm:justify-start gap-1.5">
                      <QrCode className="w-4 h-4" />
                      {tr(lang, 'Due Payment Scanner (UPI / PhonePe)', 'బాకీ చెల్లింపు స్కానర్ (UPI / PhonePe)')}
                    </p>
                    <p className="text-xl font-extrabold font-mono-num text-[#0A2240] dark:text-white">
                      {formatCurrency(selectedBill.pendingBalance)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {tr(
                        lang,
                        'Once customer pays, mark as paid below — the shared link updates from QR to Amount Paid automatically.',
                        'కస్టమర్ చెల్లించిన తర్వాత క్రింద మార్క్ చేయండి — షేర్ చేసిన లింక్‌లో QR స్థానంలో చెల్లించిన మొత్తం ఆటోమేటిక్‌గా వస్తుంది.',
                      )}
                    </p>
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                      {upiSettings?.upiEnabled !== false && (
                        <button
                          type="button"
                          onClick={() => setUpiModalBill(selectedBill)}
                          className="px-3 py-1.5 rounded-lg bg-[#0A2240] hover:bg-[#1D4ED8] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Smartphone className="w-3 h-3" />
                          {tr(lang, 'Pay by UPI', 'UPI చెల్లించు')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPrintReceipt(selectedBill)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Share2 className="w-3 h-3" />
                        {tr(lang, 'Send Pay Link (WhatsApp)', 'పేమెంట్ లింక్ పంపండి')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(selectedBill)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        {tr(lang, 'Copy Pay Link', 'పే లింక్ కాపీ')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Mark as Paid Entry (Admin Only) */}
                {isAdmin && (
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <IndianRupee className="w-3.5 h-3.5" />
                      {tr(lang, 'Mark as Paid (Auto-Updates Customer Link)', 'చెల్లింపు నమోదు (లింక్ ఆటోమేటిక్‌గా PAID అవుతుంది)')}
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void handleMarkBillPaid(selectedBill.id, selectedBill.pendingBalance, 'Cash')
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer hover:bg-emerald-700 disabled:opacity-50"
                      >
                        ✓ {tr(lang, 'Mark Paid (Cash)', 'నగదు అందింది')}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void handleMarkBillPaid(selectedBill.id, selectedBill.pendingBalance, 'UPI')
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-[11px] font-bold cursor-pointer hover:bg-blue-700 disabled:opacity-50"
                      >
                        ✓ {tr(lang, 'Mark Paid (UPI)', 'UPI అందింది')}
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      min={1}
                      max={selectedBill.pendingBalance}
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder={tr(lang, 'Amount', 'మొత్తం')}
                      className="w-32 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
                    />
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="Cash">{translatePaymentMethod('Cash', lang)}</option>
                      <option value="UPI">{translatePaymentMethod('UPI', lang)}</option>
                      <option value="Bank Transfer">
                        {translatePaymentMethod('Bank Transfer', lang)}
                      </option>
                      <option value="Other">{translatePaymentMethod('Other', lang)}</option>
                    </select>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void handleMarkBillPaid(
                          selectedBill.id,
                          Number(payAmount || selectedBill.pendingBalance),
                          payMethod,
                        )
                      }
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      {tr(lang, 'Confirm Payment', 'చెల్లింపు నిర్ధారించు')}
                    </button>
                  </div>
                </div>
                )}
              </div>
            )}

            {/* Modal Footer Actions */}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  generateInvoicePdf(
                    selectedBill,
                    selectedItems,
                    business,
                    businessSettings,
                    lang,
                    products,
                    upiSettings,
                  )
                }
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                {tr(lang, 'A4 PDF', 'A4 PDF')}
              </button>

              <button
                type="button"
                onClick={() => void handleCopyLink(selectedBill)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {tr(lang, 'Copy Link', 'లింక్ కాపీ')}
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() =>
                    void togglePublicLinkRevoke(selectedBill.id, !selectedBill.publicLinkRevoked)
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Link2Off className="w-3.5 h-3.5" />
                  {selectedBill.publicLinkRevoked
                    ? tr(lang, 'Restore Link', 'లింక్ పునరుద్ధరించు')
                    : tr(lang, 'Revoke Link', 'లింక్ రద్దు')}
                </button>
              )}

              {isAdmin && selectedBill.billStatus === 'active' && !selectedBill.isDeleted && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void handleEditAction(selectedBill);
                      setSelectedBillId(null);
                    }}
                    className="px-3 py-2 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {tr(lang, 'Edit Bill', 'బిల్ సవరించండి')}
                  </button>

                  {selectedBill.amountPaid > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await issueRefund(selectedBill.id, selectedBill.amountPaid, 'Cash');
                        setSelectedBillId(null);
                      }}
                      className="px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {tr(lang, 'Refund', 'రీఫండ్')}
                    </button>
                  )}
                </>
              )}

              {isAdmin && !selectedBill.isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteBill(selectedBill);
                    setSelectedBillId(null);
                  }}
                  className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {tr(lang, 'Delete Bill', 'బిల్ తొలగించు')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Clean Focused Record Payment Modal */}
      {payModalBill && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 shadow-2xl">
            <div className="px-5 py-4 border-b border-[#EAE2D7] dark:border-slate-800 flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-[#0A2240] dark:text-white font-display truncate">
                {tr(lang, 'Record Payment', 'చెల్లింపు నమోదు')} ·{' '}
                {payModalBill.verificationBarcode || payModalBill.billNumber}
              </h3>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPayModalBill(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-[#FAF7F2] dark:bg-slate-800/70 border border-[#EAE2D7] dark:border-slate-700 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Pending Balance', 'బాకీ మొత్తం')}
                </span>
                <span className="text-lg font-extrabold font-mono-num text-rose-600 dark:text-rose-400">
                  {formatCurrency(payModalBill.pendingBalance)}
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Amount (₹)', 'మొత్తం (₹)')}
                </label>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  max={payModalBill.pendingBalance}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-num font-bold focus:outline-none focus:ring-2 focus:ring-[#0A2240]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Payment Method', 'చెల్లింపు విధానం')}
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#0A2240]"
                >
                  <option value="Cash">{translatePaymentMethod('Cash', lang)}</option>
                  <option value="UPI">{translatePaymentMethod('UPI', lang)}</option>
                  <option value="Bank Transfer">
                    {translatePaymentMethod('Bank Transfer', lang)}
                  </option>
                  <option value="Other">{translatePaymentMethod('Other', lang)}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Payment Reference / Notes', 'చెల్లింపు రిఫరెన్స్ / గమనిక')}
                </label>
                <textarea
                  rows={2}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder={tr(lang, 'UTR / Ref / Notes (optional)', 'UTR / రిఫరెన్స్ / గమనిక (ఐచ్ఛికం)')}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-[#0A2240] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setPayModalBill(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr(lang, 'Cancel', 'రద్దు')}
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={async () => {
                    const ok = await handleMarkBillPaid(
                      payModalBill.id,
                      Number(payAmount || payModalBill.pendingBalance),
                      payMethod,
                      payNotes.trim() || undefined,
                    );
                    if (ok) {
                      setPayModalBill(null);
                      setPayNotes('');
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 hover:bg-[#1D4ED8] dark:hover:bg-cyan-400 text-white dark:text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer shadow-sm"
                >
                  {actionBusy ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {tr(lang, 'Saving...', 'సేవ్ అవుతోంది...')}
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-3.5 h-3.5" />
                      {tr(lang, 'Confirm Payment', 'చెల్లింపు నిర్ధారించు')}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Bill Confirmation Modal */}
      {confirmDeleteBill && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                {tr(lang, 'Delete Bill?', 'బిల్ తొలగించాలా?')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <strong>{confirmDeleteBill.billNumber}</strong> ·{' '}
                {resolveCustomerName(confirmDeleteBill.customerName, lang)} (
                {formatCurrency(confirmDeleteBill.grandTotal)})
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={async () => {
                  setActionBusy(true);
                  try {
                    await softDeleteBill(confirmDeleteBill.id);
                    if (selectedBillId === confirmDeleteBill.id) setSelectedBillId(null);
                    setConfirmDeleteBill(null);
                  } catch (err) {
                    pushToast({
                      type: 'error',
                      title: tr(lang, 'Could not move bill to trash', 'బిల్ ట్రాష్‌కు తరలించబడలేదు'),
                      message: err instanceof Error ? err.message : String(err),
                    });
                  } finally {
                    setActionBusy(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {tr(lang, 'Move to Trash (Can Restore Later)', 'ట్రాష్‌కు తరలించు (తిరిగి పొందవచ్చు)')}
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={async () => {
                  setActionBusy(true);
                  try {
                    await purgeBill(confirmDeleteBill.id);
                    if (selectedBillId === confirmDeleteBill.id) setSelectedBillId(null);
                    setConfirmDeleteBill(null);
                  } catch (err) {
                    pushToast({
                      type: 'error',
                      title: tr(lang, 'Could not delete bill', 'బిల్ తొలగించబడలేదు'),
                      message: err instanceof Error ? err.message : String(err),
                    });
                  } finally {
                    setActionBusy(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {tr(lang, 'Delete Permanently', 'శాశ్వతంగా తొలగించు')}
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmDeleteBill(null)}
                className="w-full py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Cancel', 'వద్దు')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Bill Confirmation Modal */}
      {confirmCancelBill && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
              {tr(lang, 'Cancel Bill & Restore Stock?', 'బిల్ రద్దు చేసి స్టాక్ వాపసు చేయాలా?')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {confirmCancelBill.billNumber} · {formatCurrency(confirmCancelBill.grandTotal)}
            </p>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={tr(lang, 'Reason (optional)...', 'రద్దు కారణం (ఐచ్ఛికం)...')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={async () => {
                  setActionBusy(true);
                  try {
                    await cancelBill(
                      confirmCancelBill.id,
                      cancelReason || 'Cancelled from History',
                    );
                    setCancelReason('');
                    setConfirmCancelBill(null);
                  } catch (err) {
                    pushToast({
                      type: 'error',
                      title: tr(lang, 'Could not cancel bill', 'బిల్ రద్దు కాలేదు'),
                      message: err instanceof Error ? err.message : String(err),
                    });
                  } finally {
                    setActionBusy(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {tr(lang, 'Confirm Cancel', 'రద్దు నిర్ధారించు')}
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmCancelBill(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Keep Bill', 'వద్దు')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScanLookup}
        title={tr(lang, 'Scan Slip / Product Barcode', 'స్లిప్ / వస్తువు బార్‌కోడ్ స్కాన్')}
      />

      {/* Universal UPI Payment & Verification Modal */}
      <UpiPaymentModal bill={upiModalBill} onClose={() => setUpiModalBill(null)} />
    </div>
  );
}
