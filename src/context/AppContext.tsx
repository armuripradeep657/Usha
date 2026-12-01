import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  EmailAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getRedirectResult,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithPopup,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  createSecondaryAuth,
  db,
  googleProvider,
  handleFirestoreError,
  testConnection,
} from '../firebase';
import {
  APP_LOGO_URL,
  BOOT_ADMIN_EMAIL,
  COMPANY_LOGO_URL,
  COMPANY_NAME,
  DEFAULT_BUSINESS_ID,
  LEGACY_SEED_CATEGORY_IDS,
  LEGACY_SEED_PRODUCT_IDS,
  OWNER_EMAILS,
  OWNER_NAME,
  SEED_CATEGORIES,
  SEED_PRODUCTS,
  isOwnerEmail,
} from '../constants/catalogSeed';
import {
  OperationType,
  type ApprovalRequest,
  type AuditLog,
  type Bill,
  type BillItem,
  type Business,
  type BusinessSettings,
  type Category,
  type Customer,
  type DeviceSession,
  type GstType,
  type InventoryTransaction,
  type Invite,
  type LabourWork,
  type MessageLog,
  type NotificationItem,
  type Payment,
  type PaymentMethod,
  type PaymentStatus,
  type Product,
  type ShopEntry,
  type UpiSetting,
  type UserAccount,
  type UserRole,
} from '../types';
import { generateVerificationBarcode } from '../utils/barcode';
import { hashSecret, verifySecret } from '../utils/crypto';
import { setPublicAppOriginOverride } from '../utils/publicUrl';
import {
  generateId,
  generatePublicToken,
  getDeviceMetadata,
  maskPhone,
  sanitizeIdInput,
} from '../utils/format';
import { tr } from '../utils/i18n';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export interface CartLineInput {
  productId: string;
  productCode?: string;
  productName: string;
  variantLabel?: string;
  barcode?: string;
  imageUrl?: string;
  fixedUnitPrice?: number;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
}

export interface CreateBillPayload {
  customerId?: string;
  customerName: string;
  customerMobile?: string;
  customerAddress?: string;
  items: CartLineInput[];
  gstType: GstType;
  extraDiscount?: number;
  labourCharge?: number;
  labourRatePerPiece?: number;
  autoCharge?: number;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  notes?: string;
}

