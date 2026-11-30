import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  IndianRupee,
  Package,
  Printer,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import type { AppView, Bill } from '../types';
import { formatCurrency, formatDateTime, toDate, todayYmd, toYmd } from '../utils/format';
import {
  resolveCustomerName,
  resolveProductName,
  tr,
  translateStatus,
  translateUnit,
} from '../utils/i18n';

function AnimatedNumber({ value, prefix = '' }: { value: number; prefix?: string }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let frame = 0;
    const start = display;
    const diff = value - start;
    const steps = 18;
    const tick = () => {
      frame += 1;
      const progress = Math.min(1, frame / steps);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(start + diff * eased);
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const rounded = value % 1 === 0 ? Math.round(display) : Number(display.toFixed(2));
  return (
    <span className="font-mono-num tabular-nums">
      {prefix}
      {rounded.toLocaleString('en-IN')}
    </span>
  );
}

export function DashboardView({
  onNavigate,
  onPrintBill,
}: {
  onNavigate: (v: AppView) => void;
  onPrintBill: (bill: Bill) => void;
}) {
  const { bills, billItems, customers, products, loadingData, catalogLanguage, theme, recordPayment } =
    useApp();
  const lang = catalogLanguage;
  const isDark = theme === 'dark';
  const chartTooltipStyle = {
    borderRadius: '12px',
    border: isDark ? '1px solid #334155' : '1px solid #cbd5e1',
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    color: isDark ? '#f8fafc' : '#0f172a',
    fontSize: '12px',
  };

  const metrics = useMemo(() => {
    const activeBills = bills.filter((b) => !b.isDeleted && b.billStatus === 'active');
    const today = todayYmd();
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let totalSales = 0;
    let todaySales = 0;
    let monthlySales = 0;
    let pendingPayments = 0;
    let paidInvoices = 0;

    activeBills.forEach((b) => {
      totalSales += b.grandTotal;
      pendingPayments += b.pendingBalance;
      if (b.paymentStatus === 'paid') paidInvoices += 1;
      const ymd = toYmd(b.createdAt);
      if (ymd === today) todaySales += b.grandTotal;
      if (ymd.startsWith(monthPrefix)) monthlySales += b.grandTotal;
    });

    const activeProducts = products.filter((p) => !p.isDeleted);
    const lowStockProducts = activeProducts.filter(
      (p) => p.stock <= Number(p.lowStockThreshold ?? 10),
    );

    const dayBuckets = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = toYmd(d);
      dayBuckets.set(key, 0);
    }
    activeBills.forEach((b) => {
      const key = toYmd(b.createdAt);
      if (dayBuckets.has(key)) {
        dayBuckets.set(key, (dayBuckets.get(key) || 0) + b.grandTotal);
      }
    });
    const revenueChart = Array.from(dayBuckets.entries()).map(([ymd, amount]) => ({
      day: ymd.slice(5),
      sales: Math.round(amount),
    }));

    const monthBuckets = new Map<string, number>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets.set(key, 0);
    }
    activeBills.forEach((b) => {
      const dt = toDate(b.createdAt);
      if (!dt) return;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      if (monthBuckets.has(key)) {
        monthBuckets.set(key, (monthBuckets.get(key) || 0) + b.grandTotal);
      }
    });
    const monthlyChart = Array.from(monthBuckets.entries()).map(([m, total]) => ({
      month: m,
      revenue: Math.round(total),
    }));

    const activeIds = new Set(activeBills.map((b) => b.id));
    const prodAgg = new Map<
      string,
      { productId: string; productCode?: string; name: string; qty: number; revenue: number }
    >();
    billItems.forEach((it) => {
      if (!activeIds.has(it.billId)) return;
      const cur = prodAgg.get(it.productId) || {
        productId: it.productId,
        productCode: it.productCode,
        name: it.productName,
        qty: 0,
        revenue: 0,
      };
      cur.qty += it.quantity;
      cur.revenue += it.lineTotal;
      prodAgg.set(it.productId, cur);
    });
    const topProducts = Array.from(prodAgg.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return {
      totalSales,
      todaySales,
      monthlySales,
      totalInvoices: activeBills.length,
      paidInvoices,
      pendingPayments,
      totalCustomers: customers.length,
      totalProducts: activeProducts.length,
      lowStockProducts,
      revenueChart,
      monthlyChart,
      topProducts,
      recentBills: activeBills.slice(0, 6),
    };
  }, [billItems, bills, customers.length, products]);

  if (loadingData && bills.length === 0 && products.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl ucw-skeleton" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-72 rounded-2xl ucw-skeleton" />
          <div className="h-72 rounded-2xl ucw-skeleton" />
        </div>
      </div>
    );
  }

  const kpis = [
    {
      label: tr(lang, "Today's Sales", 'నేటి అమ్మకాలు'),
      value: metrics.todaySales,
      prefix: '₹',
      icon: TrendingUp,
      tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
    },
    {
      label: tr(lang, 'Monthly Sales', 'నెలవారీ అమ్మకాలు'),
      value: metrics.monthlySales,
      prefix: '₹',
      icon: IndianRupee,
      tone: 'text-[#1D4ED8] dark:text-cyan-400 bg-blue-500/10',
    },
    {
      label: tr(lang, 'Total Sales', 'మొత్తం అమ్మకాలు'),
      value: metrics.totalSales,
      prefix: '₹',
      icon: Receipt,
      tone: 'text-[#0A2240] dark:text-amber-300 bg-amber-500/10',
    },
    {
      label: tr(lang, 'Pending Payments', 'రావాల్సిన బాకీ'),
      value: metrics.pendingPayments,
      prefix: '₹',
      icon: Clock,
      tone: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
    },
    {
      label: tr(lang, 'Total Invoices', 'మొత్తం బిల్లులు'),
      value: metrics.totalInvoices,
      prefix: '',
      icon: Receipt,
      tone: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10',
    },
    {
      label: tr(lang, 'Paid Invoices', 'చెల్లించిన బిల్లులు'),
      value: metrics.paidInvoices,
      prefix: '',
      icon: ShoppingCart,
      tone: 'text-teal-600 dark:text-teal-400 bg-teal-500/10',
    },
    {
      label: tr(lang, 'Customers', 'కస్టమర్లు'),
      value: metrics.totalCustomers,
      prefix: '',
      icon: Users,
      tone: 'text-sky-600 dark:text-sky-400 bg-sky-500/10',
    },
    {
      label: tr(lang, 'Active Products', 'ఉత్పత్తులు'),
      value: metrics.totalProducts,
      prefix: '',
      icon: Package,
      tone: 'text-violet-600 dark:text-violet-400 bg-violet-500/10',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {k.label}
                </span>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${k.tone}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-[#0A2240] dark:text-white mt-2.5">
                <AnimatedNumber value={k.value} prefix={k.prefix} />
              </p>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Last 7 Days Sales Trend', 'గత 7 రోజుల అమ్మకాల ధోరణి')}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(lang, 'Live synchronized bill revenue', 'లైవ్ సింక్ చేయబడిన బిల్ ఆదాయం')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#1D4ED8] dark:text-cyan-400 flex items-center gap-1 hover:underline cursor-pointer"
            >
              {tr(lang, 'Full Reports', 'పూర్తి రిపోర్టులు')}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.revenueChart}>
                <defs>
                  <linearGradient id="ucwSalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.18} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip
                  formatter={(v) => [formatCurrency(Number(v)), tr(lang, 'Sales', 'అమ్మకాలు')]}
                  contentStyle={chartTooltipStyle}
                  labelStyle={{ color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600 }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#06B6D4"
                  strokeWidth={2.5}
                  fill="url(#ucwSalesGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Monthly Revenue Performance', 'నెలవారీ ఆదాయ పనితీరు')}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(lang, '6-month billing turnover', '6-నెలల బిల్లింగ్ టర్నోవర్')}
              </p>
            </div>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.monthlyChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.18} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip
                  formatter={(v) => [formatCurrency(Number(v)), tr(lang, 'Revenue', 'ఆదాయం')]}
                  contentStyle={chartTooltipStyle}
                  labelStyle={{ color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600 }}
                />
                <Bar dataKey="revenue" fill="#1D4ED8" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Recent Bills + Top Products & Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
              {tr(lang, 'Recent Transactions', 'ఇటీవలి లావాదేవీలు')}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('bills')}
              className="text-xs font-semibold text-[#1D4ED8] dark:text-cyan-400 hover:underline cursor-pointer"
            >
              {tr(lang, 'View All', 'అన్నీ చూడండి')}
            </button>
          </div>
          {metrics.recentBills.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              {tr(
                lang,
                'No bills created yet. Open New Billing to create your first invoice.',
                'ఇంకా బిల్లులు లేవు. మొదటి బిల్ వేయడానికి కొత్త బిల్లింగ్ తెరవండి.',
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-left text-slate-500">
                    <th className="py-2 pr-3">{tr(lang, 'Bill #', 'బిల్ నం')}</th>
                    <th className="py-2 pr-3">{tr(lang, 'Customer', 'కస్టమర్')}</th>
                    <th className="py-2 pr-3 text-right">{tr(lang, 'Total', 'మొత్తం')}</th>
                    <th className="py-2 pr-3">{tr(lang, 'Status', 'స్థితి')}</th>
                    <th className="py-2 text-right">{tr(lang, 'Receipt', 'రసీదు')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {metrics.recentBills.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono-num font-bold text-[#0A2240] dark:text-white">
                        {b.billNumber}
                        <span className="block text-[10px] font-normal text-slate-400">
                          {formatDateTime(b.createdAt)}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {resolveCustomerName(b.customerName, lang)}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-num font-semibold">
                        {formatCurrency(b.grandTotal)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`text-[11px] font-semibold ${
                            b.paymentStatus === 'paid'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : b.paymentStatus === 'partial'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {translateStatus(b.paymentStatus, lang)}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {b.pendingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => void recordPayment(b.id, b.pendingBalance, 'UPI')}
                              className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              title={tr(lang, 'Mark UPI/Cash Received', 'చెల్లింపు అందినట్లు నమోదు')}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              {tr(lang, 'Mark Paid', 'అందింది')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onPrintBill(b)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title={tr(lang, 'Print Receipt', 'రసీదు ప్రింట్')}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-5">
          {/* Top Products */}
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
            <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display mb-3">
              {tr(lang, 'Top-Selling Products', 'అత్యధికంగా అమ్ముడైన ఉత్పత్తులు')}
            </h3>
            {metrics.topProducts.length === 0 ? (
              <p className="text-xs text-slate-500">
                {tr(
                  lang,
                  'Top-selling cement products will appear once bills are recorded.',
                  'బిల్లులు నమోదైన తర్వాత అత్యధిక అమ్మకాల వస్తువులు ఇక్కడ కనిపిస్తాయి.',
                )}
              </p>
            ) : (
              <div className="space-y-2.5">
                {metrics.topProducts.map((tp, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {idx + 1}.{' '}
                        {resolveProductName(
                          { productId: tp.productId, productCode: tp.productCode, name: tp.name },
                          products,
                          lang,
                        )}
                      </p>
                      <p className="text-slate-400">
                        {tp.qty} {tr(lang, 'units sold', 'యూనిట్లు అమ్ముడయ్యాయి')}
                      </p>
                    </div>
                    <span className="font-mono-num font-bold text-[#0A2240] dark:text-cyan-400 shrink-0">
                      {formatCurrency(tp.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Low Stock Alerts */}
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                {tr(lang, 'Low Stock Watchlist', 'తక్కువ స్టాక్ హెచ్చరిక')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="text-xs font-semibold text-[#1D4ED8] dark:text-cyan-400 hover:underline cursor-pointer"
              >
                {tr(lang, 'Restock', 'స్టాక్ జోడించు')}
              </button>
            </div>
            {metrics.lowStockProducts.length === 0 ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                {tr(
                  lang,
                  'All cement & precast stock levels are healthy.',
                  'అన్ని సిమెంట్ ఉత్పత్తుల స్టాక్ నిల్వలు సరిగ్గా ఉన్నాయి.',
                )}
              </p>
            ) : (
              <div className="space-y-2">
                {metrics.lowStockProducts.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300 truncate pr-2">
                      {resolveProductName(p, products, lang)}
                    </span>
                    <span className="font-mono-num font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      {p.stock} {translateUnit(p.unit, lang)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
