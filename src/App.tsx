import { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { AdminCredentialsPrompt } from './components/AdminCredentialsPrompt';
import { BillsView } from './components/BillsView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HelpSupportView } from './components/HelpSupportView';
import { LoginView } from './components/LoginView';
import { NavigationShell } from './components/NavigationShell';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OperationsView } from './components/OperationsView';
import { PaymentsView } from './components/PaymentsView';
import { POSView } from './components/POSView';
import { ProductsView } from './components/ProductsView';
import { ProfileView } from './components/ProfileView';
import { PublicInvoicePortal } from './components/PublicInvoicePortal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { SplashScreen } from './components/SplashScreen';
import { ThermalReceiptModal } from './components/ThermalReceiptModal';
import { ToastStack } from './components/ToastStack';
import { VerifyScannerView } from './components/VerifyScannerView';
import { AppProvider, useApp } from './context/AppContext';
import type { AppView, Bill, BillItem } from './types';
import { probeVerifiedPublicOrigin } from './utils/publicUrl';

const SHORTCUT_VIEWS: ReadonlySet<AppView> = new Set(['pos', 'bills', 'products', 'dashboard']);
const STAFF_ALLOWED_VIEWS: ReadonlySet<AppView> = new Set(['pos', 'bills', 'verify', 'profile']);

