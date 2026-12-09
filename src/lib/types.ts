/* =============================================
   PrintFlow — Type System
   ============================================= */

// ── Roles ──
export type UserRole = "CUSTOMER" | "PRINT_CENTER_OWNER" | "ADMIN";

// ── Subscription System ──
export type SubscriptionStatus =
  | "TRIAL"
  | "ACTIVE"
  | "MANUAL"
  | "PENDING"
  | "EXPIRED"
  | "LOCKED";

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  price: number; // in INR (₹)
  interval: "MONTHLY" | "YEARLY" | "LIFETIME";
  trialDays: number; // default e.g. 7 days
  features: string[];
  isDefault?: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// ── User ──
export interface User {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  printCenterId?: string | null;
  avatarUrl?: string;
  // Subscription & Trial Tracking
  subscriptionStatus?: SubscriptionStatus;
  subscriptionPlanId?: string;
  subscriptionPlanName?: string;
  trialEndsAt?: string;
  subscriptionEndsAt?: string;
  lastActiveAt?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

// ── Payment Gateway Integration (Optional Auto-Verification) ──
export type PaymentGatewayProvider = "NONE" | "RAZORPAY" | "CASHFREE" | "PHONEPE";

export interface PaymentGatewaySettings {
  provider: PaymentGatewayProvider;
  enabled: boolean;
  autoAcceptPaidOrders: boolean;
  testMode?: boolean;
  keyId?: string;
}

// ── Print Center ──
export interface PrintCenter {
  id: string;
  ownerId: string;
  name: string;
  slug?: string;
  address: string;
  phone: string;
  upiId?: string;
  paymentGateway?: PaymentGatewaySettings;
  allowCustomerPostAcceptEdits?: boolean;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  // Subscription & Trial Tracking
  subscriptionStatus?: SubscriptionStatus;
  subscriptionPlanId?: string;
  subscriptionPlanName?: string;
  trialEndsAt?: string;
  subscriptionEndsAt?: string;
  createdAt: string;
  updatedAt: string;
}


// ── Document ──
export interface Document {
  id: string;
  userId: string;
  orderId?: string;
  printCenterId?: string;
  originalFilename: string;
  storagePath: string;
  mimeType: string;
  fileSize: number;
  pageCount: number;
  status: "UPLOADING" | "UPLOADED" | "PROCESSING" | "READY" | "DELETED";
  createdAt: string;
  expiresAt?: string;
  deletedAt?: string;
}

// ── Document Page ──
export interface DocumentPage {
  id: string;
  documentId: string;
  pageNumber: number;
  thumbnailPath?: string;
  createdAt: string;
}

// ── Paper Size ──
export type PaperSize = "A4" | "A3" | "A5" | "LEGAL" | "LETTER";

// ── Color Mode ──
export type ColorMode = "BW" | "COLOR";

// ── Sides ──
export type Sides = "SINGLE" | "DOUBLE";

// ── Orientation ──
export type Orientation = "AUTO" | "PORTRAIT" | "LANDSCAPE";

// ── Print Configuration ──
export interface PrintConfiguration {
  paperSize: PaperSize;
  colorMode: ColorMode;
  sides: Sides;
  orientation: Orientation;
  copies: number;
  pageSelection: "ALL" | "CUSTOM";
  customPageRange?: string;
  selectedPageCount: number;
}

// ── Additional Service Type ──
export type ServiceType =
  | "SPIRAL_BINDING"
  | "COMB_BINDING"
  | "TAPE_BINDING"
  | "STAPLING"
  | "HOLE_PUNCHING"
  | "FOLDING"
  | "LAMINATION"
  | "SCANNING"
  | "PASSPORT_PHOTO"
  | "DELIVERY";

// ── Service ──
export interface Service {
  id: string;
  printCenterId: string;
  name: string;
  serviceType: ServiceType;
  description?: string;
  price: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// ── Pricing Rule ──
export interface PricingRule {
  id: string;
  printCenterId: string;
  paperSize: PaperSize;
  colorMode: ColorMode;
  price: number;
  unit: "PER_PAGE";
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

// ── Order Status ──
export type OrderStatus =
  | "SUBMITTED"
  | "ORDER_RECEIVED"
  | "PAYMENT_PENDING"
  | "ACTION_REQUIRED"
  | "CUSTOMER_RESPONDED"
  | "ACCEPTED"
  | "PRINTING"
  | "QUALITY_CHECK"
  | "READY"
  | "COLLECTED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED";

// ── Quick Issue & File Versioning Types ──
export type IssueCategory = "FILE" | "PAYMENT" | "CUSTOM";
export type IssueState = "OPEN" | "CUSTOMER_RESPONDED" | "RESOLVED" | "CANCELLED";
export type OrderIssueSummaryStatus =
  | "NONE"
  | "OPEN"
  | "CUSTOMER_RESPONDED"
  | "RESOLVED"
  | "CANCELLED";

export type FileVersionReviewStatus =
  | "ORIGINAL"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "ACTIVE_PRINT"
  | "REJECTED";

export interface IssueAttachment {
  attachmentId: string;
  kind: "CORRECTED_FILE" | "PAYMENT_PROOF";
  fileName: string;
  storagePath: string;
  fileUrl?: string;
  mimeType: string;
  fileSize: number;
  pageCount?: number;
  versionId?: string;
  versionNumber?: number;
  uploadedAt: string;
}

export interface OrderIssueCustomerResponse {
  message?: string;
  respondedBy: string;
  respondedAt: string;
  upiRefNumber?: string;
  attachments: IssueAttachment[];
}

export interface OrderIssue {
  issueId: string;
  orderId: string;
  type: string;
  category: IssueCategory;
  title: string;
  message: string;
  status: IssueState;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  customerResponse?: OrderIssueCustomerResponse;
  ownerReviewedAt?: string;
  ownerReviewedBy?: string;
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  attachments: IssueAttachment[];
}

export interface OrderFileVersion {
  versionId: string;
  versionNumber: number;
  label: string;
  fileId: string;
  fileName: string;
  storagePath: string;
  fileUrl?: string;
  mimeType: string;
  fileSize: number;
  pageCount: number;
  uploadedBy: string;
  uploadedByRole: "CUSTOMER" | "OWNER";
  uploadedAt: string;
  issueId?: string | null;
  replacesFileId?: string;
  reviewStatus: FileVersionReviewStatus;
  reviewedAt?: string;
  reviewedBy?: string;
  isActivePrintSource: boolean;
}

export type OrderActivityActionType =
  | "ORDER_SUBMITTED"
  | "ISSUE_CREATED"
  | "CUSTOMER_RESPONDED"
  | "CORRECTED_FILE_UPLOADED"
  | "PAYMENT_PROOF_UPLOADED"
  | "OWNER_REVIEWED_FILE"
  | "FILE_VERSION_APPROVED"
  | "ISSUE_RESOLVED"
  | "ISSUE_CANCELLED"
  | "ORDER_ACCEPTED"
  | "PRINTING_STARTED"
  | "ORDER_READY"
  | "ORDER_COLLECTED"
  | "ORDER_REJECTED"
  | "ORDER_CANCELLED";

export interface OrderActivityEvent {
  activityId: string;
  orderId: string;
  actionType: OrderActivityActionType;
  actorRole: "CUSTOMER" | "OWNER" | "ADMIN" | "SYSTEM";
  actorId: string;
  actorName?: string;
  timestamp: string;
  message: string;
  issueId?: string;
  fileName?: string;
  versionLabel?: string;
  storagePath?: string;
}

// ── Payment Status ──
export type PaymentStatus =
  | "PENDING"          // online payment not verified
  | "PAID"             // online payment verified by the owner
  | "PAY_AT_COUNTER"   // customer chose to pay at pickup
  | "PAID_AT_COUNTER"  // counter payment recorded
  | "FAILED"           // payment attempt failed
  | "REFUNDED"         // refund actually processed
  | "CREATED";         // initial draft / provisional

// ── Order File Structure ──
export interface OrderFile {
  fileId: string;
  fileName: string;
  fileUrl?: string;
  storagePath?: string;
  fileType?: string;
  pageCount: number;
  fileSize: number;
}

// ── Server-Validated Pricing ──
export interface OrderPricing {
  subtotal: number;
  serviceTotal: number;
  deliveryFee?: number;
  pageRate?: number;
  total: number;
}

// ── Payment Details ──
export interface OrderPaymentDetails {
  method: "UPI" | "COUNTER" | "CASH";
  status: PaymentStatus;
  utr?: string;
  submittedUtr?: string;
  upiApp?: string;
  screenshotEvidenceUrl?: string;
  evidenceSubmittedAt?: string;
  gateway?: PaymentGatewayProvider;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  autoVerified?: boolean;
  verifiedAt?: string;
  verifiedBy?: string;
}

// ── Order ──
export interface PrintOrder {
  id: string;
  orderId?: string; // e.g. "PF1971"
  orderNumber: string; // e.g. "PF1971"
  shopId?: string;
  printCenterId: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  trackingToken?: string;
  trackingTokenHash?: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  
  // File details & page tally
  files?: OrderFile[];
  totalPages?: number;
  
