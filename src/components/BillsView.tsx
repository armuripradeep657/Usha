import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle,
  Copy,
  Edit3,
  FileDown,
  IndianRupee,
  Link2Off,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useApp } from '../context/AppContext';
import type { Bill, BillItem } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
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

interface BillsViewProps {
  mode?: 'history' | 'invoices' | 'receipts';
  onPrintReceipt: (bill: Bill) => void;
  onEditBill: (bill: Bill, items: BillItem[], approvalId?: string) => void;
}

export function BillsView({ mode = 'history', onPrintReceipt, onEditBill }: BillsViewProps) {
  const {
    bills,
    billItems,
    products,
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
    restoreBill,
    purgeBill,
    submitApprovalRequest,
    sendBillMessage,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;
  const [tab, setTab] = useState<'active' | 'cancelled' | 'trash'>('active');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'pending'>('all');
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Other'>('Cash');
  const [cancelReason, setCancelReason] = useState('');
  const [editRequestReason, setEditRequestReason] = useState('');
  const [dueQrUrl, setDueQrUrl] = useState('');

  const selectedBill = useMemo(
    () => (selectedBillId ? bills.find((b) => b.id === selectedBillId) || null : null),
    [bills, selectedBillId],
  );

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (tab === 'trash') {
        if (!b.isDeleted) return false;
      } else if (tab === 'cancelled') {
        if (b.isDeleted || b.billStatus === 'active') return false;
      } else {
        if (b.isDeleted || b.billStatus !== 'active') return false;
      }

      if (statusFilter !== 'all' && b.paymentStatus !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        b.billNumber.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        (b.customerMobile || '').toLowerCase().includes(q)
      );
    });
  }, [bills, search, statusFilter, tab]);

  const selectedItems = useMemo(
    () => (selectedBill ? billItems.filter((i) => i.billId === selectedBill.id) : []),
    [billItems, selectedBill],
  );

  useEffect(() => {
    let active = true;
    if (!selectedBill || selectedBill.billStatus !== 'active' || selectedBill.pendingBalance <= 0) {
      setDueQrUrl('');
      return;
    }

    const buildQr = async () => {
      try {
        if (upiSettings?.upiId?.trim()) {
          const pn =
            upiSettings.accountHolderName ||
            resolveOwnerName(business?.proprietor, lang) ||
            resolveCompanyName(business?.name, lang);
          const upiUri = `upi://pay?pa=${encodeURIComponent(
            upiSettings.upiId.trim(),
          )}&pn=${encodeURIComponent(pn)}&am=${selectedBill.pendingBalance.toFixed(
            2,
          )}&cu=INR&tn=${encodeURIComponent(selectedBill.billNumber)}`;
          const dataUrl = await QRCode.toDataURL(upiUri, { width: 200, margin: 1 });
          if (active) setDueQrUrl(dataUrl);
          return;
        }
        if (upiSettings?.uploadedQrDataUrl) {
          if (active) setDueQrUrl(upiSettings.uploadedQrDataUrl);
          return;
        }
        const portalLink = `${window.location.origin}/?invoice=${selectedBill.publicToken}${
          lang === 'te' ? '&lang=te' : ''
        }`;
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
  }, [business?.name, business?.proprietor, lang, selectedBill, upiSettings]);

  const handleCopyLink = async (bill: Bill) => {
    const url = `${window.location.origin}/?invoice=${bill.publicToken}${
      lang === 'te' ? '&lang=te' : ''
    }`;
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

  const handleWhatsAppShare = async (bill: Bill) => {
    if (!bill.customerMobile) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Customer mobile missing on this bill', 'ఈ బిల్‌లో కస్టమర్ మొబైల్ నంబర్ లేదు'),
      });
      return;
    }
    const url = `${window.location.origin}/?invoice=${bill.publicToken}${
      lang === 'te' ? '&lang=te' : ''
    }`;
    const bizName = resolveCompanyName(business?.name, lang);
    const text =
      lang === 'te'
        ? bill.pendingBalance > 0
          ? `నమస్తే ${resolveCustomerName(bill.customerName, 'te')}, ${bizName} ఇన్‌వాయిస్ ${
              bill.billNumber
            }: మొత్తం ₹${bill.grandTotal.toFixed(2)}, బాకీ ₹${bill.pendingBalance.toFixed(
              2,
            )}. బిల్ చూడటానికి & PhonePe / UPI ద్వారా చెల్లించడానికి లింక్: ${url}`
          : `నమస్తే ${resolveCustomerName(bill.customerName, 'te')}, ${bizName} ఇన్‌వాయిస్ ${
              bill.billNumber
            }: మొత్తం ₹${bill.grandTotal.toFixed(2)} పూర్తిగా చెల్లించబడింది. రసీదు లింక్: ${url}`
        : bill.pendingBalance > 0
        ? `Namaste ${bill.customerName}, ${bizName} Invoice ${bill.billNumber}: Total Rs.${bill.grandTotal.toFixed(
            2,
          )}, Balance Due Rs.${bill.pendingBalance.toFixed(
            2,
          )}. View bill & pay via PhonePe / UPI: ${url}`
        : `Namaste ${bill.customerName}, ${bizName} Invoice ${bill.billNumber}: Total Rs.${bill.grandTotal.toFixed(
            2,
          )} — PAID IN FULL. View receipt: ${url}`;
    try {
      const res = await sendBillMessage('whatsapp', bill.customerMobile, bill, text);
      if (res.shareUrl) window.location.assign(res.shareUrl);
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'WhatsApp Error', 'వాట్సాప్ లోపం'),
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleEditAction = async (bill: Bill) => {
    const items = billItems.filter((i) => i.billId === bill.id);
    if (isAdmin) {
      onEditBill(bill, items);
      return;
    }
    const approvedReq = approvalRequests.find(
      (r) =>
        r.requestType === 'bill_edit' &&
        r.billId === bill.id &&
        r.requesterUid === userAccount?.uid &&
        r.status === 'approved',
    );
    if (
      approvedReq &&
      bill.editApprovedForUid === userAccount?.uid &&
      bill.editApprovalRequestId === approvedReq.id
    ) {
      onEditBill(bill, items, approvedReq.id);
      return;
    }

    await submitApprovalRequest({
      requestType: 'bill_edit',
      billId: bill.id,
      billNumber: bill.billNumber,
      customerName: bill.customerName,
      grandTotal: bill.grandTotal,
      reason:
        editRequestReason ||
        tr(lang, 'Staff requested correction on bill items/amount.', 'బిల్ సవరణ కోసం సిబ్బంది అభ్యర్థన.'),
    });
    setEditRequestReason('');
  };

  return (
    <div className="space-y-5">
      {mode !== 'history' && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-xs flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#0A2240] dark:text-white">
              {mode === 'invoices'
                ? tr(lang, 'Tax Invoices, Due QR & Pay Links', 'ట్యాక్స్ ఇన్‌వాయిస్‌లు, బాకీ QR & పే లింకులు')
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
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#0A2240]/10 text-[#0A2240] dark:bg-cyan-500/15 dark:text-cyan-300 uppercase">
            {mode === 'invoices' ? tr(lang, 'invoices', 'ఇన్‌వాయిస్‌లు') : tr(lang, 'receipts', 'రసీదులు')}
          </span>
        </div>
      )}

      {/* Toolbar */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'active', label: tr(lang, 'Active Bills', 'యాక్టివ్ బిల్లులు') },
              { id: 'cancelled', label: tr(lang, 'Cancelled / Refunded', 'రద్దు / రీఫండ్') },
              { id: 'trash', label: tr(lang, 'Trash', 'ట్రాష్') },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === t.id
                  ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr(
                lang,
                'Search bill #, customer, mobile...',
                'బిల్ నం, కస్టమర్, మొబైల్ వెతకండి...',
              )}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="all">{tr(lang, 'All Payments', 'అన్ని చెల్లింపులు')}</option>
            <option value="paid">{translateStatus('paid', lang)}</option>
            <option value="partial">{translateStatus('partial', lang)}</option>
            <option value="pending">{translateStatus('pending', lang)}</option>
          </select>
        </div>
      </div>

      {/* Bills Table */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
              <tr>
                <th className="py-3 px-4">{tr(lang, 'Bill # & Date', 'బిల్ నం & తేదీ')}</th>
                <th className="py-3 px-4">{tr(lang, 'Customer', 'కస్టమర్')}</th>
                <th className="py-3 px-4 text-right">{tr(lang, 'Total', 'మొత్తం')}</th>
                <th className="py-3 px-4 text-right">{tr(lang, 'Paid', 'చెల్లించినది')}</th>
                <th className="py-3 px-4 text-right">{tr(lang, 'Due', 'బాకీ')}</th>
                <th className="py-3 px-4">{tr(lang, 'Status', 'స్థితి')}</th>
                <th className="py-3 px-4 text-right">{tr(lang, 'Actions', 'చర్యలు')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-slate-500">
                    {tr(lang, 'No matching bills found.', 'సరిపోయే బిల్లులు కనుగొనబడలేదు.')}
                  </td>
                </tr>
              ) : (
                filteredBills.map((b) => {
                  const isPaidFull = b.billStatus === 'active' && b.pendingBalance <= 0;
                  const isDueActive = b.billStatus === 'active' && b.pendingBalance > 0;
                  return (
                    <tr
                      key={b.id}
                      onClick={() => {
                        setSelectedBillId(b.id);
                        setPayAmount(String(b.pendingBalance || ''));
                      }}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <span className="font-mono-num font-bold text-[#0A2240] dark:text-white">
                          {b.billNumber}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          {formatDateTime(b.createdAt)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {resolveCustomerName(b.customerName, lang)}
                        </p>
                        {b.customerMobile && (
                          <p className="text-[11px] text-slate-400">{b.customerMobile}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold">
                        {formatCurrency(b.grandTotal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(b.amountPaid)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-rose-600 dark:text-rose-400">
                        {formatCurrency(b.pendingBalance)}
                      </td>
                      <td className="py-3 px-4">
                        {isPaidFull ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            <CheckCircle className="w-3 h-3" />
                            {tr(lang, 'PAID', 'చెల్లించబడింది')}
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              b.billStatus !== 'active'
                                ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                : b.paymentStatus === 'partial'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            }`}
                          >
                            {translateStatus(
                              b.billStatus !== 'active' ? b.billStatus : b.paymentStatus,
                              lang,
                            )}
                          </span>
                        )}
                      </td>
                      <td
                        className="py-3 px-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {isDueActive && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBillId(b.id);
                                  setPayAmount(String(b.pendingBalance || ''));
                                }}
                                title={tr(lang, 'View Due QR Scanner', 'బాకీ QR స్కానర్ చూడండి')}
                                className="px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <QrCode className="w-3 h-3" />
                                QR
                              </button>
                              <button
                                type="button"
                                onClick={() => void recordPayment(b.id, b.pendingBalance, 'UPI')}
                                title={tr(lang, 'Mark Received via UPI', 'UPI ద్వారా అందినట్లు నమోదు')}
                                className="px-2 py-1 rounded-lg bg-[#1D4ED8] hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle className="w-3 h-3" />
                                {tr(lang, 'Paid UPI', 'UPI అందింది')}
                              </button>
                              <button
                                type="button"
                                onClick={() => void recordPayment(b.id, b.pendingBalance, 'Cash')}
                                title={tr(lang, 'Mark Received via Cash', 'నగదు అందినట్లు నమోదు')}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle className="w-3 h-3" />
                                {tr(lang, 'Cash', 'నగదు')}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onPrintReceipt(b)}
                            title={tr(lang, 'Print Thermal / Receipt', 'థర్మల్ రసీదు ప్రింట్')}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              generateInvoicePdf(
                                b,
                                billItems.filter((i) => i.billId === b.id),
                                business,
                                businessSettings,
                                lang,
                                products,
                                upiSettings,
                              )
                            }
                            title={tr(lang, 'Download A4 PDF', 'A4 PDF డౌన్‌లోడ్')}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleWhatsAppShare(b)}
                            title={tr(lang, 'Share on WhatsApp', 'వాట్సాప్‌లో పంపండి')}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Bill Detail Modal */}
      {selectedBill && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-2xl w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5 my-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#0A2240] dark:text-white font-display">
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

            <div className="space-y-1.5 text-xs">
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

            {/* Paid Banner OR Due QR Scanner + Payment Collector */}
            {selectedBill.billStatus === 'active' && selectedBill.pendingBalance <= 0 && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle className="w-6 h-6 shrink-0" />
                  <div>
                    <p className="text-sm font-extrabold uppercase tracking-wide">
                      {tr(lang, 'PAID IN FULL', 'పూర్తిగా చెల్లించబడింది')}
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

            {selectedBill.billStatus === 'active' && selectedBill.pendingBalance > 0 && (
              <div className="space-y-3">
                {/* Due UPI QR Scanner */}
                <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 flex flex-col sm:flex-row items-center gap-4">
                  {dueQrUrl && (
                    <img
                      src={dueQrUrl}
                      alt={tr(lang, 'Due Payment QR', 'బాకీ చెల్లింపు QR')}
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
                    {upiSettings?.upiId ? (
                      <p className="text-[11px] font-mono text-slate-500">
                        UPI ID: {upiSettings.upiId}
                      </p>
                    ) : (
                      <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        {tr(
                          lang,
                          'Tip: Add your UPI ID under Settings → UPI QR Management so customer links open PhonePe / GPay directly.',
                          'సూచన: కస్టమర్ లింక్ నేరుగా PhonePe / GPay తెరవడానికి సెట్టింగ్స్ → యూపీఐ QR లో మీ UPI ID నమోదు చేయండి.',
                        )}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500">
                      {tr(
                        lang,
                        'Customer can scan this QR or pay from the shared bill link. Mark paid below once received.',
                        'కస్టమర్ ఈ QR స్కాన్ చేసి లేదా షేర్ చేసిన బిల్ లింక్ ద్వారా చెల్లించవచ్చు. అందిన తర్వాత క్రింద నమోదు చేయండి.',
                      )}
                    </p>
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleWhatsAppShare(selectedBill)}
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

                {/* Owner Payment Entry */}
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <IndianRupee className="w-3.5 h-3.5" />
                      {tr(lang, 'Record Payment (Auto-Updates Link to Paid)', 'చెల్లింపు నమోదు (లింక్ ఆటోమేటిక్‌గా PAID అవుతుంది)')}
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void recordPayment(selectedBill.id, selectedBill.pendingBalance, 'Cash')
                        }
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer hover:bg-emerald-700"
                      >
                        ✓ {tr(lang, 'Full Paid (Cash)', 'పూర్తి నగదు')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void recordPayment(selectedBill.id, selectedBill.pendingBalance, 'UPI')
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#1D4ED8] text-white text-[11px] font-bold cursor-pointer hover:bg-blue-700"
                      >
                        ✓ {tr(lang, 'Full Paid (UPI)', 'పూర్తి UPI')}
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
                      onClick={async () => {
                        await recordPayment(
                          selectedBill.id,
                          Number(payAmount || selectedBill.pendingBalance),
                          payMethod,
                        );
                      }}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 hover:bg-emerald-700 cursor-pointer"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      {tr(lang, 'Record Payment', 'చెల్లింపు నమోదు చేయండి')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => void handleCopyLink(selectedBill)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {tr(lang, 'Copy Portal Link', 'ఇన్‌వాయిస్ లింక్ కాపీ')}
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
                    ? tr(lang, 'Restore Portal Link', 'లింక్ పునరుద్ధరించు')
                    : tr(lang, 'Revoke Portal Link', 'లింక్ రద్దు చేయి')}
                </button>
              )}

              {selectedBill.billStatus === 'active' && !selectedBill.isDeleted && (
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
                    {isAdmin || selectedBill.editApprovedForUid === userAccount?.uid
                      ? tr(lang, 'Edit Bill', 'బిల్ సవరించండి')
                      : tr(lang, 'Request Edit Approval', 'సవరణ అనుమతి కోరండి')}
                  </button>

                  {(isAdmin || userAccount?.canCancelBills) && (
                    <button
                      type="button"
                      onClick={async () => {
                        await cancelBill(selectedBill.id, cancelReason || 'Cancelled in Bills');
                        setSelectedBillId(null);
                      }}
                      className="px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      {tr(lang, 'Cancel Bill & Restore Stock', 'బిల్ రద్దు & స్టాక్ వాపసు')}
                    </button>
                  )}

                  {isAdmin && selectedBill.amountPaid > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await issueRefund(selectedBill.id, selectedBill.amountPaid, 'Cash');
                        setSelectedBillId(null);
                      }}
                      className="px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {tr(lang, 'Issue Full Refund', 'పూర్తి రీఫండ్')}
                    </button>
                  )}
                </>
              )}

              {isAdmin && !selectedBill.isDeleted && (
                <button
                  type="button"
                  onClick={async () => {
                    await softDeleteBill(selectedBill.id);
                    setSelectedBillId(null);
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {tr(lang, 'Move to Trash', 'ట్రాష్‌కు తరలించు')}
                </button>
              )}

              {isAdmin && selectedBill.isDeleted && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      await restoreBill(selectedBill.id);
                      setSelectedBillId(null);
                    }}
                    className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {tr(lang, 'Restore Bill', 'బిల్ పునరుద్ధరించు')}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await purgeBill(selectedBill.id);
                      setSelectedBillId(null);
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {tr(lang, 'Delete Permanently', 'శాశ్వతంగా తొలగించు')}
                  </button>
                </>
              )}
            </div>

            {selectedBill.billStatus === 'active' &&
              (isAdmin || userAccount?.canCancelBills) && (
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder={tr(lang, 'Optional cancellation reason...', 'రద్దు కారణం (ఐచ్ఛికం)...')}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              )}
          </div>
        </div>
      )}
    </div>
  );
}