function getInitialShortcutView(): AppView {
  if (typeof window === 'undefined') return 'pos';
  try {
    const raw = new URLSearchParams(window.location.search).get('view') as AppView | null;
    if (raw && SHORTCUT_VIEWS.has(raw)) {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'pos';
}

function MainShell() {
  const { authReady, firebaseUser, userAccount, isAdmin, isMpinLocked, billItems } = useApp();
  const [showSplash, setShowSplash] = useState(true);
  const [activeView, setActiveView] = useState<AppView>(getInitialShortcutView);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [receiptBill, setReceiptBill] = useState<Bill | null>(null);
  const [receiptJustCreated, setReceiptJustCreated] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [editingItems, setEditingItems] = useState<BillItem[]>([]);
  const [editingApprovalId, setEditingApprovalId] = useState<string | undefined>(undefined);

  useEffect(() => {
    void probeVerifiedPublicOrigin();
    const timer = window.setTimeout(() => setShowSplash(false), 750);
    return () => window.clearTimeout(timer);
  }, []);

  // Force staff users to only their 4 allowed views (pos, bills, verify, profile)
  useEffect(() => {
    if (userAccount && !isAdmin && !STAFF_ALLOWED_VIEWS.has(activeView)) {
      setActiveView('pos');
    }
  }, [activeView, isAdmin, userAccount]);

  if (!authReady || showSplash) {
    return (
      <AnimatePresence>
        <SplashScreen />
      </AnimatePresence>
    );
  }

  if (!firebaseUser || !userAccount || isMpinLocked) {
    return (
      <>
        <LoginView />
        <ToastStack />
      </>
    );
  }

  const effectiveView: AppView =
    !isAdmin && !STAFF_ALLOWED_VIEWS.has(activeView) ? 'pos' : activeView;

  const receiptItems = receiptBill
    ? billItems.filter((i) => i.billId === receiptBill.id)
    : [];

  const handleOpenEditBill = (bill: Bill, items: BillItem[], approvalId?: string) => {
    if (!isAdmin) return;
    setEditingBill(bill);
    setEditingItems(items);
    setEditingApprovalId(approvalId);
    setActiveView('pos');
  };

  return (
    <>
      <OfflineIndicator />
      <NavigationShell
        activeView={effectiveView}
        onNavigate={(v) => {
          const target = !isAdmin && !STAFF_ALLOWED_VIEWS.has(v) ? 'pos' : v;
          if (target !== 'pos') {
            setEditingBill(null);
            setEditingItems([]);
            setEditingApprovalId(undefined);
          }
          setActiveView(target);
        }}
        onOpenNotifications={() => {
          if (isAdmin) setNotificationsOpen(true);
        }}
      >
        {isAdmin && effectiveView === 'dashboard' && (
          <DashboardView
            onNavigate={setActiveView}
            onPrintBill={(bill) => {
              setReceiptJustCreated(false);
              setReceiptBill(bill);
            }}
          />
        )}
        {effectiveView === 'pos' && (
          <POSView
            editingBill={isAdmin ? editingBill : null}
            editingItems={isAdmin ? editingItems : []}
            editingApprovalId={isAdmin ? editingApprovalId : undefined}
            onCancelEdit={() => {
              setEditingBill(null);
              setEditingItems([]);
              setEditingApprovalId(undefined);
              setActiveView('bills');
            }}
            onBillCreated={(created) => {
              setReceiptJustCreated(true);
              setReceiptBill(created);
            }}
          />
        )}
        {effectiveView === 'bills' && (
          <BillsView
            mode="history"
            onPrintReceipt={(bill) => {
              setReceiptJustCreated(false);
              setReceiptBill(bill);
            }}
            onEditBill={handleOpenEditBill}
          />
        )}
        {isAdmin && effectiveView === 'invoices' && (
          <BillsView
            mode="invoices"
            onPrintReceipt={(bill) => {
              setReceiptJustCreated(false);
              setReceiptBill(bill);
            }}
            onEditBill={handleOpenEditBill}
          />
        )}
        {isAdmin && effectiveView === 'receipts' && (
          <BillsView
            mode="receipts"
            onPrintReceipt={(bill) => {
              setReceiptJustCreated(false);
              setReceiptBill(bill);
            }}
            onEditBill={handleOpenEditBill}
          />
        )}
        {effectiveView === 'verify' && (
          <VerifyScannerView
            onPrintReceipt={(bill) => {
              setReceiptJustCreated(false);
              setReceiptBill(bill);
            }}
          />
        )}
        {effectiveView === 'profile' && <ProfileView />}
        {isAdmin && effectiveView === 'products' && <ProductsView initialTab="catalog" />}
        {isAdmin && effectiveView === 'customers' && (
          <CustomersView
            onOpenBill={(bill) => {
              setReceiptJustCreated(false);
              setReceiptBill(bill);
            }}
          />
        )}
        {isAdmin && effectiveView === 'cashbook' && <OperationsView />}
        {isAdmin && effectiveView === 'payments' && <PaymentsView />}
        {isAdmin && effectiveView === 'upi' && <SettingsView initialTab="upi" />}
        {isAdmin && effectiveView === 'reports' && <ReportsView />}
        {isAdmin && effectiveView === 'devices' && <SettingsView initialTab="devices" />}
        {isAdmin && effectiveView === 'users' && <SettingsView initialTab="staff" />}
        {isAdmin && effectiveView === 'settings' && <SettingsView initialTab="business" />}
        {isAdmin && effectiveView === 'help' && <HelpSupportView />}
      </NavigationShell>

      {isAdmin && (
        <NotificationsDrawer
          open={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
        />
      )}

      <ThermalReceiptModal
        bill={receiptBill}
        items={receiptItems}
        justCreated={receiptJustCreated}
        onClose={() => {
          setReceiptBill(null);
          setReceiptJustCreated(false);
        }}
      />

      <AdminCredentialsPrompt />

      <ToastStack />
    </>
  );
}

function extractPublicInvoiceToken(): string | null {
  if (typeof window === 'undefined') return null;

  const candidates: Array<string | null> = [];
  try {
    const params = new URLSearchParams(window.location.search);
    candidates.push(params.get('invoice'), params.get('bill'), params.get('token'));
  } catch {
    // ignore malformed query
  }

  const pathMatch = window.location.pathname.match(/^\/(?:invoice|bill)\/([^/?#]+)/i);
  if (pathMatch?.[1]) {
    try {
      candidates.push(decodeURIComponent(pathMatch[1]));
    } catch {
      candidates.push(pathMatch[1]);
    }
  }

  const hashMatch = window.location.hash.match(/invoice=([^&#\s]+)/i);
  if (hashMatch?.[1]) {
    try {
      candidates.push(decodeURIComponent(hashMatch[1]));
    } catch {
      candidates.push(hashMatch[1]);
    }
  }

  for (const raw of candidates) {
    if (!raw) continue;
    const cleaned = raw.trim().replace(/[.,;:!?)\]}>'"]+$/g, '');
    if (/^[a-zA-Z0-9_-]{6,128}$/.test(cleaned)) {
      return cleaned;
    }
  }
  return null;
}

export default function App() {
  const [publicToken, setPublicToken] = useState<string | null>(() =>
    extractPublicInvoiceToken(),
  );

  useEffect(() => {
    const onLocationChange = () => setPublicToken(extractPublicInvoiceToken());
    window.addEventListener('popstate', onLocationChange);
    window.addEventListener('hashchange', onLocationChange);
    return () => {
      window.removeEventListener('popstate', onLocationChange);
      window.removeEventListener('hashchange', onLocationChange);
    };
  }, []);

  if (publicToken) {
    return (
      <ErrorBoundary>
        <PublicInvoicePortal token={publicToken} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AppProvider>
        <MainShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
