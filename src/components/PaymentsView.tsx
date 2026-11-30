import { useMemo, useState } from 'react';
import { CheckCircle, CreditCard, IndianRupee, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatCurrency, formatDateTime } from '../utils/format';
import {
  resolveCustomerName,
  tr,
  translatePaymentMethod,
  translateStatus,
} from '../utils/i18n';

export function PaymentsView() {
  const { payments, bills, catalogLanguage, recordPayment, pushToast } = useApp();
  const lang = catalogLanguage;
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [collectingBillId, setCollectingBillId] = useState<string>('');
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Other'>('Cash');
  const [payRef, setPayRef] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCollect = async (
    billId: string,
    amount: number,
    method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other',
    resetForm = false,
    reference?: string,
  ) => {
    if (busyId) return;
    setBusyId(billId);
    try {
      await recordPayment(billId, amount, method, reference);
      if (resetForm) {
        setCollectingBillId('');
        setPayAmount('');
        setPayRef('');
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

  const summary = useMemo(() => {
    let cash = 0;
    let upi = 0;
    let bank = 0;
    let refunds = 0;
    payments.forEach((p) => {
      if (p.type === 'refund' || p.status === 'refunded') {
        refunds += p.amount;
        return;
      }
      if (p.method === 'Cash') cash += p.amount;
      else if (p.method === 'UPI') upi += p.amount;
      else bank += p.amount;
    });
    const pendingTotal = pendingBills.reduce((s, b) => s + b.pendingBalance, 0);
    return { cash, upi, bank, refunds, pendingTotal };
  }, [payments, pendingBills]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        p.billNumber.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
      );
    });
  }, [methodFilter, payments, search]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-xs text-slate-500">
            {tr(lang, 'Cash Collected', 'నగదు వసూలు')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-emerald-600 mt-1">
            {formatCurrency(summary.cash)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-xs text-slate-500">
            {tr(lang, 'UPI Collected', 'యూపీఐ వసూలు')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-[#1D4ED8] dark:text-cyan-400 mt-1">
            {formatCurrency(summary.upi)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-xs text-slate-500">
            {tr(lang, 'Bank / Other', 'బ్యాంక్ / ఇతరం')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-[#0A2240] dark:text-white mt-1">
            {formatCurrency(summary.bank)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-xs text-slate-500">
            {tr(lang, 'Pending Receivables', 'రావాల్సిన బాకీలు')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-rose-600 mt-1">
            {formatCurrency(summary.pendingTotal)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4">
          <span className="text-xs text-slate-500">
            {tr(lang, 'Refunds Issued', 'ఇచ్చిన రీఫండ్లు')}
          </span>
          <p className="text-lg font-extrabold font-mono-num text-amber-600 mt-1">
            {formatCurrency(summary.refunds)}
          </p>
        </div>
      </div>

      {/* Quick Pending Balance Collector */}
      {pendingBills.length > 0 && (
        <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3">
          <p className="text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
            <IndianRupee className="w-4 h-4" />
            {tr(lang, 'Quick Collect Customer Due', 'కస్టమర్ బాకీ తక్షణ వసూలు')} (
            {pendingBills.length} {tr(lang, 'bills pending', 'బిల్లులు బాకీ')})
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {pendingBills.slice(0, 6).map((b) => (
              <div
                key={b.id}
                className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#0A2240] dark:text-white truncate">
                    {b.billNumber} · {resolveCustomerName(b.customerName, lang)}
                  </p>
                  <p className="text-[11px] font-mono-num font-bold text-rose-600 dark:text-rose-400">
                    {tr(lang, 'Due:', 'బాకీ:')} {formatCurrency(b.pendingBalance)}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() => void handleCollect(b.id, b.pendingBalance, 'UPI')}
                    className="px-2.5 py-1.5 rounded-lg bg-[#5F259F] hover:opacity-95 text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                  >
                    ✓ {tr(lang, 'UPI', 'UPI')}
                  </button>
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
                    className="px-2.5 py-1.5 rounded-lg bg-[#0A2240] hover:bg-[#1D4ED8] text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                  >
                    ✓ {tr(lang, 'Bank', 'బ్యాంక్')}
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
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
                {tr(lang, 'Or enter partial payment for invoice...', 'లేదా పాక్షిక చెల్లింపు కోసం బిల్ ఎంచుకోండి...')}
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
              min={1}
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
              <option value="UPI">{translatePaymentMethod('UPI', lang)}</option>
              <option value="Bank Transfer">{translatePaymentMethod('Bank Transfer', lang)}</option>
              <option value="Other">{translatePaymentMethod('Other', lang)}</option>
            </select>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder={tr(lang, 'UTR / PhonePe Ref (optional)', 'UTR రిఫరెన్స్ (ఐచ్ఛికం)')}
              className="w-44 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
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
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              {tr(lang, 'Record Collection', 'చెల్లింపు నమోదు చేయి')}
            </button>
          </div>
          <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
            {tr(
              lang,
              'Marking any due bill paid automatically removes the QR scanner on the customer bill link and displays AMOUNT PAID.',
              'బాకీ బిల్లును చెల్లించినట్లు మార్చగానే కస్టమర్ బిల్ లింక్‌లో QR తొలగించబడి AMOUNT PAID కనిపిస్తుంది.',
            )}
          </p>
        </div>
      )}

      {/* Filter & Ledger */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
            {tr(lang, 'Payments & Refunds Ledger', 'చెల్లింపులు & రీఫండ్ల ఖాతా')} (
            {filteredPayments.length})
          </h3>
          <div className="flex flex-wrap gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr(lang, 'Search bill # or customer...', 'బిల్ నం లేదా కస్టమర్...')}
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
            >
              <option value="ALL">{tr(lang, 'All Methods', 'అన్ని విధానాలు')}</option>
              <option value="Cash">{translatePaymentMethod('Cash', lang)}</option>
              <option value="UPI">{translatePaymentMethod('UPI', lang)}</option>
              <option value="Bank Transfer">{translatePaymentMethod('Bank Transfer', lang)}</option>
              <option value="Other">{translatePaymentMethod('Other', lang)}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
              <tr>
                <th className="py-3 px-4">{tr(lang, 'Date', 'తేదీ')}</th>
                <th className="py-3 px-4">{tr(lang, 'Bill #', 'బిల్ నం')}</th>
                <th className="py-3 px-4">{tr(lang, 'Customer', 'కస్టమర్')}</th>
                <th className="py-3 px-4">{tr(lang, 'Method', 'విధానం')}</th>
                <th className="py-3 px-4">{tr(lang, 'Type', 'రకం')}</th>
                <th className="py-3 px-4 text-right">{tr(lang, 'Amount', 'మొత్తం')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    {tr(lang, 'No payment transactions recorded yet.', 'చెల్లింపు లావాదేవీలు ఇంకా నమోదు కాలేదు.')}
                  </td>
                </tr>
              ) : (
                filteredPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 px-4 text-slate-400">{formatDateTime(p.createdAt)}</td>
                    <td className="py-2.5 px-4 font-mono font-bold text-[#0A2240] dark:text-white">
                      {p.billNumber}
                    </td>
                    <td className="py-2.5 px-4 font-semibold">
                      {resolveCustomerName(p.customerName, lang)}
                    </td>
                    <td className="py-2.5 px-4">{translatePaymentMethod(p.method, lang)}</td>
                    <td className="py-2.5 px-4 uppercase font-bold">
                      <span className={p.type === 'refund' ? 'text-amber-600' : 'text-emerald-600'}>
                        {translateStatus(p.type, lang)}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono-num font-bold ${
                        p.type === 'refund' ? 'text-amber-600' : 'text-emerald-600'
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
      </div>
    </div>
  );
}
