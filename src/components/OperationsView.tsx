import { useMemo, useState } from 'react';
import { PlusCircle, Trash2, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatCurrency, todayYmd } from '../utils/format';
import { tr, translatePaymentMethod } from '../utils/i18n';

export function OperationsView() {
  const {
    shopEntries,
    isAdmin,
    userAccount,
    catalogLanguage,
    upsertShopEntry,
    deleteShopEntry,
  } = useApp();

  const lang = catalogLanguage;

  const [entryDate, setEntryDate] = useState(todayYmd());
  const [entryType, setEntryType] = useState<'income' | 'expense'>('expense');
  const [entryTitle, setEntryTitle] = useState('');
  const [entryCategory, setEntryCategory] = useState(
    lang === 'te' ? 'ముడి సరుకు' : 'Raw Material',
  );
  const [entryAmount, setEntryAmount] = useState('');
  const [entryMethod, setEntryMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Other'>(
    'Cash',
  );
  const [entryNote, setEntryNote] = useState('');

  const cashSummary = useMemo(() => {
    const income = shopEntries
      .filter((e) => e.type === 'income')
      .reduce((s, e) => s + e.amount, 0);
    const expense = shopEntries
      .filter((e) => e.type === 'expense')
      .reduce((s, e) => s + e.amount, 0);
    return { income, expense, net: income - expense };
  }, [shopEntries]);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-xs flex items-center gap-2">
        <Wallet className="w-4 h-4 text-[#0A2240] dark:text-cyan-400" />
        <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
          {tr(lang, 'Shop Income & Expense Cashbook', 'షాప్ ఆదాయం & ఖర్చుల ఖాతా')}
        </h3>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!entryTitle.trim() || Number(entryAmount) <= 0) return;
            await upsertShopEntry({
              entryDate,
              type: entryType,
              title: entryTitle,
              category: entryCategory,
              amount: Number(entryAmount),
              paymentMethod: entryMethod,
              note: entryNote,
            });
            setEntryTitle('');
            setEntryAmount('');
            setEntryNote('');
          }}
          className="lg:col-span-4 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 h-fit"
        >
          <h3 className="font-bold text-sm text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-cyan-500" />
            {tr(lang, 'Add Cashbook Entry', 'ఆదాయం / ఖర్చు నమోదు చేయండి')}
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setEntryType(t)}
                className={`py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  entryType === t
                    ? t === 'expense'
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                {t === 'expense' ? tr(lang, 'Expense', 'ఖర్చు') : tr(lang, 'Income', 'ఆదాయం')}
              </button>
            ))}
          </div>
          <input
            type="text"
            required
            value={entryTitle}
            onChange={(e) => setEntryTitle(e.target.value)}
            placeholder={tr(
              lang,
              'Description (e.g. 50 Bags Cement, Sand Load) *',
              'వివరం (ఉదా: 50 బ్యాగుల సిమెంట్, ఇసుక లోడ్) *',
            )}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              required
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <input
              type="number"
              min={1}
              required
              value={entryAmount}
              onChange={(e) => setEntryAmount(e.target.value)}
              placeholder={tr(lang, 'Amount ₹ *', 'మొత్తం ₹ *')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-num"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={entryCategory}
              onChange={(e) => setEntryCategory(e.target.value)}
              placeholder={tr(lang, 'Category', 'వర్గం')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <select
              value={entryMethod}
              onChange={(e) => setEntryMethod(e.target.value as typeof entryMethod)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="Cash">{translatePaymentMethod('Cash', lang)}</option>
              <option value="UPI">{translatePaymentMethod('UPI', lang)}</option>
              <option value="Bank Transfer">{translatePaymentMethod('Bank Transfer', lang)}</option>
              <option value="Other">{translatePaymentMethod('Other', lang)}</option>
            </select>
          </div>
          <input
            type="text"
            value={entryNote}
            onChange={(e) => setEntryNote(e.target.value)}
            placeholder={tr(lang, 'Note (optional)', 'గమనిక (ఐచ్ఛికం)')}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
          >
            {tr(lang, 'Save Cashbook Entry', 'నమోదు సేవ్ చేయండి')}
          </button>
        </form>

        <div className="lg:col-span-8 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{tr(lang, 'Other Income', 'ఇతర ఆదాయం')}</span>
              <p className="text-lg font-bold font-mono-num text-emerald-600 mt-1">
                {formatCurrency(cashSummary.income)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{tr(lang, 'Shop Expenses', 'షాప్ ఖర్చులు')}</span>
              <p className="text-lg font-bold font-mono-num text-rose-600 mt-1">
                {formatCurrency(cashSummary.expense)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-xs text-slate-500">{tr(lang, 'Net Cashbook', 'నికర నిల్వ')}</span>
              <p className="text-lg font-bold font-mono-num mt-1">
                {formatCurrency(cashSummary.net)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
                  <tr>
                    <th className="py-3 px-4">{tr(lang, 'Date', 'తేదీ')}</th>
                    <th className="py-3 px-4">{tr(lang, 'Title & Category', 'వివరం & వర్గం')}</th>
                    <th className="py-3 px-4">{tr(lang, 'Mode', 'చెల్లింపు')}</th>
                    <th className="py-3 px-4 text-right">{tr(lang, 'Amount', 'మొత్తం')}</th>
                    <th className="py-3 px-4 text-right">{tr(lang, 'Action', 'చర్య')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {shopEntries.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-500">
                        {tr(
                          lang,
                          'No shop income/expense entries yet.',
                          'ఇంకా ఆదాయం/ఖర్చుల నమోదులు లేవు.',
                        )}
                      </td>
                    </tr>
                  ) : (
                    shopEntries.map((e) => (
                      <tr key={e.id}>
                        <td className="py-3 px-4 font-mono-num">{e.entryDate}</td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900 dark:text-white">{e.title}</p>
                          <p className="text-slate-400">{e.category}</p>
                        </td>
                        <td className="py-3 px-4">{translatePaymentMethod(e.paymentMethod, lang)}</td>
                        <td
                          className={`py-3 px-4 text-right font-mono-num font-bold ${
                            e.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {e.type === 'income' ? '+' : '-'}
                          {formatCurrency(e.amount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {(isAdmin || e.recordedByUid === userAccount?.uid) && (
                            <button
                              type="button"
                              onClick={() => void deleteShopEntry(e.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
