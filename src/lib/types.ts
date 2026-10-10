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

// ── Print Center ──
export interface PrintCenter {
  id: string;
  ownerId: string;
  name: string;
  slug?: string;
  address: string;
  phone: string;
  upiId?: string;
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
  | "PAYMENT_PENDING"
  | "ORDER_RECEIVED"
  | "ACCEPTED"
  | "PRINTING"
  | "QUALITY_CHECK"
  | "READY"
  | "COMPLETED"
  | "CANCELLED";

// ── Payment Status ──
export type PaymentStatus =
  | "CREATED"
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "REFUNDED";

// ── Order ──
export interface PrintOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName?: string;
  printCenterId: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotal: number;
  serviceTotal: number;
  deliveryFee: number;
  totalAmount: number;
  currency: string;
  customerNotes?: string;
  createdAt: string;
  acceptedAt?: string;
  printingStartedAt?: string;
  qualityCheckedAt?: string;
  readyAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  documentPurged?: boolean;
  documentPurgedAt?: string;
  totalFileSize?: number;
  paymentMethod?: "UPI" | "COUNTER" | "CASH";
  upiRefNumber?: string;
  upiApp?: string;
  paymentVerifiedAt?: string;
  paymentVerifiedBy?: string;
}

// ── Document Retention Policy ──
export type DocumentRetentionPolicy = "immediate" | "24h" | "48h" | "7d" | "manual";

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
  | "ORDER_CANCELLED";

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
  PAYMENT_PENDING: ["ORDER_RECEIVED", "CANCELLED"],
  ORDER_RECEIVED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PRINTING", "CANCELLED"],
  PRINTING: ["QUALITY_CHECK"],
  QUALITY_CHECK: ["READY"],
  READY: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PAYMENT_PENDING: "Payment Pending",
  ORDER_RECEIVED: "Order Submitted",
  ACCEPTED: "Accepted",
  PRINTING: "Printing",
  QUALITY_CHECK: "Quality Check",
  READY: "Ready for Pickup",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const ORDER_STATUS_COLORS: Record<OrderStatus, string> = {
  PAYMENT_PENDING: "yellow",
  ORDER_RECEIVED: "blue",
  ACCEPTED: "blue",
  PRINTING: "orange",
  QUALITY_CHECK: "orange",
  READY: "green",
  COMPLETED: "green",
  CANCELLED: "red",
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
