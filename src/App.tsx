import { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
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
import { PWAInstallPopup } from './components/PWAInstallPopup';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { SplashScreen } from './components/SplashScreen';
import { ThermalReceiptModal } from './components/ThermalReceiptModal';
import { ToastStack } from './components/ToastStack';
import { VerifyScannerView } from './components/VerifyScannerView';
import { AppProvider, useApp } from './context/AppContext';
import type { AppView, Bill, BillItem } from './types';

function MainShell() {
  const { authReady, firebaseUser, userAccount, isMpinLocked, billItems } = useApp();
  const [showSplash, setShowSplash] = useState(true);
  const [activeView, setActiveView] = useState<AppView>('pos');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [receiptBill, setReceiptBill] = useState<Bill | null>(null);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [editingItems, setEditingItems] = useState<BillItem[]>([]);
  const [editingApprovalId, setEditingApprovalId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), 750);
    return () => window.clearTimeout(timer);
  }, []);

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
        <PWAInstallPopup />
        <ToastStack />
      </>
    );
  }

  const receiptItems = receiptBill
    ? billItems.filter((i) => i.billId === receiptBill.id)
    : [];

  const handleOpenEditBill = (bill: Bill, items: BillItem[], approvalId?: string) => {
    setEditingBill(bill);
    setEditingItems(items);
    setEditingApprovalId(approvalId);
    setActiveView('pos');
  };

  return (
    <>
      <OfflineIndicator />
      <PWAInstallPopup />
      <NavigationShell
        activeView={activeView}
        onNavigate={(v) => {
          if (v !== 'pos') {
            setEditingBill(null);
            setEditingItems([]);
            setEditingApprovalId(undefined);
          }
          setActiveView(v);
        }}
        onOpenNotifications={() => setNotificationsOpen(true)}
      >
        {activeView === 'dashboard' && (
          <DashboardView
            onNavigate={setActiveView}
            onPrintBill={(bill) => setReceiptBill(bill)}
          />
        )}
        {activeView === 'pos' && (
          <POSView
            editingBill={editingBill}
            editingItems={editingItems}
            editingApprovalId={editingApprovalId}
            onCancelEdit={() => {
              setEditingBill(null);
              setEditingItems([]);
              setEditingApprovalId(undefined);
              setActiveView('bills');
            }}
            onBillCreated={(created) => {
              setReceiptBill(created);
            }}
          />
        )}
        {activeView === 'bills' && (
          <BillsView
            mode="history"
            onPrintReceipt={(bill) => setReceiptBill(bill)}
            onEditBill={handleOpenEditBill}
          />
        )}
        {activeView === 'invoices' && (
          <BillsView
            mode="invoices"
            onPrintReceipt={(bill) => setReceiptBill(bill)}
            onEditBill={handleOpenEditBill}
          />
        )}
        {activeView === 'receipts' && (
          <BillsView
            mode="receipts"
            onPrintReceipt={(bill) => setReceiptBill(bill)}
            onEditBill={handleOpenEditBill}
          />
        )}
        {activeView === 'verify' && (
          <VerifyScannerView onPrintReceipt={(bill) => setReceiptBill(bill)} />
        )}
        {activeView === 'profile' && <ProfileView />}
        {activeView === 'products' && <ProductsView initialTab="catalog" />}
        {activeView === 'inventory' && <ProductsView initialTab="history" />}
        {activeView === 'customers' && (
          <CustomersView onOpenBill={(bill) => setReceiptBill(bill)} />
        )}
        {activeView === 'cashbook' && <OperationsView />}
        {activeView === 'payments' && <PaymentsView />}
        {activeView === 'upi' && <SettingsView initialTab="upi" />}
        {activeView === 'reports' && <ReportsView />}
        {activeView === 'devices' && <SettingsView initialTab="devices" />}
        {activeView === 'users' && <SettingsView initialTab="staff" />}
        {activeView === 'settings' && <SettingsView initialTab="business" />}
        {activeView === 'help' && <HelpSupportView />}
      </NavigationShell>

      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />

      <ThermalReceiptModal
        bill={receiptBill}
        items={receiptItems}
        onClose={() => setReceiptBill(null)}
      />

      <ToastStack />
    </>
  );
}

export default function App() {
  const publicToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invoice')
      : null;

  if (publicToken && /^[a-zA-Z0-9_-]{16,128}$/.test(publicToken)) {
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
