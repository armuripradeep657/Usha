import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Globe,
  KeyRound,
  Package,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  Shield,
  Smartphone,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { COMPANY_LOGO_URL, COMPANY_NAME, OWNER_NAME } from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { UserRole } from '../types';
import { compressImageFile, formatCurrency, formatDateTime, toDate } from '../utils/format';
import {
  resolveAddress,
  resolveCompanyName,
  resolveCustomerName,
  resolveFooterMessage,
  resolveInvoiceNotes,
  resolveOwnerName,
  resolveProductName,
  tr,
  translateStatus,
} from '../utils/i18n';
import { SafeImage } from './SafeImage';

export type SettingsTab = 'business' | 'upi' | 'staff' | 'devices';

function daysLeftFromDelete(deletedAtMs?: number, deleteExpiresAtMs?: number): number {
  const expiry =
    deleteExpiresAtMs || (deletedAtMs ? deletedAtMs + 10 * 24 * 60 * 60 * 1000 : Date.now());
  const diffDays = Math.ceil((expiry - Date.now()) / (24 * 60 * 60 * 1000));
  return Math.max(0, Math.min(10, diffDays));
}

function formatRemovedDmy(deletedAtMs?: number, fallback?: unknown): string {
  const dt = deletedAtMs ? new Date(deletedAtMs) : toDate(fallback as never);
  if (!dt) return '';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function SettingsView({ initialTab = 'business' }: { initialTab?: SettingsTab }) {
  const {
    business,
    businessSettings,
    upiSettings,
    userAccount,
    isAdmin,
    staffUsers,
    invites,
    devices,
    currentDeviceId,
    auditLogs,
    products,
    customers,
    bills,
    billItems,
    categories,
    theme,
    catalogLanguage,
    toggleTheme,
    setCatalogLanguage,
    updateBusinessProfile,
    updateBusinessSettings,
    updateUpiSettings,
    setUserMpin,
    disableUserMpin,
    createStaffInvite,
    revokeInvite,
    updateStaffAccount,
    revokeDeviceSession,
    restoreBill,
    purgeBill,
    restoreProduct,
    purgeProduct,
    pushToast,
  } = useApp();

  const lang = catalogLanguage;
  const { canInstall, isInstalled, installApp } = usePWAInstall();
  const verifyFileInputRef = useRef<HTMLInputElement | null>(null);
  const [showAuditLogs, setShowAuditLogs] = useState(false);

  // Business form
  const [bizName, setBizName] = useState(business?.name || COMPANY_NAME);
  const [proprietor, setProprietor] = useState(business?.proprietor || OWNER_NAME);
  const [phone, setPhone] = useState(business?.phone || '');
  const [gstin, setGstin] = useState(business?.gstin || '');
  const [address, setAddress] = useState(business?.address || '');
  const [billPrefix, setBillPrefix] = useState(business?.billPrefix || 'UCW-');
  const [nextBillNumber, setNextBillNumber] = useState(business?.nextBillNumber ?? 1);
  const [taxEnabled, setTaxEnabled] = useState(business?.taxEnabled ?? true);
  const [defaultTaxRate, setDefaultTaxRate] = useState(business?.defaultTaxRate ?? 18);
  const [logoUrl, setLogoUrl] = useState(business?.logoUrl || COMPANY_LOGO_URL);

  // UPI form
  const [upiId, setUpiId] = useState(upiSettings?.upiId || '');
  const [upiHolder, setUpiHolder] = useState(upiSettings?.accountHolderName || OWNER_NAME);
  const [upiDesc, setUpiDesc] = useState(upiSettings?.paymentDescription || '');
  const [upiQrPreview, setUpiQrPreview] = useState('');

  // Receipt & Messaging
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>(
    businessSettings?.paperWidth || '80mm',
  );
  const [fontSize, setFontSize] = useState<'sm' | 'md' | 'lg'>(
    businessSettings?.fontSize || 'md',
  );
  const [showLogo, setShowLogo] = useState(businessSettings?.showLogo ?? true);
  const [showThermalLogo, setShowThermalLogo] = useState(
    businessSettings?.showThermalLogo ?? true,
  );
  const [showQrCode, setShowQrCode] = useState(businessSettings?.showQrCode ?? true);
  const [footerMessage, setFooterMessage] = useState(businessSettings?.footerMessage || '');
  const [invoiceNotes, setInvoiceNotes] = useState(businessSettings?.invoiceNotes || '');
  const [whatsappEnabled, setWhatsappEnabled] = useState(
    businessSettings?.whatsappEnabled ?? true,
  );
  const [autoWhatsAppThankYou, setAutoWhatsAppThankYou] = useState(
    businessSettings?.autoWhatsAppThankYou ?? false,
  );
  const [smsEnabled, setSmsEnabled] = useState(businessSettings?.smsEnabled ?? true);
  const [smsSenderId, setSmsSenderId] = useState(businessSettings?.smsSenderId || 'USHACW');

  // Recycle bin tab
  const [trashTab, setTrashTab] = useState<'bills' | 'products'>('bills');
  const [backupVerifyResult, setBackupVerifyResult] = useState<{
    valid: boolean;
    exportedAt?: string;
    businessName?: string;
    productsCount: number;
    customersCount: number;
    billsCount: number;
  } | null>(null);

  // MPIN
  const [newMpin, setNewMpin] = useState('');

  // Invite form
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('cashier');
  const [invPhone, setInvPhone] = useState('');
  const [invCanEdit, setInvCanEdit] = useState(false);
  const [invCanCancel, setInvCanCancel] = useState(false);
  const [invCanReports, setInvCanReports] = useState(true);
  const [invCanProducts, setInvCanProducts] = useState(true);

  useEffect(() => {
    if (!business) return;
    setBizName(business.name);
    setProprietor(business.proprietor || OWNER_NAME);
    setPhone(business.phone || '');
    setGstin(business.gstin || '');
    setAddress(business.address || '');
    setBillPrefix(business.billPrefix || 'UCW-');
    setNextBillNumber(business.nextBillNumber ?? 1);
    setTaxEnabled(business.taxEnabled ?? true);
    setDefaultTaxRate(business.defaultTaxRate ?? 18);
    setLogoUrl(business.logoUrl || COMPANY_LOGO_URL);
  }, [business]);

  useEffect(() => {
    if (!upiSettings) return;
    setUpiId(upiSettings.upiId || '');
    setUpiHolder(upiSettings.accountHolderName || OWNER_NAME);
    setUpiDesc(upiSettings.paymentDescription || '');
  }, [upiSettings]);

  useEffect(() => {
    if (!businessSettings) return;
    setPaperWidth(businessSettings.paperWidth || '80mm');
    setFontSize(businessSettings.fontSize || 'md');
    setShowLogo(businessSettings.showLogo ?? true);
    setShowThermalLogo(businessSettings.showThermalLogo ?? true);
    setShowQrCode(businessSettings.showQrCode ?? true);
    setFooterMessage(businessSettings.footerMessage || '');
    setInvoiceNotes(businessSettings.invoiceNotes || '');
    setWhatsappEnabled(businessSettings.whatsappEnabled ?? true);
    setAutoWhatsAppThankYou(businessSettings.autoWhatsAppThankYou ?? false);
    setSmsEnabled(businessSettings.smsEnabled ?? true);
    setSmsSenderId(businessSettings.smsSenderId || 'USHACW');
  }, [businessSettings]);

  useEffect(() => {
    if (!upiId.trim()) {
      setUpiQrPreview('');
      return;
    }
    const uri = `upi://pay?pa=${encodeURIComponent(upiId.trim())}&pn=${encodeURIComponent(
      upiHolder.trim() || OWNER_NAME,
    )}&cu=INR`;
    QRCode.toDataURL(uri, { width: 180, margin: 1 })
      .then(setUpiQrPreview)
      .catch(() => setUpiQrPreview(''));
  }, [upiHolder, upiId]);

  const removedBills = useMemo(() => bills.filter((b) => b.isDeleted), [bills]);
  const removedProducts = useMemo(() => products.filter((p) => p.isDeleted), [products]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 360, 120000);
      setLogoUrl(dataUrl);
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Logo upload failed', 'లోగో అప్‌లోడ్ విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleDownloadBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      business,
      businessSettings,
      upiSettings,
      categories,
      products,
      customers,
      bills,
      billItems,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `usha-cement-work-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({
      type: 'success',
      title: tr(lang, 'JSON cloud backup downloaded', 'క్లౌడ్ బ్యాకప్ ఫైల్ డౌన్‌లోడ్ అయింది'),
    });
  };

  const handleVerifyBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        exportedAt?: string;
        business?: { name?: string };
        products?: unknown[];
        customers?: unknown[];
        bills?: unknown[];
      };
      const valid =
        typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray(parsed.products) &&
        Array.isArray(parsed.bills);
      setBackupVerifyResult({
        valid,
        exportedAt: parsed.exportedAt,
        businessName: parsed.business?.name,
        productsCount: Array.isArray(parsed.products) ? parsed.products.length : 0,
        customersCount: Array.isArray(parsed.customers) ? parsed.customers.length : 0,
        billsCount: Array.isArray(parsed.bills) ? parsed.bills.length : 0,
      });
      pushToast({
        type: valid ? 'success' : 'error',
        title: valid
          ? tr(lang, 'Backup file verified intact', 'బ్యాకప్ ఫైల్ సరైనదిగా నిర్ధారించబడింది')
          : tr(lang, 'Invalid backup format', 'బ్యాకప్ ఫైల్ ఫార్మాట్ తప్పుగా ఉంది'),
      });
    } catch {
      setBackupVerifyResult({
        valid: false,
        productsCount: 0,
        customersCount: 0,
        billsCount: 0,
      });
      pushToast({
        type: 'error',
        title: tr(lang, 'Could not parse JSON backup file', 'బ్యాకప్ ఫైల్‌ను చదవలేకపోయాము'),
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveAllSettings = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isAdmin) return;
    await updateBusinessProfile({
      name: bizName,
      proprietor,
      phone,
      gstin,
      address,
      billPrefix,
      nextBillNumber,
      taxEnabled,
      defaultTaxRate,
      logoUrl,
    });
    await updateBusinessSettings({
      paperWidth,
      fontSize,
      showLogo,
      showThermalLogo,
      showQrCode,
      footerMessage,
      invoiceNotes,
      whatsappEnabled,
      autoWhatsAppThankYou,
      smsEnabled,
      smsSenderId,
      catalogLanguage,
    });
  };

  const displayBizName = lang === 'te' ? resolveCompanyName(bizName, 'te') : bizName;
  const displayOwner = lang === 'te' ? resolveOwnerName(proprietor, 'te') : proprietor;
  const displayAddr = lang === 'te' ? resolveAddress(address, 'te') : address;
  const displayFooter = lang === 'te' ? resolveFooterMessage(footerMessage, 'te') : footerMessage;
  const displayNotes = lang === 'te' ? resolveInvoiceNotes(invoiceNotes, 'te') : invoiceNotes;

  return (
    <div className="space-y-5">
      {/* Business Settings (Directly opened, no duplicate tab card!) */}
      {initialTab === 'business' && (
        <div className="space-y-5 max-w-3xl">
          {/* Standalone App Status Card */}
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs flex items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isInstalled
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                    : 'bg-blue-100 text-[#1D4ED8] dark:bg-cyan-950/60 dark:text-cyan-400'
                }`}
              >
                {isInstalled ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Smartphone className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                  {isInstalled
                    ? tr(
                        lang,
                        'UCW Billing Standalone App Active',
                        'ఉషా సిమెంట్ వర్క్స్ యాప్ సిద్ధంగా ఉంది',
                      )
                    : tr(
                        lang,
                        'Install UCW Billing Standalone App',
                        'ఉషా సిమెంట్ వర్క్స్ యాప్‌ను ఇన్‌స్టాల్ చేయండి',
                      )}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {isInstalled
                    ? tr(
                        lang,
                        'Running as a separate standalone app on this device without browser bars.',
                        'ఈ డివైజ్‌లో పూర్తి-స్క్రీన్ యాప్‌గా నడుస్తోంది.',
                      )
                    : tr(
                        lang,
                        'Install on Android, iPhone, Windows, or Mac for instant full-screen billing.',
                        'ఆండ్రాయిడ్, ఐఫోన్, విండోస్ లేదా మ్యాక్‌లో పూర్తి-స్క్రీన్ బిల్లింగ్ కోసం ఇన్‌స్టాల్ చేయండి.',
                      )}
                </p>
              </div>
            </div>
            {canInstall && !isInstalled && (
              <button
                type="button"
                onClick={() => void installApp()}
                className="px-3.5 py-2 rounded-xl bg-[#0A2240] text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                {tr(lang, 'Install App', 'యాప్ ఇన్‌స్టాల్')}
              </button>
            )}
          </div>

          {/* Catalog & App Language Card */}
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
                  <Globe className="w-4 h-4 text-amber-700 dark:text-cyan-400" />
                  {tr(lang, 'App & Receipt Language', 'యాప్ & రసీదు భాష')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    lang,
                    'Switch all labels, placeholders, product names, A4 invoices, and thermal receipts dynamically.',
                    'యాప్‌లోని అన్ని పేర్లు, ప్లేస్‌హోల్డర్లు, వస్తువులు, A4 ఇన్‌వాయిస్‌లు మరియు థర్మల్ రసీదులను మార్చండి.',
                  )}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#FAF8F5] dark:bg-slate-800 border border-[#EAE2D7] dark:border-slate-700 text-[11px] font-bold text-[#0A2240] dark:text-cyan-300 shrink-0">
                {lang === 'te' ? 'తెలుగు' : 'EN'}
              </span>
            </div>

            <div
              role="group"
              aria-label={tr(lang, 'Select Application Language', 'యాప్ భాషను ఎంచుకోండి')}
              className="grid grid-cols-2 gap-2 p-1.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800/80"
            >
              <button
                type="button"
                aria-pressed={lang === 'en'}
                onClick={() => setCatalogLanguage('en')}
                className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
                }`}
              >
                {lang === 'en' && <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>English</span>
              </button>
              <button
                type="button"
                aria-pressed={lang === 'te'}
                onClick={() => setCatalogLanguage('te')}
                className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  lang === 'te'
                    ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
                }`}
              >
                {lang === 'te' && <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>తెలుగు (Telugu)</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveAllSettings} className="space-y-5">
            {/* Business Identity & Invoice Numbering */}
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Building2 className="w-4 h-4 text-amber-700 dark:text-cyan-400" />
                {tr(
                  lang,
                  'Business Identity & Invoice Numbering',
                  'వ్యాపార వివరాలు & ఇన్‌వాయిస్ నంబరింగ్',
                )}
              </h3>

              <div className="flex flex-wrap items-center gap-4">
                <SafeImage
                  src={logoUrl}
                  alt={displayBizName}
                  className="w-20 h-20 rounded-2xl object-cover border border-[#EAE2D7] bg-white"
                />
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {tr(lang, 'Business Seal / Logo', 'వ్యాపార లోగో / ముద్ర')}
                  </p>
                  {isAdmin && (
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold cursor-pointer hover:bg-slate-50">
                        <Upload className="w-3.5 h-3.5" />
                        {tr(lang, 'Upload Logo Image', 'లోగో అప్‌లోడ్')}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setLogoUrl(COMPANY_LOGO_URL)}
                        className="px-3 py-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        {tr(lang, 'Reset Default Seal', 'డిఫాల్ట్ లోగో')}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'Business Name *', 'వ్యాపార పేరు *')}
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={lang === 'te' && bizName === COMPANY_NAME ? displayBizName : bizName}
                    onChange={(e) => setBizName(e.target.value)}
                    placeholder={tr(lang, 'Enter business name', 'వ్యాపార పేరు నమోదు చేయండి')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'Proprietor Name', 'ప్రొప్రైటర్ పేరు')}
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={lang === 'te' && proprietor === OWNER_NAME ? displayOwner : proprietor}
                    onChange={(e) => setProprietor(e.target.value)}
                    placeholder={tr(lang, 'Enter proprietor name', 'ప్రొప్రైటర్ పేరు నమోదు చేయండి')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'Phone Number', 'ఫోన్ నంబర్')}
                  </label>
                  <input
                    type="tel"
                    disabled={!isAdmin}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={tr(lang, '+91 98765 43210', '+91 ఫోన్ నంబర్')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'GSTIN (Optional)', 'జీఎస్‌టీఐఎన్ (ఐచ్ఛికం)')}
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder={tr(lang, '37AAAAA0000A1Z5', '37AAAAA0000A1Z5 (జీఎస్‌టీ నంబర్)')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'Invoice Prefix', 'ఇన్‌వాయిస్ ప్రిఫిక్స్')}
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={billPrefix}
                    onChange={(e) => setBillPrefix(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'Next Bill Number', 'తదుపరి బిల్ నంబర్')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={!isAdmin}
                    value={nextBillNumber}
                    onChange={(e) => setNextBillNumber(Math.max(1, Number(e.target.value || 1)))}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'Default GST (%)', 'డిఫాల్ట్ జీఎస్‌టీ (%)')}
                  </label>
                  <input
                    type="number"
                    disabled={!isAdmin}
                    value={defaultTaxRate}
                    onChange={(e) => setDefaultTaxRate(Number(e.target.value || 0))}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono-num"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isAdmin}
                      checked={taxEnabled}
                      onChange={(e) => setTaxEnabled(e.target.checked)}
                    />
                    {tr(lang, 'Enable GST Calculation on New Bills', 'కొత్త బిల్లులపై జీఎస్‌టీ అమలు చేయండి')}
                  </label>
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Yard / Shop Address', 'యార్డ్ / షాప్ చిరునామా')}
                </label>
                <textarea
                  rows={2}
                  disabled={!isAdmin}
                  value={lang === 'te' && address.includes('Usha Cement Work Yard') ? displayAddr : address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                />
              </div>
            </div>

            {/* Thermal Printer & Receipt Customization */}
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-xs space-y-4 text-xs">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Printer className="w-4 h-4 text-amber-700 dark:text-cyan-400" />
                {tr(lang, 'Thermal Printer & Receipt Customization', 'థర్మల్ ప్రింటర్ & రసీదు సెట్టింగ్స్')}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'Thermal Paper Width', 'థర్మల్ పేపర్ వెడల్పు')}
                  </label>
                  <select
                    disabled={!isAdmin}
                    value={paperWidth}
                    onChange={(e) => setPaperWidth(e.target.value as '58mm' | '80mm')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                  >
                    <option value="80mm">
                      {tr(lang, '80mm Standard POS Thermal', '80మిమీ స్టాండర్డ్ థర్మల్')}
                    </option>
                    <option value="58mm">
                      {tr(lang, '58mm Compact POS Thermal', '58మిమీ కాంపాక్ట్ థర్మల్')}
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-500 mb-1">
                    {tr(lang, 'Receipt Font Density', 'రసీదు అక్షర పరిమాణం')}
                  </label>
                  <select
                    disabled={!isAdmin}
                    value={fontSize}
                    onChange={(e) => setFontSize(e.target.value as 'sm' | 'md' | 'lg')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                  >
                    <option value="sm">{tr(lang, 'Compact', 'చిన్నది')}</option>
                    <option value="md">{tr(lang, 'Standard', 'సాధారణ')}</option>
                    <option value="lg">{tr(lang, 'Large', 'పెద్దది')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Receipt Thank-You Footer', 'రసీదు ధన్యవాద సందేశం')}
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={lang === 'te' ? displayFooter : footerMessage}
                  onChange={(e) => setFooterMessage(e.target.value)}
                  placeholder={tr(
                    lang,
                    'Thank you for choosing Usha Cement Work! Visit Again.',
                    'ఉషా సిమెంట్ వర్క్స్‌ను ఎంచుకున్నందుకు ధన్యవాదాలు! మళ్ళీ విచ్చేయండి.',
                  )}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'A4 Invoice Terms / Notes', 'A4 ఇన్‌వాయిస్ నియమాలు / గమనికలు')}
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={lang === 'te' ? displayNotes : invoiceNotes}
                  onChange={(e) => setInvoiceNotes(e.target.value)}
                  placeholder={tr(
                    lang,
                    'Goods once sold will be taken back only under yard condition terms.',
                    'ఒకసారి విక్రయించిన సరుకు 7 రోజులలోపు మాత్రమే మార్చబడును.',
                  )}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                />
              </div>

              <label className="flex items-start justify-between gap-3 p-4 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800/60 cursor-pointer">
                <div>
                  <p className="font-bold text-[#0A2240] dark:text-white">
                    {tr(lang, 'Print Business Logo on Thermal Receipts', 'థర్మల్ రసీదుపై లోగో ప్రింట్ చేయండి')}
                  </p>
                  <p className="text-slate-500 mt-0.5 leading-relaxed">
                    {tr(
                      lang,
                      'Turn off to skip logo printing on 58mm / 80mm thermal receipts and improve print speed.',
                      'వేగవంతమైన ప్రింటింగ్ కోసం 58మిమీ / 80మిమీ థర్మల్ రసీదుపై లోగోను ఆఫ్ చేయవచ్చు.',
                    )}
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={showThermalLogo}
                  onChange={(e) => setShowThermalLogo(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#0A2240]"
                />
              </label>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={showQrCode}
                    onChange={(e) => setShowQrCode(e.target.checked)}
                  />
                  {tr(lang, 'Show Payment/Portal QR Code', 'రసీదుపై క్యూఆర్ కోడ్ చూపు')}
                </label>
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={whatsappEnabled}
                    onChange={(e) => setWhatsappEnabled(e.target.checked)}
                  />
                  {tr(lang, 'Enable WhatsApp Sharing', 'వాట్సాప్ షేరింగ్')}
                </label>
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={smsEnabled}
                    onChange={(e) => setSmsEnabled(e.target.checked)}
                  />
                  {tr(lang, 'Enable SMS Alerts', 'SMS అలర్ట్‌లు')}
                </label>
              </div>
            </div>

            {/* Auto-Send WhatsApp Thank You Card */}
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-5 shadow-xs space-y-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                    {tr(lang, 'Auto-Send WhatsApp Thank You', 'ఆటో వాట్సాప్ ధన్యవాద సందేశం')}
                  </h3>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {tr(
                      lang,
                      'When enabled, saving a new invoice automatically triggers a preview of the Thank You message (with your business name & bill link) so you can confirm sending via WhatsApp.',
                      'కొత్త బిల్ సేవ్ చేసిన వెంటనే కస్టమర్‌కు వాట్సాప్‌లో ధన్యవాద సందేశం మరియు బిల్ లింక్ పంపడానికి ప్రివ్యూ చూపుతుంది.',
                    )}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                    autoWhatsAppThankYou
                      ? 'bg-emerald-200/80 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {autoWhatsAppThankYou
                    ? tr(lang, 'Enabled', 'ఆన్ ఉంది')
                    : tr(lang, 'Disabled', 'ఆఫ్ ఉంది')}
                </span>
              </div>

              <button
                type="button"
                disabled={!isAdmin}
                onClick={() => setAutoWhatsAppThankYou((v) => !v)}
                aria-pressed={autoWhatsAppThankYou}
                className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors cursor-pointer ${
                  autoWhatsAppThankYou ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                    autoWhatsAppThankYou ? 'translate-x-7' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Cloud Data Backup & Verification */}
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Cloud Data Backup & Verification', 'క్లౌడ్ డేటా బ్యాకప్ & తనిఖీ')}
              </h3>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-semibold hover:border-cyan-500 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {tr(lang, 'Export Full JSON Cloud Backup', 'పూర్తి క్లౌడ్ బ్యాకప్ డౌన్‌లోడ్')}
                </button>
                <button
                  type="button"
                  onClick={() => verifyFileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-semibold hover:border-cyan-500 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  {tr(lang, 'Verify Backup File', 'బ్యాకప్ ఫైల్ తనిఖీ చేయండి')}
                </button>
                <input
                  ref={verifyFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleVerifyBackupFile}
                  className="hidden"
                />
              </div>

              {backupVerifyResult && (
                <div
                  className={`p-3 rounded-xl border ${
                    backupVerifyResult.valid
                      ? 'border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                      : 'border-rose-200 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {backupVerifyResult.valid ? (
                    <p>
                      {tr(lang, 'Verified intact backup for', 'సరైన బ్యాకప్ నిర్ధారించబడింది:')}{' '}
                      <strong>
                        {resolveCompanyName(backupVerifyResult.businessName || bizName, lang)}
                      </strong>
                      : {backupVerifyResult.productsCount}{' '}
                      {tr(lang, 'products', 'వస్తువులు')}, {backupVerifyResult.customersCount}{' '}
                      {tr(lang, 'customers', 'కస్టమర్లు')}, {backupVerifyResult.billsCount}{' '}
                      {tr(lang, 'bills', 'బిల్లులు')}.
                    </p>
                  ) : (
                    <p>
                      {tr(
                        lang,
                        'Backup verification failed: invalid or corrupted JSON file.',
                        'బ్యాకప్ తనిఖీ విఫలమైంది: ఫైల్ సరైనది కాదు.',
                      )}
                    </p>
                  )}
                </div>
              )}
            </div>

            {isAdmin && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs sm:text-sm font-bold shadow-md hover:bg-[#1D4ED8] cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {tr(lang, 'Save & Sync All Settings', 'అన్ని సెట్టింగ్స్ సేవ్ & సింక్ చేయండి')}
                </button>
              </div>
            )}
          </form>

          {/* Compact Security (MPIN) & Theme Card */}
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-700 dark:text-cyan-400" />
                {tr(lang, 'Security (MPIN) & Theme', 'భద్రత (MPIN) & థీమ్')}
              </h3>
              <button
                type="button"
                onClick={toggleTheme}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                {theme === 'dark'
                  ? tr(lang, 'Theme: Midnight Black', 'థీమ్: డార్క్ మోడ్')
                  : tr(lang, 'Theme: Light Sandstone', 'థీమ్: లైట్ మోడ్')}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newMpin}
                onChange={(e) => setNewMpin(e.target.value.replace(/\D/g, ''))}
                placeholder={tr(lang, 'Enter 4–6 digit MPIN', '4–6 అంకెల MPIN నమోదు చేయండి')}
                className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
              />
              <button
                type="button"
                disabled={newMpin.length < 4}
                onClick={async () => {
                  await setUserMpin(newMpin);
                  setNewMpin('');
                }}
                className="px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {tr(lang, 'Save MPIN', 'MPIN సేవ్')}
              </button>
              {userAccount?.mpinEnabled && (
                <button
                  type="button"
                  onClick={() => void disableUserMpin()}
                  className="px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 font-semibold cursor-pointer"
                >
                  {tr(lang, 'Disable MPIN', 'MPIN తీసివేయి')}
                </button>
              )}
            </div>
          </div>

          {/* Removed Bills & Products 10-Day Recycle Bin */}
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-600" />
                {tr(lang, 'Removed Bills & Products', 'తొలగించిన బిల్లులు & వస్తువులు')}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {tr(
                  lang,
                  'Deleted bills and products stay here for 10 days so you can restore them anytime, then auto-delete permanently.',
                  'తొలగించిన బిల్లులు మరియు వస్తువులు 10 రోజుల వరకు ఇక్కడ ఉంటాయి. అవసరమైతే తిరిగి పునరుద్ధరించవచ్చు.',
                )}
              </p>
            </div>

            <div className="grid grid-cols-2 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800 p-1 border border-[#EAE2D7] dark:border-slate-700 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTrashTab('bills')}
                className={`py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer ${
                  trashTab === 'bills'
                    ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                {tr(lang, 'Removed Bills', 'తొలగించిన బిల్లులు')} ({removedBills.length})
              </button>
              <button
                type="button"
                onClick={() => setTrashTab('products')}
                className={`py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer ${
                  trashTab === 'products'
                    ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                {tr(lang, 'Removed Products', 'తొలగించిన వస్తువులు')} ({removedProducts.length})
              </button>
            </div>

            {trashTab === 'bills' ? (
              removedBills.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  {tr(
                    lang,
                    'No removed bills in the 10-day recycle bin.',
                    '10-రోజుల ట్రాష్‌లో తొలగించిన బిల్లులు లేవు.',
                  )}
                </p>
              ) : (
                <div className="space-y-3">
                  {removedBills.map((b) => {
                    const daysLeft = daysLeftFromDelete(b.deletedAtMs, b.deleteExpiresAtMs);
                    const removedOn = formatRemovedDmy(b.deletedAtMs, b.deletedAt);
                    return (
                      <div
                        key={b.id}
                        className="p-4 rounded-xl border border-[#EAE2D7] dark:border-slate-800 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-[#0A2240] dark:text-white font-mono-num">
                            {b.billNumber}
                          </span>
                          <span className="font-bold text-sm text-amber-700 dark:text-amber-400 font-mono-num">
                            {formatCurrency(b.grandTotal)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                            {daysLeft} {tr(lang, 'days left', 'రోజులు మిగిలాయి')}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {resolveCustomerName(b.customerName, lang)}
                          {b.customerMobile ? ` · ${b.customerMobile}` : ''}
                        </p>
                        <p className="text-slate-500 leading-relaxed">
                          {tr(lang, 'Removed', 'తొలగించబడింది')}{' '}
                          {removedOn ? `${tr(lang, 'on', 'తేదీ')} ${removedOn} ` : ''}
                          {b.deletedByName ? `${tr(lang, 'by', 'ద్వారా')} ${b.deletedByName}` : ''}
                          {b.itemsSummary ? ` · ${b.itemsSummary}` : ''}
                        </p>
                        {isAdmin && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => void restoreBill(b.id)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {tr(lang, 'Restore', 'పునరుద్ధరించు')}
                            </button>
                            <button
                              type="button"
                              onClick={() => void purgeBill(b.id)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {tr(lang, 'Delete Permanently', 'శాశ్వతంగా తొలగించు')}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : removedProducts.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                {tr(
                  lang,
                  'No removed products in the 10-day recycle bin.',
                  '10-రోజుల ట్రాష్‌లో తొలగించిన వస్తువులు లేవు.',
                )}
              </p>
            ) : (
              <div className="space-y-3">
                {removedProducts.map((p) => {
                  const daysLeft = daysLeftFromDelete(p.deletedAtMs, p.deleteExpiresAtMs);
                  const removedOn = formatRemovedDmy(p.deletedAtMs, p.deletedAt);
                  return (
                    <div
                      key={p.id}
                      className="p-4 rounded-xl border border-[#EAE2D7] dark:border-slate-800 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[#0A2240] dark:text-white">
                          {resolveProductName(p, products, lang)}
                        </span>
                        <span className="font-mono text-slate-500">{p.productCode}</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                          {daysLeft} {tr(lang, 'days left', 'రోజులు మిగిలాయి')}
                        </span>
                      </div>
                      <p className="text-slate-500">
                        {tr(lang, 'Removed', 'తొలగించబడింది')}{' '}
                        {removedOn ? `${tr(lang, 'on', 'తేదీ')} ${removedOn} ` : ''}
                        {p.deletedByName ? `${tr(lang, 'by', 'ద్వారా')} ${p.deletedByName}` : ''} ·{' '}
                        {tr(lang, 'Price:', 'ధర:')} {formatCurrency(p.sellingPrice)}
                      </p>
                      {isAdmin && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void restoreProduct(p.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {tr(lang, 'Restore', 'పునరుద్ధరించు')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void purgeProduct(p.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {tr(lang, 'Delete Permanently', 'శాశ్వతంగా తొలగించు')}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Admin Collapsible Audit Logs */}
          {isAdmin && (
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => setShowAuditLogs((s) => !s)}
                className="w-full px-5 py-4 flex items-center justify-between text-xs font-bold text-[#0A2240] dark:text-white cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-700 dark:text-cyan-400" />
                  {tr(lang, 'Activity & Audit Logs', 'యాక్టివిటీ & ఆడిట్ లాగ్‌లు')} (
                  {auditLogs.length})
                </span>
                {showAuditLogs ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {showAuditLogs && (
                <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500">
                      <tr>
                        <th className="py-3 px-4">{tr(lang, 'Timestamp', 'సమయం')}</th>
                        <th className="py-3 px-4">{tr(lang, 'Actor', 'యూజర్')}</th>
                        <th className="py-3 px-4">{tr(lang, 'Action', 'చర్య')}</th>
                        <th className="py-3 px-4">{tr(lang, 'Summary', 'సారాంశం')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {auditLogs.slice(0, 50).map((a) => (
                        <tr key={a.id}>
                          <td className="py-2.5 px-4 text-slate-400">{formatDateTime(a.createdAt)}</td>
                          <td className="py-2.5 px-4 font-semibold">{a.actorName || a.actorEmail}</td>
                          <td className="py-2.5 px-4 font-mono">{a.action}</td>
                          <td className="py-2.5 px-4">{a.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* UPI Settings */}
      {initialTab === 'upi' && isAdmin && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cleaned = upiId.trim();
            if (cleaned && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/.test(cleaned)) {
              pushToast({
                type: 'error',
                title: tr(lang, 'Invalid UPI ID format', 'తప్పు యూపీఐ ఐడి'),
                message: tr(
                  lang,
                  'Please enter a full UPI handle such as 9876543210@ybl or name@okicici.',
                  'దయచేసి 9876543210@ybl లేదా name@okicici లాంటి పూర్తి UPI ID నమోదు చేయండి.',
                ),
              });
              return;
            }
            await updateUpiSettings({
              upiId: cleaned,
              accountHolderName: upiHolder,
              businessName: bizName,
              paymentDescription: upiDesc,
              activeMode: 'generated',
            });
          }}
          className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-xs max-w-2xl grid grid-cols-1 sm:grid-cols-12 gap-6"
        >
          <div className="sm:col-span-7 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
              {tr(lang, 'Owner UPI ID & Dynamic Due QR', 'యజమాని యూపీఐ & బాకీ క్యూఆర్')}
            </h3>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {tr(
                lang,
                'Used automatically on all due bills, thermal slips, and customer WhatsApp pay links (PhonePe, GPay, Paytm).',
                'అన్ని బాకీ బిల్లులు, థర్మల్ స్లిప్‌లు మరియు కస్టమర్ వాట్సాప్ పేమెంట్ లింక్‌లపై ఉపయోగించబడుతుంది.',
              )}
            </p>
            <div>
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(lang, 'Merchant UPI ID (or PhonePe Number + Handle)', 'వ్యాపారి యూపీఐ ఐడి')}
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value.replace(/\s+/g, ''))}
                placeholder={tr(lang, '9876543210@ybl or name@okicici', '9876543210@ybl లేదా మీ-యూపీఐ@okicici')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
              {/^\d{10}$/.test(upiId.trim()) && (
                <div className="mt-1.5 space-y-1">
                  <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    {tr(
                      lang,
                      'Tap your UPI app suffix to complete the handle:',
                      'పూర్తి UPI ID కోసం మీ యాప్‌ను ఎంచుకోండి:',
                    )}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { suffix: '@ybl', label: 'PhonePe (@ybl)' },
                      { suffix: '@ibl', label: 'PhonePe (@ibl)' },
                      { suffix: '@okicici', label: 'GPay (@okicici)' },
                      { suffix: '@paytm', label: 'Paytm (@paytm)' },
                    ].map((opt) => (
                      <button
                        key={opt.suffix}
                        type="button"
                        onClick={() => setUpiId(`${upiId.trim()}${opt.suffix}`)}
                        className="px-2 py-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-[10px] font-bold text-amber-900 dark:text-amber-300 cursor-pointer"
                      >
                        + {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div>
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(lang, 'Account Holder Name', 'ఖాతాదారుని పేరు')}
              </label>
              <input
                type="text"
                value={lang === 'te' && upiHolder === OWNER_NAME ? displayOwner : upiHolder}
                onChange={(e) => setUpiHolder(e.target.value)}
                placeholder={tr(lang, 'Account holder name', 'ఖాతాదారుని పేరు')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(lang, 'Payment Note', 'చెల్లింపు గమనిక')}
              </label>
              <input
                type="text"
                value={upiDesc}
                onChange={(e) => setUpiDesc(e.target.value)}
                placeholder={tr(lang, 'Usha Cement Work Invoice', 'ఉషా సిమెంట్ వర్క్స్ బిల్')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
            >
              {tr(lang, 'Save & Sync UPI to All Due Links', 'యూపీఐ సేవ్ & బాకీ లింకులకు సింక్')}
            </button>
          </div>
          <div className="sm:col-span-5 flex flex-col items-center justify-center p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            {upiQrPreview ? (
              <>
                <img src={upiQrPreview} alt="UPI QR" className="w-40 h-40 rounded-xl bg-white p-1" />
                <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-2 break-all text-center">
                  {upiId}
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-400 text-center">
                {tr(
                  lang,
                  'Enter your UPI ID to preview live customer QR',
                  'క్యూఆర్ కోడ్ చూడటానికి మీ యూపీఐ ఐడిని నమోదు చేయండి',
                )}
              </p>
            )}
          </div>
        </form>
      )}

      {/* Staff & Permissions */}
      {initialTab === 'staff' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!invEmail.trim() || !invName.trim()) return;
              await createStaffInvite({
                email: invEmail,
                displayName: invName,
                role: invRole,
                phoneNumber: invPhone,
                canEditBills: invCanEdit,
                canCancelBills: invCanCancel,
                canViewReports: invCanReports,
                canManageProducts: invCanProducts,
              });
              setInvEmail('');
              setInvName('');
              setInvPhone('');
            }}
            className="lg:col-span-5 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-3 h-fit text-xs"
          >
            <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-cyan-500" />
              {tr(lang, 'Invite Staff Member (Google Sign-In)', 'సిబ్బందిని ఆహ్వానించండి (గూగుల్ సైన్-ఇన్)')}
            </h3>
            <input
              type="email"
              required
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              placeholder={tr(lang, 'Staff Google Email *', 'సిబ్బంది గూగుల్ ఇమెయిల్ *')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              required
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              placeholder={tr(lang, 'Staff Name *', 'సిబ్బంది పేరు *')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as UserRole)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="cashier">{tr(lang, 'Cashier / Staff', 'క్యాషియర్ / సిబ్బంది')}</option>
                <option value="admin">{tr(lang, 'Co-Admin', 'సహ-అడ్మిన్')}</option>
              </select>
              <input
                type="tel"
                value={invPhone}
                onChange={(e) => setInvPhone(e.target.value)}
                placeholder={tr(lang, 'Phone (optional)', 'ఫోన్ (ఐచ్ఛికం)')}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={invCanProducts}
                  onChange={(e) => setInvCanProducts(e.target.checked)}
                />
                {tr(lang, 'Can manage products & stock', 'వస్తువులు & స్టాక్ నిర్వహించవచ్చు')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={invCanReports}
                  onChange={(e) => setInvCanReports(e.target.checked)}
                />
                {tr(lang, 'Can view reports', 'రిపోర్టులు చూడవచ్చు')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={invCanCancel}
                  onChange={(e) => setInvCanCancel(e.target.checked)}
                />
                {tr(lang, 'Can cancel bills', 'బిల్లులు రద్దు చేయవచ్చు')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={invCanEdit}
                  onChange={(e) => setInvCanEdit(e.target.checked)}
                />
                {tr(lang, 'Can edit bills directly', 'బిల్లులను నేరుగా సవరించవచ్చు')}
              </label>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold cursor-pointer"
            >
              {tr(lang, 'Send Staff Invite', 'ఆహ్వానం పంపండి')}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-3">
              <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Authorized Accounts', 'అధీకృత ఖాతాలు')} ({staffUsers.length})
              </h4>
              {staffUsers.map((u) => (
                <div
                  key={u.uid}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{u.displayName}</p>
                    <p className="text-slate-400">
                      {u.email} · {translateStatus(u.role, lang)} ({translateStatus(u.status, lang)})
                    </p>
                  </div>
                  {u.uid !== userAccount?.uid && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void updateStaffAccount(u.uid, {
                            status: u.status === 'active' ? 'disabled' : 'active',
                          })
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                      >
                        {u.status === 'active'
                          ? tr(lang, 'Disable', 'నిలిపివేయి')
                          : tr(lang, 'Activate', 'యాక్టివేట్')}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-2">
              <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Invitations', 'ఆహ్వానాలు')} ({invites.length})
              </h4>
              {invites.map((inv) => (
                <div
                  key={inv.id}
                  className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {inv.displayName} ({inv.email})
                    </p>
                    <p className="text-slate-400">
                      {translateStatus(inv.role, lang)} · {tr(lang, 'Status:', 'స్థితి:')}{' '}
                      {translateStatus(inv.status, lang)}
                    </p>
                  </div>
                  {inv.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => void revokeInvite(inv.id)}
                      className="text-rose-600 font-semibold cursor-pointer"
                    >
                      {tr(lang, 'Revoke', 'రద్దు చేయి')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Devices */}
      {initialTab === 'devices' && (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-3 max-w-3xl">
          <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
            {tr(lang, 'Authorized Devices', 'అధీకృత డివైజ్‌లు')} ({devices.length})
          </h3>
          {devices.map((d) => (
            <div
              key={d.id}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {d.deviceName}{' '}
                  {d.id === currentDeviceId ? tr(lang, '(This Device)', '(ఈ డివైజ్)') : ''}
                </p>
                <p className="text-slate-400">
                  {d.userName || d.userEmail} · {tr(lang, 'Last active', 'చివరి సారి:')}{' '}
                  {formatDateTime(d.lastActiveAt)} ·{' '}
                  <span
                    className={
                      d.status === 'authorized'
                        ? 'text-emerald-600 font-semibold'
                        : 'text-rose-600 font-semibold'
                    }
                  >
                    {lang === 'te'
                      ? translateStatus(d.status, 'te')
                      : d.status.toUpperCase()}
                  </span>
                </p>
              </div>
              {isAdmin && d.id !== currentDeviceId && (
                <button
                  type="button"
                  onClick={() => void revokeDeviceSession(d.id, d.status === 'authorized')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                >
                  {d.status === 'authorized'
                    ? tr(lang, 'Revoke Device', 'డివైజ్ రద్దు చేయి')
                    : tr(lang, 'Restore Device', 'డివైజ్ పునరుద్ధరించు')}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
