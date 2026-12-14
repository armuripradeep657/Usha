import type { Timestamp } from 'firebase/firestore';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export type TimestampLike = Timestamp | { seconds: number; nanoseconds: number } | Date | string | null | undefined;

export type GstType = 'NONE' | 'CGST_SGST' | 'IGST';
export type PaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer' | 'Other' | 'Unpaid';
export type PaymentStatus = 'paid' | 'partial' | 'pending' | 'cancelled' | 'refunded';
export type BillStatus = 'active' | 'cancelled' | 'refunded';
export type UserRole = 'admin' | 'staff';

export interface Business {
  id: string;
  name: string;
  proprietor?: string;
  address?: string;
  phone?: string;
  gstin?: string;
  currency?: string;
  taxEnabled?: boolean;
  defaultTaxRate?: number;
  billPrefix?: string;
  nextBillNumber?: number;
  logoUrl?: string;
  ownerUid: string;
  ownerEmail?: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface Invite {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  email: string;
  username?: string;
  displayName: string;
  role: UserRole;
  status: 'pending' | 'accepted' | 'revoked';
  canEditBills?: boolean;
  canCancelBills?: boolean;
  canViewReports?: boolean;
  canManageProducts?: boolean;
  phoneNumber?: string;
  photoDataUrl?: string;
  mpinHash?: string;
  mpinSalt?: string;
  mpinEnabled?: boolean;
  previousUid?: string;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface UserAccount {
  uid: string;
  email: string;
  authEmail?: string;
  username?: string;
  displayName: string;
  role: UserRole;
  status: 'active' | 'disabled' | 'revoked';
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  inviteId?: string;
  canEditBills?: boolean;
  canCancelBills?: boolean;
  canViewReports?: boolean;
  canManageProducts?: boolean;
  phoneNumber?: string;
  photoDataUrl?: string;
  mpinHash?: string;
  mpinSalt?: string;
  mpinEnabled?: boolean;
  mpinUpdatedAt?: TimestampLike;
  passwordHash?: string;
  passwordSalt?: string;
  passwordEnabled?: boolean;
  passwordUpdatedAt?: TimestampLike;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface DeviceSession {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  userId: string;
  userEmail?: string;
  userName?: string;
  deviceName: string;
  browser: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  status: 'authorized' | 'revoked';
  lastActiveAt?: TimestampLike;
  createdAt?: TimestampLike;
}

export interface Category {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  name: string;
  nameTe?: string;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface ProductVariant {
  label: string;
  price: number;
  purchasePrice?: number;
}

export interface Product {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  productCode: string;
  name: string;
  nameTe?: string;
  category: string;
  barcode?: string;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  lowStockThreshold?: number;
  taxRate: number;
  unit?: string;
  variantsSummary?: string;
  imageUrl?: string;
  description?: string;
  isDeleted?: boolean;
  deletedAt?: TimestampLike;
  deletedAtMs?: number;
  deleteExpiresAtMs?: number;
  deletedByUid?: string;
  deletedByName?: string;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface Customer {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  name: string;
  mobile?: string;
  email?: string;
  address?: string;
  totalPurchases: number;
  outstandingBalance: number;
  billCount?: number;
  lastPurchaseAt?: TimestampLike;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface Bill {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  billNumber: string;
  customerId?: string;
  customerName: string;
  customerMobile?: string;
  customerAddress?: string;
  itemsSummary?: string;
  itemCount: number;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  gstType: GstType;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  totalTax: number;
  labourCharge?: number;
  labourRatePerPiece?: number;
  autoCharge?: number;
  grandTotal: number;
  amountPaid: number;
  pendingBalance: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  billStatus: BillStatus;
  publicToken: string;
  publicLinkRevoked: boolean;
  verificationBarcode?: string;
  createdByUid: string;
  createdByName: string;
  editedByUid?: string;
  editedByName?: string;
  editedAt?: TimestampLike;
  editApprovedForUid?: string;
  editApprovalRequestId?: string;
  editApprovedAt?: TimestampLike;
  editApprovedByName?: string;
  notes?: string;
  isDeleted?: boolean;
  deletedAt?: TimestampLike;
  deletedAtMs?: number;
  deleteExpiresAtMs?: number;
  deletedByUid?: string;
  deletedByName?: string;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface BillItem {
  id: string;
  billId: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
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
  taxAmount: number;
  lineTotal: number;
  createdByUid?: string;
  createdAt?: TimestampLike;
}

export type PaymentTransactionStatus =
  | 'pending'
  | 'initiated'
  | 'submitted'
  | 'verified'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export type PaymentVerificationSource =
  | 'manual_owner'
  | 'webhook'
  | 'pos_counter'
  | 'customer_submitted'
  | 'unverified';

export interface Payment {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  billId: string;
  billNumber: string;
  customerId?: string;
  customerName: string;
  amount: number;
  method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';
  referenceId?: string;
  status: PaymentTransactionStatus;
  type: 'payment' | 'refund';
  verificationSource?: PaymentVerificationSource;
  verifiedAt?: TimestampLike;
  verifiedByUid?: string;
  verifiedByName?: string;
  idempotencyKey?: string;
  failureReason?: string;
  recordedByUid: string;
  recordedByName?: string;
  notes?: string;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface PublicPaymentClaim {
  id: string;
  publicToken: string;
  billId: string;
  invoiceNumber: string;
  businessId: string;
  ownerUid: string;
  amount: number;
  method: 'UPI';
  referenceId?: string;
  status: 'initiated' | 'submitted' | 'verified' | 'failed' | 'cancelled';
  notes?: string;
  verifiedPaymentId?: string;
  verifiedByUid?: string;
  verifiedByName?: string;
  verifiedAt?: TimestampLike;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface InvoiceRecord {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  billId: string;
  invoiceNumber: string;
  publicToken: string;
  revoked: boolean;
  customerName: string;
  grandTotal: number;
  paymentStatus: PaymentStatus;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface PublicInvoice {
  token: string;
  billId?: string;
  businessId: string;
  ownerUid: string;
  revoked: boolean;
  invoiceNumber: string;
  issuedAtIso?: string;
  businessName: string;
  businessPhone?: string;
  businessAddress?: string;
  businessGstin?: string;
  businessLogoUrl?: string;
  customerName: string;
  customerPhoneMasked?: string;
  customerAddress?: string;
  itemsSummary?: string;
  itemsJson?: string;
  subtotal?: number;
  discountAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  totalTax?: number;
  labourCharge?: number;
  labourRatePerPiece?: number;
  autoCharge?: number;
  grandTotal: number;
  amountPaid?: number;
  pendingBalance?: number;
  paymentMethod?: string;
  paymentStatus: PaymentStatus;
  upiEnabled?: boolean;
  upiId?: string;
  hasUpiPay?: boolean;
  isMerchantUpi?: boolean;
  upiName?: string;
  upiQrImage?: string;
  verificationBarcode?: string;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface InventoryTransaction {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  productId: string;
  productName: string;
  type: 'sale' | 'restock' | 'adjustment' | 'return';
  quantityChange: number;
  previousStock: number;
  newStock: number;
  billId?: string;
  billNumber?: string;
  note?: string;
  createdByUid: string;
  createdAt?: TimestampLike;
}

export interface UpiSetting {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  upiId: string;
  accountHolderName: string;
  businessName: string;
  paymentDescription?: string;
  uploadedQrDataUrl?: string;
  activeMode: 'generated' | 'uploaded';
  upiEnabled?: boolean;
  defaultPaymentMethod?: PaymentMethod;
  updatedAt?: TimestampLike;
}

export interface NotificationItem {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  title: string;
  message: string;
  type:
    | 'bill'
    | 'payment'
    | 'low_stock'
    | 'customer'
    | 'settings'
    | 'device'
    | 'cancellation'
    | 'refund'
    | 'approval_request'
    | 'approval_decision';
  relatedRecordType?: string;
  relatedRecordId?: string;
  billNumber?: string;
  amount?: number;
  customerName?: string;
  creatorName?: string;
  isRead: boolean;
  createdAt?: TimestampLike;
}

export interface MessageLog {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  channel: 'whatsapp' | 'sms';
  recipientMobile: string;
  billId?: string;
  billNumber: string;
  messageBody?: string;
  status: 'sent' | 'opened_share_screen' | 'queued' | 'failed';
  providerMessageId?: string;
  errorMessage?: string;
  sentByUid: string;
  createdAt?: TimestampLike;
}

export interface BusinessSettings {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  paperWidth: '58mm' | '80mm';
  fontSize: 'sm' | 'md' | 'lg';
  showLogo: boolean;
  showThermalLogo?: boolean;
  showQrCode: boolean;
  footerMessage?: string;
  invoiceNotes?: string;
  whatsappEnabled?: boolean;
  autoWhatsAppThankYou?: boolean;
  smsEnabled?: boolean;
  smsSenderId?: string;
  smsDltTemplateId?: string;
  catalogLanguage?: 'en' | 'te';
  publicAppUrl?: string;
  updatedAt?: TimestampLike;
}

export interface AuditLog {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actorUid: string;
  actorEmail?: string;
  actorName?: string;
  createdAt?: TimestampLike;
}

export interface LabourWork {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  workerName: string;
  workDone: string;
  workDate: string;
  wageAmount: number;
  paymentMethod: 'Cash' | 'UPI' | 'Bank Transfer' | 'Unpaid';
  note?: string;
  recordedByUid: string;
  recordedByName?: string;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface ShopEntry {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  entryDate: string;
  type: 'income' | 'expense';
  title: string;
  category?: string;
  amount: number;
  paymentMethod: 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';
  note?: string;
  recordedByUid: string;
  recordedByName?: string;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export interface ApprovalRequest {
  id: string;
  businessId: string;
  ownerUid: string;
  authorizedUids: string[];
  authorizedEmails?: string[];
  requestType: 'profile_update' | 'bill_edit';
  status: 'pending' | 'approved' | 'rejected' | 'consumed';
  requesterUid: string;
  requesterName: string;
  requesterEmail?: string;
  currentDisplayName?: string;
  currentPhoneNumber?: string;
  currentUsername?: string;
  currentEmail?: string;
  currentPhotoDataUrl?: string;
  proposedDisplayName?: string;
  proposedPhoneNumber?: string;
  proposedUsername?: string;
  proposedEmail?: string;
  proposedPhotoDataUrl?: string;
  billId?: string;
  billNumber?: string;
  customerName?: string;
  grandTotal?: number;
  reason?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: TimestampLike;
  decisionNote?: string;
  consumedAt?: TimestampLike;
  createdAt?: TimestampLike;
  updatedAt?: TimestampLike;
}

export type AppView =
  | 'dashboard'
  | 'pos'
  | 'bills'
  | 'verify'
  | 'profile'
  | 'invoices'
  | 'receipts'
  | 'products'
  | 'customers'
  | 'cashbook'
  | 'payments'
  | 'upi'
  | 'reports'
  | 'devices'
  | 'users'
  | 'settings'
  | 'help';
