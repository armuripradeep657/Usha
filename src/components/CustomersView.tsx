import { useMemo, useState } from 'react';
import {
  Edit3,
  MessageSquare,
  Phone,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Bill, Customer } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import { resolveCompanyName, tr, translateStatus } from '../utils/i18n';

export function CustomersView({ onOpenBill }: { onOpenBill: (bill: Bill) => void }) {
  const {
    customers,
    bills,
    business,
    isAdmin,
    catalogLanguage,
    upsertCustomer,
    deleteCustomer,
    sendBillMessage,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  const filtered = useMemo(() => {
    if (!search.trim()) return customers;
    const q = search.toLowerCase().trim();
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.mobile || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q),
    );
  }, [customers, search]);

  const customerBills = useMemo(() => {
    if (!selectedCustomer) return [];
    return bills.filter(
      (b) =>
        !b.isDeleted &&
        (b.customerId === selectedCustomer.id ||
          b.customerName.toLowerCase() === selectedCustomer.name.toLowerCase()),
    );
  }, [bills, selectedCustomer]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim()) return;
    await upsertCustomer({
      id: editing.id,
      name: editing.name,
      mobile: editing.mobile,
      email: editing.email,
      address: editing.address,
    });
    setEditing(null);
  };

  const handleReminder = async (cust: Customer) => {
    if (!cust.mobile) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Customer mobile number not saved', 'కస్టమర్ మొబైల్ నంబర్ సేవ్ చేయబడలేదు'),
      });
      return;
    }
    const targetBill =
      bills.find(
        (b) =>
          !b.isDeleted &&
          b.pendingBalance > 0 &&
          (b.customerId === cust.id || b.customerName === cust.name),
      ) ||
      bills.find((b) => !b.isDeleted) ||
      ({
        id: 'reminder',
        billNumber: 'LEDGER',
      } as Bill);

    const bizName = resolveCompanyName(business?.name, lang);
    const msg =
      lang === 'te'
        ? `నమస్తే ${cust.name}, ${bizName} నుండి చెల్లింపు గుర్తుచేయు సందేశం. మీ బాకీ మొత్తం: ₹${cust.outstandingBalance.toFixed(
            2,
          )}. ధన్యవాదాలు!`
        : `Namaste ${cust.name}, friendly payment reminder from ${bizName}. Outstanding balance: Rs.${cust.outstandingBalance.toFixed(
            2,
          )}. Thank you!`;
    const digits = cust.mobile.replace(/[^\d]/g, '');
    const normalizedDigits = digits.length === 10 ? `91${digits}` : digits;
    const directUrl = `https://api.whatsapp.com/send?phone=${normalizedDigits}&text=${encodeURIComponent(msg)}`;
    const anchor = document.createElement('a');
    anchor.href = directUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    pushToast({
      type: 'success',
      title: tr(lang, 'WhatsApp reminder opened', 'వాట్సాప్ రిమైండర్ తెరవబడింది'),
    });

    void sendBillMessage('whatsapp', cust.mobile, targetBill, msg).catch((err) => {
      pushToast({
        type: 'error',
        title: tr(lang, 'Reminder log failed', 'రిమైండర్ లాగ్ విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(
              lang,
              'Search customers by name, mobile, or village/address...',
              'పేరు, మొబైల్ లేదా గ్రామం ద్వారా కస్టమర్లను వెతకండి...',
            )}
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
          />
        </div>

        <button
          type="button"
          onClick={() => setEditing({ name: '', mobile: '', email: '', address: '' })}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold hover:bg-[#1D4ED8] cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          {tr(lang, 'Add Customer', 'కొత్త కస్టమర్')}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                <tr>
                  <th className="py-3 px-4">{tr(lang, 'Customer', 'కస్టమర్')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Purchases', 'కొనుగోళ్లు')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Due Balance', 'బాకీ')}</th>
                  <th className="py-3 px-4 text-right">{tr(lang, 'Actions', 'చర్యలు')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-sm text-slate-500">
                      {tr(lang, 'No customers found.', 'కస్టమర్లు కనుగొనబడలేదు.')}
                    </td>
                  </tr>
                ) : (
                  filtered.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedCustomer(c)}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer ${
                        selectedCustomer?.id === c.id ? 'bg-cyan-50/40 dark:bg-cyan-950/20' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900 dark:text-white">{c.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {c.mobile || tr(lang, 'No phone', 'ఫోన్ లేదు')}{' '}
                          {c.address ? `· ${c.address}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {formatCurrency(c.totalPurchases)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-bold ${
                          c.outstandingBalance > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600'
                        }`}
                      >
                        {formatCurrency(c.outstandingBalance)}
                      </td>
                      <td
                        className="py-3 px-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {c.outstandingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleReminder(c)}
                              title={tr(
                                lang,
                                'Send Payment Reminder on WhatsApp',
                                'వాట్సాప్‌లో బాకీ రిమైండర్ పంపండి',
                              )}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditing(c)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                            title={tr(lang, 'Edit customer', 'కస్టమర్ వివరాలు మార్చు')}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void deleteCustomer(c.id)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 cursor-pointer"
                              title={tr(lang, 'Delete customer', 'తొలగించు')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Customer History Panel */}
        <div className="lg:col-span-5 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
          {selectedCustomer ? (
            <>
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="font-bold text-base text-[#0A2240] dark:text-white font-display">
                  {selectedCustomer.name}
                </h3>
                {selectedCustomer.mobile && (
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                    <Phone className="w-3.5 h-3.5" />
                    {selectedCustomer.mobile}
                  </p>
                )}
                {selectedCustomer.address && (
                  <p className="text-xs text-slate-500 mt-0.5">{selectedCustomer.address}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-slate-500">
                    {tr(lang, 'Lifetime Purchases', 'మొత్తం కొనుగోళ్లు')}
                  </span>
                  <p className="text-base font-bold font-mono-num mt-0.5">
                    {formatCurrency(selectedCustomer.totalPurchases)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/20">
                  <span className="text-slate-500">
                    {tr(lang, 'Pending Balance', 'రావాల్సిన బాకీ')}
                  </span>
                  <p className="text-base font-bold font-mono-num text-rose-600 dark:text-rose-400 mt-0.5">
                    {formatCurrency(selectedCustomer.outstandingBalance)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {tr(lang, 'Invoice History', 'బిల్లుల చరిత్ర')} ({customerBills.length})
                </p>
                {customerBills.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {tr(lang, 'No invoices yet for this customer.', 'ఈ కస్టమర్‌కు ఇంకా బిల్లులు లేవు.')}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {customerBills.map((b) => (
                      <div
                        key={b.id}
                        onClick={() => onOpenBill(b)}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-cyan-500 cursor-pointer flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-mono-num font-bold">{b.billNumber}</p>
                          <p className="text-[11px] text-slate-400">
                            {formatDateTime(b.createdAt)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono-num font-bold">{formatCurrency(b.grandTotal)}</p>
                          <p className="text-[11px] font-semibold text-slate-500">
                            {translateStatus(b.paymentStatus, lang)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500 text-center py-12">
              {tr(
                lang,
                'Select a customer to view purchase ledger and invoice history.',
                'కొనుగోలు వివరాలు మరియు బిల్లుల చరిత్ర చూడటానికి కస్టమర్‌ను ఎంచుకోండి.',
              )}
            </p>
          )}
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-2xl"
          >
            <h4 className="font-bold text-base text-[#0A2240] dark:text-white font-display">
              {editing.id
                ? tr(lang, 'Edit Customer', 'కస్టమర్ వివరాలు మార్చు')
                : tr(lang, 'Register Customer', 'కొత్త కస్టమర్ నమోదు')}
            </h4>
            <input
              type="text"
              required
              value={editing.name || ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder={tr(lang, 'Customer Name *', 'కస్టమర్ పేరు *')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="tel"
              value={editing.mobile || ''}
              onChange={(e) => setEditing({ ...editing, mobile: e.target.value })}
              placeholder={tr(lang, 'Mobile Number', 'మొబైల్ నంబర్')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="email"
              value={editing.email || ''}
              onChange={(e) => setEditing({ ...editing, email: e.target.value })}
              placeholder={tr(lang, 'Email (optional)', 'ఇమెయిల్ (ఐచ్ఛికం)')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <textarea
              rows={2}
              value={editing.address || ''}
              onChange={(e) => setEditing({ ...editing, address: e.target.value })}
              placeholder={tr(lang, 'Site / Village Address', 'సైట్ / గ్రామం చిరునామా')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Cancel', 'రద్దు చేయి')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
              >
                {tr(lang, 'Save Customer', 'కస్టమర్ సేవ్ చేయి')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
