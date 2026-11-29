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
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, testConnection } from '../firebase';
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
import { hashSecret, verifySecret } from '../utils/crypto';
import {
  generateId,
  generatePublicToken,
  getDeviceMetadata,
  maskPhone,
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
  toggleTheme: () => void;
  toggleCatalogLanguage: () => void;
  setCatalogLanguage: (lang: 'en' | 'te') => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  loginWithGoogle: () => Promise<void>;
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
  revokeInvite: (inviteId: string) => Promise<void>;
  updateStaffAccount: (
    uid: string,
    patch: Partial<UserAccount>,
  ) => Promise<void>;
  revokeDeviceSession: (deviceId: string, revoke: boolean) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  submitApprovalRequest: (input: {
    requestType: 'profile_update' | 'bill_edit';
    billId?: string;
    billNumber?: string;
    customerName?: string;
    grandTotal?: number;
    proposedDisplayName?: string;
    proposedPhoneNumber?: string;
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

function computeBillNumbers(payload: CreateBillPayload) {
  let subtotal = 0;
  let itemDiscountTotal = 0;
  let totalTax = 0;
  const computedLines = payload.items.map((item) => {
    const qty = Math.max(0.01, Number(item.quantity || 1));
    const unitPrice = Math.max(0, Number(item.unitPrice || 0));
    const lineGross = qty * unitPrice;
    const disc = Math.min(lineGross, Math.max(0, Number(item.discount || 0)));
    const netBeforeTax = Math.max(0, lineGross - disc);
    const rate = payload.gstType === 'NONE' ? 0 : Math.max(0, Number(item.taxRate || 0));
    const taxAmount = Number(((netBeforeTax * rate) / 100).toFixed(2));
    const lineTotal = Number((netBeforeTax + taxAmount).toFixed(2));
    subtotal += lineGross;
    itemDiscountTotal += disc;
    totalTax += taxAmount;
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

  // Re-adjust tax proportionally if extraDiscount applied
  if (extraDiscount > 0 && subtotal - itemDiscountTotal > 0 && payload.gstType !== 'NONE') {
    const ratio = taxableAmount / (subtotal - itemDiscountTotal);
    totalTax = Number((totalTax * ratio).toFixed(2));
  } else {
    totalTax = Number(totalTax.toFixed(2));
  }

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  if (payload.gstType === 'CGST_SGST') {
    cgstAmount = Number((totalTax / 2).toFixed(2));
    sgstAmount = Number((totalTax - cgstAmount).toFixed(2));
  } else if (payload.gstType === 'IGST') {
    igstAmount = totalTax;
  }

  const labourCharge = Math.max(0, Number(payload.labourCharge || 0));
  const autoCharge = Math.max(0, Number(payload.autoCharge || 0));
  const grandTotal = Number((taxableAmount + totalTax + labourCharge + autoCharge).toFixed(2));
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
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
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

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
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
      return next;
    });
  }, []);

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
  }, [theme]);

  if (fatalFirestoreError) {
    throw fatalFirestoreError;
  }

  const captureSnapshotError = useCallback((err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      setFatalFirestoreError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  }, []);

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

      if (!fbUser.emailVerified || !fbUser.email) {
        setAccessDeniedReason(
          tr(
            langRef.current,
            'Please verify your Google account email before continuing.',
            'దయచేసి కొనసాగే ముందు మీ గూగుల్ ఖాతా ఇమెయిల్‌ను ధృవీకరించండి.',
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
          let data = userSnap.data() as UserAccount;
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
              taxEnabled: true,
              defaultTaxRate: 18,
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
              role: inv.role,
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
            const updated = snap.data() as UserAccount;
            setUserAccount(updated);
            if (updated.status !== 'active') {
              setAccessDeniedReason('Your account was disabled by an administrator.');
            }
          }
        },
        (err) => captureSnapshotError(err, OperationType.GET, `users/${userAccount.uid}`),
      ),
    );

    const listenBizCollection = <T,>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortField?: string,
    ) => {
      const q = query(collection(db, colName), where('businessId', '==', bizId));
      const u = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as T);
          if (sortField) {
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
          }
          setter(rows);
        },
        (err) => captureSnapshotError(err, OperationType.LIST, colName),
      );
      unsubs.push(u);
    };

    listenBizCollection<Category>('categories', setCategories);
    listenBizCollection<Product>('products', setProducts);
    listenBizCollection<Customer>('customers', setCustomers);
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
        query(collection(db, 'businessSettings'), where('businessId', '==', bizId)),
        (snap) => {
          if (!snap.empty) {
            const loaded = snap.docs[0].data() as BusinessSettings;
            setBusinessSettings(loaded);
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

    // Admin-scoped lists: users & invites
    const isUsrAdmin =
      userAccount.role === 'admin' || isOwnerEmail(firebaseUser?.email);
    if (isUsrAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), where('businessId', '==', bizId)),
          (snap) => setStaffUsers(snap.docs.map((d) => d.data() as UserAccount)),
          (err) => captureSnapshotError(err, OperationType.LIST, 'users'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'invites'), where('businessId', '==', bizId)),
          (snap) => setInvites(snap.docs.map((d) => d.data() as Invite)),
          (err) => captureSnapshotError(err, OperationType.LIST, 'invites'),
        ),
      );
    }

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
      await signInWithPopup(auth, googleProvider);
      pushToast({
        type: 'success',
        title: tr(l, 'Signed in successfully', 'విజయవంతంగా సైన్ ఇన్ అయ్యారు'),
      });
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          const rMsg =
            redirectErr instanceof Error ? redirectErr.message : String(redirectErr);
          setAuthError(rMsg);
          pushToast({
            type: 'error',
            title: tr(l, 'Sign-In Error', 'సైన్-ఇన్ లోపం'),
            message: rMsg,
          });
          throw redirectErr;
        }
      }

      let friendly = err instanceof Error ? err.message : tr(l, 'Google Sign-In failed.', 'గూగుల్ సైన్-ఇన్ విఫలమైంది.');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        friendly = tr(
          l,
          'Google sign-in window was closed before completing login. Please try again.',
          'లాగిన్ పూర్తి కాకముందే గూగుల్ విండో మూసివేయబడింది. దయచేసి మళ్ళీ ప్రయత్నించండి.',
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
      pushToast({
        type: 'error',
        title: tr(l, 'Sign-In Error', 'సైన్-ఇన్ లోపం'),
        message: friendly,
      });
      throw err;
    }
  }, [pushToast]);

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
      try {
        const { hash, salt } = await hashSecret(pin);
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          mpinHash: hash,
          mpinSalt: salt,
          mpinEnabled: true,
          mpinUpdatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        sessionStorage.setItem('ucw_mpin_unlocked', firebaseUser.uid);
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Quick-Lock MPIN enabled', 'క్విక్-లాక్ MPIN ఆన్ చేయబడింది'),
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
      const prefix = business?.billPrefix || 'UCW-';

      try {
        const billNumber = await runTransaction(db, async (tx) => {
          const bizRef = doc(db, 'businesses', bizId);
          const bizSnap = await tx.get(bizRef);
          const currentNum = bizSnap.exists() ? Number(bizSnap.data().nextBillNumber || 1) : 1;
          const formatted = `${prefix}${String(currentNum).padStart(4, '0')}`;
          tx.update(bizRef, {
            nextBillNumber: currentNum + 1,
            updatedAt: serverTimestamp(),
          });
          return formatted;
        });

        const batch = writeBatch(db);
        const itemsSummary = calc.computedLines
          .map((i) => `${i.productName}${i.variantLabel ? ` (${i.variantLabel})` : ''} x${i.quantity}`)
          .join(', ')
          .slice(0, 580);
        const verificationBarcode = `${billNumber}-${billId.slice(-6).toUpperCase()}`;

        // Upsert customer if name/mobile provided
        let resolvedCustomerId = payload.customerId;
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
            batch.set(doc(db, 'customers', resolvedCustomerId), {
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
            });
          }
        }

        if (resolvedCustomerId) {
          const existingCust = customers.find((c) => c.id === resolvedCustomerId);
          if (existingCust) {
            batch.update(doc(db, 'customers', resolvedCustomerId), {
              totalPurchases: Number((existingCust.totalPurchases + calc.grandTotal).toFixed(2)),
              outstandingBalance: Number(
                (existingCust.outstandingBalance + calc.pendingBalance).toFixed(2),
              ),
              billCount: (existingCust.billCount || 0) + 1,
              lastPurchaseAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        const billDoc: Bill = {
          id: billId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          billNumber,
          customerId: resolvedCustomerId || '',
          customerName: payload.customerName.trim().slice(0, 160) || 'Walk-in Customer',
          customerMobile: (payload.customerMobile || '').trim().slice(0, 30),
          customerAddress: (payload.customerAddress || '').trim().slice(0, 400),
          itemsSummary,
          itemCount: calc.computedLines.length,
          subtotal: calc.subtotal,
          discountAmount: calc.discountAmount,
          taxableAmount: calc.taxableAmount,
          gstType: payload.gstType,
          cgstAmount: calc.cgstAmount,
          sgstAmount: calc.sgstAmount,
          igstAmount: calc.igstAmount,
          totalTax: calc.totalTax,
          labourCharge: calc.labourCharge,
          labourRatePerPiece: Number(payload.labourRatePerPiece || 0),
          autoCharge: calc.autoCharge,
          grandTotal: calc.grandTotal,
          amountPaid: calc.amountPaid,
          pendingBalance: calc.pendingBalance,
          paymentMethod: payload.paymentMethod,
          paymentStatus: calc.paymentStatus,
          billStatus: 'active',
          publicToken,
          publicLinkRevoked: false,
          verificationBarcode,
          createdByUid: firebaseUser.uid,
          createdByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          notes: (payload.notes || '').trim().slice(0, 400),
          isDeleted: false,
        };

        batch.set(doc(db, 'bills', billId), {
          ...billDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Line items + stock updates + inventory transactions
        calc.computedLines.forEach((line) => {
          const itemId = generateId('bi');
          batch.set(doc(db, 'billItems', itemId), {
            id: itemId,
            billId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            productId: line.productId,
            productCode: (line.productCode || '').slice(0, 40),
            productName: line.productName.slice(0, 160),
            variantLabel: (line.variantLabel || '').slice(0, 80),
            barcode: (line.barcode || '').slice(0, 80),
            imageUrl: (line.imageUrl || '').slice(0, 2000),
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discount: line.discount,
            taxRate: line.taxRate,
            taxAmount: line.taxAmount,
            lineTotal: line.lineTotal,
            createdAt: serverTimestamp(),
          });

          const prod = products.find((p) => p.id === line.productId);
          if (prod) {
            const prevStock = Number(prod.stock || 0);
            const nextStock = Number((prevStock - line.quantity).toFixed(2));
            batch.update(doc(db, 'products', prod.id), {
              stock: nextStock,
              updatedAt: serverTimestamp(),
            });
            const txId = generateId('invtx');
            batch.set(doc(db, 'inventoryTransactions', txId), {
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
            });

            const threshold = Number(prod.lowStockThreshold ?? 10);
            if (nextStock <= threshold) {
              const lowNotifId = generateId('ntf');
              batch.set(doc(db, 'notifications', lowNotifId), {
                id: lowNotifId,
                businessId: bizId,
                ownerUid,
                authorizedUids,
                authorizedEmails,
                title: `Low Stock Alert: ${prod.name}`,
                message: `Remaining stock is ${nextStock} ${prod.unit || 'units'} (threshold ${threshold}).`,
                type: 'low_stock',
                relatedRecordType: 'product',
                relatedRecordId: prod.id,
                isRead: false,
                createdAt: serverTimestamp(),
              });
            }
          }
        });

        // Invoice pointer
        const invId = generateId('inv');
        batch.set(doc(db, 'invoices', invId), {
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
        });

        // Public portal snapshot
        batch.set(doc(db, 'publicInvoices', publicToken), {
          token: publicToken,
          billId,
          businessId: bizId,
          ownerUid,
          revoked: false,
          invoiceNumber: billNumber,
          issuedAtIso: new Date().toISOString(),
          businessName: (business?.name || COMPANY_NAME).slice(0, 160),
          businessPhone: (business?.phone || '').slice(0, 30),
          businessAddress: (business?.address || '').slice(0, 400),
          businessGstin: (business?.gstin || '').slice(0, 20),
          businessLogoUrl: APP_LOGO_URL,
          customerName: billDoc.customerName,
          customerPhoneMasked: maskPhone(billDoc.customerMobile),
          customerAddress: (billDoc.customerAddress || '').slice(0, 400),
          itemsSummary: itemsSummary.slice(0, 1500),
          itemsJson: JSON.stringify(
            calc.computedLines.map((l) => ({
              name: l.productName,
              variant: l.variantLabel || '',
              qty: l.quantity,
              price: l.unitPrice,
              tax: l.taxAmount,
              total: l.lineTotal,
            })),
          ).slice(0, 7900),
          subtotal: calc.subtotal,
          discountAmount: calc.discountAmount,
          cgstAmount: calc.cgstAmount,
          sgstAmount: calc.sgstAmount,
          igstAmount: calc.igstAmount,
          totalTax: calc.totalTax,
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
          verificationBarcode,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Payment record if paid > 0
        if (calc.amountPaid > 0) {
          const payMethod =
            payload.paymentMethod === 'Unpaid' ? 'Cash' : payload.paymentMethod;
          const payId = generateId('pay');
          batch.set(doc(db, 'payments', payId), {
            id: payId,
            businessId: bizId,
            ownerUid,
            authorizedUids,
            authorizedEmails,
            billId,
            billNumber,
            customerId: resolvedCustomerId || '',
            customerName: billDoc.customerName,
            amount: calc.amountPaid,
            method: payMethod,
            status: 'completed',
            type: 'payment',
            recordedByUid: firebaseUser.uid,
            recordedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
            notes: `Initial payment for ${billNumber}`,
            createdAt: serverTimestamp(),
          });
        }

        // Notification + Audit
        const ntfId = generateId('ntf');
        batch.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          title: `New Bill ${billNumber}`,
          message: `${billDoc.customerName} · ₹${calc.grandTotal.toLocaleString('en-IN')} (${calc.paymentStatus})`,
          type: 'bill',
          relatedRecordType: 'bill',
          relatedRecordId: billId,
          billNumber,
          amount: calc.grandTotal,
          customerName: billDoc.customerName,
          creatorName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          isRead: false,
          createdAt: serverTimestamp(),
        });

        const audId = generateId('aud');
        batch.set(doc(db, 'auditLogs', audId), {
          id: audId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          action: 'CREATE_BILL',
          entityType: 'bill',
          entityId: billId,
          summary: `Created ${billNumber} for ${billDoc.customerName} (₹${calc.grandTotal})`,
          actorUid: firebaseUser.uid,
          actorEmail: (firebaseUser.email || '').slice(0, 160),
          actorName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            `Invoice ${billNumber} Generated`,
            `ఇన్‌వాయిస్ ${billNumber} తయారైంది`,
          ),
          message: `${tr(langRef.current, 'Grand Total', 'మొత్తం బిల్')} ₹${calc.grandTotal.toLocaleString('en-IN')}`,
        });
        return { ...billDoc, createdAt: new Date(), updatedAt: new Date() };
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'bills/create');
      }
    },
    [authMeta, business, customers, firebaseUser, products, pushToast, upiSettings, userAccount],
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
        const batch = writeBatch(db);
        // Restore previous item quantities
        const stockDeltaMap = new Map<string, number>();
        existingItems.forEach((oldItem) => {
          stockDeltaMap.set(
            oldItem.productId,
            (stockDeltaMap.get(oldItem.productId) || 0) + oldItem.quantity,
          );
          batch.delete(doc(db, 'billItems', oldItem.id));
        });
        calc.computedLines.forEach((newItem) => {
          stockDeltaMap.set(
            newItem.productId,
            (stockDeltaMap.get(newItem.productId) || 0) - newItem.quantity,
          );
          const itemId = generateId('bi');
          batch.set(doc(db, 'billItems', itemId), {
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
            createdAt: serverTimestamp(),
          });
        });

        stockDeltaMap.forEach((delta, prodId) => {
          if (Math.abs(delta) < 0.001) return;
          const prod = products.find((p) => p.id === prodId);
          if (!prod) return;
          const prev = Number(prod.stock || 0);
          const next = Number((prev + delta).toFixed(2));
          batch.update(doc(db, 'products', prodId), {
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
            productId: prodId,
            productName: prod.name.slice(0, 160),
            type: 'adjustment',
            quantityChange: delta,
            previousStock: prev,
            newStock: next,
            billId,
            billNumber: existingBill.billNumber,
            note: `Bill ${existingBill.billNumber} edited`,
            createdByUid: firebaseUser.uid,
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
          gstType: payload.gstType,
          cgstAmount: calc.cgstAmount,
          sgstAmount: calc.sgstAmount,
          igstAmount: calc.igstAmount,
          totalTax: calc.totalTax,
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
          batch.update(doc(db, 'approvalRequests', approvalRequestId), {
            status: 'consumed',
            consumedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        batch.update(doc(db, 'bills', billId), billUpdate);

        // Sync invoices & publicInvoices
        const invSnap = await getDocs(
          query(collection(db, 'invoices'), where('billId', '==', billId)),
        );
        invSnap.docs.forEach((d) => {
          batch.update(d.ref, {
            customerName: billUpdate.customerName,
            grandTotal: calc.grandTotal,
            paymentStatus: calc.paymentStatus,
            updatedAt: serverTimestamp(),
          });
        });

        const pubRef = doc(db, 'publicInvoices', existingBill.publicToken);
        const pubSnap = await getDoc(pubRef);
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
              tax: l.taxAmount,
              total: l.lineTotal,
            })),
          ).slice(0, 7900),
          subtotal: calc.subtotal,
          discountAmount: calc.discountAmount,
          cgstAmount: calc.cgstAmount,
          sgstAmount: calc.sgstAmount,
          igstAmount: calc.igstAmount,
          totalTax: calc.totalTax,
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
        if (pubSnap.exists()) {
          batch.update(pubRef, pubFields);
        } else {
          batch.set(pubRef, {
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
            businessGstin: (business?.gstin || '').slice(0, 20),
            verificationBarcode: existingBill.verificationBarcode || existingBill.billNumber,
            createdAt: serverTimestamp(),
            ...pubFields,
          });
        }

        // Customer delta
        if (existingBill.customerId) {
          const cust = customers.find((c) => c.id === existingBill.customerId);
          if (cust) {
            const totalDiff = calc.grandTotal - existingBill.grandTotal;
            const balDiff = calc.pendingBalance - existingBill.pendingBalance;
            batch.update(doc(db, 'customers', cust.id), {
              totalPurchases: Math.max(0, Number((cust.totalPurchases + totalDiff).toFixed(2))),
              outstandingBalance: Math.max(
                0,
                Number((cust.outstandingBalance + balDiff).toFixed(2)),
              ),
              updatedAt: serverTimestamp(),
            });
          }
        }

        const audId = generateId('aud');
        batch.set(doc(db, 'auditLogs', audId), {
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
        });

        await batch.commit();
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
      business?.gstin,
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

  const cancelBill = useCallback(
    async (billId: string, reason = 'Cancelled by user') => {
      if (!firebaseUser || !userAccount) return;
      const bill = bills.find((b) => b.id === billId);
      if (!bill || bill.billStatus !== 'active') return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const items = billItems.filter((i) => i.billId === billId);

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'bills', billId), {
          billStatus: 'cancelled',
          paymentStatus: 'cancelled',
          publicLinkRevoked: true,
          notes: `${bill.notes ? `${bill.notes} | ` : ''}Cancelled: ${reason}`.slice(0, 400),
          updatedAt: serverTimestamp(),
        });

        items.forEach((item) => {
          const prod = products.find((p) => p.id === item.productId);
          if (!prod) return;
          const prev = Number(prod.stock || 0);
          const next = Number((prev + item.quantity).toFixed(2));
          batch.update(doc(db, 'products', prod.id), {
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
          });
        });

        if (bill.customerId) {
          const cust = customers.find((c) => c.id === bill.customerId);
          if (cust) {
            batch.update(doc(db, 'customers', cust.id), {
              totalPurchases: Math.max(0, Number((cust.totalPurchases - bill.grandTotal).toFixed(2))),
              outstandingBalance: Math.max(
                0,
                Number((cust.outstandingBalance - bill.pendingBalance).toFixed(2)),
              ),
              updatedAt: serverTimestamp(),
            });
          }
        }

        const invSnap = await getDocs(
          query(collection(db, 'invoices'), where('billId', '==', billId)),
        );
        invSnap.docs.forEach((d) => {
          batch.update(d.ref, {
            paymentStatus: 'cancelled',
            revoked: true,
            updatedAt: serverTimestamp(),
          });
        });

        const cancelPubRef = doc(db, 'publicInvoices', bill.publicToken);
        const cancelPubSnap = await getDoc(cancelPubRef);
        if (cancelPubSnap.exists()) {
          batch.update(cancelPubRef, {
            paymentStatus: 'cancelled',
            revoked: true,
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
        });

        const audId = generateId('aud');
        batch.set(doc(db, 'auditLogs', audId), {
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
        });

        await batch.commit();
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
    [authMeta, billItems, bills, customers, firebaseUser, products, pushToast, userAccount],
  );

  const recordPayment = useCallback(
    async (
      billId: string,
      amount: number,
      method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other',
      notes?: string,
    ) => {
      if (!firebaseUser || !userAccount) return;
      const bill = bills.find((b) => b.id === billId);
      if (!bill) return;
      const payAmt = Math.min(bill.pendingBalance, Math.max(0.01, Number(amount)));
      if (payAmt <= 0) return;

      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const rawNextPaid = Number((bill.amountPaid + payAmt).toFixed(2));
      const rawNextBal = Math.max(0, Number((bill.grandTotal - rawNextPaid).toFixed(2)));
      const nextStatus: PaymentStatus = rawNextBal <= 0.01 ? 'paid' : 'partial';
      const nextBal = nextStatus === 'paid' ? 0 : rawNextBal;
      const nextPaid = nextStatus === 'paid' ? bill.grandTotal : rawNextPaid;

      try {
        const batch = writeBatch(db);
        const payId = generateId('pay');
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
          amount: payAmt,
          method,
          status: 'completed',
          type: 'payment',
          recordedByUid: firebaseUser.uid,
          recordedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          notes: (notes || `Due collection for ${bill.billNumber}`).slice(0, 300),
          createdAt: serverTimestamp(),
        });

        batch.update(doc(db, 'bills', billId), {
          amountPaid: nextPaid,
          pendingBalance: nextBal,
          paymentMethod: method,
          paymentStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });

        const invSnap = await getDocs(
          query(collection(db, 'invoices'), where('billId', '==', billId)),
        );
        invSnap.docs.forEach((d) => {
          batch.update(d.ref, { paymentStatus: nextStatus, updatedAt: serverTimestamp() });
        });

        if (bill.publicToken) {
          const pubRef = doc(db, 'publicInvoices', bill.publicToken);
          const pubSnap = await getDoc(pubRef);
          if (pubSnap.exists()) {
            batch.update(pubRef, {
              amountPaid: nextPaid,
              pendingBalance: nextBal,
              paymentMethod: method,
              paymentStatus: nextStatus,
              businessLogoUrl: APP_LOGO_URL,
              ...(upiSettings?.upiId ? { upiId: upiSettings.upiId.slice(0, 120) } : {}),
              updatedAt: serverTimestamp(),
            });
          } else {
            const itemsForBill = billItems.filter((i) => i.billId === billId);
            batch.set(pubRef, {
              token: bill.publicToken,
              billId,
              businessId: bizId,
              ownerUid,
              revoked: Boolean(bill.publicLinkRevoked),
              invoiceNumber: bill.billNumber,
              issuedAtIso: new Date().toISOString(),
              businessName: (business?.name || COMPANY_NAME).slice(0, 160),
              businessPhone: (business?.phone || '').slice(0, 30),
              businessAddress: (business?.address || '').slice(0, 400),
              businessGstin: (business?.gstin || '').slice(0, 20),
              businessLogoUrl: APP_LOGO_URL,
              customerName: bill.customerName,
              customerPhoneMasked: maskPhone(bill.customerMobile),
              customerAddress: (bill.customerAddress || '').slice(0, 400),
              itemsSummary: (bill.itemsSummary || '').slice(0, 1500),
              itemsJson: JSON.stringify(
                itemsForBill.map((l) => ({
                  name: l.productName,
                  variant: l.variantLabel || '',
                  qty: l.quantity,
                  price: l.unitPrice,
                  tax: l.taxAmount,
                  total: l.lineTotal,
                })),
              ).slice(0, 7900),
              subtotal: bill.subtotal,
              discountAmount: bill.discountAmount,
              cgstAmount: bill.cgstAmount,
              sgstAmount: bill.sgstAmount,
              igstAmount: bill.igstAmount,
              totalTax: bill.totalTax,
              labourCharge: bill.labourCharge,
              labourRatePerPiece: Number(bill.labourRatePerPiece || 0),
              autoCharge: Number(bill.autoCharge || 0),
              grandTotal: bill.grandTotal,
              amountPaid: nextPaid,
              pendingBalance: nextBal,
              paymentMethod: method,
              paymentStatus: nextStatus,
              upiId: (upiSettings?.upiId || '').slice(0, 120),
              upiName: (upiSettings?.accountHolderName || OWNER_NAME).slice(0, 120),
              verificationBarcode: bill.verificationBarcode || bill.billNumber,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (bill.customerId) {
          const cust = customers.find((c) => c.id === bill.customerId);
          if (cust) {
            batch.update(doc(db, 'customers', cust.id), {
              outstandingBalance: Math.max(0, Number((cust.outstandingBalance - payAmt).toFixed(2))),
              updatedAt: serverTimestamp(),
            });
          }
        }

        const ntfId = generateId('ntf');
        batch.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          title: `Payment Received (${bill.billNumber})`,
          message: `₹${payAmt.toLocaleString('en-IN')} via ${method} from ${bill.customerName}.`,
          type: 'payment',
          relatedRecordType: 'bill',
          relatedRecordId: billId,
          billNumber: bill.billNumber,
          amount: payAmt,
          customerName: bill.customerName,
          isRead: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        pushToast({
          type: 'success',
          title: tr(
            langRef.current,
            `Recorded payment of ₹${payAmt.toLocaleString('en-IN')}`,
            `₹${payAmt.toLocaleString('en-IN')} చెల్లింపు నమోదు చేయబడింది`,
          ),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `payments/${billId}`);
      }
    },
    [
      authMeta,
      billItems,
      bills,
      business?.address,
      business?.gstin,
      business?.name,
      business?.phone,
      customers,
      firebaseUser,
      pushToast,
      upiSettings?.accountHolderName,
      upiSettings?.upiId,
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
      const nowMs = Date.now();
      try {
        await updateDoc(doc(db, 'bills', billId), {
          isDeleted: true,
          deletedAt: serverTimestamp(),
          deletedAtMs: nowMs,
          deleteExpiresAtMs: nowMs + 10 * 24 * 60 * 60 * 1000,
          deletedByUid: firebaseUser.uid,
          deletedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
          updatedAt: serverTimestamp(),
        });
        await writeAudit('TRASH_BILL', 'bill', billId, 'Moved bill to trash');
        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Bill moved to trash', 'బిల్ ట్రాష్‌లోకి తరలించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bills/${billId}`);
      }
    },
    [firebaseUser, isAdmin, pushToast, userAccount, writeAudit],
  );

  const restoreBill = useCallback(
    async (billId: string) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'bills', billId), {
          isDeleted: false,
          updatedAt: serverTimestamp(),
        });
        await writeAudit('RESTORE_BILL', 'bill', billId, 'Restored bill from trash');
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Bill restored', 'బిల్ పునరుద్ధరించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bills/${billId}`);
      }
    },
    [isAdmin, pushToast, writeAudit],
  );

  const purgeBill = useCallback(
    async (billId: string) => {
      if (!isAdmin) return;
      try {
        await deleteDoc(doc(db, 'bills', billId));
        await writeAudit('PURGE_BILL', 'bill', billId, 'Permanently deleted bill');
        pushToast({
          type: 'info',
          title: tr(langRef.current, 'Bill permanently deleted', 'బిల్ శాశ్వతంగా తొలగించబడింది'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `bills/${billId}`);
      }
    },
    [isAdmin, pushToast, writeAudit],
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
        taxRate: Math.min(100, Math.max(0, Number(input.taxRate || 0))),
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
          ...(patch.gstin !== undefined ? { gstin: patch.gstin.slice(0, 20) } : {}),
          ...(patch.billPrefix !== undefined ? { billPrefix: patch.billPrefix.slice(0, 20) } : {}),
          ...(patch.nextBillNumber !== undefined
            ? { nextBillNumber: Math.max(1, Math.floor(Number(patch.nextBillNumber))) }
            : {}),
          ...(patch.taxEnabled !== undefined ? { taxEnabled: patch.taxEnabled } : {}),
          ...(patch.defaultTaxRate !== undefined ? { defaultTaxRate: Number(patch.defaultTaxRate) } : {}),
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
          updatedAt: serverTimestamp(),
        });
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

        // Propagate UPI details & App logo to active pending public invoice portals so share links always show working QR & PhonePe/UPI buttons
        const pendingPublicBills = bills.filter(
          (b) => !b.isDeleted && b.billStatus === 'active' && b.pendingBalance > 0 && b.publicToken,
        );
        if (pendingPublicBills.length > 0 && nextUpiId) {
          const syncBatch = writeBatch(db);
          let hasUpdates = false;
          for (const b of pendingPublicBills.slice(0, 100)) {
            const pRef = doc(db, 'publicInvoices', b.publicToken);
            const pSnap = await getDoc(pRef);
            if (pSnap.exists()) {
              syncBatch.update(pRef, {
                upiId: nextUpiId,
                upiName: nextHolderName,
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
        await setDoc(doc(db, 'invites', id), {
          id,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          email: input.email.trim().toLowerCase().slice(0, 160),
          displayName: input.displayName.trim().slice(0, 120),
          role: input.role,
          status: 'pending',
          canEditBills: input.canEditBills,
          canCancelBills: input.canCancelBills,
          canViewReports: input.canViewReports,
          canManageProducts: input.canManageProducts,
          phoneNumber: (input.phoneNumber || '').trim().slice(0, 30),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAudit('CREATE_INVITE', 'invite', id, `Invited ${input.email} (${input.role})`);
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
        await writeAudit('UPDATE_STAFF', 'user', uid, `Updated permissions/status for user ${uid}`);
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Staff permissions updated', 'సిబ్బంది అనుమతులు అప్‌డేట్ అయ్యాయి'),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [isAdmin, pushToast, writeAudit],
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

  const submitApprovalRequest = useCallback(
    async (input: {
      requestType: 'profile_update' | 'bill_edit';
      billId?: string;
      billNumber?: string;
      customerName?: string;
      grandTotal?: number;
      proposedDisplayName?: string;
      proposedPhoneNumber?: string;
      reason?: string;
    }) => {
      if (!firebaseUser || !userAccount) return;
      const { bizId, ownerUid, authorizedUids, authorizedEmails } = authMeta();
      const id = generateId('apr');
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'approvalRequests', id), {
          id,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          requestType: input.requestType,
          status: 'pending',
          requesterUid: firebaseUser.uid,
          requesterName: (userAccount.displayName || 'Staff').slice(0, 120),
          requesterEmail: (firebaseUser.email || '').slice(0, 160),
          ...(input.billId ? { billId: input.billId } : {}),
          ...(input.billNumber ? { billNumber: input.billNumber } : {}),
          ...(input.customerName ? { customerName: input.customerName } : {}),
          ...(input.grandTotal !== undefined ? { grandTotal: input.grandTotal } : {}),
          ...(input.proposedDisplayName
            ? { proposedDisplayName: input.proposedDisplayName.slice(0, 120) }
            : {}),
          ...(input.proposedPhoneNumber
            ? { proposedPhoneNumber: input.proposedPhoneNumber.slice(0, 30) }
            : {}),
          reason: (input.reason || '').trim().slice(0, 400),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const ntfId = generateId('ntf');
        batch.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          title:
            input.requestType === 'bill_edit'
              ? `Bill Edit Approval Requested (${input.billNumber})`
              : 'Staff Profile Update Requested',
          message: `${userAccount.displayName}: ${input.reason || 'Awaiting admin decision'}`.slice(0, 400),
          type: 'approval_request',
          relatedRecordType: 'approvalRequest',
          relatedRecordId: id,
          isRead: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        pushToast({
          type: 'success',
          title: tr(langRef.current, 'Approval request sent to Admin', 'ఆమోద అభ్యర్థన అడ్మిన్‌కు పంపబడింది'),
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

        if (decision === 'approved') {
          if (req.requestType === 'bill_edit' && req.billId) {
            batch.update(doc(db, 'bills', req.billId), {
              editApprovedForUid: req.requesterUid,
              editApprovalRequestId: req.id,
              editApprovedAt: serverTimestamp(),
              editApprovedByName: (userAccount.displayName || OWNER_NAME).slice(0, 120),
              updatedAt: serverTimestamp(),
            });
          } else if (req.requestType === 'profile_update') {
            batch.update(doc(db, 'users', req.requesterUid), {
              ...(req.proposedDisplayName ? { displayName: req.proposedDisplayName } : {}),
              ...(req.proposedPhoneNumber ? { phoneNumber: req.proposedPhoneNumber } : {}),
              updatedAt: serverTimestamp(),
            });
          }
        }

        const ntfId = generateId('ntf');
        batch.set(doc(db, 'notifications', ntfId), {
          id: ntfId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          title: `Request ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
          message: `${req.requestType === 'bill_edit' ? req.billNumber : req.requesterName} ${decision} by ${userAccount.displayName}`.slice(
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
              ? tr(langRef.current, 'Request approved', 'అభ్యర్థన ఆమోదించబడింది')
              : tr(langRef.current, 'Request rejected', 'అభ్యర్థన తిరస్కరించబడింది'),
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
      const endpoint = channel === 'whatsapp' ? '/api/messaging/whatsapp' : '/api/messaging/sms';
      const idToken = await firebaseUser.getIdToken();
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          to: recipientMobile,
          message: messageBody,
          billNumber: bill.billNumber,
          senderId: businessSettings?.smsSenderId || 'USHACW',
          dltTemplateId: businessSettings?.smsDltTemplateId || '',
        }),
      });

      const result = (await resp.json().catch(() => ({ ok: false, error: 'Invalid response' }))) as {
        ok: boolean;
        mode?: string;
        shareUrl?: string;
        providerMessageId?: string;
        error?: string;
      };

      const logStatus = result.ok
        ? result.mode === 'share_fallback'
          ? 'opened_share_screen'
          : 'sent'
        : 'failed';

      try {
        await setDoc(doc(db, 'messageLogs', logId), {
          id: logId,
          businessId: bizId,
          ownerUid,
          authorizedUids,
          authorizedEmails,
          channel,
          recipientMobile: recipientMobile.slice(0, 30),
          billId: bill.id,
          billNumber: bill.billNumber,
          messageBody: messageBody.slice(0, 1000),
          status: logStatus,
          providerMessageId: (result.providerMessageId || '').slice(0, 160),
          errorMessage: (result.error || '').slice(0, 400),
          sentByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `messageLogs/${logId}`);
      }

      if (!result.ok) {
        throw new Error(result.error || 'Failed to dispatch message');
      }

      return { mode: result.mode || 'share_fallback', shareUrl: result.shareUrl };
    },
    [authMeta, businessSettings, firebaseUser, userAccount],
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
    toggleTheme,
    toggleCatalogLanguage,
    setCatalogLanguage: applyCatalogLanguage,
    pushToast,
    dismissToast,
    loginWithGoogle,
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
    revokeInvite,
    updateStaffAccount,
    revokeDeviceSession,
    markNotificationRead,
    markAllNotificationsRead,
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