  // Print configuration snapshot
  printSettings?: PrintConfiguration;

  // Server-validated pricing breakdown
  pricing?: OrderPricing;
  subtotal: number;
  serviceTotal: number;
  deliveryFee: number;
  totalAmount: number;
  currency: string;

  // Payment details
  payment?: OrderPaymentDetails;
  paymentMethod?: "UPI" | "COUNTER" | "CASH";
  upiRefNumber?: string;
  upiApp?: string;
  paymentVerifiedAt?: string;
  paymentVerifiedBy?: string;

  customerNotes?: string;
  pickupCode?: string; // 4-digit code generated when order is marked READY

  createdAt: string;
  acceptedAt?: string;
  printingStartedAt?: string;
  printingAt?: string;
  qualityCheckedAt?: string;
  readyAt?: string;
  collectedAt?: string;
  completedAt?: string;
  rejectedAt?: string;
  cancelledAt?: string;

  retentionDeleteAt?: string;
  documentPurged?: boolean;
  documentPurgedAt?: string;
  totalFileSize?: number;

  // Quick Issue & Two-Way Resolution Metadata (backward compatible optional fields)
  hasActiveIssue?: boolean;
  issueStatus?: OrderIssueSummaryStatus;
  activeIssueId?: string | null;
  lastIssueUpdatedAt?: string;
  issuesCount?: number;
  activePrintVersionId?: string | null;
  editingStatus?: "NONE" | "EDITED";
  editedPageCount?: number;
}

// ── Document Retention Policy ──
export type DocumentRetentionPolicy = "immediate" | "24h" | "48h" | "3d" | "7d" | "30d" | "manual" | "never";

// ── Order Item ──
export interface OrderItem {
  id: string;
  orderId: string;
  documentId: string;
  documentName: string;
  paperSize: PaperSize;
  colorMode: ColorMode;
  sides: Sides;
  orientation: Orientation;
  selectedPages: string;
  pageCount: number;
  copies: number;
  basePrice: number;
  servicePrice: number;
  totalPrice: number;
  services: OrderItemService[];
  configurationSnapshot: ConfigurationSnapshot;
  createdAt: string;
  fileSize?: number;
  mimeType?: string;
  documentPurged?: boolean;
}

export interface OrderItemService {
  name: string;
  serviceType: ServiceType;
  price: number;
}

// ── Configuration Snapshot ──
export interface ConfigurationSnapshot {
  paperSize: PaperSize;
  colorMode: ColorMode;
  sides: Sides;
  orientation: Orientation;
  copies: number;
  selectedPages: number;
  pageRate: number;
  printingTotal: number;
  services: OrderItemService[];
  total: number;
}

// ── Order Status History ──
export interface OrderStatusHistory {
  id: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedBy: string;
  note?: string;
  createdAt: string;
}

// ── Payment ──
export interface Payment {
  id: string;
  orderId: string;
  provider: "UPI" | "COUNTER";
  upiId?: string;
  upiRefNumber?: string;
  upiApp?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  verifiedAt?: string;
  verifiedBy?: string;
  createdAt: string;
}

// ── Subscription Payment Record (Admin Ledger) ──
export interface SubscriptionPayment {
  id: string;
  shopId: string;
  shopName: string;
  userId: string;
  userEmail: string;
  userName: string;
  planId: string;
  planName: string;
  billingCycle: "MONTHLY" | "YEARLY";
  paymentMethod: "UPI" | "CASH";
  amount: number;
  paymentDate: string;
  referenceId?: string;
  status: "PAID";
  createdAt: string;
}

// ── Notification ──
export type NotificationType =
  | "ORDER_RECEIVED"
  | "PAYMENT_SUCCESSFUL"
  | "ORDER_ACCEPTED"
  | "PRINTING_STARTED"
  | "ORDER_READY"
  | "ORDER_COMPLETED"
  | "ORDER_CANCELLED"
  | "ACTION_REQUIRED"
  | "CUSTOMER_RESPONDED"
  | "ISSUE_RESOLVED";

export interface Notification {
  id: string;
  userId: string;
  orderId?: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

// ── Print Preset ──
export interface PrintPreset {
  id: string;
  name: string;
  description: string;
  icon: string;
  config: Partial<PrintConfiguration>;
  services: ServiceType[];
}

// ── Price Calculation ──
export interface PriceBreakdown {
  pages: number;
  copies: number;
  pageRate: number;
  printingSubtotal: number;
  services: { name: string; price: number }[];
  serviceTotal: number;
  deliveryFee: number;
  total: number;
}

// ── Upload State ──
export interface UploadFile {
  id: string;
  file: File;
  name: string;
  size: number;
  type: string;
  progress: number;
  status: "idle" | "uploading" | "success" | "error";
  pageCount?: number;
  documentId?: string;
  fileUrl?: string;
  storagePath?: string;
  errorMessage?: string;
}

// ── Analytics ──
export interface DashboardAnalytics {
  ordersToday: number;
  revenueToday: number;
  ordersThisWeek: number;
  revenueThisWeek: number;
  ordersThisMonth: number;
  revenueThisMonth: number;
  averageOrderValue: number;
  mostPopularService: string;
  mostPopularPaperSize: string;
  bwVsColorRatio: { bw: number; color: number };
  peakOrderTime: string;
  repeatCustomers: number;
  statusCounts: {
    newOrders: number;
    printing: number;
    ready: number;
    completed: number;
  };
}

// ── Order State Machine ──
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  SUBMITTED: ["ORDER_RECEIVED", "ACCEPTED", "PAYMENT_PENDING", "ACTION_REQUIRED", "REJECTED", "CANCELLED"],
  ORDER_RECEIVED: ["ACCEPTED", "PAYMENT_PENDING", "ACTION_REQUIRED", "REJECTED", "CANCELLED"],
  PAYMENT_PENDING: ["SUBMITTED", "ORDER_RECEIVED", "ACCEPTED", "ACTION_REQUIRED", "REJECTED", "CANCELLED"],
  ACTION_REQUIRED: ["CUSTOMER_RESPONDED", "SUBMITTED", "ACCEPTED", "REJECTED", "CANCELLED"],
  CUSTOMER_RESPONDED: ["ACCEPTED", "ACTION_REQUIRED", "SUBMITTED", "REJECTED", "CANCELLED"],
  ACCEPTED: ["PRINTING", "ACTION_REQUIRED", "CANCELLED"],
  PRINTING: ["READY", "QUALITY_CHECK"],
  QUALITY_CHECK: ["READY"],
  READY: ["COLLECTED", "COMPLETED"],
  COLLECTED: [],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  SUBMITTED: "Waiting for Acceptance",
  ORDER_RECEIVED: "Waiting for Acceptance",
  PAYMENT_PENDING: "Payment Pending",
  ACTION_REQUIRED: "Action Required",
  CUSTOMER_RESPONDED: "Customer Responded",
  ACCEPTED: "Accepted",
  PRINTING: "Printing",
  QUALITY_CHECK: "Quality Check",
  READY: "Ready for Pickup",
  COLLECTED: "Collected",
  COMPLETED: "Collected",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

export const ORDER_STATUS_COLORS: Record<OrderStatus, string> = {
  SUBMITTED: "blue",
  ORDER_RECEIVED: "blue",
  PAYMENT_PENDING: "yellow",
  ACTION_REQUIRED: "yellow",
  CUSTOMER_RESPONDED: "blue",
  ACCEPTED: "blue",
  PRINTING: "orange",
  QUALITY_CHECK: "orange",
  READY: "green",
  COLLECTED: "green",
  COMPLETED: "green",
  REJECTED: "red",
  CANCELLED: "red",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: "Payment Pending Verification",
  PAID: "Paid via UPI",
  PAY_AT_COUNTER: "Pay at Counter",
  PAID_AT_COUNTER: "Paid at Counter",
  FAILED: "Payment Failed",
  REFUNDED: "Refunded",
  CREATED: "Payment Pending",
};

export const PAYMENT_STATUS_COLORS: Record<PaymentStatus, string> = {
  PENDING: "yellow",
  PAID: "green",
  PAY_AT_COUNTER: "blue",
  PAID_AT_COUNTER: "green",
  FAILED: "red",
  REFUNDED: "gray",
  CREATED: "yellow",
};

export const PAPER_SIZE_LABELS: Record<PaperSize, string> = {
  A4: "A4",
  A3: "A3",
  A5: "A5",
  LEGAL: "Legal",
  LETTER: "Letter",
};

export const COLOR_MODE_LABELS: Record<ColorMode, string> = {
  BW: "Black & White",
  COLOR: "Color",
};

export const SIDES_LABELS: Record<Sides, string> = {
  SINGLE: "Single-sided",
  DOUBLE: "Double-sided",
};

export const ORIENTATION_LABELS: Record<Orientation, string> = {
  AUTO: "Auto",
  PORTRAIT: "Portrait",
  LANDSCAPE: "Landscape",
};

export const SUPPORTED_FILE_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/jpeg",
  "image/png",
];

export const SUPPORTED_EXTENSIONS = [
  ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".jpg", ".jpeg", ".png"
];

export const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

// ── Platform Configuration & Admin Settings ──
export type TrialDurationOption = "7d" | "30d";

export interface PlatformConfig {
  id?: string;
  growthEngineActive: boolean;
  trialDuration: TrialDurationOption;
  trialDurationDays: number;
  trialDurationLabel: string;
  adminWhatsApp: string;
  maintenanceModeActive: boolean;
  maintenanceMessage: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  id: "global_settings",
  growthEngineActive: true,
  trialDuration: "7d",
  trialDurationDays: 7,
  trialDurationLabel: "7 Days Trial",
  adminWhatsApp: "9699921161",
  maintenanceModeActive: false,
  maintenanceMessage: "We are currently upgrading the system. We'll be back shortly!",
  updatedAt: "2026-08-01T00:00:00.000Z",
};