interface AppContextValue {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  loadingData: boolean;
  userAccount: UserAccount | null;
  business: Business | null;
  businessSettings: BusinessSettings | null;
  upiSettings: UpiSetting | null;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  bills: Bill[];
  billItems: BillItem[];
  payments: Payment[];
  inventoryTransactions: InventoryTransaction[];
  notifications: NotificationItem[];
  messageLogs: MessageLog[];
  auditLogs: AuditLog[];
  labourWorks: LabourWork[];
  shopEntries: ShopEntry[];
  approvalRequests: ApprovalRequest[];
  staffUsers: UserAccount[];
  invites: Invite[];
  devices: DeviceSession[];
  currentDeviceId: string;
  isAdmin: boolean;
  isMpinLocked: boolean;
  accessDeniedReason: string | null;
  authError: string | null;
  theme: 'light' | 'dark';
  catalogLanguage: 'en' | 'te';
  toasts: ToastItem[];
  setTheme: (next: 'light' | 'dark') => void;
  toggleTheme: () => void;
  toggleCatalogLanguage: () => void;
  setCatalogLanguage: (lang: 'en' | 'te') => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  loginWithGoogle: () => Promise<void>;
  loginWithPassword: (identifier: string, password: string) => Promise<void>;
  linkGoogleAccountToPassword: (input: { username: string; password: string }) => Promise<void>;
  setOwnUsernameAndPassword: (input: {
    username: string;
    password?: string;
  }) => Promise<{ username: string; providerLinked: boolean; needsConsoleEnable: boolean }>;
  logout: () => Promise<void>;
  lockWithMpin: () => void;
  unlockWithMpin: (pin: string) => Promise<boolean>;
  setUserMpin: (pin: string) => Promise<void>;
  disableUserMpin: () => Promise<void>;
  createBill: (payload: CreateBillPayload) => Promise<Bill>;
  editBill: (
    billId: string,
    payload: CreateBillPayload,
    approvalRequestId?: string,
  ) => Promise<void>;
  cancelBill: (billId: string, reason?: string) => Promise<void>;
  recordPayment: (
    billId: string,
    amount: number,
    method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other',
    notes?: string,
  ) => Promise<void>;
  issueRefund: (
    billId: string,
    amount: number,
    method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other',
    notes?: string,
  ) => Promise<void>;
  togglePublicLinkRevoke: (billId: string, revoked: boolean) => Promise<void>;
  ensurePublicInvoice: (bill: Bill) => Promise<void>;
  softDeleteBill: (billId: string) => Promise<void>;
  restoreBill: (billId: string) => Promise<void>;
  purgeBill: (billId: string) => Promise<void>;
  upsertCategory: (name: string, nameTe?: string, existingId?: string) => Promise<void>;
  deleteCategory: (categoryId: string) => Promise<void>;
  upsertProduct: (
    input: Partial<Product> & {
      id?: string;
      productCode: string;
      name: string;
      category: string;
      purchasePrice: number;
      sellingPrice: number;
      stock: number;
      taxRate: number;
    },
  ) => Promise<void>;
  adjustProductStock: (
    productId: string,
    delta: number,
    type: 'restock' | 'adjustment' | 'return',
    note?: string,
  ) => Promise<void>;
  softDeleteProduct: (productId: string) => Promise<void>;
  restoreProduct: (productId: string) => Promise<void>;
  purgeProduct: (productId: string) => Promise<void>;
  upsertCustomer: (
    input: Partial<Customer> & { id?: string; name: string },
  ) => Promise<Customer>;
  deleteCustomer: (customerId: string) => Promise<void>;
  upsertLabourWork: (
    input: Partial<LabourWork> & {
      id?: string;
      workerName: string;
      workDone: string;
      workDate: string;
      wageAmount: number;
      paymentMethod: 'Cash' | 'UPI' | 'Bank Transfer' | 'Unpaid';
    },
  ) => Promise<void>;
  deleteLabourWork: (id: string) => Promise<void>;
  upsertShopEntry: (
    input: Partial<ShopEntry> & {
      id?: string;
      entryDate: string;
      type: 'income' | 'expense';
      title: string;
      amount: number;
      paymentMethod: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';
    },
  ) => Promise<void>;
  deleteShopEntry: (id: string) => Promise<void>;
  updateBusinessProfile: (patch: Partial<Business>) => Promise<void>;
  updateBusinessSettings: (patch: Partial<BusinessSettings>) => Promise<void>;
  updateUpiSettings: (patch: Partial<UpiSetting>) => Promise<void>;
  createStaffInvite: (input: {
    email: string;
    displayName: string;
    role: UserRole;
    phoneNumber?: string;
    canEditBills: boolean;
    canCancelBills: boolean;
    canViewReports: boolean;
    canManageProducts: boolean;
  }) => Promise<void>;
  createStaffWithPassword: (input: {
    username: string;
    password: string;
    displayName: string;
    role: UserRole;
    phoneNumber?: string;
    canEditBills: boolean;
    canCancelBills: boolean;
    canViewReports: boolean;
    canManageProducts: boolean;
  }) => Promise<{ username: string; authEmail: string }>;
  revokeInvite: (inviteId: string) => Promise<void>;
  updateStaffAccount: (
    uid: string,
    patch: Partial<UserAccount>,
  ) => Promise<void>;
  revokeDeviceSession: (deviceId: string, revoke: boolean) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  clearReadNotifications: () => Promise<void>;
  submitApprovalRequest: (input: {
    requestType: 'profile_update' | 'bill_edit';
    billId?: string;
    billNumber?: string;
    customerName?: string;
    grandTotal?: number;
    proposedDisplayName?: string;
    proposedPhoneNumber?: string;
    proposedEmail?: string;
    proposedPhotoDataUrl?: string;
    reason?: string;
  }) => Promise<void>;
  decideApprovalRequest: (
    requestId: string,
    decision: 'approved' | 'rejected',
    decisionNote?: string,
  ) => Promise<void>;
  sendBillMessage: (
    channel: 'whatsapp' | 'sms',
    recipientMobile: string,
    bill: Bill,
    messageBody: string,
  ) => Promise<{ mode: string; shareUrl?: string }>;
  seedInitialCatalog: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function normalizeUserRole(raw: unknown): UserRole {
  return raw === 'admin' ? 'admin' : 'staff';
}

function computeBillNumbers(payload: CreateBillPayload) {
  let subtotal = 0;
  let itemDiscountTotal = 0;
  const totalTax = 0;
  const computedLines = payload.items.map((item) => {
    const qty = Math.max(0.01, Number(item.quantity || 1));
    const unitPrice = Math.max(0, Number(item.unitPrice || 0));
    const lineGross = qty * unitPrice;
    const disc = Math.min(lineGross, Math.max(0, Number(item.discount || 0)));
    const netBeforeTax = Math.max(0, lineGross - disc);
    const rate = 0;
    const taxAmount = 0;
    const lineTotal = Number(netBeforeTax.toFixed(2));
    subtotal += lineGross;
    itemDiscountTotal += disc;
    return {
      ...item,
      quantity: qty,
      unitPrice,
      discount: disc,
      taxRate: rate,
      taxAmount,
      lineTotal,
    };
  });

  const extraDiscount = Math.max(0, Number(payload.extraDiscount || 0));
  const discountAmount = Math.min(subtotal, Number((itemDiscountTotal + extraDiscount).toFixed(2)));
  const taxableAmount = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));

  const cgstAmount = 0;
  const sgstAmount = 0;
  const igstAmount = 0;

  const labourCharge = Math.max(0, Number(payload.labourCharge || 0));
  const autoCharge = Math.max(0, Number(payload.autoCharge || 0));
  const grandTotal = Number((taxableAmount + labourCharge + autoCharge).toFixed(2));
  const amountPaid = Math.min(grandTotal, Math.max(0, Number(payload.amountPaid || 0)));
  const pendingBalance = Number(Math.max(0, grandTotal - amountPaid).toFixed(2));
  const paymentStatus: PaymentStatus =
    pendingBalance <= 0.01 ? 'paid' : amountPaid > 0 ? 'partial' : 'pending';

  return {
    computedLines,
    subtotal: Number(subtotal.toFixed(2)),
    discountAmount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax,
    labourCharge,
    autoCharge,
    grandTotal,
    amountPaid,
    pendingBalance,
    paymentStatus,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings | null>(null);
  const [upiSettings, setUpiSettings] = useState<UpiSetting | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [billItems, setBillItems] = useState<BillItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [inventoryTransactions, setInventoryTransactions] = useState<InventoryTransaction[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [messageLogs, setMessageLogs] = useState<MessageLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [labourWorks, setLabourWorks] = useState<LabourWork[]>([]);
  const [shopEntries, setShopEntries] = useState<ShopEntry[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<ApprovalRequest[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserAccount[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [accessDeniedReason, setAccessDeniedReason] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isMpinLocked, setIsMpinLocked] = useState(false);
  const [fatalFirestoreError, setFatalFirestoreError] = useState<Error | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('ucw_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [catalogLanguage, setCatalogLanguageState] = useState<'en' | 'te'>(() => {
    try {
      return localStorage.getItem('ucw_lang') === 'te' ? 'te' : 'en';
    } catch {
      return 'en';
    }
  });

  const langRef = useRef<'en' | 'te'>(catalogLanguage);
  const lastRemoteLangRef = useRef<'en' | 'te' | null>(null);
  const deviceMeta = useMemo(() => getDeviceMetadata(), []);
  const bootstrappedRef = useRef<string | null>(null);

  useEffect(() => {
    langRef.current = catalogLanguage;
    document.documentElement.lang = catalogLanguage;
  }, [catalogLanguage]);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = generateId('tst');
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyTheme = useCallback((next: 'light' | 'dark') => {
    setThemeState(next);
    try {
      localStorage.setItem('ucw_theme', next);
    } catch {
      // ignore storage errors
    }
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', next === 'dark' ? '#020617' : '#0A2240');
    }
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  }, [applyTheme, theme]);

  const applyCatalogLanguage = useCallback(
    (next: 'en' | 'te') => {
      setCatalogLanguageState(next);
      langRef.current = next;
      document.documentElement.lang = next;
      try {
        localStorage.setItem('ucw_lang', next);
      } catch {
        // ignore
      }
      if (
        businessSettings?.id &&
        firebaseUser &&
        (userAccount?.role === 'admin' || isOwnerEmail(firebaseUser.email))
      ) {
        lastRemoteLangRef.current = next;
        void updateDoc(doc(db, 'businessSettings', businessSettings.id), {
          catalogLanguage: next,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    },
    [businessSettings?.id, firebaseUser, userAccount?.role],
  );

  const toggleCatalogLanguage = useCallback(() => {
    const next = langRef.current === 'en' ? 'te' : 'en';
    applyCatalogLanguage(next);
  }, [applyCatalogLanguage]);

  useEffect(() => {
    if (theme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#020617' : '#0A2240');
    }
  }, [theme]);

  const captureSnapshotError = useCallback((err: unknown, op: OperationType, path: string) => {
    // Log structured Firestore diagnostics without crashing the entire UI on transient listener errors
    console.warn(`Firestore listener notice (${op} ${path}):`, err instanceof Error ? err.message : String(err));
    if (fatalFirestoreError) {
      setFatalFirestoreError(null);
    }
  }, [fatalFirestoreError]);

  const seedInitialCatalogInternal = useCallback(
    async (
      bizId: string,
      ownerUid: string,
      authUids: string[],
      authEmails: string[],
      replaceLegacy = true,
    ) => {
      try {
        const existingCats = await getDocs(
          query(collection(db, 'categories'), where('businessId', '==', bizId)),
        );
        const existingProds = await getDocs(
          query(collection(db, 'products'), where('businessId', '==', bizId)),
        );
        const existingCatIds = new Set(existingCats.docs.map((d) => d.id));
        const existingProdIds = new Set(existingProds.docs.map((d) => d.id));

        const newCatIds = new Set(SEED_CATEGORIES.map((c) => c.id));
        const newProdIds = new Set(SEED_PRODUCTS.map((p) => p.id));
        const legacyCatSet = new Set<string>(LEGACY_SEED_CATEGORY_IDS);
        const legacyProdSet = new Set<string>(LEGACY_SEED_PRODUCT_IDS);

        const isFirstMigrationToV2 = !SEED_PRODUCTS.some((p) => existingProdIds.has(p.id));

        const catsToDelete = replaceLegacy
          ? existingCats.docs.filter((d) =>
              isFirstMigrationToV2 ? !newCatIds.has(d.id) : legacyCatSet.has(d.id),
            )
          : [];
        const prodsToDelete = replaceLegacy
          ? existingProds.docs.filter((d) =>
              isFirstMigrationToV2 ? !newProdIds.has(d.id) : legacyProdSet.has(d.id),
            )
          : [];

        const missingCats = SEED_CATEGORIES.filter((c) => !existingCatIds.has(c.id));
        const missingProds = SEED_PRODUCTS.filter((p) => !existingProdIds.has(p.id));

        if (
          catsToDelete.length === 0 &&
          prodsToDelete.length === 0 &&
          missingCats.length === 0 &&
          missingProds.length === 0
        ) {
          return;
        }

        const batch = writeBatch(db);
        catsToDelete.forEach((d) => batch.delete(d.ref));
        prodsToDelete.forEach((d) => batch.delete(d.ref));

        missingCats.forEach((cat) => {
          batch.set(doc(db, 'categories', cat.id), {
            id: cat.id,
            businessId: bizId,
            ownerUid,
            authorizedUids: authUids,
            authorizedEmails: authEmails,
            name: cat.name,
            nameTe: cat.nameTe,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        missingProds.forEach((p) => {
          batch.set(doc(db, 'products', p.id), {
            id: p.id,
            businessId: bizId,
            ownerUid,
            authorizedUids: authUids,
            authorizedEmails: authEmails,
            productCode: p.productCode,
            name: p.name,
            nameTe: p.nameTe,
            category: p.category,
            barcode: p.barcode,
            purchasePrice: p.purchasePrice,
            sellingPrice: p.sellingPrice,
            stock: p.stock,
            lowStockThreshold: p.lowStockThreshold,
            taxRate: p.taxRate,
            unit: p.unit,
            variantsSummary: p.variantsSummary,
            imageUrl: p.imageUrl,
            description: p.description,
            isDeleted: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      } catch (err) {
        console.warn('Initial seed skipped or failed:', err);
      }
    },
    [],
  );

  // Auth state + bootstrap
  useEffect(() => {
    void testConnection();
    void getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code || '';
      const raw = err instanceof Error ? err.message : String(err);
      if (code && code !== 'auth/no-auth-event') {
        setAuthError(
          code === 'auth/unauthorized-domain'
            ? tr(
                langRef.current,
                `This domain (${window.location.hostname}) is not authorized in Firebase Authentication.`,
                `ఈ డొమైన్ (${window.location.hostname}) ఫైర్‌బేస్‌లో అనుమతించబడలేదు.`,
              )
            : raw,
        );
      }
    });

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAccessDeniedReason(null);
      if (!fbUser) {
        setUserAccount(null);
        setBusiness(null);
        setLoadingData(false);
        setIsMpinLocked(false);
        bootstrappedRef.current = null;
        setAuthReady(true);
        return;
      }

      setAuthError(null);

      if (!fbUser.email) {
        setAccessDeniedReason(
          tr(
            langRef.current,
            'Your Google account is missing an email address. Please try signing in again.',
            'మీ గూగుల్ ఖాతాలో ఇమెయిల్ లేదు. దయచేసి మళ్ళీ సైన్ ఇన్ చేయండి.',
          ),
        );
        setLoadingData(false);
        setAuthReady(true);
        return;
      }

      if (bootstrappedRef.current === fbUser.uid) {
        setAuthReady(true);
        return;
      }
      bootstrappedRef.current = fbUser.uid;
      setLoadingData(true);

      try {
        const emailLower = fbUser.email.toLowerCase();
        const isBootOwner = isOwnerEmail(emailLower);
        const userRef = doc(db, 'users', fbUser.uid);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
          const rawData = userSnap.data() as UserAccount;
          let data: UserAccount = { ...rawData, role: normalizeUserRole(rawData.role) };
          if (isBootOwner) {
            // Ensure co-owner always has full active admin rights, admin doc, and business membership
            await setDoc(doc(db, 'admins', fbUser.uid), {
              uid: fbUser.uid,
              email: emailLower,
              businessId: data.businessId || DEFAULT_BUSINESS_ID,
              createdAt: serverTimestamp(),
            });

            const bizRef = doc(db, 'businesses', data.businessId || DEFAULT_BUSINESS_ID);
            const bizSnap = await getDoc(bizRef);
            const authUids = Array.from(
              new Set([
                ...(bizSnap.exists() ? (bizSnap.data().authorizedUids || []) : []),
                ...(data.authorizedUids || []),
                fbUser.uid,
              ]),
            ).slice(0, 25);
            const authEmails = Array.from(
              new Set([
                ...(bizSnap.exists() ? (bizSnap.data().authorizedEmails || []) : []),
                ...OWNER_EMAILS,
                emailLower,
              ]),
            ).slice(0, 25);

            if (bizSnap.exists()) {
              const existingUids: string[] = bizSnap.data().authorizedUids || [];
              const existingEmails: string[] = bizSnap.data().authorizedEmails || [];
              if (
                !existingUids.includes(fbUser.uid) ||
                authEmails.some((em) => !existingEmails.includes(em))
              ) {
                await updateDoc(bizRef, {
                  authorizedUids: authUids,
                  authorizedEmails: authEmails,
                  updatedAt: serverTimestamp(),
                });
              }
            }

            if (
              data.role !== 'admin' ||
              data.status !== 'active' ||
              !data.canEditBills ||
              !data.canCancelBills ||
              !data.canViewReports ||
              !data.canManageProducts ||
              !(data.authorizedUids || []).includes(fbUser.uid)
            ) {
              const promoted: UserAccount = {
                ...data,
                role: 'admin',
                status: 'active',
                authorizedUids: authUids,
                canEditBills: true,
                canCancelBills: true,
                canViewReports: true,
                canManageProducts: true,
              };
              await updateDoc(userRef, {
                role: 'admin',
                status: 'active',
                authorizedUids: authUids,
                canEditBills: true,
                canCancelBills: true,
                canViewReports: true,
                canManageProducts: true,
                updatedAt: serverTimestamp(),
              });
              data = promoted;
            }

            setUserAccount(data);
            if (data.mpinEnabled && sessionStorage.getItem('ucw_mpin_unlocked') !== fbUser.uid) {
              setIsMpinLocked(true);
            }
            await seedInitialCatalogInternal(
              data.businessId || DEFAULT_BUSINESS_ID,
              data.ownerUid,
              authUids,
              authEmails,
            );
          } else {
            if (data.status !== 'active') {
              setAccessDeniedReason('Your staff access has been disabled or revoked by the administrator.');
              setUserAccount(null);
              setLoadingData(false);
              setAuthReady(true);
              return;
            }
            setUserAccount(data);
            if (data.mpinEnabled && sessionStorage.getItem('ucw_mpin_unlocked') !== fbUser.uid) {
              setIsMpinLocked(true);
            }
          }
        } else if (isBootOwner) {
          if (!fbUser.emailVerified) {
            setAccessDeniedReason(
              tr(
                langRef.current,
                'Tap "Continue with Google" once to activate your owner account, then set your 4-digit MPIN for quick unlock.',
                'మీ అడ్మిన్ ఖాతాను యాక్టివేట్ చేయడానికి "Continue with Google" నొక్కండి, ఆ తర్వాత త్వరిత అన్‌లాక్ కోసం 4 అంకెల MPIN సెట్ చేయండి.',
              ),
            );
            setLoadingData(false);
            setAuthReady(true);
            return;
          }
          // Bootstrap owner / co-owner account & Usha Cement Work business
          const bizRef = doc(db, 'businesses', DEFAULT_BUSINESS_ID);
          const bizSnap = await getDoc(bizRef);
          const ownerUid = bizSnap.exists() ? (bizSnap.data().ownerUid as string) : fbUser.uid;
          const authUids = bizSnap.exists()
            ? Array.from(new Set([...(bizSnap.data().authorizedUids || []), fbUser.uid])).slice(0, 25)
            : [fbUser.uid];
          const authEmails = bizSnap.exists()
            ? Array.from(
                new Set([...(bizSnap.data().authorizedEmails || []), ...OWNER_EMAILS, emailLower]),
              ).slice(0, 25)
            : Array.from(new Set([...OWNER_EMAILS, emailLower])).slice(0, 25);

          await setDoc(doc(db, 'admins', fbUser.uid), {
            uid: fbUser.uid,
            email: emailLower,
            businessId: DEFAULT_BUSINESS_ID,
            createdAt: serverTimestamp(),
          });

          if (!bizSnap.exists()) {
            await setDoc(bizRef, {
              id: DEFAULT_BUSINESS_ID,
              name: COMPANY_NAME,
              proprietor: OWNER_NAME,
              address: 'Usha Cement Work Yard, Andhra Pradesh',
              phone: '',
              gstin: '',
              currency: '₹',
              taxEnabled: false,
              defaultTaxRate: 0,
              billPrefix: 'UCW-',
              nextBillNumber: 1,
              logoUrl: COMPANY_LOGO_URL,
              ownerUid: fbUser.uid,
              ownerEmail: emailLower,
              authorizedUids: authUids,
              authorizedEmails: authEmails,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingUids: string[] = bizSnap.data().authorizedUids || [];
            const existingEmails: string[] = bizSnap.data().authorizedEmails || [];
            if (
              !existingUids.includes(fbUser.uid) ||
              authEmails.some((em) => !existingEmails.includes(em))
            ) {
              await updateDoc(bizRef, {
                authorizedUids: authUids,
                authorizedEmails: authEmails,
                updatedAt: serverTimestamp(),
              });
            }
          }

          const newAccount: UserAccount = {
            uid: fbUser.uid,
            email: emailLower,
            displayName: fbUser.displayName || OWNER_NAME,
            role: 'admin',
            status: 'active',
            businessId: DEFAULT_BUSINESS_ID,
            ownerUid,
            authorizedUids: authUids,
            canEditBills: true,
            canCancelBills: true,
            canViewReports: true,
            canManageProducts: true,
          };

          await setDoc(userRef, {
            ...newAccount,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const settingsRef = doc(db, 'businessSettings', 'default_settings');
          const settingsSnap = await getDoc(settingsRef);
          if (!settingsSnap.exists()) {
            await setDoc(settingsRef, {
              id: 'default_settings',
              businessId: DEFAULT_BUSINESS_ID,
              ownerUid,
              authorizedUids: authUids,
              authorizedEmails: authEmails,
              paperWidth: '80mm',
              fontSize: 'md',
              showLogo: true,
              showThermalLogo: true,
              showQrCode: true,
              footerMessage: 'Thank you for choosing Usha Cement Work! Visit Again.',
              invoiceNotes: 'Goods once sold will be taken back only under yard condition terms.',
              whatsappEnabled: true,
              autoWhatsAppThankYou: false,
              smsEnabled: true,
              smsSenderId: 'USHACW',
              smsDltTemplateId: '',
              updatedAt: serverTimestamp(),
            });
          }

          const upiRef = doc(db, 'upiSettings', 'default_upi');
          const upiSnap = await getDoc(upiRef);
          if (!upiSnap.exists()) {
            await setDoc(upiRef, {
              id: 'default_upi',
              businessId: DEFAULT_BUSINESS_ID,
              ownerUid,
              authorizedUids: authUids,
              authorizedEmails: authEmails,
              upiId: '',
              accountHolderName: OWNER_NAME,
              businessName: COMPANY_NAME,
              paymentDescription: 'Usha Cement Work Invoice Payment',
              activeMode: 'generated',
              updatedAt: serverTimestamp(),
            });
          }

          await seedInitialCatalogInternal(DEFAULT_BUSINESS_ID, ownerUid, authUids, authEmails);
          setUserAccount(newAccount);
        } else {
          // Check pending staff invite matching user's verified email
          const invQ = query(
            collection(db, 'invites'),
            where('email', '==', emailLower),
            where('status', '==', 'pending'),
          );
          const invSnaps = await getDocs(invQ);
          if (invSnaps.empty) {
            setAccessDeniedReason(
              `No active access found for ${fbUser.email}. Ask an owner (${OWNER_EMAILS.join(' or ')}) to send a staff invite from Settings.`,
            );
            setUserAccount(null);
          } else {
            const invDoc = invSnaps.docs[0];
            const inv = invDoc.data() as Invite;
            const authUids = Array.from(new Set([...(inv.authorizedUids || [inv.ownerUid]), fbUser.uid]));
            const newAccount: UserAccount = {
              uid: fbUser.uid,
              email: emailLower,
              displayName: inv.displayName || fbUser.displayName || 'Staff Member',
              role: normalizeUserRole(inv.role),
              status: 'active',
              businessId: inv.businessId,
              ownerUid: inv.ownerUid,
              authorizedUids: authUids,
              inviteId: inv.id,
              canEditBills: Boolean(inv.canEditBills),
              canCancelBills: Boolean(inv.canCancelBills),
              canViewReports: Boolean(inv.canViewReports),
              canManageProducts: Boolean(inv.canManageProducts),
              phoneNumber: inv.phoneNumber || '',
            };
            const batch = writeBatch(db);
            batch.set(userRef, {
              ...newAccount,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            batch.update(doc(db, 'invites', inv.id), {
              status: 'accepted',
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
            setUserAccount(newAccount);
          }
        }
      } catch (err) {
        captureSnapshotError(err, OperationType.WRITE, 'users/bootstrap');
      } finally {
        setLoadingData(false);
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, [captureSnapshotError, seedInitialCatalogInternal]);

  // Register device session and watch for revocation
  useEffect(() => {
    if (!userAccount || userAccount.status !== 'active' || !firebaseUser) return;
    const devRef = doc(db, 'devices', deviceMeta.deviceId);
    const bizId = userAccount.businessId;
    const ownerUid = userAccount.ownerUid;
    const authUids = Array.from(new Set([...(userAccount.authorizedUids || []), ownerUid, firebaseUser.uid]));

    (async () => {
      try {
        const snap = await getDoc(devRef);
        if (!snap.exists()) {
          await setDoc(devRef, {
            id: deviceMeta.deviceId,
            businessId: bizId,
            ownerUid,
            authorizedUids: authUids,
            authorizedEmails: firebaseUser.email ? [firebaseUser.email.toLowerCase()] : [],
            userId: firebaseUser.uid,
            userEmail: firebaseUser.email || '',
            userName: userAccount.displayName,
            deviceName: deviceMeta.deviceName,
            browser: deviceMeta.browser,
            deviceType: deviceMeta.deviceType,
            status: 'authorized',
            lastActiveAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          });
        } else if (snap.data().status === 'authorized') {
          await updateDoc(devRef, {
            deviceName: deviceMeta.deviceName,
            browser: deviceMeta.browser,
            lastActiveAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.warn('Device registration notice:', err);
      }
    })();
  }, [deviceMeta, firebaseUser, userAccount]);

  // Real-time Firestore subscriptions for active user
  useEffect(() => {
    if (!userAccount || userAccount.status !== 'active') return;
    const bizId = userAccount.businessId;

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'businesses', bizId),
        (snap) => {
          if (snap.exists()) setBusiness(snap.data() as Business);
        },
        (err) => captureSnapshotError(err, OperationType.GET, `businesses/${bizId}`),
      ),
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'users', userAccount.uid),
        (snap) => {
          if (snap.exists()) {
            const rawUpdated = snap.data() as UserAccount;
            const updated: UserAccount = {
              ...rawUpdated,
              role: normalizeUserRole(rawUpdated.role),
            };
            setUserAccount(updated);
            if (updated.status !== 'active') {
              setAccessDeniedReason('Your account was disabled by an administrator.');
            }
          }
        },
        (err) => captureSnapshotError(err, OperationType.GET, `users/${userAccount.uid}`),
      ),
    );

    const sortRowsDesc = <T,>(rows: T[], sortField?: string): T[] => {
      if (!sortField) return rows;
      rows.sort((a, b) => {
        const av = (a as Record<string, unknown>)[sortField];
        const bv = (b as Record<string, unknown>)[sortField];
        const am =
          av && typeof av === 'object' && 'seconds' in (av as Record<string, unknown>)
            ? Number((av as { seconds: number }).seconds)
            : 0;
        const bm =
          bv && typeof bv === 'object' && 'seconds' in (bv as Record<string, unknown>)
            ? Number((bv as { seconds: number }).seconds)
            : 0;
        return bm - am;
      });
      return rows;
    };

    const listenBizCollection = <T,>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortField?: string,
    ) => {
      const q = query(collection(db, colName), where('businessId', '==', bizId));
      const u = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as T,
          );
          setter(sortRowsDesc(rows, sortField));
        },
        (err) => captureSnapshotError(err, OperationType.LIST, colName),
      );
      unsubs.push(u);
    };

    const listenOwnCollection = <T,>(
      colName: string,
      ownerField: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortField?: string,
    ) => {
      const q = query(collection(db, colName), where(ownerField, '==', userAccount.uid));
      const u = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as T)
            .filter((row) => (row as Record<string, unknown>).businessId === bizId);
          setter(sortRowsDesc(rows, sortField));
        },
        (err) => captureSnapshotError(err, OperationType.LIST, colName),
      );
      unsubs.push(u);
    };

    const isUsrAdmin =
      userAccount.role === 'admin' || isOwnerEmail(firebaseUser?.email);

    // Core billing catalog & customer lookup shared for POS billing
    listenBizCollection<Category>('categories', setCategories);
    listenBizCollection<Product>('products', setProducts);
    listenBizCollection<Customer>('customers', setCustomers);

    if (isUsrAdmin) {
      listenBizCollection<Bill>('bills', setBills, 'createdAt');
      listenBizCollection<BillItem>('billItems', setBillItems);
      listenBizCollection<Payment>('payments', setPayments, 'createdAt');
      listenBizCollection<InventoryTransaction>('inventoryTransactions', setInventoryTransactions, 'createdAt');
      listenBizCollection<NotificationItem>('notifications', setNotifications, 'createdAt');
      listenBizCollection<MessageLog>('messageLogs', setMessageLogs, 'createdAt');
      listenBizCollection<AuditLog>('auditLogs', setAuditLogs, 'createdAt');
      listenBizCollection<LabourWork>('labourWorks', setLabourWorks, 'createdAt');
      listenBizCollection<ShopEntry>('shopEntries', setShopEntries, 'createdAt');
      listenBizCollection<ApprovalRequest>('approvalRequests', setApprovalRequests, 'createdAt');
      listenBizCollection<DeviceSession>('devices', setDevices, 'lastActiveAt');
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), where('businessId', '==', bizId)),
          (snap) =>
            setStaffUsers(
              snap.docs.map((d) => {
                const raw = d.data() as UserAccount;
                return { ...raw, role: normalizeUserRole(raw.role) };
              }),
            ),
          (err) => captureSnapshotError(err, OperationType.LIST, 'users'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'invites'), where('businessId', '==', bizId)),
          (snap) =>
            setInvites(
              snap.docs.map((d) => {
                const raw = d.data() as Invite;
                return { ...raw, role: normalizeUserRole(raw.role) };
              }),
            ),
          (err) => captureSnapshotError(err, OperationType.LIST, 'invites'),
        ),
      );
    } else {
      // Strict Staff Isolation: Staff can ONLY view bills, billItems, profile requests, and devices belonging to themselves
      listenOwnCollection<Bill>('bills', 'createdByUid', setBills, 'createdAt');
      listenOwnCollection<BillItem>('billItems', 'createdByUid', setBillItems);
      listenOwnCollection<ApprovalRequest>('approvalRequests', 'requesterUid', setApprovalRequests, 'createdAt');
      listenOwnCollection<DeviceSession>('devices', 'userId', setDevices, 'lastActiveAt');

      setPayments([]);
      setInventoryTransactions([]);
      setNotifications([]);
      setMessageLogs([]);
      setAuditLogs([]);
      setLabourWorks([]);
      setShopEntries([]);
      setStaffUsers([]);
      setInvites([]);
    }

    unsubs.push(
      onSnapshot(
        query(collection(db, 'businessSettings'), where('businessId', '==', bizId)),
        (snap) => {
          if (!snap.empty) {
            const loaded = {
              ...(snap.docs[0].data() as BusinessSettings),
              id: snap.docs[0].id,
            };
            setBusinessSettings(loaded);
            setPublicAppOriginOverride(loaded.publicAppUrl || '');
            if (loaded.catalogLanguage === 'en' || loaded.catalogLanguage === 'te') {
              const hasLocal = (() => {
                try {
                  return Boolean(localStorage.getItem('ucw_lang'));
                } catch {
                  return false;
                }
              })();
              if (
                (lastRemoteLangRef.current !== null &&
                  lastRemoteLangRef.current !== loaded.catalogLanguage) ||
                !hasLocal
              ) {
                setCatalogLanguageState(loaded.catalogLanguage);
                langRef.current = loaded.catalogLanguage;
                document.documentElement.lang = loaded.catalogLanguage;
                try {
                  localStorage.setItem('ucw_lang', loaded.catalogLanguage);
                } catch {
                  // ignore
                }
              }
              lastRemoteLangRef.current = loaded.catalogLanguage;
            }
          }
        },
        (err) => captureSnapshotError(err, OperationType.LIST, 'businessSettings'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'upiSettings'), where('businessId', '==', bizId)),
        (snap) => {
          if (!snap.empty) setUpiSettings(snap.docs[0].data() as UpiSetting);
        },
        (err) => captureSnapshotError(err, OperationType.LIST, 'upiSettings'),
      ),
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [captureSnapshotError, firebaseUser?.email, userAccount?.uid, userAccount?.businessId, userAccount?.status, userAccount?.role]);

  // Check if current device got revoked
  useEffect(() => {
    const mine = devices.find((d) => d.id === deviceMeta.deviceId);
    if (mine && mine.status === 'revoked') {
      setAccessDeniedReason('This device session was revoked by the administrator.');
      void signOut(auth);
    }
  }, [devices, deviceMeta.deviceId]);

  const isAdmin = useMemo(() => {
    if (!userAccount) return false;
    return userAccount.role === 'admin' || isOwnerEmail(firebaseUser?.email);
  }, [firebaseUser?.email, userAccount]);

  const authMeta = useCallback(() => {
    const bizId = userAccount?.businessId || DEFAULT_BUSINESS_ID;
    const ownerUid = business?.ownerUid || userAccount?.ownerUid || firebaseUser?.uid || '';
    const authorizedUids = Array.from(
      new Set([
        ...(business?.authorizedUids || []),
        ...(userAccount?.authorizedUids || []),
        ownerUid,
        firebaseUser?.uid || '',
      ].filter(Boolean)),
    ).slice(0, 25);
    const authorizedEmails = Array.from(
      new Set([
        ...(business?.authorizedEmails || []),
        BOOT_ADMIN_EMAIL,
        ...OWNER_EMAILS,
        firebaseUser?.email?.toLowerCase() || '',
      ].filter(Boolean)),
    ).slice(0, 25);
    return { bizId, ownerUid, authorizedUids, authorizedEmails };
  }, [business, firebaseUser, userAccount]);

  const writeAudit = useCallback(
    async (action: string, entityType: string, entityId: string, summary: string) => {
      if (!firebaseUser || !userAccount) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = generateId('aud');
      await setDoc(doc(db, 'auditLogs', id), {
        id,
        businessId: bizId,
        ownerUid,
        authorizedUids,
        authorizedEmails,
        action: action.slice(0, 80),
        entityType: entityType.slice(0, 60),
        entityId: entityId.slice(0, 128),
        summary: summary.slice(0, 400),
        actorUid: firebaseUser.uid,
        actorEmail: (firebaseUser.email || '').slice(0, 160),
        actorName: (userAccount.displayName || '').slice(0, 120),
        createdAt: serverTimestamp(),
      });
    },
    [authMeta, firebaseUser, userAccount],
  );

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAccessDeniedReason(null);
    const l = langRef.current;
    try {
      // Must be called synchronously inside the click handler (no await before it) so mobile browsers allow the Google popup
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred?.user?.uid) {
        try {
          sessionStorage.setItem('ucw_mpin_unlocked', cred.user.uid);
        } catch {
          // ignore storage errors
        }
        setIsMpinLocked(false);
      }
      pushToast({
        type: 'success',
        title: tr(l, 'Signed in with Google', 'గూగుల్‌తో విజయవంతంగా సైన్ ఇన్ అయ్యారు'),
      });
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      let friendly =
        err instanceof Error
          ? err.message
          : tr(l, 'Google Sign-In failed.', 'గూగుల్ సైన్-ఇన్ విఫలమైంది.');
      if (code === 'auth/popup-blocked') {
        friendly = tr(
          l,
          'Popup was blocked by your browser. Please allow popups for this site and tap Continue with Google again.',
          'బ్రౌజర్ పాప్-అప్‌ను ఆపింది. దయచేసి పాప్-అప్ అనుమతించి మళ్ళీ గూగుల్ బటన్ నొక్కండి.',
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        friendly = tr(
          l,
          'Google sign-in window was closed before completing login. Tap Continue with Google to try again.',
          'లాగిన్ పూర్తి కాకముందే గూగుల్ విండో మూసివేయబడింది. మళ్ళీ Continue with Google నొక్కండి.',
        );
      } else if (code === 'auth/unauthorized-domain') {
        friendly = tr(
          l,
          `This host (${window.location.hostname}) is not authorized for Firebase Google Sign-In.`,
          `ఈ వెబ్‌సైట్ (${window.location.hostname}) ఫైర్‌బేస్ గూగుల్ సైన్-ఇన్‌కు అనుమతించబడలేదు.`,
        );
      } else if (code === 'auth/operation-not-allowed') {
        friendly = tr(
          l,
          'Google Sign-In provider is disabled in Firebase Console.',
          'ఫైర్‌బేస్ కన్సోల్‌లో గూగుల్ సైన్-ఇన్ ఆఫ్ చేయబడింది.',
        );
      } else if (code === 'auth/network-request-failed') {
        friendly = tr(
          l,
          'Network error while connecting to Google. Check your internet connection.',
          'గూగుల్‌కు కనెక్ట్ కావడంలో నెట్‌వర్క్ లోపం. ఇంటర్నెట్ తనిఖీ చేయండి.',
        );
      }
      setAuthError(friendly);
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        pushToast({
          type: 'error',
          title: tr(l, 'Sign-In Error', 'సైన్-ఇన్ లోపం'),
          message: friendly,
        });
      }
      throw err;
    }
  }, [pushToast]);

  const normalizeUsername = (raw: string): string =>
    raw.trim().toLowerCase().replace(/^@+/, '').replace(/\s+/g, '');

  const isValidUsername = (u: string): boolean => /^[a-z0-9._-]{3,40}$/.test(u);

  const loginWithPassword = useCallback(
    async (identifier: string, password: string) => {
      setAuthError(null);
      setAccessDeniedReason(null);
      const l = langRef.current;
      const rawId = identifier.trim();
      if (!rawId || !password) {
        const msg = tr(
          l,
          'Please enter both username and password.',
          'దయచేసి యూజర్‌నేమ్ మరియు పాస్‌వర్డ్ రెండింటినీ నమోదు చేయండి.',
        );
        setAuthError(msg);
        throw new Error(msg);
      }

      let resolvedEmail = rawId.toLowerCase();
      if (!resolvedEmail.includes('@')) {
        const cleanUname = normalizeUsername(rawId);
        if (!isValidUsername(cleanUname)) {
          const msg = tr(
            l,
            'Invalid username format. Use 3–40 letters, numbers, dots, underscores, or hyphens.',
            'సరైన యూజర్‌నేమ్ నమోదు చేయండి (3–40 అక్షరాలు లేదా అంకెలు).',
          );
          setAuthError(msg);
          throw new Error(msg);
        }
        try {
          const idxSnap = await getDoc(doc(db, 'usernameIndex', cleanUname));
          if (idxSnap.exists()) {
            const idxData = idxSnap.data() as { authEmail?: string; active?: boolean };
            if (idxData.active === false) {
              const msg = tr(
                l,
                'This account has been disabled by the administrator.',
                'ఈ ఖాతాను అడ్మినిస్ట్రేటర్ నిలిపివేశారు.',
              );
              setAuthError(msg);
              throw new Error(msg);
            }
            resolvedEmail = (idxData.authEmail || `${cleanUname}@ucw.app`).toLowerCase();
          } else {
            resolvedEmail = `${cleanUname}@ucw.app`;
          }
        } catch (lookupErr) {
          // If lookup failed for non-auth reason (e.g. inactive/not found), try default domain
          if (lookupErr instanceof Error && lookupErr.message.includes('disabled')) {
            throw lookupErr;
          }
          resolvedEmail = `${cleanUname}@ucw.app`;
        }
      }

      try {
        await setPersistence(auth, browserLocalPersistence).catch(() => undefined);
        const cred = await signInWithEmailAndPassword(auth, resolvedEmail, password);
        if (cred?.user?.uid) {
          try {
            sessionStorage.setItem('ucw_mpin_unlocked', cred.user.uid);
          } catch {
            // ignore storage errors
          }
          setIsMpinLocked(false);
        }
        pushToast({
          type: 'success',
          title: tr(l, 'Signed in successfully', 'విజయవంతంగా సైన్ ఇన్ అయ్యారు'),
        });
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        let friendly = tr(
          l,
          'Invalid username or password. Please check and try again.',
          'తప్పు యూజర్‌నేమ్ లేదా పాస్‌వర్డ్. దయచేసి సరిచూసి మళ్ళీ ప్రయత్నించండి.',
        );
        if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
          friendly = tr(
            l,
            'Email/Password login is not enabled yet in Firebase Console. Enable "Email/Password" under Authentication → Sign-in method in Firebase Console.',
            'ఫైర్‌బేస్ కన్సోల్‌లో Email/Password లాగిన్ ఇంకా ఆన్ చేయబడలేదు. Firebase Console → Authentication → Sign-in method లో Email/Password ను ఆన్ చేయండి.',
          );
        } else if (code === 'auth/too-many-requests') {
          friendly = tr(
            l,
            'Too many failed login attempts. Please wait a minute and try again.',
            'ఎక్కువసార్లు తప్పు ప్రయత్నాలు జరిగాయి. దయచేసి ఒక నిమిషం తర్వాత మళ్ళీ ప్రయత్నించండి.',
          );
        } else if (code === 'auth/network-request-failed') {
          friendly = tr(
            l,
            'Network error. Please check your internet connection and retry.',
            'నెట్‌వర్క్ లోపం. మీ ఇంటర్నెట్ కనెక్షన్ తనిఖీ చేసి మళ్ళీ ప్రయత్నించండి.',
          );
        } else if (code === 'auth/user-disabled') {
          friendly = tr(
            l,
            'This account has been disabled by the administrator.',
            'ఈ ఖాతాను అడ్మినిస్ట్రేటర్ నిలిపివేశారు.',
          );
        }
        setAuthError(friendly);
        pushToast({
          type: 'error',
          title: tr(l, 'Sign-In Failed', 'సైన్-ఇన్ విఫలమైంది'),
          message: friendly,
        });
        throw err;
      }
    },
    [pushToast],
  );

  const setOwnUsernameAndPassword = useCallback(
    async (input: {
      username: string;
      password?: string;
    }): Promise<{ username: string; providerLinked: boolean; needsConsoleEnable: boolean }> => {
      const l = langRef.current;
      const current = auth.currentUser;
      if (!current || !userAccount) {
        throw new Error(tr(l, 'Please sign in first.', 'దయచేసి ముందుగా సైన్ ఇన్ చేయండి.'));
      }
      const cleanUname = normalizeUsername(input.username);
      if (!isValidUsername(cleanUname)) {
        const msg = tr(
          l,
          'Username must be 3–40 characters using lowercase letters, numbers, dots, underscores, or hyphens.',
          'యూజర్‌నేమ్ 3–40 అక్షరాలు (a-z, 0-9, ., _, -) కలిగి ఉండాలి.',
        );
        pushToast({ type: 'error', title: msg });
        throw new Error(msg);
      }

      const hasPasswordProvider = current.providerData.some((p) => p.providerId === 'password');
      const cleanPassword = (input.password || '').trim();
      if (!hasPasswordProvider && cleanPassword.length < 6) {
        const msg = tr(
          l,
          'Password must be at least 6 characters.',
          'పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.',
        );
        pushToast({ type: 'error', title: msg });
        throw new Error(msg);
      }
      if (cleanPassword.length > 0 && cleanPassword.length < 6) {
        const msg = tr(
          l,
          'Password must be at least 6 characters.',
          'పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.',
        );
        pushToast({ type: 'error', title: msg });
        throw new Error(msg);
      }

      const authEmail = (current.email || `${cleanUname}@ucw.app`).toLowerCase();

      // Check username availability safely
      const idxRef = doc(db, 'usernameIndex', cleanUname);
      let existingIdxSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
      try {
        existingIdxSnap = await getDoc(idxRef);
        if (existingIdxSnap.exists()) {
          const idxOwnerUid = (existingIdxSnap.data() as { uid?: string })?.uid;
          if (idxOwnerUid && idxOwnerUid !== current.uid) {
            const msg = tr(
              l,
              `Username "@${cleanUname}" is already taken. Choose another one.`,
              `"@${cleanUname}" యూజర్‌నేమ్ ఇప్పటికే వాడుకలో ఉంది. వేరే పేరు ఎంచుకోండి.`,
            );
            pushToast({ type: 'error', title: msg });
            throw new Error(msg);
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('already taken')) throw err;
      }

      // Link or update Firebase Auth Email/Password credential (auto-reauthenticate via Google if session is stale)
      let providerLinked = hasPasswordProvider;
      let needsConsoleEnable = false;

      const applyFirebasePassword = async () => {
        if (!hasPasswordProvider) {
          const cred = EmailAuthProvider.credential(authEmail, cleanPassword);
          await linkWithCredential(current, cred);
        } else {
          await updatePassword(current, cleanPassword);
        }
      };

      if (cleanPassword.length >= 6) {
        try {
          await applyFirebasePassword();
          providerLinked = true;
        } catch (err) {
          const code = (err as { code?: string })?.code || '';
          if (code === 'auth/provider-already-linked' || code === 'auth/email-already-in-use') {
            try {
              await updatePassword(current, cleanPassword);
              providerLinked = true;
            } catch (updErr) {
              const updCode = (updErr as { code?: string })?.code || '';
              if (updCode === 'auth/requires-recent-login') {
                await reauthenticateWithPopup(current, googleProvider);
                await updatePassword(current, cleanPassword);
                providerLinked = true;
              } else {
                throw updErr;
              }
            }
          } else if (code === 'auth/requires-recent-login') {
            try {
              await reauthenticateWithPopup(current, googleProvider);
              await applyFirebasePassword();
              providerLinked = true;
            } catch (reauthErr) {
              const msg = tr(
                l,
                'Google verification was cancelled. Please try saving again to confirm your identity.',
                'గూగుల్ నిర్ధారణ రద్దు చేయబడింది. దయచేసి మళ్ళీ సేవ్ చేయండి.',
              );
              pushToast({
                type: 'error',
                title: tr(l, 'Verification Needed', 'నిర్ధారణ అవసరం'),
                message: msg,
              });
              throw reauthErr;
            }
          } else if (
            code === 'auth/operation-not-allowed' ||
            code === 'auth/configuration-not-found'
          ) {
            // Reserve the username cleanly in Firestore and guide admin to toggle Email/Password in Firebase Console
            needsConsoleEnable = true;
            providerLinked = false;
          } else {
            const msg =
              err instanceof Error
                ? err.message
                : tr(
                    l,
                    'Could not save password right now. Please try again.',
                    'పాస్‌వర్డ్ సేవ్ కాలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి.',
                  );
            pushToast({
              type: 'error',
              title: tr(l, 'Password Update Error', 'పాస్‌వర్డ్ లోపం'),
              message: msg,
            });
            throw new Error(msg);
          }
        }
      }

      // Compute PBKDF2-SHA256 hash metadata when password is supplied
      const hashedCred = cleanPassword.length >= 6 ? await hashSecret(cleanPassword) : null;

      // Update usernameIndex and userAccount in Firestore
      const oldUname = userAccount.username ? normalizeUsername(userAccount.username) : '';
      const bizId = userAccount.businessId || DEFAULT_BUSINESS_ID;

      if (existingIdxSnap && existingIdxSnap.exists()) {
        await updateDoc(idxRef, {
          username: cleanUname,
          authEmail,
          uid: current.uid,
          businessId: bizId,
          active: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(idxRef, {
          username: cleanUname,
          authEmail,
          uid: current.uid,
          businessId: bizId,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (oldUname && oldUname !== cleanUname) {
        await deleteDoc(doc(db, 'usernameIndex', oldUname)).catch(() => undefined);
      }

      await updateDoc(doc(db, 'users', current.uid), {
        username: cleanUname,
        authEmail,
        passwordEnabled: providerLinked,
        ...(hashedCred
          ? {
              passwordHash: hashedCred.hash,
              passwordSalt: hashedCred.salt,
              passwordUpdatedAt: serverTimestamp(),
            }
          : {}),
        updatedAt: serverTimestamp(),
      });

      if (needsConsoleEnable) {
        pushToast({
          type: 'info',
          title: tr(
            l,
            `Username "@${cleanUname}" saved — enable Email/Password in Firebase Console to finish`,
            `"@${cleanUname}" యూజర్‌నేమ్ సేవ్ అయింది — పాస్‌వర్డ్ లాగిన్ కోసం Firebase Console లో Email/Password ఆన్ చేయండి`,
          ),
        });
      } else {
        pushToast({
          type: 'success',
          title: tr(
            l,
            `Username "@${cleanUname}" & password login active!`,
            `"@${cleanUname}" యూజర్‌నేమ్ & పాస్‌వర్డ్ లాగిన్ యాక్టివ్ అయింది!`,
          ),
        });
      }

      return { username: cleanUname, providerLinked, needsConsoleEnable };
    },
    [pushToast, userAccount],
  );

  const linkGoogleAccountToPassword = useCallback(
    async (input: { username: string; password: string }) => {
      setAuthError(null);
      setAccessDeniedReason(null);
      const l = langRef.current;
      const cleanUname = normalizeUsername(input.username);
      const cleanPassword = input.password.trim();

      if (!isValidUsername(cleanUname)) {
        const msg = tr(
          l,
          'Username must be 3–40 characters (lowercase letters, numbers, dots, underscores, hyphens).',
          'యూజర్‌నేమ్ 3–40 అక్షరాలు (a-z, 0-9, ., _, -) కలిగి ఉండాలి.',
        );
        setAuthError(msg);
        throw new Error(msg);
      }
      if (cleanPassword.length < 6) {
        const msg = tr(
          l,
          'Password must be at least 6 characters.',
          'పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.',
        );
        setAuthError(msg);
        throw new Error(msg);
      }

      // Verify ownership once via Google popup, then attach Email/Password credential permanently
      const res = await signInWithPopup(auth, googleProvider);
      const fbUser = res.user;
      const authEmail = (fbUser.email || '').toLowerCase();
      if (!authEmail) {
        throw new Error(tr(l, 'Could not read account email.', 'ఖాతా ఇమెయిల్ పొందలేకపోయాము.'));
      }

      const hasPasswordProvider = fbUser.providerData.some((p) => p.providerId === 'password');
      try {
        if (!hasPasswordProvider) {
          const cred = EmailAuthProvider.credential(authEmail, cleanPassword);
          await linkWithCredential(fbUser, cred);
        } else {
          await updatePassword(fbUser, cleanPassword);
        }
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/provider-already-linked') {
          await updatePassword(fbUser, cleanPassword);
        } else {
          let friendly = err instanceof Error ? err.message : String(err);
          if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
            friendly = tr(
              l,
              'Email/Password provider is not enabled yet in Firebase Console. Open Firebase Console → Authentication → Sign-in method and enable "Email/Password".',
              'ఫైర్‌బేస్ కన్సోల్‌లో Email/Password ఇంకా ఆన్ చేయబడలేదు. Firebase Console → Authentication → Sign-in method లో Email/Password ఆన్ చేయండి.',
            );
          }
          setAuthError(friendly);
          pushToast({ type: 'error', title: tr(l, 'Setup Failed', 'సెటప్ విఫలమైంది'), message: friendly });
          throw new Error(friendly);
        }
      }

      // Register usernameIndex & update user profile after auth bootstrap settles
      const bizId = DEFAULT_BUSINESS_ID;
      const idxRef = doc(db, 'usernameIndex', cleanUname);
      const idxExisting = await getDoc(idxRef).catch(() => null);
      if (idxExisting && idxExisting.exists() && idxExisting.data().uid !== fbUser.uid) {
        const msg = tr(
          l,
          `Password was linked, but "@${cleanUname}" is already taken. Sign in with your email and pick another username in My Profile.`,
          `పాస్‌వర్డ్ లింక్ అయింది, కానీ "@${cleanUname}" ఇప్పటికే వాడుకలో ఉంది. మీ ఇమెయిల్‌తో సైన్ ఇన్ చేసి వేరే యూజర్‌నేమ్ ఎంచుకోండి.`,
        );
        pushToast({ type: 'info', title: msg });
        return;
      }

      if (idxExisting && idxExisting.exists()) {
        await updateDoc(idxRef, {
          username: cleanUname,
          authEmail,
          uid: fbUser.uid,
          businessId: bizId,
          active: true,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      } else {
        await setDoc(idxRef, {
          username: cleanUname,
          authEmail,
          uid: fbUser.uid,
          businessId: bizId,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }

      await updateDoc(doc(db, 'users', fbUser.uid), {
        username: cleanUname,
        authEmail,
        passwordEnabled: true,
        passwordUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);

      pushToast({
        type: 'success',
        title: tr(
          l,
          `Username "@${cleanUname}" & password activated!`,
          `"@${cleanUname}" యూజర్‌నేమ్ & పాస్‌వర్డ్ యాక్టివేట్ అయ్యాయి!`,
        ),
      });
    },
    [pushToast],
  );

  const logout = useCallback(async () => {
    const l = langRef.current;
    try {
      sessionStorage.removeItem('ucw_mpin_unlocked');
      await signOut(auth);
      pushToast({ type: 'info', title: tr(l, 'Signed out', 'సైన్ అవుట్ అయ్యారు') });
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(l, 'Logout failed', 'లాగ్ అవుట్ విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, [pushToast]);

  const lockWithMpin = useCallback(() => {
    if (!userAccount?.mpinEnabled) return;
    sessionStorage.removeItem('ucw_mpin_unlocked');
    setIsMpinLocked(true);
  }, [userAccount?.mpinEnabled]);

  // Automatic 15-minute inactivity lock when user has MPIN enabled
  useEffect(() => {
    if (!firebaseUser || !userAccount?.mpinEnabled || isMpinLocked) return;
    const IDLE_LIMIT_MS = 15 * 60 * 1000;
    let timer = window.setTimeout(() => {
      lockWithMpin();
    }, IDLE_LIMIT_MS);

    let lastReset = Date.now();
    const resetTimer = () => {
      const now = Date.now();
      if (now - lastReset < 10_000) return;
      lastReset = now;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        lockWithMpin();
      }, IDLE_LIMIT_MS);
    };

    window.addEventListener('pointerdown', resetTimer, { passive: true });
    window.addEventListener('keydown', resetTimer);
    window.addEventListener('touchstart', resetTimer, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.removeEventListener('touchstart', resetTimer);
    };
  }, [firebaseUser, isMpinLocked, lockWithMpin, userAccount?.mpinEnabled]);

  const unlockWithMpin = useCallback(
    async (pin: string) => {
      if (!userAccount?.mpinHash || !userAccount?.mpinSalt || !firebaseUser) return false;
      const ok = await verifySecret(pin, userAccount.mpinHash, userAccount.mpinSalt);
      if (ok) {
        sessionStorage.setItem('ucw_mpin_unlocked', firebaseUser.uid);
        setIsMpinLocked(false);
        return true;
      }
      return false;
    },
    [firebaseUser, userAccount],
  );

  const setUserMpin = useCallback(
    async (pin: string) => {
      if (!firebaseUser || !userAccount) return;
      const cleanPin = pin.replace(/\D/g, '');
      if (cleanPin.length < 4 || cleanPin.length > 6) {
        pushToast({
          type: 'error',
          title: tr(langRef.current, 'Enter a 4 to 6 digit MPIN', '4 నుండి 6 అంకెల MPIN నమోదు చేయండి'),
        });
        throw new Error('MPIN must be 4 to 6 digits.');
      }
      try {
        const { hash, salt } = await hashSecret(cleanPin);
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          mpinHash: hash,
          mpinSalt: salt,
          mpinEnabled: true,
          mpinUpdatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setUserAccount((prev) =>
          prev ? { ...prev, mpinHash: hash, mpinSalt: salt, mpinEnabled: true } : prev,
        );
        try {
          sessionStorage.setItem('ucw_mpin_unlocked', firebaseUser.uid);
          localStorage.setItem(`ucw_mpin_len_${firebaseUser.uid}`, String(cleanPin.length));
        } catch {
          // ignore storage errors
        }
        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            'MPIN enabled! Next time open directly with your MPIN.',
            'MPIN యాక్టివేట్ అయింది! ఇకపై నేరుగా MPIN తో ఓపెన్ చేయవచ్చు.',
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, pushToast, userAccount],
  );

  const disableUserMpin = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        mpinHash: '',
        mpinSalt: '',
        mpinEnabled: false,
        mpinUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setUserAccount((prev) =>
        prev ? { ...prev, mpinHash: '', mpinSalt: '', mpinEnabled: false } : prev,
      );
      try {
        localStorage.removeItem(`ucw_mpin_len_${firebaseUser.uid}`);
      } catch {
        // ignore
      }
      setIsMpinLocked(false);
      pushToast({
        type: 'info',
        title: tr(langRef.current, 'MPIN quick-lock disabled', 'MPIN క్విక్-లాక్ ఆఫ్ చేయబడింది'),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    }
  }, [firebaseUser, pushToast]);

  const createBill = useCallback(
    async (payload: CreateBillPayload): Promise<Bill> => {
      if (!firebaseUser || !userAccount) {
        throw new Error('Authentication required to create a bill.');
      }
      if (!payload.items.length) {
        throw new Error('Add at least one product to the bill.');
      }

      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const calc = computeBillNumbers(payload);
      const billId = generateId('bill');
      const publicToken = generatePublicToken();
      const prefix = business?.billPrefix || 'SLP-';

      try {
        let billNumber: string;
        try {
          billNumber = await runTransaction(db, async (tx) => {
            const bizRef = doc(db, 'businesses', bizId);
            const bizSnap = await tx.get(bizRef);
            const currentNum = bizSnap.exists() ? Number(bizSnap.data().nextBillNumber || 1001) : 1001;
            const formatted = `${prefix}${String(currentNum).padStart(4, '0')}`;
            if (bizSnap.exists()) {
              tx.update(bizRef, {
                nextBillNumber: currentNum + 1,
                updatedAt: serverTimestamp(),
              });
            }
            return formatted;
          });
        } catch {
          // Graceful fallback if business counter transaction hits contention or transient latency
          const maxNum = bills.reduce((max, b) => {
            const digits = Number((b.billNumber || '').replace(/\D/g, ''));
            return Number.isFinite(digits) && digits > max ? digits : max;
          }, 1000);
          billNumber = `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
        }

        const safeBillNumber = (billNumber || `${prefix}0001`).trim().slice(0, 60) || 'UCW-0001';
        const itemsSummary = calc.computedLines
          .map((i) => `${i.productName}${i.variantLabel ? ` (${i.variantLabel})` : ''} x${i.quantity}`)
          .join(', ')
          .slice(0, 580);
        const verificationBarcode = generateVerificationBarcode(safeBillNumber).slice(0, 64);

        // Resolve existing customer ID without blocking the core commit
        let resolvedCustomerId = payload.customerId ? sanitizeIdInput(payload.customerId) : '';
        let shouldCreateCustomer = false;
        if (!resolvedCustomerId && payload.customerName.trim()) {
          const matched = customers.find(
            (c) =>
              (payload.customerMobile && c.mobile === payload.customerMobile.trim()) ||
              c.name.toLowerCase() === payload.customerName.trim().toLowerCase(),
          );
          if (matched) {
            resolvedCustomerId = matched.id;
          } else if (payload.customerName.trim().toLowerCase() !== 'walk-in customer') {
            resolvedCustomerId = generateId('cust');
            shouldCreateCustomer = true;
          }
        }

        const safeNum = (n: number) => (Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : 0);

        const billDoc: Bill = {
          id: billId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          billNumber: safeBillNumber,
          customerId: resolvedCustomerId.slice(0, 128),
          customerName: payload.customerName.trim().slice(0, 160) || 'Walk-in Customer',
          customerMobile: (payload.customerMobile || '').trim().slice(0, 30),
          customerAddress: (payload.customerAddress || '').trim().slice(0, 400),
          itemsSummary,
          itemCount: calc.computedLines.length,
          subtotal: safeNum(calc.subtotal),
          discountAmount: safeNum(calc.discountAmount),
          taxableAmount: safeNum(calc.taxableAmount),
          gstType: 'NONE',
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          labourCharge: safeNum(calc.labourCharge),
          labourRatePerPiece: safeNum(Number(payload.labourRatePerPiece || 0)),
          autoCharge: safeNum(calc.autoCharge),
          grandTotal: safeNum(calc.grandTotal),
          amountPaid: safeNum(calc.amountPaid),
          pendingBalance: safeNum(calc.pendingBalance),
          paymentMethod: payload.paymentMethod,
          paymentStatus: calc.paymentStatus,
          billStatus: 'active',
          publicToken,
          publicLinkRevoked: false,
          verificationBarcode,
          createdByUid: firebaseUser.uid,
          createdByName: (userAccount.displayName || OWNER_NAME).trim().slice(0, 120) || OWNER_NAME,
          notes: (payload.notes || '').trim().slice(0, 400),
          isDeleted: false,
        };

        // 1A. Commit the primary bill document first so billItems/payments see an existing bill
        // and never exceed Firestore's 20-call security-rule limit for multi-doc batches.
        await setDoc(doc(db, 'bills', billId), {
          ...billDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // 1B. Commit billItems in compact chunks of 5 per batch
        const createdBillItems: BillItem[] = calc.computedLines.map((line, index) => {
          const itemId = generateId('bi');
          const rawImg = (line.imageUrl || '').trim();
          const safeImg = rawImg && !rawImg.startsWith('data:') ? rawImg.slice(0, 2000) : '';
          return {
            id: itemId,
            billId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            productId: sanitizeIdInput(line.productId || `item_${index + 1}`),
            productCode: (line.productCode || '').trim().slice(0, 40),
            productName: (line.productName || 'Item').trim().slice(0, 160) || 'Item',
            variantLabel: (line.variantLabel || '').trim().slice(0, 80),
            barcode: (line.barcode || '').trim().slice(0, 80),
            imageUrl: safeImg,
            quantity: Math.max(0.01, Number.isFinite(line.quantity) ? line.quantity : 1),
            unitPrice: safeNum(line.unitPrice),
            discount: safeNum(line.discount),
            taxRate: safeNum(line.taxRate),
            taxAmount: safeNum(line.taxAmount),
            lineTotal: safeNum(line.lineTotal),
            createdByUid: firebaseUser.uid,
          };
        });

        const ITEM_CHUNK_SIZE = 5;
        for (let i = 0; i < createdBillItems.length; i += ITEM_CHUNK_SIZE) {
          const chunk = createdBillItems.slice(i, i + ITEM_CHUNK_SIZE);
          const itemBatch = writeBatch(db);
          chunk.forEach((itemRecord) => {
            itemBatch.set(doc(db, 'billItems', itemRecord.id), {
              ...itemRecord,
              createdAt: serverTimestamp(),
            });
          });
          await itemBatch.commit();
        }

        // 1C. Independent writes for public invoice snapshot & initial payment (never hits batch read cap)
        const parallelCoreWrites: Array<Promise<unknown>> = [
          setDoc(doc(db, 'publicInvoices', publicToken), {
            token: publicToken,
            billId,
            businessId: bizId,
            ownerUid,
            revoked: false,
            invoiceNumber: safeBillNumber,
            issuedAtIso: new Date().toISOString(),
            businessName: (business?.name || COMPANY_NAME).trim().slice(0, 160) || COMPANY_NAME,
            businessPhone: (business?.phone || '').slice(0, 30),
            businessAddress: (business?.address || '').slice(0, 400),
            businessGstin: '',
            businessLogoUrl: APP_LOGO_URL,
            customerName: billDoc.customerName,
            customerPhoneMasked: maskPhone(billDoc.customerMobile).slice(0, 30),
            customerAddress: (billDoc.customerAddress || '').slice(0, 400),
            itemsSummary: itemsSummary.slice(0, 1500),
            itemsJson: JSON.stringify(
              createdBillItems.map((l) => ({
                name: l.productName,
                variant: l.variantLabel || '',
                qty: l.quantity,
                price: l.unitPrice,
                tax: 0,
                total: l.lineTotal,
              })),
            ).slice(0, 7900),
            subtotal: billDoc.subtotal,
            discountAmount: billDoc.discountAmount,
            cgstAmount: 0,
            sgstAmount: 0,
            igstAmount: 0,
            totalTax: 0,
            labourCharge: billDoc.labourCharge,
            labourRatePerPiece: billDoc.labourRatePerPiece,
            autoCharge: billDoc.autoCharge,
            grandTotal: billDoc.grandTotal,
            amountPaid: billDoc.amountPaid,
            pendingBalance: billDoc.pendingBalance,
            paymentMethod: payload.paymentMethod,
            paymentStatus: calc.paymentStatus,
            upiId: (upiSettings?.upiId || '').slice(0, 120),
            upiName: (upiSettings?.accountHolderName || OWNER_NAME).slice(0, 120),
            ...(upiSettings?.activeMode === 'uploaded' && upiSettings?.uploadedQrDataUrl
              ? { upiQrImage: upiSettings.uploadedQrDataUrl.slice(0, 300000) }
              : {}),
            verificationBarcode,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((pubErr) => {
            console.warn('Public invoice snapshot notice:', pubErr);
          }),
        ];

        if (billDoc.amountPaid > 0) {
          const payMethod =
            payload.paymentMethod === 'Unpaid' ? 'Cash' : payload.paymentMethod;
          const payId = generateId('pay');
          const refText = (payload.paymentReference || '').trim().slice(0, 120);
          parallelCoreWrites.push(
            setDoc(doc(db, 'payments', payId), {
              id: payId,
              businessId: bizId,
              ownerUid,
              authorizedUids,
              authorizedEmails,
              billId,
              billNumber: safeBillNumber,
              customerId: billDoc.customerId,
              customerName: billDoc.customerName,
              amount: billDoc.amountPaid,
              method: payMethod,
              ...(refText ? { referenceId: refText } : {}),
              status: 'completed',
              type: 'payment',
              recordedByUid: firebaseUser.uid,
              recordedByName: billDoc.createdByName,
              notes: `Initial payment for ${safeBillNumber}`.slice(0, 300),
              createdAt: serverTimestamp(),
            }).catch((payErr) => {
              console.warn('Initial payment record notice:', payErr);
            }),
          );
        }

        await Promise.allSettled(parallelCoreWrites);

        const optimisticBill: Bill = { ...billDoc, createdAt: new Date(), updatedAt: new Date() };
        const optimisticItems: BillItem[] = createdBillItems.map((it) => ({
          ...it,
          createdAt: new Date(),
        }));
        setBills((prev) => (prev.some((b) => b.id === billId) ? prev : [optimisticBill, ...prev]));
        setBillItems((prev) => {
          const existingIds = new Set(prev.map((i) => i.id));
          const fresh = optimisticItems.filter((i) => !existingIds.has(i.id));
          return fresh.length > 0 ? [...prev, ...fresh] : prev;
        });

        // 2. NON-BLOCKING SECONDARY SYNC: customer totals, stock, invoices, notifications, audit
        const secondaryTasks: Array<Promise<unknown>> = [];

        if (shouldCreateCustomer && resolvedCustomerId) {
          secondaryTasks.push(
            setDoc(doc(db, 'customers', resolvedCustomerId), {
              id: resolvedCustomerId,
              businessId: bizId,
              ownerUid,
              authorizedUids,
              authorizedEmails,
              name: payload.customerName.trim().slice(0, 160),
              mobile: (payload.customerMobile || '').trim().slice(0, 30),
              address: (payload.customerAddress || '').trim().slice(0, 400),
              totalPurchases: calc.grandTotal,
              outstandingBalance: calc.pendingBalance,
              billCount: 1,
              lastPurchaseAt: serverTimestamp(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          );
        } else if (resolvedCustomerId) {
          const existingCust = customers.find((c) => c.id === resolvedCustomerId);
          if (existingCust) {
            secondaryTasks.push(
              updateDoc(doc(db, 'customers', resolvedCustomerId), {
                totalPurchases: Number((existingCust.totalPurchases + calc.grandTotal).toFixed(2)),
                outstandingBalance: Number(
                  (existingCust.outstandingBalance + calc.pendingBalance).toFixed(2),
                ),
                billCount: (existingCust.billCount || 0) + 1,
                lastPurchaseAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }).catch(() => undefined),
            );
          }
        }

        calc.computedLines.forEach((line) => {
          const prod = products.find((p) => p.id === line.productId);
          if (!prod) return;
          const prevStock = Number(prod.stock || 0);
          const nextStock = Number((prevStock - line.quantity).toFixed(2));
          secondaryTasks.push(
            updateDoc(doc(db, 'products', prod.id), {
              stock: nextStock,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          );
          const txId = generateId('invtx');
          secondaryTasks.push(
            setDoc(doc(db, 'inventoryTransactions', txId), {
              id: txId,
              businessId: bizId,
              ownerUid,
              authorizedUids,
              authorizedEmails,
              productId: prod.id,
              productName: prod.name.slice(0, 160),
              type: 'sale',
              quantityChange: -line.quantity,
              previousStock: prevStock,
              newStock: nextStock,
              billId,
              billNumber,
              note: `Sold on ${billNumber}`,
              createdByUid: firebaseUser.uid,
              createdAt: serverTimestamp(),
            }).catch(() => undefined),
          );

          const threshold = Number(prod.lowStockThreshold ?? 10);
          if (nextStock <= threshold) {
            const lowNotifId = generateId('ntf');
            secondaryTasks.push(
              setDoc(doc(db, 'notifications', lowNotifId), {
                id: lowNotifId,
                businessId: bizId,
                ownerUid,
                authorizedUids,
                authorizedEmails,
                title: `Low Stock Alert: ${prod.name}`.slice(0, 160),
                message: `Remaining stock is ${nextStock} ${prod.unit || 'units'} (threshold ${threshold}).`.slice(0, 400),
                type: 'low_stock',
                relatedRecordType: 'product',
                relatedRecordId: prod.id,
                isRead: false,
                createdAt: serverTimestamp(),
              }).catch(() => undefined),
            );
          }
        });

        const invId = generateId('inv');
        secondaryTasks.push(
          setDoc(doc(db, 'invoices', invId), {
            id: invId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            billId,
            invoiceNumber: billNumber,
            publicToken,
            revoked: false,
            customerName: billDoc.customerName,
            grandTotal: calc.grandTotal,
            paymentStatus: calc.paymentStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch(() => undefined),
        );

        const ntfId = generateId('ntf');
        secondaryTasks.push(
          setDoc(doc(db, 'notifications', ntfId), {
            id: ntfId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            title: `New Bill ${billNumber}`,
            message: `${billDoc.customerName} · ₹${calc.grandTotal.toLocaleString('en-IN')} (${calc.paymentStatus})`.slice(0, 400),
            type: 'bill',
            relatedRecordType: 'bill',
            relatedRecordId: billId,
            billNumber,
            amount: calc.grandTotal,
            customerName: billDoc.customerName,
            creatorName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
            isRead: false,
            createdAt: serverTimestamp(),
          }).catch(() => undefined),
        );

        const audId = generateId('aud');
        secondaryTasks.push(
          setDoc(doc(db, 'auditLogs', audId), {
            id: audId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            action: 'CREATE_BILL',
            entityType: 'bill',
            entityId: billId,
            summary: `Created ${billNumber} for ${billDoc.customerName} (₹${calc.grandTotal})`.slice(0, 400),
            actorUid: firebaseUser.uid,
            actorEmail: (firebaseUser.email || '').slice(0, 160),
            actorName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
            createdAt: serverTimestamp(),
          }).catch(() => undefined),
        );

        void Promise.allSettled(secondaryTasks);

        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            `Invoice ${billNumber} Generated`,
            `ఇన్‌వాయిస్ ${billNumber} తయారైంది`,
          ),
          message: `${tr(langRef.current, 'Grand Total', 'మొత్తం బిల్')} ₹${calc.grandTotal.toLocaleString('en-IN')}`,
        });
        return optimisticBill;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'bills/create');
      }
    },
    [authMeta, bills, business, customers, firebaseUser, products, pushToast, upiSettings, userAccount],
  );

  const editBill = useCallback(
    async (billId: string, payload: CreateBillPayload, approvalRequestId?: string) => {
      if (!firebaseUser || !userAccount) return;
      const existingBill = bills.find((b) => b.id === billId);
      if (!existingBill) throw new Error('Bill not found.');
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const calc = computeBillNumbers(payload);
      const existingItems = billItems.filter((i) => i.billId === billId);

      try {
        // 1. CORE ATOMIC COMMIT: bill + billItems + publicInvoices (+ approval consumption if staff)
        const coreBatch = writeBatch(db);
        const stockDeltaMap = new Map<string, number>();
        existingItems.forEach((oldItem) => {
          stockDeltaMap.set(
            oldItem.productId,
            (stockDeltaMap.get(oldItem.productId) || 0) + oldItem.quantity,
          );
          coreBatch.delete(doc(db, 'billItems', oldItem.id));
        });

        const updatedBillItems: BillItem[] = [];
        calc.computedLines.forEach((newItem) => {
          stockDeltaMap.set(
            newItem.productId,
            (stockDeltaMap.get(newItem.productId) || 0) - newItem.quantity,
          );
          const itemId = generateId('bi');
          const itemRecord: BillItem = {
            id: itemId,
            billId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            productId: newItem.productId,
            productCode: (newItem.productCode || '').slice(0, 40),
            productName: newItem.productName.slice(0, 160),
            variantLabel: (newItem.variantLabel || '').slice(0, 80),
            barcode: (newItem.barcode || '').slice(0, 80),
            imageUrl: (newItem.imageUrl || '').slice(0, 2000),
            quantity: newItem.quantity,
            unitPrice: newItem.unitPrice,
            discount: newItem.discount,
            taxRate: newItem.taxRate,
            taxAmount: newItem.taxAmount,
            lineTotal: newItem.lineTotal,
          };
          updatedBillItems.push({ ...itemRecord, createdAt: new Date() });
          coreBatch.set(doc(db, 'billItems', itemId), {
            ...itemRecord,
            createdAt: serverTimestamp(),
          });
        });

        const itemsSummary = calc.computedLines
          .map((i) => `${i.productName}${i.variantLabel ? ` (${i.variantLabel})` : ''} x${i.quantity}`)
          .join(', ')
          .slice(0, 580);

        const billUpdate: Record<string, unknown> = {
          customerName: payload.customerName.trim().slice(0, 160) || 'Walk-in Customer',
          customerMobile: (payload.customerMobile || '').trim().slice(0, 30),
          customerAddress: (payload.customerAddress || '').trim().slice(0, 400),
          itemsSummary,
          itemCount: calc.computedLines.length,
          subtotal: calc.subtotal,
          discountAmount: calc.discountAmount,
          taxableAmount: calc.taxableAmount,
          gstType: 'NONE',
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          labourCharge: calc.labourCharge,
          labourRatePerPiece: Number(payload.labourRatePerPiece || 0),
          autoCharge: calc.autoCharge,
          grandTotal: calc.grandTotal,
          amountPaid: calc.amountPaid,
          pendingBalance: calc.pendingBalance,
          paymentMethod: payload.paymentMethod,
          paymentStatus: calc.paymentStatus,
          notes: (payload.notes || '').trim().slice(0, 400),
          editedByUid: firebaseUser.uid,
          editedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          editedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        if (!isAdmin && approvalRequestId) {
          billUpdate.editApprovedForUid = '';
          billUpdate.editApprovalRequestId = '';
          coreBatch.update(doc(db, 'approvalRequests', approvalRequestId), {
            status: 'consumed',
            consumedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        coreBatch.update(doc(db, 'bills', billId), billUpdate);

        if (existingBill.publicToken) {
          const pubRef = doc(db, 'publicInvoices', existingBill.publicToken);
          const pubSnap = await getDoc(pubRef).catch(() => null);
          const pubFields = {
            customerName: billUpdate.customerName,
            customerPhoneMasked: maskPhone(payload.customerMobile),
            customerAddress: (payload.customerAddress || '').trim().slice(0, 400),
            businessLogoUrl: APP_LOGO_URL,
            itemsSummary: itemsSummary.slice(0, 1500),
            itemsJson: JSON.stringify(
              calc.computedLines.map((l) => ({
                name: l.productName,
                variant: l.variantLabel || '',
                qty: l.quantity,
                price: l.unitPrice,
                tax: 0,
                total: l.lineTotal,
              })),
            ).slice(0, 7900),
            subtotal: calc.subtotal,
            discountAmount: calc.discountAmount,
            cgstAmount: 0,
            sgstAmount: 0,
            igstAmount: 0,
            totalTax: 0,
            labourCharge: calc.labourCharge,
            labourRatePerPiece: Number(payload.labourRatePerPiece || 0),
            autoCharge: calc.autoCharge,
            grandTotal: calc.grandTotal,
            amountPaid: calc.amountPaid,
            pendingBalance: calc.pendingBalance,
            paymentMethod: payload.paymentMethod,
            paymentStatus: calc.paymentStatus,
            upiId: (upiSettings?.upiId || '').slice(0, 120),
            upiName: (upiSettings?.accountHolderName || OWNER_NAME).slice(0, 120),
            updatedAt: serverTimestamp(),
          };
          if (pubSnap?.exists()) {
            coreBatch.update(pubRef, pubFields);
          } else {
            coreBatch.set(pubRef, {
              token: existingBill.publicToken,
              billId,
              businessId: bizId,
              ownerUid,
              revoked: false,
              invoiceNumber: existingBill.billNumber,
              issuedAtIso: new Date().toISOString(),
              businessName: (business?.name || COMPANY_NAME).slice(0, 160),
              businessPhone: (business?.phone || '').slice(0, 30),
              businessAddress: (business?.address || '').slice(0, 400),
              businessGstin: '',
              verificationBarcode:
                existingBill.verificationBarcode || generateVerificationBarcode(existingBill.billNumber),
              createdAt: serverTimestamp(),
              ...pubFields,
            });
          }
        }

        await coreBatch.commit();

        // Immediate optimistic local update
        setBills((prev) =>
          prev.map((b) =>
            b.id === billId
              ? {
                  ...b,
                  customerName: String(billUpdate.customerName),
                  customerMobile: String(billUpdate.customerMobile),
                  customerAddress: String(billUpdate.customerAddress),
                  itemsSummary,
                  itemCount: calc.computedLines.length,
                  subtotal: calc.subtotal,
                  discountAmount: calc.discountAmount,
                  taxableAmount: calc.taxableAmount,
                  labourCharge: calc.labourCharge,
                  labourRatePerPiece: Number(payload.labourRatePerPiece || 0),
                  autoCharge: calc.autoCharge,
                  grandTotal: calc.grandTotal,
                  amountPaid: calc.amountPaid,
                  pendingBalance: calc.pendingBalance,
                  paymentMethod: payload.paymentMethod,
                  paymentStatus: calc.paymentStatus,
                  notes: String(billUpdate.notes),
                  updatedAt: new Date(),
                }
              : b,
          ),
        );
        setBillItems((prev) => [...prev.filter((i) => i.billId !== billId), ...updatedBillItems]);

        // 2. NON-BLOCKING SECONDARY SYNC
        const secondaryTasks: Array<Promise<unknown>> = [];

        stockDeltaMap.forEach((delta, prodId) => {
          if (Math.abs(delta) < 0.001) return;
          const prod = products.find((p) => p.id === prodId);
          if (!prod) return;
          const prevStock = Number(prod.stock || 0);
          const nextStock = Number((prevStock + delta).toFixed(2));
          secondaryTasks.push(
            updateDoc(doc(db, 'products', prodId), {
              stock: nextStock,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          );
          const txId = generateId('invtx');
          secondaryTasks.push(
            setDoc(doc(db, 'inventoryTransactions', txId), {
              id: txId,
              businessId: bizId,
              ownerUid,
              authorizedUids,
              authorizedEmails,
              productId: prodId,
              productName: prod.name.slice(0, 160),
              type: 'adjustment',
              quantityChange: delta,
              previousStock: prevStock,
              newStock: nextStock,
              billId,
              billNumber: existingBill.billNumber,
              note: `Bill ${existingBill.billNumber} edited`,
              createdByUid: firebaseUser.uid,
              createdAt: serverTimestamp(),
            }).catch(() => undefined),
          );
        });

        secondaryTasks.push(
          getDocs(
            query(
              collection(db, 'invoices'),
              where('businessId', '==', bizId),
              where('billId', '==', billId),
            ),
          )
            .then((invSnap) =>
              Promise.allSettled(
                invSnap.docs.map((d) =>
                  updateDoc(d.ref, {
                    customerName: billUpdate.customerName,
                    grandTotal: calc.grandTotal,
                    paymentStatus: calc.paymentStatus,
                    updatedAt: serverTimestamp(),
                  }),
                ),
              ),
            )
            .catch(() => undefined),
        );

        if (existingBill.customerId) {
          const cust = customers.find((c) => c.id === existingBill.customerId);
          if (cust) {
            const totalDiff = calc.grandTotal - existingBill.grandTotal;
            const balDiff = calc.pendingBalance - existingBill.pendingBalance;
            secondaryTasks.push(
              updateDoc(doc(db, 'customers', cust.id), {
                totalPurchases: Math.max(0, Number((cust.totalPurchases + totalDiff).toFixed(2))),
                outstandingBalance: Math.max(
                  0,
                  Number((cust.outstandingBalance + balDiff).toFixed(2)),
                ),
                updatedAt: serverTimestamp(),
              }).catch(() => undefined),
            );
          }
        }

        const audId = generateId('aud');
        secondaryTasks.push(
          setDoc(doc(db, 'auditLogs', audId), {
            id: audId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            action: 'EDIT_BILL',
            entityType: 'bill',
            entityId: billId,
            summary: `Edited ${existingBill.billNumber}: ₹${existingBill.grandTotal} -> ₹${calc.grandTotal}`,
            actorUid: firebaseUser.uid,
            actorEmail: (firebaseUser.email || '').slice(0, 160),
            actorName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
            createdAt: serverTimestamp(),
          }).catch(() => undefined),
        );

        void Promise.allSettled(secondaryTasks);

        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            `Bill ${existingBill.billNumber} updated`,
            `బిల్ ${existingBill.billNumber} అప్‌డేట్ అయింది`,
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bills/${billId}`);
      }
    },
    [
      authMeta,
      billItems,
      bills,
      business?.address,
      business?.name,
      business?.phone,
      customers,
      firebaseUser,
      isAdmin,
      products,
      pushToast,
      upiSettings?.accountHolderName,
      upiSettings?.upiId,
      userAccount,
    ],
  );

  const updateBillResilient = useCallback(
    async (
      billId: string,
      fallbackBill: Bill,
      patch: Record<string, unknown>,
    ) => {
      const billRef = doc(db, 'bills', billId);
      const isFsTimestamp = (v: unknown): boolean =>
        v instanceof Timestamp ||
        (typeof v === 'object' &&
          v !== null &&
          typeof (v as { seconds?: unknown }).seconds === 'number' &&
          typeof (v as { nanoseconds?: unknown }).nanoseconds === 'number');

      try {
        await updateDoc(billRef, {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        return;
      } catch {
        // Fallback for legacy bill docs with unknown extra fields, null/non-Timestamp fields,
        // or mismatched doc IDs: read fresh server doc, strip non-schema fields, and rewrite cleanly.
        const rawSnap = await getDocFromServer(billRef)
          .catch(() => getDoc(billRef))
          .catch(() => null);
        const docExists = Boolean(rawSnap?.exists());
        const raw = (docExists ? rawSnap?.data() : {}) as Record<string, unknown>;
        const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
        const safeUids =
          Array.isArray(raw.authorizedUids) && raw.authorizedUids.length > 0
            ? (raw.authorizedUids as unknown[])
                .filter((u): u is string => typeof u === 'string' && u.length > 0 && u.length <= 128)
                .slice(0, 25)
            : (authorizedUids.length > 0 ? authorizedUids : [firebaseUser?.uid || '']).filter(
                (u) => typeof u === 'string' && u.length > 0 && u.length <= 128,
              );
        const safeEmails = Array.isArray(raw.authorizedEmails)
          ? (raw.authorizedEmails as unknown[])
              .filter((e): e is string => typeof e === 'string' && e.length > 0 && e.length <= 160)
              .slice(0, 25)
          : authorizedEmails
              .filter((e) => typeof e === 'string' && e.length > 0 && e.length <= 160)
              .slice(0, 25);

        const num = (v: unknown, fb = 0) => {
          const n = Number(v);
          return Number.isFinite(n) && n >= 0 ? n : fb;
        };
        const str = (v: unknown, max: number, fb = '') => String(v ?? fb).slice(0, max);
        const nonEmptyStr = (v: unknown): string =>
          typeof v === 'string' && v.trim().length > 0 ? v.trim() : '';
        const isExactValidId = (v: unknown): v is string =>
          typeof v === 'string' && v.length >= 1 && v.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(v);
        const isExactValidStr = (v: unknown, max: number): v is string =>
          typeof v === 'string' && v.length >= 1 && v.length <= max;
        const safeId = (v: unknown, fb: string): string => {
          const cleaned = String(v ?? '')
            .trim()
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(0, 128);
          return cleaned || fb.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'bill_doc';
        };

        const rawGst = String(raw.gstType ?? fallbackBill.gstType ?? 'NONE');
        const safeGst = ['NONE', 'CGST_SGST', 'IGST'].includes(rawGst) ? rawGst : 'NONE';
        const rawMethod = String(
          patch.paymentMethod ?? raw.paymentMethod ?? fallbackBill.paymentMethod ?? 'Cash',
        );
        const safeMethod = ['Cash', 'UPI', 'Bank Transfer', 'Other', 'Unpaid'].includes(rawMethod)
          ? rawMethod
          : 'Cash';
        const rawPayStatus = String(
          patch.paymentStatus ?? raw.paymentStatus ?? fallbackBill.paymentStatus ?? 'pending',
        );
        const safePayStatus = ['paid', 'partial', 'pending', 'cancelled', 'refunded'].includes(
          rawPayStatus,
        )
          ? rawPayStatus
          : 'pending';
        const rawBillStatus = String(
          patch.billStatus ?? raw.billStatus ?? fallbackBill.billStatus ?? 'active',
        );
        const safeBillStatus = ['active', 'cancelled', 'refunded'].includes(rawBillStatus)
          ? rawBillStatus
          : 'active';

        // Preserve exact server strings when valid so immutability rules always match verbatim
        const resolvedId = isExactValidId(raw.id)
          ? raw.id
          : safeId(nonEmptyStr(fallbackBill.id) || billId, billId);
        const resolvedBizId = isExactValidId(raw.businessId)
          ? raw.businessId
          : safeId(nonEmptyStr(fallbackBill.businessId) || bizId, bizId);
        const resolvedOwnerUid = isExactValidStr(raw.ownerUid, 128)
          ? raw.ownerUid
          : (nonEmptyStr(fallbackBill.ownerUid) || ownerUid || firebaseUser?.uid || '').slice(0, 128);
        const resolvedBillNumber = isExactValidStr(raw.billNumber, 60)
          ? raw.billNumber
          : (nonEmptyStr(fallbackBill.billNumber) || billId).slice(0, 60);
        const resolvedCreatedByUid = docExists
          ? isExactValidStr(raw.createdByUid, 128)
            ? raw.createdByUid
            : (nonEmptyStr(fallbackBill.createdByUid) || firebaseUser?.uid || '').slice(0, 128)
          : (firebaseUser?.uid || '').slice(0, 128);

        const cleanDoc: Record<string, unknown> = {
          id: resolvedId,
          businessId: resolvedBizId,
          ownerUid: resolvedOwnerUid,
          authorizedUids: safeUids.length > 0 ? safeUids : [firebaseUser?.uid || ownerUid || 'owner'],
          authorizedEmails: safeEmails,
          billNumber: resolvedBillNumber,
          customerId: str(raw.customerId ?? fallbackBill.customerId ?? '', 128),
          customerName:
            nonEmptyStr(raw.customerName) ||
            nonEmptyStr(fallbackBill.customerName) ||
            'Walk-in Customer',
          customerMobile: str(raw.customerMobile ?? fallbackBill.customerMobile ?? '', 30),
          customerAddress: str(raw.customerAddress ?? fallbackBill.customerAddress ?? '', 400),
          itemsSummary: str(raw.itemsSummary ?? fallbackBill.itemsSummary ?? '', 2000),
          itemCount: Math.max(0, Math.round(num(raw.itemCount ?? fallbackBill.itemCount, 1))),
          subtotal: num(raw.subtotal ?? fallbackBill.subtotal, 0),
          discountAmount: num(raw.discountAmount ?? fallbackBill.discountAmount, 0),
          taxableAmount: num(raw.taxableAmount ?? fallbackBill.taxableAmount, 0),
          gstType: safeGst,
          cgstAmount: num(raw.cgstAmount ?? fallbackBill.cgstAmount, 0),
          sgstAmount: num(raw.sgstAmount ?? fallbackBill.sgstAmount, 0),
          igstAmount: num(raw.igstAmount ?? fallbackBill.igstAmount, 0),
          totalTax: num(raw.totalTax ?? fallbackBill.totalTax, 0),
          labourCharge: num(raw.labourCharge ?? fallbackBill.labourCharge, 0),
          labourRatePerPiece: num(raw.labourRatePerPiece ?? fallbackBill.labourRatePerPiece, 0),
          autoCharge: num(raw.autoCharge ?? fallbackBill.autoCharge, 0),
          grandTotal: num(patch.grandTotal ?? raw.grandTotal ?? fallbackBill.grandTotal, 0),
          amountPaid: num(patch.amountPaid ?? raw.amountPaid ?? fallbackBill.amountPaid, 0),
          pendingBalance: num(
            patch.pendingBalance ?? raw.pendingBalance ?? fallbackBill.pendingBalance,
            0,
          ),
          paymentMethod: safeMethod,
          paymentStatus: safePayStatus,
          billStatus: safeBillStatus,
          publicToken: str(raw.publicToken ?? fallbackBill.publicToken ?? '', 128),
          publicLinkRevoked: Boolean(
            patch.publicLinkRevoked ??
              raw.publicLinkRevoked ??
              fallbackBill.publicLinkRevoked ??
              false,
          ),
          verificationBarcode: str(
            raw.verificationBarcode ?? fallbackBill.verificationBarcode ?? '',
            64,
          ),
          createdByUid: resolvedCreatedByUid,
          createdByName: str(raw.createdByName ?? fallbackBill.createdByName ?? OWNER_NAME, 120),
          notes: str(patch.notes ?? raw.notes ?? fallbackBill.notes ?? '', 400),
          isDeleted: Boolean(patch.isDeleted ?? raw.isDeleted ?? fallbackBill.isDeleted ?? false),
          createdAt:
            docExists && isFsTimestamp(raw.createdAt)
              ? raw.createdAt
              : isFsTimestamp(fallbackBill.createdAt)
              ? fallbackBill.createdAt
              : serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        cleanDoc.customerName = String(cleanDoc.customerName).slice(0, 160);

        if (typeof raw.editedByUid === 'string') cleanDoc.editedByUid = str(raw.editedByUid, 128);
        if (typeof raw.editedByName === 'string') cleanDoc.editedByName = str(raw.editedByName, 120);
        if (isFsTimestamp(raw.editedAt)) cleanDoc.editedAt = raw.editedAt;
        if (typeof raw.editApprovedForUid === 'string')
          cleanDoc.editApprovedForUid = str(raw.editApprovedForUid, 128);
        if (typeof raw.editApprovalRequestId === 'string')
          cleanDoc.editApprovalRequestId = str(raw.editApprovalRequestId, 128);
        if (isFsTimestamp(raw.editApprovedAt)) cleanDoc.editApprovedAt = raw.editApprovedAt;
        if (typeof raw.editApprovedByName === 'string')
          cleanDoc.editApprovedByName = str(raw.editApprovedByName, 120);

        if (patch.deletedAt !== undefined) cleanDoc.deletedAt = patch.deletedAt;
        else if (isFsTimestamp(raw.deletedAt)) cleanDoc.deletedAt = raw.deletedAt;
        if (patch.deletedAtMs !== undefined) cleanDoc.deletedAtMs = patch.deletedAtMs;
        else if (typeof raw.deletedAtMs === 'number') cleanDoc.deletedAtMs = raw.deletedAtMs;
        if (patch.deleteExpiresAtMs !== undefined) cleanDoc.deleteExpiresAtMs = patch.deleteExpiresAtMs;
        else if (typeof raw.deleteExpiresAtMs === 'number')
          cleanDoc.deleteExpiresAtMs = raw.deleteExpiresAtMs;
        if (patch.deletedByUid !== undefined) cleanDoc.deletedByUid = str(patch.deletedByUid, 128);
        else if (typeof raw.deletedByUid === 'string')
          cleanDoc.deletedByUid = str(raw.deletedByUid, 128);
        if (patch.deletedByName !== undefined) cleanDoc.deletedByName = str(patch.deletedByName, 120);
        else if (typeof raw.deletedByName === 'string')
          cleanDoc.deletedByName = str(raw.deletedByName, 120);

        await setDoc(billRef, cleanDoc);
      }
    },
    [authMeta, firebaseUser?.uid],
  );

  const cancelBill = useCallback(
    async (billId: string, reason = 'Cancelled by user') => {
      if (!firebaseUser || !userAccount) return;
      const bill = bills.find((b) => b.id === billId);
      if (!bill || bill.billStatus !== 'active') return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const items = billItems.filter((i) => i.billId === billId);
      const nextNotes = `${bill.notes ? `${bill.notes} | ` : ''}Cancelled: ${reason}`.slice(0, 400);

      try {
        // 1. CORE WRITE: cancel the bill directly with self-healing support for legacy docs
        await updateBillResilient(billId, bill, {
          billStatus: 'cancelled',
          paymentStatus: 'cancelled',
          publicLinkRevoked: true,
          notes: nextNotes,
        });

        // Immediate optimistic local update
        setBills((prev) =>
          prev.map((b) =>
            b.id === billId
              ? {
                  ...b,
                  billStatus: 'cancelled',
                  paymentStatus: 'cancelled',
                  publicLinkRevoked: true,
                  notes: nextNotes,
                  updatedAt: new Date(),
                }
              : b,
          ),
        );

        // 2. Sync public invoice link (best-effort awaited)
        if (bill.publicToken) {
          const cancelPubRef = doc(db, 'publicInvoices', bill.publicToken);
          await updateDoc(cancelPubRef, {
            paymentStatus: 'cancelled',
            revoked: true,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
        }

        // 2. NON-BLOCKING SECONDARY SYNC: restore stock, customer totals, invoices, notification, audit
        const secondaryTasks: Array<Promise<unknown>> = [];

        items.forEach((item) => {
          const prod = products.find((p) => p.id === item.productId);
          if (!prod) return;
          const prev = Number(prod.stock || 0);
          const next = Number((prev + item.quantity).toFixed(2));
          secondaryTasks.push(
            updateDoc(doc(db, 'products', prod.id), {
              stock: next,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          );
          const txId = generateId('invtx');
          secondaryTasks.push(
            setDoc(doc(db, 'inventoryTransactions', txId), {
              id: txId,
              businessId: bizId,
              ownerUid,
              authorizedUids,
              authorizedEmails,
              productId: prod.id,
              productName: prod.name.slice(0, 160),
              type: 'return',
              quantityChange: item.quantity,
              previousStock: prev,
              newStock: next,
              billId,
              billNumber: bill.billNumber,
              note: `Restored on cancellation of ${bill.billNumber}`,
              createdByUid: firebaseUser.uid,
              createdAt: serverTimestamp(),
            }).catch(() => undefined),
          );
        });

        if (bill.customerId) {
          const cust = customers.find((c) => c.id === bill.customerId);
          if (cust) {
            secondaryTasks.push(
              updateDoc(doc(db, 'customers', cust.id), {
                totalPurchases: Math.max(0, Number((cust.totalPurchases - bill.grandTotal).toFixed(2))),
                outstandingBalance: Math.max(
                  0,
                  Number((cust.outstandingBalance - bill.pendingBalance).toFixed(2)),
                ),
                updatedAt: serverTimestamp(),
              }).catch(() => undefined),
            );
          }
        }

        secondaryTasks.push(
          getDocs(
            query(
              collection(db, 'invoices'),
              where('businessId', '==', bizId),
              where('billId', '==', billId),
            ),
          )
            .then((invSnap) =>
              Promise.allSettled(
                invSnap.docs.map((d) =>
                  updateDoc(d.ref, {
                    paymentStatus: 'cancelled',
                    revoked: true,
                    updatedAt: serverTimestamp(),
                  }),
                ),
              ),
            )
            .catch(() => undefined),
        );

        const ntfId = generateId('ntf');
        secondaryTasks.push(
          setDoc(doc(db, 'notifications', ntfId), {
            id: ntfId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            title: `Bill Cancelled: ${bill.billNumber}`,
            message: `Stock restored. Reason: ${reason}`.slice(0, 400),
            type: 'cancellation',
            relatedRecordType: 'bill',
            relatedRecordId: billId,
            billNumber: bill.billNumber,
            amount: bill.grandTotal,
            customerName: bill.customerName,
            isRead: false,
            createdAt: serverTimestamp(),
          }).catch(() => undefined),
        );

        const audId = generateId('aud');
        secondaryTasks.push(
          setDoc(doc(db, 'auditLogs', audId), {
            id: audId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            action: 'CANCEL_BILL',
            entityType: 'bill',
            entityId: billId,
            summary: `Cancelled ${bill.billNumber}: ${reason}`.slice(0, 400),
            actorUid: firebaseUser.uid,
            actorEmail: (firebaseUser.email || '').slice(0, 160),
            actorName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
            createdAt: serverTimestamp(),
          }).catch(() => undefined),
        );

        void Promise.allSettled(secondaryTasks);

        pushToast({
          type: 'info',
          title: tr(
            langRef.current,
            `Bill ${bill.billNumber} cancelled & stock restored`,
            `బిల్ ${bill.billNumber} రద్దు చేయబడింది & స్టాక్ తిరిగి చేర్చబడింది`,
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bills/${billId}`);
      }
    },
    [authMeta, billItems, bills, customers, firebaseUser, products, pushToast, updateBillResilient, userAccount],
  );

  const buildPublicInvoicePayload = useCallback(
    (
      bill: Bill,
      overrides?: {
        amountPaid?: number;
        pendingBalance?: number;
        paymentMethod?: string;
        paymentStatus?: PaymentStatus;
      },
    ) => {
      const { bizId, ownerUid } = authMeta();
      const itemsForBill = billItems.filter((i) => i.billId === bill.id);
      const effectivePaid =
        overrides?.amountPaid ?? Math.max(0, Number(bill.amountPaid || 0));
      const effectiveBal =
        overrides?.pendingBalance ?? Math.max(0, Number(bill.pendingBalance || 0));
      const effectiveMethod = overrides?.paymentMethod ?? bill.paymentMethod;
      const effectiveStatus = overrides?.paymentStatus ?? bill.paymentStatus;

      return {
        token: bill.publicToken,
        billId: bill.id,
        businessId: bizId,
        ownerUid,
        revoked: Boolean(bill.publicLinkRevoked),
        invoiceNumber: bill.billNumber,
        issuedAtIso:
          typeof bill.createdAt === 'string' && bill.createdAt
            ? bill.createdAt
            : new Date().toISOString(),
        businessName: (business?.name || COMPANY_NAME).slice(0, 160),
        businessPhone: (business?.phone || '').slice(0, 30),
        businessAddress: (business?.address || '').slice(0, 400),
        businessGstin: '',
        businessLogoUrl: APP_LOGO_URL,
        customerName: (bill.customerName || 'Walk-in Customer').slice(0, 160),
        customerPhoneMasked: maskPhone(bill.customerMobile),
        customerAddress: (bill.customerAddress || '').slice(0, 400),
        itemsSummary: (bill.itemsSummary || '').slice(0, 1500),
        itemsJson: JSON.stringify(
          itemsForBill.map((l) => ({
            name: l.productName,
            variant: l.variantLabel || '',
            qty: l.quantity,
            price: l.unitPrice,
            tax: 0,
            total: l.lineTotal,
          })),
        ).slice(0, 7900),
        subtotal: Math.max(0, Number(bill.subtotal || 0)),
        discountAmount: Math.max(0, Number(bill.discountAmount || 0)),
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTax: 0,
        labourCharge: Math.max(0, Number(bill.labourCharge || 0)),
        labourRatePerPiece: Math.max(0, Number(bill.labourRatePerPiece || 0)),
        autoCharge: Math.max(0, Number(bill.autoCharge || 0)),
        grandTotal: Math.max(0, Number(bill.grandTotal || 0)),
        amountPaid: effectivePaid,
        pendingBalance: effectiveBal,
        paymentMethod: effectiveMethod,
        paymentStatus: effectiveStatus,
        upiId: (upiSettings?.upiId || '').slice(0, 120),
        upiName: (upiSettings?.accountHolderName || OWNER_NAME).slice(0, 120),
        ...(upiSettings?.activeMode === 'uploaded' && upiSettings?.uploadedQrDataUrl
          ? { upiQrImage: upiSettings.uploadedQrDataUrl.slice(0, 300000) }
          : {}),
        verificationBarcode: (
          bill.verificationBarcode || generateVerificationBarcode(bill.billNumber)
        ).slice(0, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    },
    [
      authMeta,
      billItems,
      business?.address,
      business?.name,
      business?.phone,
      upiSettings?.accountHolderName,
      upiSettings?.activeMode,
      upiSettings?.upiId,
      upiSettings?.uploadedQrDataUrl,
    ],
  );

  const ensurePublicInvoice = useCallback(
    async (bill: Bill) => {
      if (!firebaseUser || !userAccount || !bill.publicToken) return;
      try {
        const pubRef = doc(db, 'publicInvoices', bill.publicToken);
        const pubSnap = await getDoc(pubRef).catch(() => null);
        if (!pubSnap?.exists()) {
          await setDoc(pubRef, buildPublicInvoicePayload(bill));
          return;
        }
        // Only owner/admin can update existing public invoice snapshots after bill creation
        if (!isAdmin) return;
        const existing = pubSnap.data() as Record<string, unknown>;
        const targetDue = Math.max(0, Number(bill.pendingBalance || 0));
        const targetPaid = Math.max(0, Number(bill.amountPaid || 0));
        const currentUpi = (upiSettings?.upiId || '').slice(0, 120);
        const currentQrImg =
          upiSettings?.activeMode === 'uploaded' && upiSettings?.uploadedQrDataUrl
            ? upiSettings.uploadedQrDataUrl.slice(0, 300000)
            : '';
        const statusDrift =
          existing.paymentStatus !== bill.paymentStatus ||
          Math.abs(Number(existing.pendingBalance ?? 0) - targetDue) > 0.01 ||
          Math.abs(Number(existing.amountPaid ?? 0) - targetPaid) > 0.01;
        const upiDrift =
          isAdmin &&
          ((Boolean(currentUpi) && existing.upiId !== currentUpi) ||
            (existing.upiQrImage || '') !== currentQrImg);

        if (statusDrift || upiDrift) {
          await updateDoc(pubRef, {
            amountPaid: targetPaid,
            pendingBalance: targetDue,
            paymentMethod: bill.paymentMethod,
            paymentStatus: bill.paymentStatus,
            ...(upiDrift
              ? {
                  upiId: currentUpi,
                  upiName: (upiSettings?.accountHolderName || OWNER_NAME).slice(0, 120),
                  upiQrImage: currentQrImg,
                }
              : {}),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking safeguard when previewing receipts
      }
    },
    [
      buildPublicInvoicePayload,
      firebaseUser,
      isAdmin,
      upiSettings?.accountHolderName,
      upiSettings?.activeMode,
      upiSettings?.upiId,
      upiSettings?.uploadedQrDataUrl,
      userAccount,
    ],
  );

  const recordPayment = useCallback(
    async (
      billId: string,
      amount: number,
      method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other',
      notes?: string,
    ) => {
      if (!firebaseUser || !userAccount) return;
      if (!isAdmin) {
        throw new Error('Only the owner can edit or record payments on bills after creation.');
      }
      const bill = bills.find((b) => b.id === billId);
      if (!bill) return;

      const effectiveDue = Math.max(
        0,
        Number(
          (bill.pendingBalance ?? Math.max(0, bill.grandTotal - bill.amountPaid)).toFixed(2),
        ),
      );
      if (effectiveDue <= 0.009) {
        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Bill is already paid in full', 'ఈ బిల్ ఇప్పటికే పూర్తిగా చెల్లించబడింది'),
        });
        return;
      }

      const requestedAmt = Number(amount);
      const payAmt = Math.min(
        effectiveDue,
        Math.max(0.01, Number.isFinite(requestedAmt) && requestedAmt > 0 ? requestedAmt : effectiveDue),
      );

      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const safeUids = authorizedUids.length > 0 ? authorizedUids : [firebaseUser.uid];
      const safeEmails = authorizedEmails.filter((e) => typeof e === 'string' && e.length > 0);
      const safeMethod: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other' = (
        ['Cash', 'UPI', 'Bank Transfer', 'Other'] as const
      ).includes(method)
        ? method
        : 'Cash';
      const safeBillNumber = String(bill.billNumber || billId).trim().slice(0, 60) || billId.slice(0, 60);
      const safeCustomerName = String(bill.customerName || 'Walk-in Customer').trim().slice(0, 160) || 'Walk-in Customer';
      const safeRecordedByName = String(userAccount.displayName || OWNER_NAME).trim().slice(0, 120) || OWNER_NAME;

      const rawNextPaid = Number((Number(bill.amountPaid || 0) + payAmt).toFixed(2));
      const rawNextBal = Math.max(0, Number((Number(bill.grandTotal || 0) - rawNextPaid).toFixed(2)));
      const nextStatus: PaymentStatus = rawNextBal <= 0.01 ? 'paid' : 'partial';
      const nextBal = nextStatus === 'paid' ? 0 : rawNextBal;
      const nextPaid = nextStatus === 'paid' ? Math.max(0, Number(bill.grandTotal || 0)) : rawNextPaid;
      const payId = generateId('pay');

      let activeWritePath = `bills/${billId}`;
      try {
        // 1. Update bill document (with automatic self-healing if legacy bill doc has extra/null fields)
        await updateBillResilient(billId, bill, {
          amountPaid: nextPaid,
          pendingBalance: nextBal,
          paymentMethod: safeMethod,
          paymentStatus: nextStatus,
        });

        // 2. Record payment transaction (isolated so exact path is reported if anything fails)
        activeWritePath = `payments/${payId}`;
        const trimmedRef = typeof notes === 'string' ? notes.trim().slice(0, 120) : '';
        await setDoc(doc(db, 'payments', payId), {
          id: payId,
          businessId: bizId,
          ownerUid: ownerUid || firebaseUser.uid,
          authorizedUids: safeUids,
          authorizedEmails: safeEmails,
          billId,
          billNumber: safeBillNumber,
          customerId: String(bill.customerId || '').slice(0, 128),
          customerName: safeCustomerName,
          amount: payAmt,
          method: safeMethod,
          ...(trimmedRef ? { referenceId: trimmedRef } : {}),
          status: 'completed',
          type: 'payment',
          recordedByUid: firebaseUser.uid,
          recordedByName: safeRecordedByName,
          notes: String(notes || `Due collection for ${safeBillNumber}`).slice(0, 300),
          createdAt: serverTimestamp(),
        });

        // Optimistically update local bill & payments state so History & Receipt modals flip to PAID immediately
        setBills((prev) =>
          prev.map((b) =>
            b.id === billId
              ? {
                  ...b,
                  amountPaid: nextPaid,
                  pendingBalance: nextBal,
                  paymentMethod: safeMethod,
                  paymentStatus: nextStatus,
                  updatedAt: new Date(),
                }
              : b,
          ),
        );
        setPayments((prev) =>
          prev.some((p) => p.id === payId)
            ? prev
            : [
                {
                  id: payId,
                  businessId: bizId,
                  ownerUid: ownerUid || firebaseUser.uid,
                  authorizedUids: safeUids,
                  authorizedEmails: safeEmails,
                  billId,
                  billNumber: safeBillNumber,
                  customerId: String(bill.customerId || '').slice(0, 128),
                  customerName: safeCustomerName,
                  amount: payAmt,
                  method: safeMethod,
                  status: 'completed',
                  type: 'payment',
                  recordedByUid: firebaseUser.uid,
                  recordedByName: safeRecordedByName,
                  notes: String(notes || `Due collection for ${safeBillNumber}`).slice(0, 300),
                  createdAt: new Date(),
                },
                ...prev,
              ],
        );

        // 3. Immediately sync customer public link (with self-healing rewrite preserving createdAt)
        if (bill.publicToken) {
          const pubRef = doc(db, 'publicInvoices', bill.publicToken);
          try {
            await updateDoc(pubRef, {
              amountPaid: nextPaid,
              pendingBalance: nextBal,
              paymentMethod: safeMethod,
              paymentStatus: nextStatus,
              updatedAt: serverTimestamp(),
            });
          } catch {
            try {
              const pubSnap = await getDoc(pubRef).catch(() => null);
              const freshPayload = buildPublicInvoicePayload(bill, {
                amountPaid: nextPaid,
                pendingBalance: nextBal,
                paymentMethod: safeMethod,
                paymentStatus: nextStatus,
              });
              if (pubSnap?.exists()) {
                const existingPub = pubSnap.data() as Record<string, unknown>;
                const existingCreated = existingPub.createdAt;
                const validCreated =
                  existingCreated instanceof Timestamp ||
                  (typeof existingCreated === 'object' &&
                    existingCreated !== null &&
                    typeof (existingCreated as { seconds?: unknown }).seconds === 'number' &&
                    typeof (existingCreated as { nanoseconds?: unknown }).nanoseconds === 'number');
                await setDoc(pubRef, {
                  ...freshPayload,
                  createdAt: validCreated ? existingCreated : serverTimestamp(),
                });
              } else {
                await setDoc(pubRef, freshPayload);
              }
            } catch {
              // Non-blocking fallback
            }
          }
        }

        // 3. Best-effort secondary sync (legacy invoices, customer balance, notification)
        const secondaryTasks: Array<Promise<unknown>> = [];

        secondaryTasks.push(
          getDocs(
            query(
              collection(db, 'invoices'),
              where('businessId', '==', bizId),
              where('billId', '==', billId),
            ),
          )
            .then((invSnap) =>
              Promise.allSettled(
                invSnap.docs.map((d) =>
                  updateDoc(d.ref, { paymentStatus: nextStatus, updatedAt: serverTimestamp() }),
                ),
              ),
            )
            .catch(() => undefined),
        );

        if (bill.customerId) {
          const cust = customers.find((c) => c.id === bill.customerId);
          if (cust) {
            secondaryTasks.push(
              updateDoc(doc(db, 'customers', cust.id), {
                outstandingBalance: Math.max(
                  0,
                  Number((Number(cust.outstandingBalance || 0) - payAmt).toFixed(2)),
                ),
                updatedAt: serverTimestamp(),
              }).catch(() => undefined),
            );
          }
        }

        const ntfId = generateId('ntf');
        secondaryTasks.push(
          setDoc(doc(db, 'notifications', ntfId), {
            id: ntfId,
            businessId: bizId,
            ownerUid: ownerUid || firebaseUser.uid,
            authorizedUids: safeUids,
            authorizedEmails: safeEmails,
            title: `Payment Received (${safeBillNumber})`.slice(0, 160),
            message: `₹${payAmt.toLocaleString('en-IN')} via ${safeMethod} from ${safeCustomerName}.`.slice(0, 400),
            type: 'payment',
            relatedRecordType: 'bill',
            relatedRecordId: billId,
            billNumber: safeBillNumber.slice(0, 40),
            amount: payAmt,
            customerName: safeCustomerName,
            isRead: false,
            createdAt: serverTimestamp(),
          }).catch(() => undefined),
        );

        void Promise.allSettled(secondaryTasks);

        pushToast({
          type: 'success',
          title:
            nextStatus === 'paid'
              ? tr(
                  langRef.current,
                  `Marked PAID (₹${payAmt.toLocaleString('en-IN')} via ${safeMethod})`,
                  `చెల్లింపు పూర్తయింది (₹${payAmt.toLocaleString('en-IN')} · ${safeMethod})`,
                )
              : tr(
                  langRef.current,
                  `Recorded payment of ₹${payAmt.toLocaleString('en-IN')}`,
                  `₹${payAmt.toLocaleString('en-IN')} చెల్లింపు నమోదు చేయబడింది`,
                ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, activeWritePath);
      }
    },
    [
      authMeta,
      bills,
      buildPublicInvoicePayload,
      customers,
      firebaseUser,
      pushToast,
      updateBillResilient,
      userAccount,
    ],
  );

  const issueRefund = useCallback(
    async (
      billId: string,
      amount: number,
      method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other',
      notes?: string,
    ) => {
      if (!firebaseUser || !userAccount || !isAdmin) return;
      const bill = bills.find((b) => b.id === billId);
      if (!bill) return;
      const refundAmt = Math.min(bill.amountPaid || bill.grandTotal, Math.max(0.01, Number(amount)));
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();

      try {
        const batch = writeBatch(db);
        const payId = generateId('ref');
        batch.set(doc(db, 'payments', payId), {
          id: payId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          billId,
          billNumber: bill.billNumber,
          customerId: bill.customerId || '',
          customerName: bill.customerName,
          amount: refundAmt,
          method,
          status: 'refunded',
          type: 'refund',
          recordedByUid: firebaseUser.uid,
          recordedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          notes: (notes || `Refund for ${bill.billNumber}`).slice(0, 300),
          createdAt: serverTimestamp(),
        });

        batch.update(doc(db, 'bills', billId), {
          billStatus: 'refunded',
          paymentStatus: 'refunded',
          amountPaid: Math.max(0, Number((bill.amountPaid - refundAmt).toFixed(2))),
          pendingBalance: 0,
          updatedAt: serverTimestamp(),
        });

        const refPubRef = doc(db, 'publicInvoices', bill.publicToken);
        const refPubSnap = await getDoc(refPubRef);
        if (refPubSnap.exists()) {
          batch.update(refPubRef, {
            paymentStatus: 'refunded',
            pendingBalance: 0,
            updatedAt: serverTimestamp(),
          });
        }

        const ntfId = generateId('ntf');
        batch.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          title: `Refund Issued (${bill.billNumber})`,
          message: `₹${refundAmt.toLocaleString('en-IN')} refunded via ${method}.`,
          type: 'refund',
          relatedRecordType: 'bill',
          relatedRecordId: billId,
          billNumber: bill.billNumber,
          amount: refundAmt,
          isRead: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        await writeAudit('REFUND_BILL', 'bill', billId, `Refunded ₹${refundAmt} on ${bill.billNumber}`);
        pushToast({
          type: 'info',
          title: tr(
            langRef.current,
            `Refund of ₹${refundAmt.toLocaleString('en-IN')} issued`,
            `₹${refundAmt.toLocaleString('en-IN')} రిఫండ్ చేయబడింది`,
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `payments/refund/${billId}`);
      }
    },
    [authMeta, bills, firebaseUser, isAdmin, pushToast, userAccount, writeAudit],
  );

  const togglePublicLinkRevoke = useCallback(
    async (billId: string, revoked: boolean) => {
      const bill = bills.find((b) => b.id === billId);
      if (!bill) return;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'bills', billId), {
          publicLinkRevoked: revoked,
          updatedAt: serverTimestamp(),
        });
        const pubRef = doc(db, 'publicInvoices', bill.publicToken);
        const pubSnap = await getDoc(pubRef);
        if (pubSnap.exists()) {
          batch.update(pubRef, {
            revoked,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        pushToast({
          type: 'info',
          title: revoked
            ? tr(langRef.current, 'Public invoice link revoked', 'ఇన్‌వాయిస్ షేర్ లింక్ రద్దు చేయబడింది')
            : tr(langRef.current, 'Public invoice link restored', 'ఇన్‌వాయిస్ షేర్ లింక్ పునరుద్ధరించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `publicInvoices/${bill.publicToken}`);
      }
    },
    [bills, pushToast],
  );

  const softDeleteBill = useCallback(
    async (billId: string) => {
      if (!firebaseUser || !userAccount || !isAdmin) return;
      const target = bills.find((b) => b.id === billId);
      const nowMs = Date.now();
      const expiresMs = nowMs + 10 * 24 * 60 * 60 * 1000;
      const deletedByName = (userAccount.displayName || OWNER_NAME).slice(0, 120);
      try {
        if (target) {
          await updateBillResilient(billId, target, {
            isDeleted: true,
            deletedAt: serverTimestamp(),
            deletedAtMs: nowMs,
            deleteExpiresAtMs: expiresMs,
            deletedByUid: firebaseUser.uid,
            deletedByName,
          });
        } else {
          await updateDoc(doc(db, 'bills', billId), {
            isDeleted: true,
            deletedAt: serverTimestamp(),
            deletedAtMs: nowMs,
            deleteExpiresAtMs: expiresMs,
            deletedByUid: firebaseUser.uid,
            deletedByName,
            updatedAt: serverTimestamp(),
          });
        }

        // Immediate optimistic local update
        setBills((prev) =>
          prev.map((b) =>
            b.id === billId
              ? {
                  ...b,
                  isDeleted: true,
                  deletedAt: new Date(),
                  deletedAtMs: nowMs,
                  deleteExpiresAtMs: expiresMs,
                  deletedByUid: firebaseUser.uid,
                  deletedByName,
                  updatedAt: new Date(),
                }
              : b,
          ),
        );

        const cleanupTasks: Array<Promise<unknown>> = [];
        if (target?.publicToken) {
          cleanupTasks.push(
            updateDoc(doc(db, 'publicInvoices', target.publicToken), {
              revoked: true,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          );
        }
        cleanupTasks.push(
          writeAudit('TRASH_BILL', 'bill', billId, 'Moved bill to trash').catch(() => undefined),
        );
        void Promise.allSettled(cleanupTasks);

        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Bill moved to trash', 'బిల్ ట్రాష్‌లోకి తరలించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bills/${billId}`);
      }
    },
    [bills, firebaseUser, isAdmin, pushToast, updateBillResilient, userAccount, writeAudit],
  );

  const restoreBill = useCallback(
    async (billId: string) => {
      if (!isAdmin) return;
      const target = bills.find((b) => b.id === billId);
      try {
        if (target) {
          await updateBillResilient(billId, target, {
            isDeleted: false,
          });
        } else {
          await updateDoc(doc(db, 'bills', billId), {
            isDeleted: false,
            updatedAt: serverTimestamp(),
          });
        }

        setBills((prev) =>
          prev.map((b) =>
            b.id === billId ? { ...b, isDeleted: false, updatedAt: new Date() } : b,
          ),
        );

        const cleanupTasks: Array<Promise<unknown>> = [];
        if (target?.publicToken && !target.publicLinkRevoked) {
          cleanupTasks.push(
            updateDoc(doc(db, 'publicInvoices', target.publicToken), {
              revoked: false,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          );
        }
        cleanupTasks.push(
          writeAudit('RESTORE_BILL', 'bill', billId, 'Restored bill from trash').catch(() => undefined),
        );
        void Promise.allSettled(cleanupTasks);

        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Bill restored', 'బిల్ పునరుద్ధరించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bills/${billId}`);
      }
    },
    [bills, isAdmin, pushToast, updateBillResilient, writeAudit],
  );

  const purgeBill = useCallback(
    async (billId: string) => {
      if (!isAdmin) return;
      const target = bills.find((b) => b.id === billId);
      const { bizId } = authMeta();
      try {
        // Directly delete the bill document (allowed for admins in firestore.rules)
        await deleteDoc(doc(db, 'bills', billId));

        // Immediate optimistic local removal
        setBills((prev) => prev.filter((b) => b.id !== billId));
        setBillItems((prev) => prev.filter((i) => i.billId !== billId));

        // Non-blocking cleanup of linked records
        const cleanupTasks: Array<Promise<unknown>> = [];
        if (target?.publicToken) {
          cleanupTasks.push(
            deleteDoc(doc(db, 'publicInvoices', target.publicToken)).catch(() => undefined),
          );
        }
        cleanupTasks.push(
          getDocs(
            query(
              collection(db, 'invoices'),
              where('businessId', '==', bizId),
              where('billId', '==', billId),
            ),
          )
            .then((invSnap) => Promise.allSettled(invSnap.docs.map((d) => deleteDoc(d.ref))))
            .catch(() => undefined),
        );
        cleanupTasks.push(
          getDocs(
            query(
              collection(db, 'billItems'),
              where('businessId', '==', bizId),
              where('billId', '==', billId),
            ),
          )
            .then((itemsSnap) => Promise.allSettled(itemsSnap.docs.map((d) => deleteDoc(d.ref))))
            .catch(() => undefined),
        );
        cleanupTasks.push(
          writeAudit('PURGE_BILL', 'bill', billId, 'Permanently deleted bill').catch(() => undefined),
        );
        void Promise.allSettled(cleanupTasks);

        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Bill deleted permanently', 'బిల్ శాశ్వతంగా తొలగించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `bills/${billId}`);
      }
    },
    [authMeta, bills, isAdmin, pushToast, writeAudit],
  );

  const upsertCategory = useCallback(
    async (name: string, nameTe?: string, existingId?: string) => {
      if (!firebaseUser || !userAccount) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = existingId || generateId('cat');
      try {
        if (existingId) {
          await updateDoc(doc(db, 'categories', id), {
            name: name.trim().slice(0, 120),
            nameTe: (nameTe || '').trim().slice(0, 120),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'categories', id), {
            id,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            name: name.trim().slice(0, 120),
            nameTe: (nameTe || '').trim().slice(0, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            `Category "${name.trim()}" saved`,
            `వర్గం "${nameTe?.trim() || name.trim()}" సేవ్ చేయబడింది`,
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
      }
    },
    [authMeta, firebaseUser, pushToast, userAccount],
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, 'categories', categoryId));
        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Category deleted', 'వర్గం తొలగించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
      }
    },
    [isAdmin, pushToast],
  );

  const upsertProduct = useCallback(
    async (
      input: Partial<Product> & {
        id?: string;
        productCode: string;
        name: string;
        category: string;
        purchasePrice: number;
        sellingPrice: number;
        stock: number;
        taxRate: number;
      },
    ) => {
      if (!firebaseUser || !userAccount) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = input.id || generateId('prod');
      const existing = products.find((p) => p.id === id);

      const payload: Record<string, unknown> = {
        id,
        businessId: bizId,
        ownerUid,
        authorizedUids,
        authorizedEmails,
        productCode: input.productCode.trim().slice(0, 40),
        name: input.name.trim().slice(0, 160),
        nameTe: (input.nameTe || '').trim().slice(0, 160),
        category: input.category.trim().slice(0, 120),
        barcode: (input.barcode || '').trim().slice(0, 80),
        purchasePrice: Math.max(0, Number(input.purchasePrice || 0)),
        sellingPrice: Math.max(0, Number(input.sellingPrice || 0)),
        stock: Number(input.stock || 0),
        lowStockThreshold: Math.max(0, Number(input.lowStockThreshold ?? 10)),
        taxRate: 0,
        unit: (input.unit || 'Piece').trim().slice(0, 40),
        variantsSummary: (input.variantsSummary || '').trim().slice(0, 1000),
        imageUrl: (input.imageUrl || '').slice(0, 350000),
        description: (input.description || '').trim().slice(0, 600),
        isDeleted: false,
        updatedAt: serverTimestamp(),
      };

      try {
        if (existing) {
          await updateDoc(doc(db, 'products', id), payload);
          await writeAudit('UPDATE_PRODUCT', 'product', id, `Updated ${payload.name}`);
        } else {
          await setDoc(doc(db, 'products', id), {
            ...payload,
            createdAt: serverTimestamp(),
          });
          await writeAudit('CREATE_PRODUCT', 'product', id, `Added ${payload.name}`);
        }
        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            `Product "${input.name}" saved`,
            `వస్తువు "${input.nameTe || input.name}" సేవ్ చేయబడింది`,
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
      }
    },
    [authMeta, firebaseUser, products, pushToast, userAccount, writeAudit],
  );

  const adjustProductStock = useCallback(
    async (
      productId: string,
      delta: number,
      type: 'restock' | 'adjustment' | 'return',
      note?: string,
    ) => {
      if (!firebaseUser || !userAccount) return;
      const prod = products.find((p) => p.id === productId);
      if (!prod) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const prev = Number(prod.stock || 0);
      const next = Number((prev + delta).toFixed(2));
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'products', productId), {
          stock: next,
          updatedAt: serverTimestamp(),
        });
        const txId = generateId('invtx');
        batch.set(doc(db, 'inventoryTransactions', txId), {
          id: txId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          productId,
          productName: prod.name.slice(0, 160),
          type,
          quantityChange: delta,
          previousStock: prev,
          newStock: next,
          note: (note || `${type} update`).slice(0, 300),
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            `${prod.name} stock updated to ${next}`,
            `${prod.nameTe || prod.name} స్టాక్ ${next} కి అప్‌డేట్ అయింది`,
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
      }
    },
    [authMeta, firebaseUser, products, pushToast, userAccount],
  );

  const softDeleteProduct = useCallback(
    async (productId: string) => {
      if (!firebaseUser || !userAccount || !isAdmin) return;
      const nowMs = Date.now();
      try {
        await updateDoc(doc(db, 'products', productId), {
          isDeleted: true,
          deletedAt: serverTimestamp(),
          deletedAtMs: nowMs,
          deleteExpiresAtMs: nowMs + 10 * 24 * 60 * 60 * 1000,
          deletedByUid: firebaseUser.uid,
          deletedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          updatedAt: serverTimestamp(),
        });
        pushToast({
          type: 'info',
          title: tr(
            langRef.current,
            'Product moved to 10-day recycle bin',
            'వస్తువు 10-రోజుల ట్రాష్‌లోకి తరలించబడింది',
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
      }
    },
    [firebaseUser, isAdmin, pushToast, userAccount],
  );

  const restoreProduct = useCallback(
    async (productId: string) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'products', productId), {
          isDeleted: false,
          updatedAt: serverTimestamp(),
        });
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Product restored', 'వస్తువు పునరుద్ధరించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
      }
    },
    [isAdmin, pushToast],
  );

  const purgeProduct = useCallback(
    async (productId: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, 'products', productId));
        await writeAudit('PURGE_PRODUCT', 'product', productId, 'Permanently deleted product');
        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Product permanently deleted', 'వస్తువు శాశ్వతంగా తొలగించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
      }
    },
    [isAdmin, pushToast, writeAudit],
  );

  const upsertCustomer = useCallback(
    async (input: Partial<Customer> & { id?: string; name: string }): Promise<Customer> => {
      if (!firebaseUser || !userAccount) throw new Error('Not authenticated');
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = input.id || generateId('cust');
      const existing = customers.find((c) => c.id === id);

      const base: Customer = {
        id,
        businessId: bizId,
        ownerUid,
        authorizedUids,
        authorizedEmails,
        name: input.name.trim().slice(0, 160),
        mobile: (input.mobile || '').trim().slice(0, 30),
        email: (input.email || '').trim().slice(0, 160),
        address: (input.address || '').trim().slice(0, 400),
        totalPurchases: existing ? existing.totalPurchases : Number(input.totalPurchases || 0),
        outstandingBalance: existing
          ? existing.outstandingBalance
          : Number(input.outstandingBalance || 0),
        billCount: existing ? existing.billCount || 0 : Number(input.billCount || 0),
      };

      try {
        if (existing) {
          await updateDoc(doc(db, 'customers', id), {
            name: base.name,
            mobile: base.mobile,
            email: base.email,
            address: base.address,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'customers', id), {
            ...base,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        pushToast({
          type: 'success',
          title: tr(langRef.current, `Customer "${base.name}" saved`, `కస్టమర్ "${base.name}" సేవ్ చేయబడింది`),
        });
        return base;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
      }
    },
    [authMeta, customers, firebaseUser, pushToast, userAccount],
  );

  const deleteCustomer = useCallback(
    async (customerId: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, 'customers', customerId));
        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Customer deleted', 'కస్టమర్ తొలగించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `customers/${customerId}`);
      }
    },
    [isAdmin, pushToast],
  );

  const upsertLabourWork = useCallback(
    async (
      input: Partial<LabourWork> & {
        id?: string;
        workerName: string;
        workDone: string;
        workDate: string;
        wageAmount: number;
        paymentMethod: 'Cash' | 'UPI' | 'Bank Transfer' | 'Unpaid';
      },
    ) => {
      if (!firebaseUser || !userAccount) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = input.id || generateId('lab');
      const existing = labourWorks.find((l) => l.id === id);
      try {
        if (existing) {
          await updateDoc(doc(db, 'labourWorks', id), {
            workerName: input.workerName.trim().slice(0, 160),
            workDone: input.workDone.trim().slice(0, 300),
            workDate: input.workDate,
            wageAmount: Math.max(0, Number(input.wageAmount || 0)),
            paymentMethod: input.paymentMethod,
            note: (input.note || '').trim().slice(0, 500),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'labourWorks', id), {
            id,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            workerName: input.workerName.trim().slice(0, 160),
            workDone: input.workDone.trim().slice(0, 300),
            workDate: input.workDate,
            wageAmount: Math.max(0, Number(input.wageAmount || 0)),
            paymentMethod: input.paymentMethod,
            note: (input.note || '').trim().slice(0, 500),
            recordedByUid: firebaseUser.uid,
            recordedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        pushToast({ type: 'success', title: 'Labour entry saved' });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `labourWorks/${id}`);
      }
    },
    [authMeta, firebaseUser, labourWorks, pushToast, userAccount],
  );

  const deleteLabourWork = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(doc(db, 'labourWorks', id));
        pushToast({ type: 'info', title: 'Labour entry removed' });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `labourWorks/${id}`);
      }
    },
    [pushToast],
  );

  const upsertShopEntry = useCallback(
    async (
      input: Partial<ShopEntry> & {
        id?: string;
        entryDate: string;
        type: 'income' | 'expense';
        title: string;
        amount: number;
        paymentMethod: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';
      },
    ) => {
      if (!firebaseUser || !userAccount) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = input.id || generateId('cash');
      const existing = shopEntries.find((e) => e.id === id);
      try {
        if (existing) {
          await updateDoc(doc(db, 'shopEntries', id), {
            entryDate: input.entryDate,
            type: input.type,
            title: input.title.trim().slice(0, 160),
            category: (input.category || 'General').trim().slice(0, 80),
            amount: Math.max(0.01, Number(input.amount || 0)),
            paymentMethod: input.paymentMethod,
            note: (input.note || '').trim().slice(0, 500),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'shopEntries', id), {
            id,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            entryDate: input.entryDate,
            type: input.type,
            title: input.title.trim().slice(0, 160),
            category: (input.category || 'General').trim().slice(0, 80),
            amount: Math.max(0.01, Number(input.amount || 0)),
            paymentMethod: input.paymentMethod,
            note: (input.note || '').trim().slice(0, 500),
            recordedByUid: firebaseUser.uid,
            recordedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Cashbook entry saved', 'ఆదాయం/ఖర్చు ఎంట్రీ సేవ్ చేయబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `shopEntries/${id}`);
      }
    },
    [authMeta, firebaseUser, pushToast, shopEntries, userAccount],
  );

  const deleteShopEntry = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(doc(db, 'shopEntries', id));
        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Cashbook entry removed', 'ఎంట్రీ తొలగించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `shopEntries/${id}`);
      }
    },
    [pushToast],
  );

  const updateBusinessProfile = useCallback(
    async (patch: Partial<Business>) => {
      if (!business || !isAdmin) return;
      try {
        await updateDoc(doc(db, 'businesses', business.id), {
          ...(patch.name !== undefined ? { name: patch.name.slice(0, 160) } : {}),
          ...(patch.proprietor !== undefined ? { proprietor: patch.proprietor.slice(0, 120) } : {}),
          ...(patch.address !== undefined ? { address: patch.address.slice(0, 400) } : {}),
          ...(patch.phone !== undefined ? { phone: patch.phone.slice(0, 30) } : {}),
          gstin: '',
          ...(patch.billPrefix !== undefined ? { billPrefix: patch.billPrefix.slice(0, 20) } : {}),
          ...(patch.nextBillNumber !== undefined
            ? { nextBillNumber: Math.max(1, Math.floor(Number(patch.nextBillNumber))) }
            : {}),
          taxEnabled: false,
          defaultTaxRate: 0,
          ...(patch.logoUrl !== undefined ? { logoUrl: patch.logoUrl.slice(0, 500000) } : {}),
          updatedAt: serverTimestamp(),
        });
        await writeAudit('UPDATE_BUSINESS', 'business', business.id, 'Updated business profile');
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Business profile updated', 'వ్యాపార వివరాలు అప్‌డేట్ అయ్యాయి'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${business.id}`);
      }
    },
    [business, isAdmin, pushToast, writeAudit],
  );

  const updateBusinessSettings = useCallback(
    async (patch: Partial<BusinessSettings>) => {
      if (!isAdmin) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = businessSettings?.id || 'default_settings';
      const nextLang = patch.catalogLanguage ?? businessSettings?.catalogLanguage ?? langRef.current;
      const nextPublicAppUrl = (
        patch.publicAppUrl ??
        businessSettings?.publicAppUrl ??
        ''
      )
        .trim()
        .slice(0, 300);
      try {
        await setDoc(doc(db, 'businessSettings', id), {
          id,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          paperWidth: patch.paperWidth ?? businessSettings?.paperWidth ?? '80mm',
          fontSize: patch.fontSize ?? businessSettings?.fontSize ?? 'md',
          showLogo: patch.showLogo ?? businessSettings?.showLogo ?? true,
          showThermalLogo: patch.showThermalLogo ?? businessSettings?.showThermalLogo ?? true,
          showQrCode: patch.showQrCode ?? businessSettings?.showQrCode ?? true,
          footerMessage: (patch.footerMessage ?? businessSettings?.footerMessage ?? '').slice(0, 240),
          invoiceNotes: (patch.invoiceNotes ?? businessSettings?.invoiceNotes ?? '').slice(0, 400),
          whatsappEnabled: patch.whatsappEnabled ?? businessSettings?.whatsappEnabled ?? true,
          autoWhatsAppThankYou:
            patch.autoWhatsAppThankYou ?? businessSettings?.autoWhatsAppThankYou ?? false,
          smsEnabled: patch.smsEnabled ?? businessSettings?.smsEnabled ?? true,
          smsSenderId: (patch.smsSenderId ?? businessSettings?.smsSenderId ?? 'USHACW').slice(0, 12),
          smsDltTemplateId: (
            patch.smsDltTemplateId ??
            businessSettings?.smsDltTemplateId ??
            ''
          ).slice(0, 64),
          catalogLanguage: nextLang,
          publicAppUrl: nextPublicAppUrl,
          updatedAt: serverTimestamp(),
        });
        setPublicAppOriginOverride(nextPublicAppUrl);
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Settings saved', 'సెట్టింగ్స్ సేవ్ చేయబడ్డాయి'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `businessSettings/${id}`);
      }
    },
    [authMeta, businessSettings, isAdmin, pushToast],
  );

  const updateUpiSettings = useCallback(
    async (patch: Partial<UpiSetting>) => {
      if (!isAdmin) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = upiSettings?.id || 'default_upi';
      const nextUpiId = (patch.upiId ?? upiSettings?.upiId ?? '').trim().slice(0, 120);
      const nextHolderName = (
        patch.accountHolderName ??
        upiSettings?.accountHolderName ??
        OWNER_NAME
      )
        .trim()
        .slice(0, 120);
      try {
        await setDoc(doc(db, 'upiSettings', id), {
          id,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          upiId: nextUpiId,
          accountHolderName: nextHolderName,
          businessName: (patch.businessName ?? upiSettings?.businessName ?? COMPANY_NAME)
            .trim()
            .slice(0, 160),
          paymentDescription: (
            patch.paymentDescription ??
            upiSettings?.paymentDescription ??
            'Usha Cement Work Invoice'
          )
            .trim()
            .slice(0, 160),
          uploadedQrDataUrl: (
            patch.uploadedQrDataUrl ??
            upiSettings?.uploadedQrDataUrl ??
            ''
          ).slice(0, 300000),
          activeMode: patch.activeMode ?? upiSettings?.activeMode ?? 'generated',
          updatedAt: serverTimestamp(),
        });

        const nextActiveMode = patch.activeMode ?? upiSettings?.activeMode ?? 'generated';
        const nextUploadedQr = (
          patch.uploadedQrDataUrl ??
          upiSettings?.uploadedQrDataUrl ??
          ''
        ).slice(0, 300000);
        const nextPublicQrImg = nextActiveMode === 'uploaded' && nextUploadedQr ? nextUploadedQr : '';

        // Propagate UPI details, owner scanner QR & App logo to active pending public invoice portals
        const pendingPublicBills = bills.filter(
          (b) => !b.isDeleted && b.billStatus === 'active' && b.pendingBalance > 0 && b.publicToken,
        );
        if (pendingPublicBills.length > 0 && (nextUpiId || nextPublicQrImg)) {
          const syncBatch = writeBatch(db);
          let hasUpdates = false;
          for (const b of pendingPublicBills.slice(0, 100)) {
            const pRef = doc(db, 'publicInvoices', b.publicToken);
            const pSnap = await getDoc(pRef);
            if (pSnap.exists()) {
              syncBatch.update(pRef, {
                upiId: nextUpiId,
                upiName: nextHolderName,
                upiQrImage: nextPublicQrImg,
                businessLogoUrl: APP_LOGO_URL,
                updatedAt: serverTimestamp(),
              });
              hasUpdates = true;
            }
          }
          if (hasUpdates) {
            await syncBatch.commit().catch(() => {
              // ignore sync failure on legacy docs
            });
          }
        }

        pushToast({
          type: 'success',
          title: tr(langRef.current, 'UPI QR settings saved', 'యూపీఐ QR సెట్టింగ్స్ సేవ్ చేయబడ్డాయి'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `upiSettings/${id}`);
      }
    },
    [authMeta, bills, isAdmin, pushToast, upiSettings],
  );

  const createStaffInvite = useCallback(
    async (input: {
      email: string;
      displayName: string;
      role: UserRole;
      phoneNumber?: string;
      canEditBills: boolean;
      canCancelBills: boolean;
      canViewReports: boolean;
      canManageProducts: boolean;
    }) => {
      if (!isAdmin || !firebaseUser) return;
      const { bizId, ownerUid, authorizedUids } = authMeta();
      const id = generateId('inv');
      try {
        const cleanRole = normalizeUserRole(input.role);
        await setDoc(doc(db, 'invites', id), {
          id,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          email: input.email.trim().toLowerCase().slice(0, 160),
          displayName: input.displayName.trim().slice(0, 120),
          role: cleanRole,
          status: 'pending',
          canEditBills: input.canEditBills,
          canCancelBills: input.canCancelBills,
          canViewReports: input.canViewReports,
          canManageProducts: input.canManageProducts,
          phoneNumber: (input.phoneNumber || '').trim().slice(0, 30),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAudit('CREATE_INVITE', 'invite', id, `Invited ${input.email} (${cleanRole})`);
        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            `Invite created for ${input.email}`,
            `${input.email} కు ఆహ్వానం పంపబడింది`,
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `invites/${id}`);
      }
    },
    [authMeta, firebaseUser, isAdmin, pushToast, writeAudit],
  );

  const createStaffWithPassword = useCallback(
    async (input: {
      username: string;
      password: string;
      displayName: string;
      role: UserRole;
      phoneNumber?: string;
      canEditBills: boolean;
      canCancelBills: boolean;
      canViewReports: boolean;
      canManageProducts: boolean;
    }): Promise<{ username: string; authEmail: string }> => {
      const l = langRef.current;
      if (!isAdmin || !firebaseUser) {
        throw new Error(tr(l, 'Only administrators can create staff accounts.', 'అడ్మిన్ మాత్రమే సిబ్బంది ఖాతాలను సృష్టించగలరు.'));
      }
      const cleanUname = normalizeUsername(input.username);
      if (!isValidUsername(cleanUname)) {
        const msg = tr(
          l,
          'Username must be 3–40 characters (lowercase letters, numbers, dots, underscores, or hyphens).',
          'యూజర్‌నేమ్ 3–40 అక్షరాలు (a-z, 0-9, ., _, -) కలిగి ఉండాలి.',
        );
        pushToast({ type: 'error', title: msg });
        throw new Error(msg);
      }
      const cleanPassword = input.password.trim();
      if (cleanPassword.length < 6) {
        const msg = tr(
          l,
          'Password must be at least 6 characters.',
          'పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.',
        );
        pushToast({ type: 'error', title: msg });
        throw new Error(msg);
      }
      const cleanName = input.displayName.trim().slice(0, 120);
      if (!cleanName) {
        const msg = tr(l, 'Staff name is required.', 'సిబ్బంది పేరు అవసరం.');
        pushToast({ type: 'error', title: msg });
        throw new Error(msg);
      }

      const idxRef = doc(db, 'usernameIndex', cleanUname);
      const existingIdx = await getDoc(idxRef).catch(() => null);
      if (existingIdx && existingIdx.exists()) {
        const msg = tr(
          l,
          `Username "@${cleanUname}" already exists. Choose a different username.`,
          `"@${cleanUname}" యూజర్‌నేమ్ ఇప్పటికే ఉంది. వేరే పేరు ఎంచుకోండి.`,
        );
        pushToast({ type: 'error', title: msg });
        throw new Error(msg);
      }

      const authEmail = `${cleanUname}@ucw.app`;
      const { secondaryAuth, cleanup } = createSecondaryAuth();
      let newUid = '';
      try {
        const created = await createUserWithEmailAndPassword(secondaryAuth, authEmail, cleanPassword);
        newUid = created.user.uid;
        await signOut(secondaryAuth);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        let msg = err instanceof Error ? err.message : String(err);
        if (code === 'auth/email-already-in-use') {
          msg = tr(
            l,
            `Username "@${cleanUname}" is already registered. Choose another username.`,
            `"@${cleanUname}" ఇప్పటికే నమోదు చేయబడింది. వేరే యూజర్‌నేమ్ ఎంచుకోండి.`,
          );
        } else if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
          msg = tr(
            l,
            'Email/Password login is disabled in Firebase Console. Enable "Email/Password" under Authentication → Sign-in method first.',
            'ఫైర్‌బేస్ కన్సోల్‌లో Email/Password ఆఫ్‌లో ఉంది. ముందుగా Authentication → Sign-in method లో ఆన్ చేయండి.',
          );
        }
        pushToast({ type: 'error', title: tr(l, 'Could not create staff account', 'సిబ్బంది ఖాతా సృష్టించలేకపోయాము'), message: msg });
        throw new Error(msg);
      } finally {
        await cleanup();
      }

      const { bizId, ownerUid, authorizedUids } = authMeta();
      const updatedAuthUids = Array.from(new Set([...authorizedUids, newUid])).slice(0, 25);

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', newUid), {
          uid: newUid,
          email: authEmail,
          authEmail,
          username: cleanUname,
          displayName: cleanName,
          role: input.role,
          status: 'active',
          businessId: bizId,
          ownerUid,
          authorizedUids: updatedAuthUids,
          canEditBills: input.role === 'admin' ? true : input.canEditBills,
          canCancelBills: input.role === 'admin' ? true : input.canCancelBills,
          canViewReports: input.role === 'admin' ? true : input.canViewReports,
          canManageProducts: input.role === 'admin' ? true : input.canManageProducts,
          phoneNumber: (input.phoneNumber || '').trim().slice(0, 30),
          passwordEnabled: true,
          passwordUpdatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(idxRef, {
          username: cleanUname,
          authEmail,
          uid: newUid,
          businessId: bizId,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (input.role === 'admin') {
          batch.set(doc(db, 'admins', newUid), {
            uid: newUid,
            email: authEmail,
            businessId: bizId,
            createdAt: serverTimestamp(),
          });
        }

        batch.update(doc(db, 'businesses', bizId), {
          authorizedUids: updatedAuthUids,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        await writeAudit(
          'CREATE_STAFF',
          'user',
          newUid,
          `Created ${input.role} account @${cleanUname} (${cleanName})`,
        );
        pushToast({
          type: 'success',
          title: tr(
            l,
            `Account @${cleanUname} created and ready to log in`,
            `@${cleanUname} ఖాతా సృష్టించబడింది — ఇప్పుడే లాగిన్ అవ్వొచ్చు`,
          ),
        });
        return { username: cleanUname, authEmail };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${newUid}`);
      }
    },
    [authMeta, firebaseUser, isAdmin, pushToast, writeAudit],
  );

  const revokeInvite = useCallback(
    async (inviteId: string) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'invites', inviteId), {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        });
        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Invite revoked', 'ఆహ్వానం రద్దు చేయబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `invites/${inviteId}`);
      }
    },
    [isAdmin, pushToast],
  );

  const updateStaffAccount = useCallback(
    async (uid: string, patch: Partial<UserAccount>) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'users', uid), {
          ...(patch.role !== undefined ? { role: patch.role } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.canEditBills !== undefined ? { canEditBills: patch.canEditBills } : {}),
          ...(patch.canCancelBills !== undefined ? { canCancelBills: patch.canCancelBills } : {}),
          ...(patch.canViewReports !== undefined ? { canViewReports: patch.canViewReports } : {}),
          ...(patch.canManageProducts !== undefined
            ? { canManageProducts: patch.canManageProducts }
            : {}),
          updatedAt: serverTimestamp(),
        });

        // Keep usernameIndex active state synced with user status
        if (patch.status !== undefined) {
          const target = staffUsers.find((u) => u.uid === uid);
          if (target?.username) {
            const uname = normalizeUsername(target.username);
            if (isValidUsername(uname)) {
              await updateDoc(doc(db, 'usernameIndex', uname), {
                active: patch.status === 'active',
                updatedAt: serverTimestamp(),
              }).catch(() => undefined);
            }
          }
        }

        await writeAudit('UPDATE_STAFF', 'user', uid, `Updated permissions/status for user ${uid}`);
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Staff permissions updated', 'సిబ్బంది అనుమతులు అప్‌డేట్ అయ్యాయి'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [isAdmin, pushToast, staffUsers, writeAudit],
  );

  const revokeDeviceSession = useCallback(
    async (deviceId: string, revoke: boolean) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'devices', deviceId), {
          status: revoke ? 'revoked' : 'authorized',
          lastActiveAt: serverTimestamp(),
        });
        pushToast({
          type: 'info',
          title: revoke
            ? tr(langRef.current, 'Device access revoked', 'డివైజ్ యాక్సెస్ రద్దు చేయబడింది')
            : tr(langRef.current, 'Device access restored', 'డివైజ్ యాక్సెస్ పునరుద్ధరించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `devices/${deviceId}`);
      }
    },
    [isAdmin, pushToast],
  );

  const markNotificationRead = useCallback(async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { isRead: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.isRead);
    if (!unread.length) return;
    try {
      const batch = writeBatch(db);
      unread.forEach((n) => batch.update(doc(db, 'notifications', n.id), { isRead: true }));
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications/batch');
    }
  }, [notifications]);

  const deleteNotification = useCallback(async (id: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `notifications/${id}`);
    }
  }, []);

  const clearReadNotifications = useCallback(async () => {
    const readItems = notifications.filter((n) => n.isRead);
    if (!readItems.length) return;
    try {
      const batch = writeBatch(db);
      readItems.forEach((n) => batch.delete(doc(db, 'notifications', n.id)));
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'notifications/clear-read');
    }
  }, [notifications]);

  const submitApprovalRequest = useCallback(
    async (input: {
      requestType: 'profile_update' | 'bill_edit';
      billId?: string;
      billNumber?: string;
      customerName?: string;
      grandTotal?: number;
      proposedDisplayName?: string;
      proposedPhoneNumber?: string;
      proposedEmail?: string;
      proposedPhotoDataUrl?: string;
      reason?: string;
    }) => {
      if (!firebaseUser || !userAccount) return;
      if (input.requestType !== 'profile_update') {
        pushToast({
          type: 'error',
          title: tr(langRef.current, 'Bills cannot be edited after creation', 'బిల్ తయారైన తర్వాత సవరించలేరు'),
        });
        return;
      }
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = generateId('apr');
      const cleanName = (input.proposedDisplayName || '').trim().slice(0, 120);
      const cleanPhone = (input.proposedPhoneNumber || '').trim().slice(0, 30);
      const cleanEmail = (input.proposedEmail || '').trim().toLowerCase().slice(0, 160);
      const cleanPhoto = (input.proposedPhotoDataUrl || '').trim().slice(0, 118000);
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'approvalRequests', id), {
          id,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          requestType: 'profile_update',
          status: 'pending',
          requesterUid: firebaseUser.uid,
          requesterName: (userAccount.displayName || 'Staff').slice(0, 120),
          requesterEmail: (userAccount.email || firebaseUser.email || '').slice(0, 160),
          currentDisplayName: (userAccount.displayName || '').slice(0, 120),
          currentPhoneNumber: (userAccount.phoneNumber || '').slice(0, 30),
          currentEmail: (userAccount.email || '').slice(0, 160),
          ...(userAccount.photoDataUrl
            ? { currentPhotoDataUrl: userAccount.photoDataUrl.slice(0, 118000) }
            : {}),
          ...(cleanName ? { proposedDisplayName: cleanName } : {}),
          ...(cleanPhone ? { proposedPhoneNumber: cleanPhone } : {}),
          ...(cleanEmail ? { proposedEmail: cleanEmail } : {}),
          ...(cleanPhoto ? { proposedPhotoDataUrl: cleanPhoto } : {}),
          reason: (input.reason || '').trim().slice(0, 400),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const ntfId = generateId('ntf');
        const changedFields = [
          cleanName && cleanName !== userAccount.displayName ? `Name: ${cleanName}` : '',
          cleanEmail && cleanEmail !== userAccount.email ? `Email: ${cleanEmail}` : '',
          cleanPhone && cleanPhone !== (userAccount.phoneNumber || '') ? `Phone: ${cleanPhone}` : '',
          cleanPhoto ? 'New Photo' : '',
        ]
          .filter(Boolean)
          .join(', ');
        batch.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          title: 'Staff Profile Update Approval Requested',
          message: `${userAccount.displayName}: ${changedFields || input.reason || 'Awaiting owner approval'}`.slice(
            0,
            400,
          ),
          type: 'approval_request',
          relatedRecordType: 'approvalRequest',
          relatedRecordId: id,
          isRead: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Profile update sent for Owner approval', 'ప్రొఫైల్ మార్పు యజమాని ఆమోదానికి పంపబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `approvalRequests/${id}`);
      }
    },
    [authMeta, firebaseUser, pushToast, userAccount],
  );

  const decideApprovalRequest = useCallback(
    async (requestId: string, decision: 'approved' | 'rejected', decisionNote?: string) => {
      if (!firebaseUser || !userAccount || !isAdmin) return;
      const req = approvalRequests.find((r) => r.id === requestId);
      if (!req) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'approvalRequests', requestId), {
          status: decision,
          reviewedByUid: firebaseUser.uid,
          reviewedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          reviewedAt: serverTimestamp(),
          decisionNote: (decisionNote || '').trim().slice(0, 400),
          updatedAt: serverTimestamp(),
        });

        if (decision === 'approved' && req.requestType === 'profile_update') {
          const userPatch: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          if (req.proposedDisplayName && req.proposedDisplayName.trim()) {
            userPatch.displayName = req.proposedDisplayName.trim().slice(0, 120);
          }
          if (req.proposedPhoneNumber !== undefined && req.proposedPhoneNumber.trim()) {
            userPatch.phoneNumber = req.proposedPhoneNumber.trim().slice(0, 30);
          }
          if (
            req.proposedEmail &&
            req.proposedEmail.trim().length >= 3 &&
            req.proposedEmail.includes('@')
          ) {
            userPatch.email = req.proposedEmail.trim().toLowerCase().slice(0, 160);
          }
          if (req.proposedPhotoDataUrl && req.proposedPhotoDataUrl.startsWith('data:image/')) {
            userPatch.photoDataUrl = req.proposedPhotoDataUrl.slice(0, 118000);
          }
          batch.update(doc(db, 'users', req.requesterUid), userPatch);
        }

        const ntfId = generateId('ntf');
        batch.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          title: `Profile Update ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
          message: `${req.requesterName}'s profile update ${decision} by ${userAccount.displayName}`.slice(
            0,
            400,
          ),
          type: 'approval_decision',
          relatedRecordType: 'approvalRequest',
          relatedRecordId: requestId,
          isRead: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        pushToast({
          type: 'success',
          title:
            decision === 'approved'
              ? tr(langRef.current, 'Profile update approved & applied', 'ప్రొఫైల్ మార్పు ఆమోదించబడింది')
              : tr(langRef.current, 'Profile update rejected', 'ప్రొఫైల్ మార్పు తిరస్కరించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `approvalRequests/${requestId}`);
      }
    },
    [approvalRequests, authMeta, firebaseUser, isAdmin, pushToast, userAccount],
  );

  const sendBillMessage = useCallback(
    async (
      channel: 'whatsapp' | 'sms',
      recipientMobile: string,
      bill: Bill,
      messageBody: string,
    ): Promise<{ mode: string; shareUrl?: string }> => {
      if (!firebaseUser || !userAccount) {
        throw new Error('Authentication required');
      }
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const logId = generateId('msg');

      const rawDigits = (recipientMobile || '').replace(/[^\d+]/g, '').slice(0, 20);
      const cleanPhone = rawDigits.startsWith('+')
        ? rawDigits
        : rawDigits.length === 10
        ? `+91${rawDigits}`
        : rawDigits
        ? `+${rawDigits}`
        : '';

      if (!cleanPhone || cleanPhone.length < 8) {
        throw new Error('Valid recipient mobile number is required.');
      }

      const cleanBody = (messageBody || '').trim().slice(0, channel === 'sms' ? 600 : 1000);
      if (!cleanBody) {
        throw new Error('Message text is required.');
      }

      // 100% direct device WhatsApp & SMS links — zero server API keys or environment variables needed
      const shareUrl =
        channel === 'whatsapp'
          ? `https://api.whatsapp.com/send?phone=${cleanPhone.replace(/^\+/, '')}&text=${encodeURIComponent(
              cleanBody,
            )}`
          : `sms:${cleanPhone}?body=${encodeURIComponent(cleanBody)}`;

      try {
        await setDoc(doc(db, 'messageLogs', logId), {
          id: logId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          channel,
          recipientMobile: cleanPhone.slice(0, 30),
          billId: bill.id,
          billNumber: bill.billNumber,
          messageBody: cleanBody.slice(0, 1000),
          status: 'opened_share_screen',
          providerMessageId: '',
          errorMessage: '',
          sentByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking audit log so direct WhatsApp / SMS sharing never interrupts
      }

      return { mode: 'direct_device', shareUrl };
    },
    [authMeta, firebaseUser, userAccount],
  );

  const seedInitialCatalog = useCallback(async () => {
    const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
    await seedInitialCatalogInternal(bizId, ownerUid, authorizedUids, authorizedEmails);
    pushToast({ type: 'success', title: 'Usha Cement Work catalog seeded' });
  }, [authMeta, pushToast, seedInitialCatalogInternal]);

  const value: AppContextValue = {
    firebaseUser,
    authReady,
    loadingData,
    userAccount,
    business,
    businessSettings,
    upiSettings,
    categories,
    products,
    customers,
    bills,
    billItems,
    payments,
    inventoryTransactions,
    notifications,
    messageLogs,
    auditLogs,
    labourWorks,
    shopEntries,
    approvalRequests,
    staffUsers,
    invites,
    devices,
    currentDeviceId: deviceMeta.deviceId,
    isAdmin,
    isMpinLocked,
    accessDeniedReason,
    authError,
    theme,
    catalogLanguage,
    toasts,
    setTheme: applyTheme,
    toggleTheme,
    toggleCatalogLanguage,
    setCatalogLanguage: applyCatalogLanguage,
    pushToast,
    dismissToast,
    loginWithGoogle,
    loginWithPassword,
    linkGoogleAccountToPassword,
    setOwnUsernameAndPassword,
    logout,
    lockWithMpin,
    unlockWithMpin,
    setUserMpin,
    disableUserMpin,
    createBill,
    editBill,
    cancelBill,
    recordPayment,
    issueRefund,
    togglePublicLinkRevoke,
    ensurePublicInvoice,
    softDeleteBill,
    restoreBill,
    purgeBill,
    upsertCategory,
    deleteCategory,
    upsertProduct,
    adjustProductStock,
    softDeleteProduct,
    restoreProduct,
    purgeProduct,
    upsertCustomer,
    deleteCustomer,
    upsertLabourWork,
    deleteLabourWork,
    upsertShopEntry,
    deleteShopEntry,
    updateBusinessProfile,
    updateBusinessSettings,
    updateUpiSettings,
    createStaffInvite,
    createStaffWithPassword,
    revokeInvite,
    updateStaffAccount,
    revokeDeviceSession,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearReadNotifications,
    submitApprovalRequest,
    decideApprovalRequest,
    sendBillMessage,
    seedInitialCatalog,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
