import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Monitor,
  Moon,
  Package,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Save,
  Shield,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  BOOT_ADMIN_EMAIL,
  COMPANY_LOGO_URL,
  COMPANY_NAME,
  OWNER_NAME,
} from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import type { PaymentMethod, UserRole } from '../types';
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
import {
  type QrJsQrVerificationResult,
  buildUpiQrUri,
  isLikelyPersonalVpa,
  isValidUpiId,
  verifyQrImageWithJsQr,
} from '../utils/upi';
import {
  decryptDataE2EE,
  encryptDataE2EE,
  isE2EEEnvelope,
  stripDangerousKeys,
} from '../utils/e2ee';
import { PWAInstallButton } from './PWAInstallButton';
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
    setTheme,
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
  const verifyFileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [e2eePassphrase, setE2eePassphrase] = useState('');
  const [showE2eePass, setShowE2eePass] = useState(false);
  const [encryptingBackup, setEncryptingBackup] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Business form
  const [bizName, setBizName] = useState(business?.name || COMPANY_NAME);
  const [proprietor, setProprietor] = useState(business?.proprietor || OWNER_NAME);
  const [phone, setPhone] = useState(business?.phone || '');
  const [address, setAddress] = useState(business?.address || '');
  const [billPrefix, setBillPrefix] = useState(business?.billPrefix || 'UCW-');
  const [nextBillNumber, setNextBillNumber] = useState(business?.nextBillNumber ?? 1);
  const [logoUrl, setLogoUrl] = useState(business?.logoUrl || COMPANY_LOGO_URL);

  // UPI form
  const [upiId, setUpiId] = useState(upiSettings?.upiId || '');
  const [showUpiId, setShowUpiId] = useState(false);
  const [upiHolder, setUpiHolder] = useState(upiSettings?.accountHolderName || OWNER_NAME);
  const [upiBusinessName, setUpiBusinessName] = useState(
    upiSettings?.businessName || business?.name || COMPANY_NAME,
  );
  const [upiDesc, setUpiDesc] = useState(upiSettings?.paymentDescription || '');
  const [upiActiveMode, setUpiActiveMode] = useState<'generated' | 'uploaded'>(
    upiSettings?.activeMode || 'generated',
  );
  const [upiEnabled, setUpiEnabled] = useState<boolean>(upiSettings?.upiEnabled ?? true);
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState<PaymentMethod>(
    upiSettings?.defaultPaymentMethod || 'Cash',
  );
  const [uploadedQrDataUrl, setUploadedQrDataUrl] = useState(
    upiSettings?.uploadedQrDataUrl || '',
  );
  const [upiQrPreview, setUpiQrPreview] = useState('');
  const [jsQrVerify, setJsQrVerify] = useState<QrJsQrVerificationResult | null>(null);
  const [jsQrChecking, setJsQrChecking] = useState(false);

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
  const [publicAppUrl, setPublicAppUrl] = useState(businessSettings?.publicAppUrl || '');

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

  // Staff invitation form (Google Sign-In)
  const [invEmail, setInvEmail] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [invName, setInvName] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('staff');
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
    setAddress(business.address || '');
    setBillPrefix(business.billPrefix || 'UCW-');
    setNextBillNumber(business.nextBillNumber ?? 1);
    setLogoUrl(business.logoUrl || COMPANY_LOGO_URL);
  }, [business]);

  useEffect(() => {
    if (!upiSettings) return;
    setUpiId(upiSettings.upiId || '');
    setUpiHolder(upiSettings.accountHolderName || OWNER_NAME);
    setUpiBusinessName(upiSettings.businessName || business?.name || COMPANY_NAME);
    setUpiDesc(upiSettings.paymentDescription || '');
    setUpiActiveMode(upiSettings.activeMode || 'generated');
    setUpiEnabled(upiSettings.upiEnabled ?? true);
    setDefaultPaymentMethod(upiSettings.defaultPaymentMethod || 'Cash');
    setUploadedQrDataUrl(upiSettings.uploadedQrDataUrl || '');
  }, [business?.name, upiSettings]);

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
    setPublicAppUrl(businessSettings.publicAppUrl || '');
  }, [businessSettings]);

  useEffect(() => {
    if (!upiId.trim() || !upiEnabled) {
      setUpiQrPreview('');
      return;
    }
    const uri = buildUpiQrUri({
      upiId,
      businessName: upiBusinessName.trim() || COMPANY_NAME,
      payeeName: upiHolder.trim() || upiBusinessName.trim() || COMPANY_NAME,
      note: upiDesc.trim() || 'Invoice Payment',
    });
    if (!uri) {
      setUpiQrPreview('');
      return;
    }
    QRCode.toDataURL(uri, { width: 240, margin: 2, errorCorrectionLevel: 'M' })
      .then(setUpiQrPreview)
      .catch(() => setUpiQrPreview(''));
  }, [upiBusinessName, upiDesc, upiEnabled, upiHolder, upiId]);

  // Run real jsQR pixel-decode verification on whichever QR preview is active (Dynamic or Uploaded Standee)
  useEffect(() => {
    const activePreviewImg =
      upiActiveMode === 'uploaded' && uploadedQrDataUrl ? uploadedQrDataUrl : upiQrPreview;
    if (!upiEnabled || !activePreviewImg) {
      setJsQrVerify(null);
      setJsQrChecking(false);
      return;
    }
    let cancelled = false;
    setJsQrChecking(true);
    void verifyQrImageWithJsQr(activePreviewImg).then((res) => {
      if (!cancelled) {
        setJsQrVerify(res);
        setJsQrChecking(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [upiActiveMode, upiEnabled, upiQrPreview, uploadedQrDataUrl]);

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

  const handleMerchantQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const MAX_QR_BYTES = 400 * 1024; // 400 KB limit
      let dataUrl: string;
      if (file.size <= MAX_QR_BYTES) {
        dataUrl = await compressImageFile(file, 560, MAX_QR_BYTES);
      } else {
        dataUrl = await compressImageFile(file, 480, 320 * 1024);
      }
      if (dataUrl.length > 410000) {
        throw new Error(
          tr(
            lang,
            'Uploaded QR image must be under 400 KB. Please choose a smaller or cropped QR image.',
            'అప్‌లోడ్ చేసే QR చిత్రం 400 KB కంటే తక్కువగా ఉండాలి.',
          ),
        );
      }
      setUploadedQrDataUrl(dataUrl);
      setUpiActiveMode('uploaded');
      pushToast({
        type: 'success',
        title: tr(lang, 'Merchant QR image loaded — tap Save to sync', 'మర్చంట్ QR లోడ్ అయింది — సేవ్ నొక్కండి'),
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'QR upload failed', 'QR అప్‌లోడ్ విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      e.target.value = '';
    }
  };

  const buildBackupPayload = (includeHiddenUpi = false) => ({
    exportedAt: new Date().toISOString(),
    business,
    businessSettings,
    upiSettings: upiSettings
      ? {
          ...upiSettings,
          upiId: includeHiddenUpi ? upiSettings.upiId : '',
        }
      : null,
    categories,
    products,
    customers,
    bills,
    billItems,
  });

  const handleDownloadBackup = () => {
    const payload = buildBackupPayload();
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

  const handleDownloadEncryptedBackup = async () => {
    const pass = e2eePassphrase.trim();
    if (pass.length < 6) {
      pushToast({
        type: 'error',
        title: tr(
          lang,
          'Enter a secret passphrase (min 6 characters) to encrypt',
          'ఎన్‌క్రిప్ట్ చేయడానికి కనీసం 6 అక్షరాల రహస్య పాస్‌ఫ్రేజ్ నమోదు చేయండి',
        ),
      });
      return;
    }
    setEncryptingBackup(true);
    try {
      const payload = buildBackupPayload();
      const envelope = await encryptDataE2EE(JSON.stringify(payload), pass);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/octet-stream',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `usha-cement-work-e2ee-${new Date().toISOString().slice(0, 10)}.ucw.enc`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast({
        type: 'success',
        title: tr(
          lang,
          'AES-256-GCM Encrypted Backup Downloaded',
          'AES-256-GCM ఎన్‌క్రిప్టెడ్ బ్యాకప్ డౌన్‌లోడ్ అయింది',
        ),
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Encryption failed', 'ఎన్‌క్రిప్షన్ విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setEncryptingBackup(false);
    }
  };

  const handleVerifyBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rawParsed = stripDangerousKeys(JSON.parse(text) as Record<string, unknown>);
      let parsed: {
        exportedAt?: string;
        business?: { name?: string };
        products?: unknown[];
        customers?: unknown[];
        bills?: unknown[];
      };

      if (isE2EEEnvelope(rawParsed)) {
        if (!e2eePassphrase.trim()) {
          setBackupVerifyResult({
            valid: false,
            productsCount: 0,
            customersCount: 0,
            billsCount: 0,
          });
          pushToast({
            type: 'error',
            title: tr(
              lang,
              'Enter your encryption passphrase above to verify this .ucw.enc file',
              'ఈ .ucw.enc ఫైల్‌ను తనిఖీ చేయడానికి పైన మీ పాస్‌ఫ్రేజ్ నమోదు చేయండి',
            ),
          });
          return;
        }
        const decryptedText = await decryptDataE2EE(rawParsed, e2eePassphrase);
        parsed = stripDangerousKeys(JSON.parse(decryptedText) as typeof parsed);
      } else {
        parsed = rawParsed as typeof parsed;
      }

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
    } catch (err) {
      setBackupVerifyResult({
        valid: false,
        productsCount: 0,
        customersCount: 0,
        billsCount: 0,
      });
      pushToast({
        type: 'error',
        title: tr(lang, 'Backup verification failed', 'బ్యాకప్ తనిఖీ విఫలమైంది'),
        message: err instanceof Error ? err.message : undefined,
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
      gstin: '',
      address,
      billPrefix,
      nextBillNumber,
      taxEnabled: false,
      defaultTaxRate: 0,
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
      publicAppUrl: publicAppUrl.trim(),
    });
  };

  const displayBizName = lang === 'te' ? resolveCompanyName(bizName, 'te') : bizName;
  const displayOwner = lang === 'te' ? resolveOwnerName(proprietor, 'te') : proprietor;
  const displayAddr = lang === 'te' ? resolveAddress(address, 'te') : address;
  const displayFooter = lang === 'te' ? resolveFooterMessage(footerMessage, 'te') : footerMessage;
  const displayNotes = lang === 'te' ? resolveInvoiceNotes(invoiceNotes, 'te') : invoiceNotes;

  return (
    <div className="space-y-5">
      {/* Unified Settings Switcher — makes Business, UPI Payment QR, Staff & Devices 1-tap reachable */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-1.5 shadow-xs flex flex-wrap gap-1.5 max-w-3xl">
        {(
          [
            {
              id: 'business' as SettingsTab,
              label: tr(lang, 'Business & Receipt', 'వ్యాపారం & రసీదు'),
              icon: Building2,
              visible: true,
            },
            {
              id: 'upi' as SettingsTab,
              label: tr(lang, 'UPI & Payment QR', 'యూపీఐ & పేమెంట్ QR'),
              icon: QrCode,
              visible: isAdmin,
            },
            {
              id: 'staff' as SettingsTab,
              label: tr(lang, 'Staff & Roles', 'సిబ్బంది & హక్కులు'),
              icon: Users,
              visible: isAdmin,
            },
            {
              id: 'devices' as SettingsTab,
              label: tr(lang, 'Devices', 'డివైజ్‌లు'),
              icon: Monitor,
              visible: true,
            },
          ] as const
        )
          .filter((t) => t.visible)
          .map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#FAF8F5] dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
      </div>

      {/* Business Settings */}
      {activeTab === 'business' && (
        <div className="space-y-5 max-w-3xl">
          {/* Standalone Android / iOS / Desktop App Install Prompt */}
          <PWAInstallButton variant="card" />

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

          {/* App Theme (Light & Dark Mode) Card */}
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
                  {theme === 'dark' ? (
                    <Moon className="w-4 h-4 text-cyan-400" />
                  ) : (
                    <Sun className="w-4 h-4 text-amber-600" />
                  )}
                  {tr(lang, 'App Theme (Light & Dark Mode)', 'యాప్ థీమ్ (లైట్ & డార్క్ మోడ్)')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    lang,
                    'Choose Light Mode for bright daytime billing or Dark Mode for comfortable night use.',
                    'పగటిపూట బిల్లింగ్ కోసం లైట్ మోడ్ లేదా రాత్రిపూట కంటి సౌకర్యం కోసం డార్క్ మోడ్ ఎంచుకోండి.',
                  )}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#FAF8F5] dark:bg-slate-800 border border-[#EAE2D7] dark:border-slate-700 text-[11px] font-bold text-[#0A2240] dark:text-cyan-300 shrink-0">
                {theme === 'dark' ? tr(lang, 'Dark', 'డార్క్') : tr(lang, 'Light', 'లైట్')}
              </span>
            </div>

            <div
              role="group"
              aria-label={tr(lang, 'Select App Theme', 'యాప్ థీమ్ ఎంచుకోండి')}
              className="grid grid-cols-2 gap-2 p-1.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800/80"
            >
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
                className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  theme === 'light'
                    ? 'bg-[#0A2240] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Light Mode', 'లైట్ మోడ్')}</span>
                {theme === 'light' && <CheckCircle2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
                className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-cyan-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Dark Mode', 'డార్క్ మోడ్')}</span>
                {theme === 'dark' && <CheckCircle2 className="w-3.5 h-3.5" />}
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
                    {tr(lang, 'Primary Contact Email', 'ప్రధాన సంప్రదింపు ఇమెయిల్')}
                  </label>
                  <input
                    type="email"
                    readOnly
                    value={business?.ownerEmail || BOOT_ADMIN_EMAIL}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 font-mono"
                  />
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
                  {tr(lang, 'Show Due Payment QR Code', 'బాకీ రసీదుపై క్యూఆర్ కోడ్ చూపు')}
                </label>
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={whatsappEnabled}
                    onChange={(e) => setWhatsappEnabled(e.target.checked)}
                  />
                  {tr(lang, 'Direct WhatsApp Share (No API Key)', 'నేరుగా వాట్సాప్ షేర్')}
                </label>
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={smsEnabled}
                    onChange={(e) => setSmsEnabled(e.target.checked)}
                  />
                  {tr(lang, 'Direct Device SMS Share (No API Key)', 'నేరుగా SMS షేర్')}
                </label>
              </div>
            </div>

            {/* Direct WhatsApp & SMS Sharing Card (Zero Server Environment Needed) */}
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-5 shadow-xs space-y-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                    {tr(lang, 'Auto-Preview Direct WhatsApp Thank You', 'ఆటో వాట్సాప్ ధన్యవాద సందేశం')}
                  </h3>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {tr(
                      lang,
                      'Works directly through your phone/browser WhatsApp and SMS apps — no external API tokens or server environment setup required. When enabled, saving a bill immediately opens the ready-to-send message & customer bill link.',
                      'ఎలాంటి సర్వర్ API కీలు లేదా ఎన్విరాన్‌మెంట్ సెటప్ అవసరం లేకుండా నేరుగా మీ ఫోన్ వాట్సాప్ & SMS ద్వారా పనిచేస్తుంది.',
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

            {/* Public Customer Bill Link URL */}
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-2.5 text-xs">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Public Customer Bill Link URL', 'పబ్లిక్ కస్టమర్ బిల్ లింక్ URL')}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr(
                  lang,
                  'Paste your live public domain (e.g. https://slpnscw-slp-bill-1072.vercel.app or your published Cloud Run URL) so customer bill links open directly with no login screen.',
                  'కస్టమర్ బిల్ లింక్‌లు లాగిన్ లేకుండా నేరుగా తెరుచుకోవడానికి మీ లైవ్ పబ్లిక్ URL ను ఇక్కడ నమోదు చేయండి.',
                )}
              </p>
              <input
                type="url"
                disabled={!isAdmin}
                value={publicAppUrl}
                onChange={(e) => setPublicAppUrl(e.target.value)}
                placeholder="https://slpnscw-slp-bill-1072.vercel.app"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs"
              />
            </div>

            {/* Cloud Data Backup & End-to-End Encryption (AES-256-GCM) */}
            <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-600 dark:text-cyan-400" />
                  {tr(
                    lang,
                    'End-to-End Encrypted Backup (AES-256-GCM)',
                    'ఎండ్-టు-ఎండ్ ఎన్‌క్రిప్టెడ్ బ్యాకప్ (AES-256-GCM)',
                  )}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                  AES-256-GCM · E2EE
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                {tr(
                  lang,
                  'Encrypt your full business backup directly on your device before saving. Without your secret passphrase, the file cannot be read or tampered with.',
                  'మీ వ్యాపార బ్యాకప్‌ను సేవ్ చేసే ముందు మీ డివైజ్‌లోనే AES-256-GCM తో ఎన్‌క్రిప్ట్ చేయండి. మీ రహస్య పాస్‌ఫ్రేజ్ లేకుండా ఎవరూ దీనిని చదవలేరు.',
                )}
              </p>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <input
                    type={showE2eePass ? 'text' : 'password'}
                    value={e2eePassphrase}
                    onChange={(e) => setE2eePassphrase(e.target.value)}
                    placeholder={tr(
                      lang,
                      'Secret Encryption Passphrase (min 6 chars)',
                      'రహస్య ఎన్‌క్రిప్షన్ పాస్‌ఫ్రేజ్ (కనీసం 6 అక్షరాలు)',
                    )}
                    className="w-full pl-3 pr-9 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowE2eePass((v) => !v)}
                    aria-label={tr(lang, 'Show or hide passphrase', 'పాస్‌ఫ్రేజ్ చూపు/దాచు')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showE2eePass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={encryptingBackup || e2eePassphrase.trim().length < 6}
                  onClick={() => void handleDownloadEncryptedBackup()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Shield className="w-4 h-4" />
                  {encryptingBackup
                    ? tr(lang, 'Encrypting...', 'ఎన్‌క్రిప్ట్ చేస్తోంది...')
                    : tr(lang, 'Export E2EE (.ucw.enc)', 'ఎన్‌క్రిప్టెడ్ బ్యాకప్ (.ucw.enc)')}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-semibold hover:border-cyan-500 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {tr(lang, 'Export Plain JSON Backup', 'సాధారణ JSON బ్యాకప్')}
                </button>
                <button
                  type="button"
                  onClick={() => verifyFileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-semibold hover:border-cyan-500 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  {tr(lang, 'Verify Encrypted / JSON Backup', 'బ్యాకప్ ఫైల్ తనిఖీ చేయండి')}
                </button>
                <input
                  ref={verifyFileInputRef}
                  type="file"
                  accept="application/json,.json,.enc"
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
                        'Backup verification failed: wrong passphrase, tampered file, or invalid format.',
                        'బ్యాకప్ తనిఖీ విఫలమైంది: తప్పు పాస్‌ఫ్రేజ్ లేదా ఫైల్ మార్చబడింది.',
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

          {/* Compact Security (MPIN) Card */}
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-700 dark:text-cyan-400" />
                {tr(lang, 'App Lock Security (MPIN)', 'యాప్ లాక్ భద్రత (MPIN)')}
              </h3>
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
      {activeTab === 'upi' && isAdmin && (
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
            if (upiEnabled && !cleaned && !uploadedQrDataUrl) {
              pushToast({
                type: 'error',
                title: tr(lang, 'UPI ID required when UPI is enabled', 'UPI ఆన్‌లో ఉన్నప్పుడు UPI ID అవసరం'),
                message: tr(
                  lang,
                  'Enter a valid Business UPI ID (VPA) or disable UPI payments.',
                  'చెల్లుబాటు అయ్యే UPI ID నమోదు చేయండి లేదా UPI చెల్లింపులను ఆఫ్ చేయండి.',
                ),
              });
              return;
            }
            const nextMode =
              upiActiveMode === 'uploaded' && uploadedQrDataUrl ? 'uploaded' : 'generated';
            await updateUpiSettings({
              upiId: cleaned,
              accountHolderName: upiHolder,
              businessName: upiBusinessName.trim() || bizName || COMPANY_NAME,
              paymentDescription: upiDesc,
              uploadedQrDataUrl,
              activeMode: nextMode,
              upiEnabled,
              defaultPaymentMethod,
            });
          }}
          className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-xs max-w-4xl grid grid-cols-1 sm:grid-cols-12 gap-6"
        >
          <div className="sm:col-span-7 space-y-3.5 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                  {tr(lang, 'UPI Payment Configuration', 'యూపీఐ చెల్లింపు కాన్ఫిగరేషన్')}
                </h3>
                <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                  {tr(
                    lang,
                    'Update your UPI ID (VPA), account holder, business name, QR mode, and default payment method anytime without editing code. Supports Google Pay, PhonePe, Paytm, BHIM, Amazon Pay, and WhatsApp Pay.',
                    'కోడ్ మార్చకుండానే ఎప్పుడైనా మీ UPI ID, ఖాతాదారుని పేరు, వ్యాపార పేరు, QR మరియు డిఫాల్ట్ చెల్లింపు పద్ధతిని అప్‌డేట్ చేయండి.',
                  )}
                </p>
              </div>
            </div>

            {/* Enable / Disable UPI Payments Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800/60 px-3.5 py-2.5">
              <div>
                <p className="font-bold text-[#0A2240] dark:text-white">
                  {tr(lang, 'Enable UPI Payments', 'యూపీఐ చెల్లింపులను అనుమతించండి')}
                </p>
                <p className="text-[10px] text-slate-500">
                  {upiEnabled
                    ? tr(lang, 'Active on POS, Invoices, Receipts & Customer Portal', 'POS, ఇన్‌వాయిస్‌లు మరియు కస్టమర్ పోర్టల్‌లో యాక్టివ్')
                    : tr(lang, 'Disabled — UPI QR & Pay by UPI buttons are hidden everywhere', 'ఆఫ్ చేయబడింది — UPI QR మరియు బటన్లు దాచబడ్డాయి')}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={upiEnabled}
                onClick={() => setUpiEnabled((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  upiEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    upiEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Business UPI ID (VPA) */}
            <div>
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(lang, 'Business UPI ID (VPA)', 'వ్యాపారి యూపీఐ ఐడి (VPA)')}
              </label>
              <div className="relative flex items-center">
                <input
                  type={showUpiId ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value.replace(/\s+/g, ''))}
                  placeholder={tr(lang, 'e.g. business@ybl or 9876543210@okicici', 'ఉదా: 9876543210@ybl')}
                  className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowUpiId((v) => !v)}
                  aria-label={showUpiId ? 'Hide UPI ID' : 'Show UPI ID'}
                  className="absolute right-2.5 p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showUpiId ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {/^\d{10}$/.test(upiId.trim()) && (
                <div className="mt-1.5 space-y-1">
                  <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    {tr(lang, 'Tap your UPI handle suffix:', 'మీ UPI హ్యాండిల్ ఎంచుకోండి:')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { suffix: '@ybl', label: 'PhonePe (@ybl)' },
                      { suffix: '@ibl', label: 'PhonePe (@ibl)' },
                      { suffix: '@axl', label: 'PhonePe (@axl)' },
                      { suffix: '@okicici', label: 'GPay (@okicici)' },
                      { suffix: '@oksbi', label: 'SBI (@oksbi)' },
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
              {upiId.trim() && !/^\d{10}$/.test(upiId.trim()) && !isValidUpiId(upiId) && (
                <div className="mt-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-2.5 py-2 text-[11px] text-rose-800 dark:text-rose-200 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    {tr(
                      lang,
                      'Invalid UPI ID format. Check for typos or spaces (example: merchant@ybl or shopname@okicici) and verify jsQR Payload Verification Passed in the preview.',
                      'చెల్లని UPI ID. స్పేస్‌లు లేదా అక్షర దోషాలు లేకుండా నమోదు చేయండి (ఉదా: merchant@ybl).',
                    )}
                  </span>
                </div>
              )}
              {upiId.trim() && isValidUpiId(upiId) && isLikelyPersonalVpa(upiId) && (
                <div className="mt-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-2.5 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-1.5 leading-relaxed">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {tr(
                      lang,
                      'Personal UPI ID detected: PhonePe, GPay & Paytm may show "Payment failed / Security error" on tap links or pre-filled QRs, and NPCI caps gallery-QR scans at ₹2,000. Use a Verified Merchant UPI ID (PhonePe Business / GPay for Business / Paytm Business / Bank Merchant VPA) or switch to Uploaded Bank Standee QR for bills above ₹2,000.',
                      'వ్యక్తిగత UPI ID గుర్తించబడింది: PhonePe/GPay/Paytm ప్రీ-ఫిల్డ్ QR లను అడ్డుకోవచ్చు మరియు గ్యాలరీ QR కు ₹2,000 పరిమితి ఉంటుంది. Verified Merchant UPI ID లేదా Uploaded Bank Standee QR ఉపయోగించండి.',
                    )}
                  </span>
                </div>
              )}
              {upiId.trim() && isValidUpiId(upiId) && !isLikelyPersonalVpa(upiId) && (
                <div className="mt-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    {tr(
                      lang,
                      'Merchant-format UPI ID looks valid — confirm jsQR Payload Verification Passed in the preview before billing.',
                      'మర్చంట్ UPI ID సరైన ఫార్మాట్‌లో ఉంది — ప్రివ్యూలో jsQR Verification Passed చూసుకోండి.',
                    )}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'UPI Account Holder Name', 'యూపీఐ ఖాతాదారుని పేరు')}
                </label>
                <input
                  type="text"
                  value={lang === 'te' && upiHolder === OWNER_NAME ? displayOwner : upiHolder}
                  onChange={(e) => setUpiHolder(e.target.value)}
                  placeholder={tr(lang, 'Exact bank account holder name', 'బ్యాంక్ ఖాతాలో ఉన్న పేరు')}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Business Name (Shown in UPI Apps)', 'వ్యాపార పేరు (UPI యాప్‌లో కనిపించేది)')}
                </label>
                <input
                  type="text"
                  value={upiBusinessName}
                  onChange={(e) => setUpiBusinessName(e.target.value)}
                  placeholder={COMPANY_NAME}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Default Payment Method', 'డిఫాల్ట్ చెల్లింపు పద్ధతి')}
                </label>
                <select
                  value={defaultPaymentMethod}
                  onChange={(e) => setDefaultPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-semibold"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Unpaid">Unpaid / Credit</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {tr(lang, 'Default Payment Note', 'చెల్లింపు గమనిక')}
                </label>
                <input
                  type="text"
                  value={upiDesc}
                  onChange={(e) => setUpiDesc(e.target.value)}
                  placeholder={tr(lang, 'Usha Cement Work Invoice', 'సిమెంట్ వర్క్స్ బిల్ చెల్లింపు')}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
                />
              </div>
            </div>

            {/* Active QR Source Selector + Custom Merchant QR Upload */}
            <div className="p-3.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800/60 space-y-2.5">
              <p className="font-bold text-[#0A2240] dark:text-white">
                {tr(lang, 'Payment QR Code Mode', 'చెల్లింపు QR కోడ్ మోడ్')}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setUpiActiveMode('generated')}
                  className={`py-2 px-2.5 rounded-lg font-bold cursor-pointer transition ${
                    upiActiveMode === 'generated'
                      ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-[#EAE2D7] dark:border-slate-700'
                  }`}
                >
                  {tr(lang, 'Dynamic Bill-Amount QR', 'డైనమిక్ బిల్-అమౌంట్ QR')}
                </button>
                <button
                  type="button"
                  onClick={() => setUpiActiveMode('uploaded')}
                  className={`py-2 px-2.5 rounded-lg font-bold cursor-pointer transition ${
                    upiActiveMode === 'uploaded'
                      ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-[#EAE2D7] dark:border-slate-700'
                  }`}
                >
                  {tr(lang, 'Uploaded Bank Standee QR', 'అప్‌లోడ్ బ్యాంక్ స్టాండీ QR')}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold cursor-pointer hover:bg-slate-50">
                  <Upload className="w-3.5 h-3.5 text-[#9A4307] dark:text-cyan-400" />
                  {tr(lang, 'Upload Bank Standee QR (max 400 KB)', 'బ్యాంక్ స్టాండీ QR అప్‌లోడ్ (గరిష్టం 400 KB)')}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleMerchantQrUpload}
                    className="hidden"
                  />
                </label>
                {uploadedQrDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedQrDataUrl('');
                      setUpiActiveMode('generated');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 font-semibold cursor-pointer"
                  >
                    {tr(lang, 'Remove QR', 'QR తొలగించు')}
                  </button>
                )}
              </div>
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold shadow-sm hover:bg-[#1D4ED8] cursor-pointer"
            >
              {tr(lang, 'Save & Sync UPI Configuration', 'యూపీఐ సెట్టింగ్స్ సేవ్ & సింక్')}
            </button>
          </div>

          <div className="sm:col-span-5 flex flex-col justify-between gap-3">
            <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-[#FAF8F5] dark:bg-slate-800/60 border border-[#EAE2D7] dark:border-slate-700 space-y-2.5">
              {!upiEnabled ? (
                <p className="text-xs font-semibold text-rose-600 text-center py-8">
                  {tr(lang, 'UPI payments are currently disabled.', 'యూపీఐ చెల్లింపులు ప్రస్తుతం ఆఫ్ చేయబడ్డాయి.')}
                </p>
              ) : upiActiveMode === 'uploaded' && uploadedQrDataUrl ? (
                <>
                  <img
                    src={uploadedQrDataUrl}
                    alt="Merchant UPI QR"
                    loading="lazy"
                    decoding="async"
                    className="w-44 h-44 rounded-xl bg-white p-1.5 object-contain border border-slate-200"
                  />
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                    {tr(lang, 'Uploaded Bank Standee QR Active', 'అప్‌లోడ్ బ్యాంక్ స్టాండీ QR యాక్టివ్')}
                  </span>
                </>
              ) : upiQrPreview ? (
                <>
                  <img
                    src={upiQrPreview}
                    alt="Dynamic UPI QR Preview"
                    loading="lazy"
                    decoding="async"
                    className="w-44 h-44 rounded-xl bg-white p-1.5 border border-slate-200"
                  />
                  <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-cyan-950/60 text-[#0A2240] dark:text-cyan-300 text-[10px] font-bold">
                    {tr(lang, 'Dynamic Bill-Amount QR Active', 'డైనమిక్ బిల్-అమౌంట్ QR యాక్టివ్')}
                  </span>
                </>
              ) : (
                <p className="text-xs text-slate-400 text-center py-8">
                  {tr(
                    lang,
                    'Enter your Merchant UPI ID or upload your Bank Standee QR to preview',
                    'క్యూఆర్ చూడటానికి మీ యూపీఐ ఐడి లేదా బ్యాంక్ స్టాండీ QR అప్‌లోడ్ చేయండి',
                  )}
                </p>
              )}

              {/* Real jsQR Pixel-Decode Payload Verification Status */}
              {upiEnabled && (jsQrChecking || jsQrVerify) && (
                <div
                  className={`w-full rounded-xl border px-3 py-2 text-[11px] space-y-0.5 ${
                    jsQrChecking
                      ? 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      : jsQrVerify?.passed
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1.5 font-bold">
                    {jsQrChecking ? (
                      <span>Verifying QR with jsQR…</span>
                    ) : jsQrVerify?.passed ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>jsQR Payload Verification Passed</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span>jsQR Verification Failed</span>
                      </>
                    )}
                  </div>
                  {jsQrVerify?.passed ? (
                    <p className="text-[10px] text-center opacity-85 font-mono truncate">
                      UPI: {jsQrVerify.vpa}
                    </p>
                  ) : jsQrVerify?.error ? (
                    <p className="text-[10px] text-center opacity-90">{jsQrVerify.error}</p>
                  ) : null}
                </div>
              )}

              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                {tr(
                  lang,
                  'Due bills automatically display this QR on A4 PDFs, Thermal Receipts, Shareable Bill Images, and Public Invoice Links—and flip to AMOUNT PAID automatically once balance reaches ₹0.',
                  'బాకీ బిల్లులపై ఈ QR ఆటోమేటిక్‌గా A4 PDF, థర్మల్ రసీదు, షేర్ చిత్రం మరియు ఇన్‌వాయిస్ లింక్‌లో కనిపిస్తుంది—బాకీ ₹0 అయ్యాక AMOUNT PAID గా మారుతుంది.',
                )}
              </p>
            </div>

            {/* Owner Verification & Best-Practices Card */}
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-[11px] space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-amber-950 dark:text-amber-200">
                <Shield className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Manual Owner Verification &amp; ₹2,000 Gallery Limit</span>
              </div>
              <p className="text-amber-900/90 dark:text-amber-200/80 leading-relaxed">
                Payments stay PENDING VERIFICATION until confirmed by the owner. For due amounts above ₹2,000, use a Verified Merchant VPA, scan live from a printed receipt/screen, or switch to Uploaded Bank Standee QR to avoid NPCI&apos;s ₹2,000 gallery-scan cap.
              </p>
            </div>
          </div>
        </form>
      )}

      {/* Staff & Permissions — Google Sign-In Invites */}
      {activeTab === 'staff' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!invEmail.trim() || !invName.trim()) return;
              setCreatingStaff(true);
              try {
                await createStaffInvite({
                  email: invEmail.trim().toLowerCase(),
                  displayName: invName.trim(),
                  role: invRole,
                  phoneNumber: invPhone.trim(),
                  canEditBills: invRole === 'admin',
                  canCancelBills: invRole === 'admin',
                  canViewReports: invRole === 'admin',
                  canManageProducts: invRole === 'admin',
                });
                setInvEmail('');
                setInvName('');
                setInvPhone('');
              } catch {
                // error toast already shown
              } finally {
                setCreatingStaff(false);
              }
            }}
            className="lg:col-span-5 rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-3 h-fit text-xs"
          >
            <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-cyan-500" />
              {tr(lang, 'Invite Staff / Co-Admin (Google)', 'సిబ్బంది / సహ-అడ్మిన్ ఆహ్వానించండి (గూగుల్)')}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {tr(
                lang,
                'Add their Gmail address below. When they sign in with Google once, their account activates automatically and they can create their own 4-digit MPIN.',
                'వారి జీమెయిల్ చిరునామాను క్రింద నమోదు చేయండి. వారు ఒక్కసారి గూగుల్‌తో సైన్ ఇన్ చేసిన వెంటనే ఖాతా యాక్టివేట్ అవుతుంది, తర్వాత MPIN సెట్ చేసుకోవచ్చు.',
              )}
            </p>
            <input
              type="text"
              required
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              placeholder={tr(lang, 'Full Name * (e.g. Ravi Kumar)', 'పూర్తి పేరు * (ఉదా. రవి కుమార్)')}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="email"
              required
              autoCapitalize="none"
              autoCorrect="off"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              placeholder={tr(lang, 'Google Email * (e.g. staff@gmail.com)', 'గూగుల్ ఇమెయిల్ * (ఉదా. staff@gmail.com)')}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as UserRole)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="staff">{tr(lang, 'Staff', 'సిబ్బంది')}</option>
                <option value="admin">{tr(lang, 'Co-Admin (Full Access)', 'సహ-అడ్మిన్ (పూర్తి హక్కులు)')}</option>
              </select>
              <input
                type="tel"
                value={invPhone}
                onChange={(e) => setInvPhone(e.target.value)}
                placeholder={tr(lang, 'Phone (optional)', 'ఫోన్ (ఐచ్ఛికం)')}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>

            {invRole === 'staff' && (
              <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/50 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                {tr(
                  lang,
                  'Limited Staff Portal: Can create bills, send bills on WhatsApp, scan/view only their own bills, and manage their profile (edits require Owner approval). Cannot edit bills after creation or see Owner/other staff bills.',
                  'పరిమిత సిబ్బంది పోర్టల్: కొత్త బిల్లులు తయారు చేయవచ్చు, వాట్సాప్‌లో పంపవచ్చు, కేవలం తమ స్వంత బిల్లులు మాత్రమే చూడవచ్చు మరియు ప్రొఫైల్ నిర్వహించవచ్చు (మార్పులకు యజమాని ఆమోదం అవసరం). బిల్లులు సవరించలేరు మరియు ఇతరుల బిల్లులు చూడలేరు.',
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={creatingStaff}
              className="w-full py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold disabled:opacity-50 cursor-pointer"
            >
              {creatingStaff
                ? tr(lang, 'Sending Invite...', 'ఆహ్వానం పంపుతోంది...')
                : tr(lang, 'Authorize Google Account', 'గూగుల్ ఖాతాను అనుమతించండి')}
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

            {invites.length > 0 && (
              <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-2">
                <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                  {tr(lang, 'Past Invitations', 'పాత ఆహ్వానాలు')} ({invites.length})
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
            )}
          </div>
        </div>
      )}

      {/* Devices */}
      {activeTab === 'devices' && (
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
