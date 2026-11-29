import { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { exportRowsToCsv, exportRowsToExcel } from '../utils/export';
import { formatCurrency, formatDate, toDate, toYmd } from '../utils/format';
import {
  resolveCustomerName,
  resolveProductName,
  tr,
  translatePaymentMethod,
  translateStatus,
} from '../utils/i18n';
import { generateReportPdf } from '../utils/pdf';

type ReportTab =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'gst'
  | 'products'
  | 'customers'
  | 'payments'
  | 'pnl';

export function ReportsView() {
  const { bills, billItems, products, customers, payments, shopEntries, catalogLanguage } = useApp();
  const lang = catalogLanguage;
  const [tab, setTab] = useState<ReportTab>('daily');
  const [fromDate, setFromDate] = useState('');
  const [toDateFilter, setToDateFilter] = useState('');

  const activeBills = useMemo(() => {
    return bills.filter((b) => {
      if (b.isDeleted || b.billStatus !== 'active') return false;
      const ymd = toYmd(b.createdAt);
      if (fromDate && ymd < fromDate) return false;
      if (toDateFilter && ymd > toDateFilter) return false;
      return true;
    });
  }, [bills, fromDate, toDateFilter]);

  const reportData = useMemo(() => {
    const activeBillIds = new Set(activeBills.map((b) => b.id));

    if (tab === 'daily' || tab === 'weekly' || tab === 'monthly' || tab === 'yearly') {
      const buckets = new Map<string, { bills: number; sales: number; paid: number; tax: number }>();
      activeBills.forEach((b) => {
        const dt = toDate(b.createdAt) || new Date();
        let key = toYmd(dt);
        if (tab === 'weekly') {
          const d = new Date(dt);
          d.setDate(d.getDate() - d.getDay());
          key = `${tr(lang, 'Week of', 'వారం')} ${toYmd(d)}`;
        } else if (tab === 'monthly') {
          key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        } else if (tab === 'yearly') {
          key = String(dt.getFullYear());
        }
        const cur = buckets.get(key) || { bills: 0, sales: 0, paid: 0, tax: 0 };
        cur.bills += 1;
        cur.sales += b.grandTotal;
        cur.paid += b.amountPaid;
        cur.tax += b.totalTax;
        buckets.set(key, cur);
      });
      const headers = [
        tr(lang, 'Period', 'కాలవ్యవధి'),
        tr(lang, 'Invoices', 'ఇన్‌వాయిస్‌లు'),
        tr(lang, 'Gross Sales', 'మొత్తం అమ్మకాలు'),
        tr(lang, 'Collected', 'వసూలు'),
        tr(lang, 'Total GST', 'మొత్తం జీఎస్‌టీ'),
      ];
      const rows = Array.from(buckets.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([period, v]) => [
          period,
          v.bills,
          Number(v.sales.toFixed(2)),
          Number(v.paid.toFixed(2)),
          Number(v.tax.toFixed(2)),
        ]);
      const titleMap: Record<string, string> = {
        daily: tr(lang, 'Daily Sales Report', 'రోజువారీ అమ్మకాల నివేదిక'),
        weekly: tr(lang, 'Weekly Sales Report', 'వారపు అమ్మకాల నివేదిక'),
        monthly: tr(lang, 'Monthly Sales Report', 'నెలవారీ అమ్మకాల నివేదిక'),
        yearly: tr(lang, 'Yearly Sales Report', 'వార్షిక అమ్మకాల నివేదిక'),
      };
      return {
        title: titleMap[tab],
        headers,
        rows,
        countCols: new Set([1]),
      };
    }

    if (tab === 'gst') {
      const headers = [
        tr(lang, 'Bill #', 'బిల్ నం'),
        tr(lang, 'Date', 'తేదీ'),
        tr(lang, 'Customer', 'కస్టమర్'),
        tr(lang, 'Taxable', 'పన్నుకు లోబడినది'),
        tr(lang, 'CGST', 'సీజీఎస్టీ'),
        tr(lang, 'SGST', 'ఎస్‌జీఎస్టీ'),
        tr(lang, 'IGST', 'ఐజీఎస్టీ'),
        tr(lang, 'Total GST', 'మొత్తం జీఎస్‌టీ'),
      ];
      const rows = activeBills.map((b) => [
        b.billNumber,
        formatDate(b.createdAt),
        resolveCustomerName(b.customerName, lang),
        b.taxableAmount,
        b.cgstAmount || 0,
        b.sgstAmount || 0,
        b.igstAmount || 0,
        b.totalTax,
      ]);
      return {
        title: tr(lang, 'GST Tax Summary Report', 'జీఎస్‌టీ పన్ను సారాంశ నివేదిక'),
        headers,
        rows,
        countCols: new Set<number>(),
      };
    }

    if (tab === 'products') {
      const agg = new Map<string, { name: string; qty: number; revenue: number }>();
      billItems.forEach((it) => {
        if (!activeBillIds.has(it.billId)) return;
        const resolvedName = resolveProductName(
          { productId: it.productId, productCode: it.productCode, productName: it.productName },
          products,
          lang,
        );
        const cur = agg.get(it.productId) || { name: resolvedName, qty: 0, revenue: 0 };
        cur.qty += it.quantity;
        cur.revenue += it.lineTotal;
        agg.set(it.productId, cur);
      });
      const headers = [
        tr(lang, 'Product', 'వస్తువు'),
        tr(lang, 'Units Sold', 'అమ్మిన సంఖ్య'),
        tr(lang, 'Total Revenue', 'మొత్తం ఆదాయం'),
      ];
      const rows = Array.from(agg.values())
        .sort((a, b) => b.revenue - a.revenue)
        .map((v) => [v.name, v.qty, Number(v.revenue.toFixed(2))]);
      return {
        title: tr(lang, 'Product Sales Report', 'వస్తువుల అమ్మకాల నివేదిక'),
        headers,
        rows,
        countCols: new Set([1]),
      };
    }

    if (tab === 'customers') {
      const headers = [
        tr(lang, 'Customer Name', 'కస్టమర్ పేరు'),
        tr(lang, 'Mobile', 'మొబైల్'),
        tr(lang, 'Bills', 'బిల్లులు'),
        tr(lang, 'Total Purchases', 'మొత్తం కొనుగోళ్లు'),
        tr(lang, 'Pending Balance', 'బాకీ మొత్తం'),
      ];
      const rows = customers
        .slice()
        .sort((a, b) => b.totalPurchases - a.totalPurchases)
        .map((c) => [
          resolveCustomerName(c.name, lang),
          c.mobile || '—',
          c.billCount || 0,
          Number(c.totalPurchases.toFixed(2)),
          Number(c.outstandingBalance.toFixed(2)),
        ]);
      return {
        title: tr(lang, 'Customer Ledger Report', 'కస్టమర్ ఖాతా నివేదిక'),
        headers,
        rows,
        countCols: new Set([2]),
      };
    }

    if (tab === 'payments') {
      const headers = [
        tr(lang, 'Date', 'తేదీ'),
        tr(lang, 'Bill #', 'బిల్ నం'),
        tr(lang, 'Customer', 'కస్టమర్'),
        tr(lang, 'Type', 'రకం'),
        tr(lang, 'Method', 'విధానం'),
        tr(lang, 'Amount', 'మొత్తం'),
      ];
      const rows = payments.map((p) => [
        formatDate(p.createdAt),
        p.billNumber,
        resolveCustomerName(p.customerName, lang),
        translateStatus(p.type, lang),
        translatePaymentMethod(p.method, lang),
        p.amount,
      ]);
      return {
        title: tr(lang, 'Payments & Refunds Report', 'చెల్లింపులు & రీఫండ్ల నివేదిక'),
        headers,
        rows,
        countCols: new Set<number>(),
      };
    }

    // Profit & Loss (Labour removed cleanly)
    const totalSales = activeBills.reduce((s, b) => s + b.grandTotal, 0);
    const totalGst = activeBills.reduce((s, b) => s + b.totalTax, 0);
    const prodCostMap = new Map(products.map((p) => [p.id, p.purchasePrice]));
    const cogs = billItems.reduce((s, it) => {
      if (!activeBillIds.has(it.billId)) return s;
      return s + (prodCostMap.get(it.productId) || 0) * it.quantity;
    }, 0);
    const otherIncome = shopEntries
      .filter((e) => e.type === 'income')
      .reduce((s, e) => s + e.amount, 0);
    const shopExpenses = shopEntries
      .filter((e) => e.type === 'expense')
      .reduce((s, e) => s + e.amount, 0);
    const netProfit = totalSales - totalGst - cogs - shopExpenses + otherIncome;

    const headers = [
      tr(lang, 'Line Item', 'వివరం'),
      tr(lang, 'Amount (INR)', 'మొత్తం (₹)'),
    ];
    const rows: Array<Array<string | number>> = [
      [tr(lang, 'Gross Billed Revenue', 'మొత్తం బిల్లింగ్ ఆదాయం'), Number(totalSales.toFixed(2))],
      [tr(lang, 'Less: GST Collected', 'తగ్గింపు: జీఎస్‌టీ వసూలు'), Number(totalGst.toFixed(2))],
      [
        tr(lang, 'Less: Cost of Goods Sold (Purchase Value)', 'తగ్గింపు: సరుకు కొనుగోలు ఖర్చు'),
        Number(cogs.toFixed(2)),
      ],
      [
        tr(lang, 'Less: Shop Operating Expenses', 'తగ్గింపు: షాపు ఖర్చులు'),
        Number(shopExpenses.toFixed(2)),
      ],
      [
        tr(lang, 'Plus: Other Shop Cashbook Income', 'జోడింపు: ఇతర షాపు ఆదాయం'),
        Number(otherIncome.toFixed(2)),
      ],
      [tr(lang, 'Estimated Net Profit / Loss', 'అంచనా నికర లాభం / నష్టం'), Number(netProfit.toFixed(2))],
    ];
    return {
      title: tr(lang, 'Profit & Loss Statement', 'లాభ నష్టాల నివేదిక'),
      headers,
      rows,
      countCols: new Set<number>(),
    };
  }, [activeBills, billItems, customers, lang, payments, products, shopEntries, tab]);

  const handleExcelExport = () => {
    const objects = reportData.rows.map((r) => {
      const obj: Record<string, string | number> = {};
      reportData.headers.forEach((h, i) => {
        obj[h] = r[i];
      });
      return obj;
    });
    exportRowsToExcel(reportData.title, objects, `ucw-${tab}-report`);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'daily', label: tr(lang, 'Daily', 'రోజువారీ') },
              { id: 'weekly', label: tr(lang, 'Weekly', 'వారపు') },
              { id: 'monthly', label: tr(lang, 'Monthly', 'నెలవారీ') },
              { id: 'yearly', label: tr(lang, 'Yearly', 'వార్షిక') },
              { id: 'gst', label: tr(lang, 'GST Report', 'జీఎస్‌టీ నివేదిక') },
              { id: 'products', label: tr(lang, 'Product Sales', 'వస్తువుల అమ్మకాలు') },
              { id: 'customers', label: tr(lang, 'Customers', 'కస్టమర్లు') },
              { id: 'payments', label: tr(lang, 'Payments', 'చెల్లింపులు') },
              { id: 'pnl', label: tr(lang, 'Profit & Loss', 'లాభ నష్టాలు') },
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500">
              {tr(lang, 'Date Range:', 'తేదీ వ్యవధి:')}
            </span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <span>{tr(lang, 'to', 'నుండి')}</span>
            <input
              type="date"
              value={toDateFilter}
              onChange={(e) => setToDateFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                generateReportPdf(
                  reportData.title,
                  `${tr(lang, 'Generated', 'తయారు చేసిన తేదీ:')} ${new Date().toLocaleDateString('en-IN')}`,
                  reportData.headers,
                  reportData.rows,
                  `ucw-${tab}-report`,
                  lang,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A2240] text-white text-xs font-semibold cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              {tr(lang, 'PDF', 'PDF డౌన్‌లోడ్')}
            </button>
            <button
              type="button"
              onClick={handleExcelExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {tr(lang, 'Excel (.xlsx)', 'ఎక్సెల్ (.xlsx)')}
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(reportData.headers, reportData.rows, `ucw-${tab}-report`)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-sm text-[#0A2240] dark:text-white font-display">
            {reportData.title}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
              <tr>
                {reportData.headers.map((h) => (
                  <th key={h} className="py-3 px-4">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {reportData.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportData.headers.length}
                    className="py-10 text-center text-sm text-slate-500"
                  >
                    {tr(lang, 'No records match the selected period.', 'ఎంచుకున్న కాలానికి రికార్డులు లేవు.')}
                  </td>
                </tr>
              ) : (
                reportData.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-3 px-4 ${
                          typeof cell === 'number' ? 'font-mono-num font-semibold' : ''
                        }`}
                      >
                        {typeof cell === 'number' && !reportData.countCols.has(cIdx)
                          ? formatCurrency(cell)
                          : cell}
                      </td>
                    ))}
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
