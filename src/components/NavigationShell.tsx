import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FilePlus,
  FileText,
  HelpCircle,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Package,
  Printer,
  QrCode,
  ScanLine,
  Settings,
  Sun,
  UserCog,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { COMPANY_LOGO_URL } from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import type { AppView } from '../types';
import {
  resolveCompanyName,
  resolveOwnerName,
  tr,
  translateStatus,
} from '../utils/i18n';
import { AnimatedLogoWatermark } from './AnimatedLogoWatermark';
import { PWAInstallButton } from './PWAInstallButton';
import { SafeImage } from './SafeImage';

interface NavigationShellProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenNotifications: () => void;
  children: React.ReactNode;
}

export function NavigationShell({
  activeView,
  onNavigate,
  onOpenNotifications,
  children,
}: NavigationShellProps) {
  const {
    business,
    userAccount,
    isAdmin,
    notifications,
    approvalRequests,
    theme,
    catalogLanguage,
    toggleTheme,
    toggleCatalogLanguage,
    lockWithMpin,
    logout,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<'privacy' | 'license' | null>(null);

  useEffect(() => {
    document.documentElement.lang = catalogLanguage === 'te' ? 'te' : 'en';
  }, [catalogLanguage]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const pendingApprovals = approvalRequests.filter((r) => r.status === 'pending').length;
  const badgeCount = unreadCount + (isAdmin ? pendingApprovals : 0);

  const navItems: Array<{
    id: AppView | 'notifications_action';
    label: string;
    labelTe: string;
    icon: typeof LayoutDashboard;
    visible: boolean;
    badge?: number;
  }> = [
    { id: 'pos', label: 'New Billing', labelTe: 'కొత్త బిల్లింగ్', icon: FilePlus, visible: true },
    { id: 'dashboard', label: 'Dashboard', labelTe: 'డ్యాష్‌బోర్డ్', icon: LayoutDashboard, visible: true },
    { id: 'bills', label: 'Bill History', labelTe: 'బిల్లుల చరిత్ర', icon: History, visible: true },
    { id: 'verify', label: 'Verify Scanner', labelTe: 'వెరిఫై స్కానర్', icon: ScanLine, visible: true },
    { id: 'profile', label: 'My Profile & Login', labelTe: 'నా ప్రొఫైల్ & లాగిన్', icon: UserRound, visible: true },
    { id: 'invoices', label: 'Invoices', labelTe: 'ఇన్‌వాయిస్‌లు', icon: FileText, visible: true },
    { id: 'receipts', label: 'Thermal Receipts', labelTe: 'థర్మల్ రసీదులు', icon: Printer, visible: true },
    { id: 'products', label: 'Products', labelTe: 'వస్తువులు', icon: Package, visible: true },
    { id: 'inventory', label: 'Inventory', labelTe: 'స్టాక్ వివరాలు', icon: Boxes, visible: true },
    { id: 'customers', label: 'Customers', labelTe: 'కస్టమర్లు', icon: Users, visible: true },
    { id: 'cashbook', label: 'Income & Expenses', labelTe: 'ఆదాయం & ఖర్చులు', icon: Wallet, visible: true },
    { id: 'payments', label: 'Payments', labelTe: 'చెల్లింపులు', icon: CreditCard, visible: true },
    { id: 'upi', label: 'UPI QR Management', labelTe: 'యూపీఐ QR నిర్వహణ', icon: QrCode, visible: isAdmin },
    {
      id: 'reports',
      label: 'Reports',
      labelTe: 'రిపోర్టులు',
      icon: BarChart3,
      visible: isAdmin || Boolean(userAccount?.canViewReports),
    },
    {
      id: 'notifications_action',
      label: 'Notifications',
      labelTe: 'నోటిఫికేషన్లు',
      icon: Bell,
      visible: true,
      badge: badgeCount,
    },
    { id: 'devices', label: 'Device Management', labelTe: 'డివైజ్ నిర్వహణ', icon: Monitor, visible: true },
    { id: 'users', label: 'User Management', labelTe: 'యూజర్ నిర్వహణ', icon: UserCog, visible: isAdmin },
    { id: 'settings', label: 'Business Settings', labelTe: 'బిజినెస్ సెట్టింగ్స్', icon: Settings, visible: true },
    { id: 'help', label: 'Help & Support', labelTe: 'సహాయం & సపోర్ట్', icon: HelpCircle, visible: true },
  ];

  const handleNavClick = (id: AppView | 'notifications_action') => {
    setMobileMenuOpen(false);
    if (id === 'notifications_action') {
      onOpenNotifications();
      return;
    }
    onNavigate(id);
  };

  const lang = catalogLanguage;
  const isTe = lang === 'te';
  const bizLogo = business?.logoUrl || COMPANY_LOGO_URL;
  const bizName = resolveCompanyName(business?.name, lang);
  const ownerName = resolveOwnerName(business?.proprietor, lang);

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-slate-950 flex text-slate-900 dark:text-slate-100 relative">
      {/* Persistent Animated Centered Logo Watermark Visible Across Entire App */}
      <AnimatedLogoWatermark src={bizLogo} />

      {/* Desktop Sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 262 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="hidden lg:flex flex-col shrink-0 bg-[#FAF8F5]/95 dark:bg-slate-900 border-r border-[#EAE2D7] dark:border-slate-800 sticky top-0 h-screen z-30 no-print"
      >
        <div className="p-4 flex items-center justify-between gap-2 border-b border-[#EAE2D7] dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <SafeImage
              src={bizLogo}
              alt={bizName}
              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[#D4AF37]/50 bg-white"
            />
            {!collapsed && (
              <div className="min-w-0">
                <p className="font-bold text-sm font-display text-[#0A2240] dark:text-white truncate">
                  {bizName}
                </p>
                <p className="text-[11px] text-amber-700 dark:text-[#D4AF37] truncate font-medium">
                  {tr(lang, 'Prop:', 'ప్రొప్రైటర్:')} {ownerName}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
            title={
              collapsed
                ? tr(lang, 'Expand sidebar', 'సైడ్‌బార్ తెరవండి')
                : tr(lang, 'Collapse sidebar', 'సైడ్‌బార్ మూయండి')
            }
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems
            .filter((n) => n.visible)
            .map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-[#EFE9DF] dark:hover:bg-slate-800'
                  }`}
                  title={collapsed ? (isTe ? item.labelTe : item.label) : undefined}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && (
                      <span className="truncate">{isTe ? item.labelTe : item.label}</span>
                    )}
                  </span>
                  {!collapsed && item.badge && item.badge > 0 ? (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
        </nav>

        <div className="p-3 border-t border-[#EAE2D7] dark:border-slate-800 space-y-2">
          {!collapsed && userAccount && (
            <div className="px-3 py-2 rounded-xl bg-white/80 dark:bg-slate-800/70 border border-[#EAE2D7] dark:border-slate-700 text-xs">
              <p className="font-semibold text-[#0A2240] dark:text-white truncate">
                {isTe && userAccount.displayName.toLowerCase() === 'sri hari'
                  ? ownerName
                  : userAccount.displayName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isTe
                  ? translateStatus(userAccount.role, lang)
                  : userAccount.role.toUpperCase()}{' '}
                · {userAccount.email}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{tr(lang, 'Sign Out', 'లాగ్ అవుట్')}</span>}
          </button>
        </div>
      </motion.aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <motion.div
            initial={{ x: -300 }}
            animate={{ x: 0 }}
            transition={{ duration: 0.2 }}
            className="relative w-[82%] max-w-[315px] bg-[#FAF8F5] dark:bg-slate-900 text-slate-900 dark:text-slate-100 h-full flex flex-col p-3.5 z-10 shadow-2xl border-r border-[#EAE2D7] dark:border-slate-800"
          >
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-[#EAE2D7] dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <SafeImage
                  src={bizLogo}
                  alt={bizName}
                  className="w-9 h-9 rounded-lg object-cover border border-[#D4AF37]/50 bg-white shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-bold text-sm font-display text-[#0A2240] dark:text-white truncate">
                    {bizName}
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-[#D4AF37] truncate">
                    {ownerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto py-1 space-y-1">
              {navItems
                .filter((n) => n.visible)
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-sm font-medium ${
                        active
                          ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-sm'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-[#EFE9DF] dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{isTe ? item.labelTe : item.label}</span>
                      </span>
                      {item.badge && item.badge > 0 ? (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
            </nav>

            <button
              type="button"
              onClick={() => void logout()}
              className="mt-2 flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 border-t border-[#EAE2D7] dark:border-slate-800"
            >
              <LogOut className="w-4 h-4" />
              <span>{tr(lang, 'Sign Out', 'లాగ్ అవుట్')}</span>
            </button>
          </motion.div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        {/* Top App Bar */}
        <header className="sticky top-0 z-20 h-16 px-3 sm:px-6 bg-[#FAF8F5]/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-[#EAE2D7] dark:border-slate-800 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-2xs shrink-0"
              aria-label={tr(lang, 'Open menu', 'మెనూ తెరవండి')}
            >
              <Menu className="w-4 h-4" />
            </button>
            <SafeImage
              src={bizLogo}
              alt={bizName}
              className="w-9 h-9 rounded-xl object-cover border border-[#EAE2D7] dark:border-slate-700 bg-white shadow-2xs shrink-0 lg:hidden"
            />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#0A2240] dark:text-white font-display truncate">
                {bizName}
              </h2>
              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {(() => {
                  const found = navItems.find((n) => n.id === activeView);
                  return found
                    ? isTe
                      ? found.labelTe
                      : found.label
                    : tr(lang, 'Dashboard', 'డ్యాష్‌బోర్డ్');
                })()}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleCatalogLanguage}
              title={tr(lang, 'Switch to Telugu', 'ఆంగ్లానికి మార్చండి')}
              className="px-2.5 py-1.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-[#0A2240] dark:text-cyan-300 cursor-pointer shrink-0"
            >
              {isTe ? 'తెలుగు' : 'EN'}
            </button>

            <PWAInstallButton />

            {userAccount?.mpinEnabled && (
              <button
                type="button"
                onClick={lockWithMpin}
                title={tr(lang, 'Quick-Lock with MPIN', 'MPIN తో లాక్ చేయండి')}
                className="p-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shrink-0"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              title={
                theme === 'dark'
                  ? tr(lang, 'Switch to Light theme', 'లైట్ థీమ్‌కు మార్చండి')
                  : tr(lang, 'Switch to Midnight Dark theme', 'డార్క్ థీమ్‌కు మార్చండి')
              }
              className="p-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenNotifications}
              title={tr(lang, 'Notifications & Approvals', 'నోటిఫికేషన్లు & ఆమోదాలు')}
              className="relative p-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shrink-0"
            >
              <Bell className="w-4 h-4" />
              {badgeCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-3.5 sm:p-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}

          {/* Copyright Footer */}
          <footer className="mt-10 pt-5 pb-4 border-t border-[#EAE2D7] dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5 no-print">
            <p>
              &copy; {new Date().getFullYear()} {bizName}.{' '}
              {tr(lang, 'All Rights Reserved.', 'సర్వ హక్కులు ప్రత్యేకించబడినవి.')}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setLegalModal('privacy')}
                className="underline hover:text-[#0A2240] dark:hover:text-white cursor-pointer"
              >
                {tr(lang, 'Privacy Policy', 'గోప్యతా విధానం')}
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setLegalModal('license')}
                className="underline hover:text-[#0A2240] dark:hover:text-white cursor-pointer"
              >
                {tr(lang, 'License', 'లైసెన్స్')}
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* 5-Item Mobile Bottom Navigation (Labour removed cleanly) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FAF8F5]/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-[#EAE2D7] dark:border-slate-800 grid grid-cols-5 h-16 no-print">
        {[
          { id: 'pos' as AppView, label: 'Bill', labelTe: 'బిల్', icon: FilePlus },
          { id: 'products' as AppView, label: 'Products', labelTe: 'వస్తువులు', icon: Package },
          { id: 'cashbook' as AppView, label: 'Income/Exp', labelTe: 'ఆదాయం/ఖర్చు', icon: Wallet },
          { id: 'bills' as AppView, label: 'History', labelTe: 'చరిత్ర', icon: History },
          { id: 'settings' as AppView, label: 'Settings', labelTe: 'సెట్టింగ్స్', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                active
                  ? 'text-[#0A2240] dark:text-cyan-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {active && (
                <span className="absolute top-0 w-7 h-0.5 rounded-full bg-[#0A2240] dark:bg-cyan-400" />
              )}
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-0.5">
                {isTe ? item.labelTe : item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Privacy Policy / License Modal */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                {legalModal === 'privacy'
                  ? tr(lang, 'Privacy Policy', 'గోప్యతా విధానం')
                  : tr(lang, 'Software License', 'సాఫ్ట్‌వేర్ లైసెన్స్')}{' '}
                — {bizName}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                {tr(lang, 'Close', 'మూసివేయి')}
              </button>
            </div>
            {legalModal === 'privacy' ? (
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {isTe
                  ? `${bizName} తన ఇన్‌వాయిస్‌లు, వస్తువులు, స్టాక్ చరిత్ర, కస్టమర్ ఖాతాలు మరియు ఆదాయం/ఖర్చుల వివరాలను కేవలం మీ అధీకృత క్లౌడ్ డేటాబేస్‌లో సురక్షితంగా భద్రపరుస్తుంది. కస్టమర్ పబ్లిక్ ఇన్‌వాయిస్ లింక్‌లలో అడ్మిన్ రద్దు చేయనంత వరకు కేవలం మాస్క్ చేసిన మొబైల్ నంబర్ మరియు బిల్ వివరాలు మాత్రమే కనిపిస్తాయి.`
                  : `${bizName} stores invoices, products, stock history, customer ledgers, and cashbook records strictly within your authorized cloud database for business operations. Customer public invoice links reveal only masked mobile numbers and invoice totals unless revoked by the administrator.`}
              </p>
            ) : (
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {isTe
                  ? `ఈ వ్యాపార బిల్లింగ్ యాప్ ప్రత్యేకంగా ${bizName} (ప్రొప్రైటర్: ${ownerName}) కోసం మాత్రమే లైసెన్స్ చేయబడింది. ప్రొప్రైటర్ అనుమతి లేకుండా బయట వ్యక్తులకు పంచడం లేదా తిరిగి విక్రయించడం నిషేధించబడింది.`
                  : `Proprietary business billing workspace licensed exclusively for ${bizName} (Proprietor: ${ownerName}). Unauthorized resale or external redistribution without proprietor consent is prohibited.`}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
