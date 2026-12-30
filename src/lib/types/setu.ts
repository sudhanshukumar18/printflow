import type {
  APPLICATION_STATUS_VALUES,
  SETU_SERVICE_CATEGORIES,
} from "@/lib/validation/setu";

export type SetuServiceCategory = (typeof SETU_SERVICE_CATEGORIES)[number];
export type SetuApplicationStatus = (typeof APPLICATION_STATUS_VALUES)[number];

export const VAULT_DOCUMENT_CATEGORIES = [
  "AADHAAR",
  "PAN",
  "PASSPORT",
  "VOTER_ID",
  "MARKSHEET",
  "INCOME_CERT",
  "CASTE_CERT",
  "DOMICILE_CERT",
  "PHOTO",
  "SIGNATURE",
  "CERTIFICATE_OUTPUT",
  "OTHER",
] as const;

export type VaultDocumentCategory = (typeof VAULT_DOCUMENT_CATEGORIES)[number];

export interface SetuCustomer {
  id: string;
  shopId: string;
  name: string;
  phone: string;
  phoneNormalized: string;
  address?: string;
  notes?: string;
  aadhaarLast4?: string;
  consentAccepted: boolean;
  consentRecordedAt?: string | null;
  isDeleted: boolean;
  deletedAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SetuGovService {
  id: string;
  shopId: string;
  name: string;
  category: SetuServiceCategory;
  description?: string;
  requiredDocuments: string[];
  optionalDocuments: string[];
  govFee: number;
  serviceCharge: number;
  estimatedDays: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationDocumentChecklistItem {
  name: string;
  required: boolean;
  status: "PENDING" | "PROVIDED" | "VERIFIED";
  vaultDocId?: string | null;
}

export interface SetuApplication {
  id: string;
  shopId: string;
  applicationNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  serviceId: string;
  serviceName: string;
  serviceCategory: SetuServiceCategory;
  status: SetuApplicationStatus;
  portalReferenceNumber?: string | null;
  documentChecklist: ApplicationDocumentChecklistItem[];
  linkedDocIds: string[];
  certificateDocId?: string | null;
  govFee: number;
  serviceCharge: number;
  printingCharge: number;
  scanningCharge: number;
  otherCharge: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  receiptId?: string | null;
  operatorNotes?: string;
  submittedAt?: string | null;
  expectedCompletionAt?: string | null;
  completedAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SetuApplicationStatusHistoryItem {
  id: string;
  shopId: string;
  applicationId: string;
  fromStatus: SetuApplicationStatus | null;
  toStatus: SetuApplicationStatus;
  note?: string;
  portalReferenceNumber?: string | null;
  changedBy: string;
  changedByName?: string;
  createdAt: string;
}

export interface SetuVaultDocument {
  id: string;
  shopId: string;
  customerId: string;
  customerName?: string;
  applicationIds: string[];
  category: VaultDocumentCategory;
  label: string;
  fileName: string;
  storagePath: string;
  mimeType: string;
  fileSize: number;
  consentAccepted: boolean;
  consentRecordedAt: string;
  expiresAt: string | null;
  retentionDeleteAt: string | null;
  deletedAt: string | null;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SetuReceiptFeeBreakdown {
  govFee: number;
  serviceCharge: number;
  printingCharge: number;
  scanningCharge: number;
  otherCharge: number;
}

export interface SetuReceipt {
  id: string;
  shopId: string;
  receiptNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  applicationId?: string | null;
  applicationNumber?: string | null;
  orderId?: string | null;
  feeBreakdown: SetuReceiptFeeBreakdown;
  totalAmount: number;
  paidAmount: number;
  refundedAmount: number;
  balanceDue: number;
  status: "UNPAID" | "PARTIAL" | "PAID" | "REFUNDED";
  notes?: string;
  issuedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SetuTransaction {
  id: string;
  shopId: string;
  receiptId: string;
  receiptNumber: string;
  customerId: string;
  applicationId?: string | null;
  orderId?: string | null;
  type: "PAYMENT" | "REFUND";
  amount: number;
  method: "CASH" | "UPI" | "GATEWAY";
  referenceId?: string | null;
  idempotencyKey: string;
  note?: string;
  recordedBy: string;
  createdAt: string;
}

export interface SetuExpense {
  id: string;
  shopId: string;
  category:
    | "ELECTRICITY"
    | "INTERNET"
    | "PAPER"
    | "INK_TONER"
    | "SALARY"
    | "MAINTENANCE"
    | "OTHER";
  amount: number;
  description: string;
  date: string;
  recordedBy: string;
  createdAt: string;
}

export type SetuTokenStatus =
  | "WAITING"
  | "CALLING"
  | "SERVING"
  | "COMPLETED"
  | "CANCELLED";

export interface SetuToken {
  id: string;
  shopId: string;
  dateKey: string;
  tokenNumber: number;
  displayCode: string;
  customerName: string;
  customerPhone?: string;
  serviceName: string;
  counterNumber: number;
  status: SetuTokenStatus;
  priority: boolean;
  estimatedWaitMins: number;
  calledAt?: string | null;
  completedAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicQueueBoardData {
  shopName: string;
  shopSlug: string;
  dateKey: string;
  countersServing: Array<{
    counterNumber: number;
    displayCode: string;
    serviceName: string;
    status: "CALLING" | "SERVING";
  }>;
  waitingList: Array<{
    displayCode: string;
    serviceName: string;
    priority: boolean;
    estimatedWaitMins: number;
  }>;
  stats: {
    waitingCount: number;
    servingCount: number;
    completedToday: number;
  };
  updatedAt: string;
}

export interface SetuNotificationLog {
  id: string;
  shopId: string;
  customerId?: string | null;
  customerName: string;
  phone: string;
  applicationId?: string | null;
  applicationNumber?: string | null;
  template: string;
  channel: "WHATSAPP_LINK";
  messagePreview: string;
  sentBy: string;
  createdAt: string;
}

export type SetuReportRange = "TODAY" | "7D" | "30D" | "ALL";

export interface SetuAnalyticsReport {
  range: SetuReportRange;
  generatedAt: string;
  kpis: {
    totalCustomers: number;
    newCustomersInRange: number;
    totalApplications: number;
    pendingApplications: number;
    completedApplications: number;
    completionRatePercent: number;
    shopNetRevenue: number;
    serviceRevenue: number;
    printingRevenue: number;
    govFeePassThrough: number;
    collectedCashAndUpi: number;
    outstandingBalance: number;
    totalExpenses: number;
    estimatedNetProfit: number;
    waitingTokensToday: number;
  };
  dailySeries: Array<{
    date: string;
    label: string;
    shopRevenue: number;
    govPassThrough: number;
    expenses: number;
    applicationsCount: number;
  }>;
  servicePopularity: Array<{
    serviceName: string;
    category: SetuServiceCategory;
    count: number;
    shopRevenue: number;
  }>;
  statusBreakdown: Array<{
    status: SetuApplicationStatus;
    count: number;
  }>;
  expenseByCategory: Array<{
    category: SetuExpense["category"];
    amount: number;
  }>;
}
