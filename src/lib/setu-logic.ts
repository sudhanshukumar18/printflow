import type {
  SetuApplicationStatus,
  SetuReceiptFeeBreakdown,
  SetuServiceCategory,
  VaultDocumentCategory,
} from "@/lib/types/setu";

export const ALLOWED_APPLICATION_TRANSITIONS: Record<
  SetuApplicationStatus,
  readonly SetuApplicationStatus[]
> = {
  DRAFT: ["DOCUMENTS_PENDING", "READY_TO_SUBMIT", "SUBMITTED", "CANCELLED"],
  DOCUMENTS_PENDING: ["READY_TO_SUBMIT", "SUBMITTED", "CANCELLED"],
  READY_TO_SUBMIT: ["DOCUMENTS_PENDING", "SUBMITTED", "CANCELLED"],
  SUBMITTED: ["UNDER_PROCESSING", "APPROVED", "REJECTED", "DOCUMENTS_PENDING", "CANCELLED"],
  UNDER_PROCESSING: ["APPROVED", "REJECTED", "DOCUMENTS_PENDING", "COMPLETED"],
  APPROVED: ["COMPLETED"],
  REJECTED: ["DOCUMENTS_PENDING", "COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function isValidApplicationTransition(
  from: SetuApplicationStatus,
  to: SetuApplicationStatus
): boolean {
  if (from === to) return false;
  return ALLOWED_APPLICATION_TRANSITIONS[from]?.includes(to) ?? false;
}

export const APPLICATION_STATUS_META: Record<
  SetuApplicationStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  DRAFT: { label: "Draft", bg: "#f1f5f9", color: "#475569", border: "#cbd5e1" },
  DOCUMENTS_PENDING: { label: "Docs Pending", bg: "#fff7ed", color: "#c2410c", border: "#fed7aa" },
  READY_TO_SUBMIT: { label: "Ready to Submit", bg: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe" },
  SUBMITTED: { label: "Submitted", bg: "#eef2ff", color: "#4338ca", border: "#c7d2fe" },
  UNDER_PROCESSING: { label: "Processing", bg: "#faf5ff", color: "#7e22ce", border: "#e9d5ff" },
  APPROVED: { label: "Approved", bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  REJECTED: { label: "Rejected", bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" },
  COMPLETED: { label: "Completed", bg: "#dcfce7", color: "#15803d", border: "#86efac" },
  CANCELLED: { label: "Cancelled", bg: "#f8fafc", color: "#64748b", border: "#e2e8f0" },
};

export const SETU_SERVICE_CATEGORY_LABELS: Record<SetuServiceCategory, string> = {
  CASTE_CERTIFICATE: "Caste Certificate",
  INCOME_CERTIFICATE: "Income Certificate",
  DOMICILE_CERTIFICATE: "Domicile Certificate",
  NON_CREAMY_LAYER: "Non-Creamy Layer",
  BIRTH_CERTIFICATE: "Birth Certificate",
  DEATH_CERTIFICATE: "Death Certificate",
  PAN_CARD: "PAN Card Services",
  VOTER_ID: "Voter ID Services",
  RATION_CARD: "Ration Card Services",
  SCHOLARSHIP: "Scholarship Application",
  GOVERNMENT_SCHEME: "Government Scheme",
  OTHER: "Custom Service",
};

export const VAULT_CATEGORY_META: Record<
  VaultDocumentCategory,
  { label: string; highSensitivity: boolean; defaultRetentionDays: number }
> = {
  AADHAAR: { label: "Aadhaar Card", highSensitivity: true, defaultRetentionDays: 60 },
  PAN: { label: "PAN Card", highSensitivity: true, defaultRetentionDays: 90 },
  PASSPORT: { label: "Passport", highSensitivity: true, defaultRetentionDays: 90 },
  VOTER_ID: { label: "Voter ID", highSensitivity: true, defaultRetentionDays: 90 },
  MARKSHEET: { label: "Marksheet / Leaving Cert", highSensitivity: false, defaultRetentionDays: 365 },
  INCOME_CERT: { label: "Income Certificate", highSensitivity: false, defaultRetentionDays: 365 },
  CASTE_CERT: { label: "Caste Certificate", highSensitivity: false, defaultRetentionDays: 730 },
  DOMICILE_CERT: { label: "Domicile Certificate", highSensitivity: false, defaultRetentionDays: 730 },
  PHOTO: { label: "Passport Photo", highSensitivity: false, defaultRetentionDays: 180 },
  SIGNATURE: { label: "Signature Scan", highSensitivity: false, defaultRetentionDays: 180 },
  CERTIFICATE_OUTPUT: { label: "Issued Certificate", highSensitivity: false, defaultRetentionDays: 365 },
  OTHER: { label: "Other Document", highSensitivity: false, defaultRetentionDays: 180 },
};

export function roundCurrency(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export function calculateSetuFeeBreakdown(
  input: Partial<SetuReceiptFeeBreakdown>
): SetuReceiptFeeBreakdown & { totalAmount: number; shopRevenue: number } {
  const govFee = roundCurrency(input.govFee ?? 0);
  const serviceCharge = roundCurrency(input.serviceCharge ?? 0);
  const printingCharge = roundCurrency(input.printingCharge ?? 0);
  const scanningCharge = roundCurrency(input.scanningCharge ?? 0);
  const otherCharge = roundCurrency(input.otherCharge ?? 0);

  const shopRevenue = roundCurrency(serviceCharge + printingCharge + scanningCharge + otherCharge);
  const totalAmount = roundCurrency(govFee + shopRevenue);

  return {
    govFee,
    serviceCharge,
    printingCharge,
    scanningCharge,
    otherCharge,
    shopRevenue,
    totalAmount,
  };
}

export function reconcileReceiptStatus(params: {
  totalAmount: number;
  paidAmount: number;
  refundedAmount: number;
}): {
  netCollected: number;
  balanceDue: number;
  status: "UNPAID" | "PARTIAL" | "PAID" | "REFUNDED";
} {
  const total = roundCurrency(params.totalAmount);
  const paid = roundCurrency(params.paidAmount);
  const refunded = roundCurrency(params.refundedAmount);
  const netCollected = roundCurrency(Math.max(0, paid - refunded));
  const balanceDue = roundCurrency(Math.max(0, total - netCollected));

  if (paid > 0 && refunded >= paid) {
    return { netCollected: 0, balanceDue: total, status: "REFUNDED" };
  }
  if (netCollected <= 0) {
    return { netCollected: 0, balanceDue: total, status: total === 0 ? "PAID" : "UNPAID" };
  }
  if (balanceDue > 0) {
    return { netCollected, balanceDue, status: "PARTIAL" };
  }
  return { netCollected, balanceDue: 0, status: "PAID" };
}

export function canSafelyDeleteCustomer(activeApplicationCount: number): boolean {
  return activeApplicationCount === 0;
}

export function formatAadhaarLast4(aadhaarLast4?: string | null): string {
  if (!aadhaarLast4) return "—";
  const digits = aadhaarLast4.replace(/\D/g, "");
  if (digits.length !== 4) return "XXXX-XXXX-XXXX";
  return `XXXX-XXXX-${digits}`;
}

export function computeRetentionDeadline(retentionDays: number): string {
  const days = Math.max(1, Math.min(3650, Math.round(retentionDays)));
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function buildSetuWhatsAppUrl(params: {
  phone: string;
  shopName: string;
  customerName: string;
  serviceName: string;
  applicationNumber: string;
  template:
    | "RECEIVED"
    | "DOCS_PENDING"
    | "SUBMITTED"
    | "APPROVED"
    | "COMPLETED"
    | "PAYMENT_REMINDER";
  portalRef?: string | null;
  balanceDue?: number;
}): string {
  const digits = params.phone.replace(/\D/g, "");
  const waPhone = digits.length === 10 ? `91${digits}` : digits;

  const messages: Record<typeof params.template, string> = {
    RECEIVED: `Namaste ${params.customerName}, your application for *${params.serviceName}* (${params.applicationNumber}) has been received at *${params.shopName}*.`,
    DOCS_PENDING: `Namaste ${params.customerName}, please submit pending documents for *${params.serviceName}* (${params.applicationNumber}) at *${params.shopName}* so we can submit it promptly.`,
    SUBMITTED: `Namaste ${params.customerName}, your *${params.serviceName}* application (${params.applicationNumber}) has been submitted${params.portalRef ? ` (Ref: ${params.portalRef})` : ""}. We will update you when approved. - *${params.shopName}*`,
    APPROVED: `Good news ${params.customerName}! Your *${params.serviceName}* (${params.applicationNumber}) is approved. Visit *${params.shopName}* shortly for certificate collection.`,
    COMPLETED: `Namaste ${params.customerName}, your *${params.serviceName}* (${params.applicationNumber}) certificate is ready for collection at *${params.shopName}*.`,
    PAYMENT_REMINDER: `Namaste ${params.customerName}, gentle reminder from *${params.shopName}*: balance ₹${(params.balanceDue ?? 0).toFixed(0)} is pending for *${params.serviceName}* (${params.applicationNumber}).`,
  };

  const text = encodeURIComponent(messages[params.template]);
  return `https://wa.me/${waPhone}?text=${text}`;
}

export const DEFAULT_SETU_SERVICE_CATALOG: Array<{
  name: string;
  category: SetuServiceCategory;
  description: string;
  requiredDocuments: string[];
  optionalDocuments: string[];
  govFee: number;
  serviceCharge: number;
  estimatedDays: number;
}> = [
  {
    name: "Income Certificate",
    category: "INCOME_CERTIFICATE",
    description: "Tehsildar / MahaOnline income verification certificate",
    requiredDocuments: ["Aadhaar Card", "Ration Card", "Salary Slip / Talathi Report", "Passport Photo"],
    optionalDocuments: ["Self Declaration Form"],
    govFee: 34,
    serviceCharge: 66,
    estimatedDays: 7,
  },
  {
    name: "Caste Certificate",
    category: "CASTE_CERTIFICATE",
    description: "Official caste verification certificate application",
    requiredDocuments: ["Aadhaar Card", "School Leaving Certificate", "Father / Relative Caste Proof", "Passport Photo"],
    optionalDocuments: ["Gram Panchayat / Affidavit"],
    govFee: 58,
    serviceCharge: 92,
    estimatedDays: 15,
  },
  {
    name: "Age, Nationality & Domicile Certificate",
    category: "DOMICILE_CERTIFICATE",
    description: "State residence and domicile certificate",
    requiredDocuments: ["Aadhaar Card", "15-Year Residence Proof / Light Bill", "Birth / School LC", "Passport Photo"],
    optionalDocuments: ["Ration Card"],
    govFee: 34,
    serviceCharge: 66,
    estimatedDays: 10,
  },
  {
    name: "Non-Creamy Layer Certificate",
    category: "NON_CREAMY_LAYER",
    description: "OBC/VJNT/SBC 3-year income & non-creamy layer certificate",
    requiredDocuments: ["Aadhaar Card", "Caste Certificate", "3 Years Income Proof", "Passport Photo"],
    optionalDocuments: ["Ration Card"],
    govFee: 58,
    serviceCharge: 92,
    estimatedDays: 15,
  },
  {
    name: "Birth Certificate Registration / Copy",
    category: "BIRTH_CERTIFICATE",
    description: "Municipal / Gram Panchayat birth certificate issuance",
    requiredDocuments: ["Hospital Birth Report", "Parents Aadhaar Cards"],
    optionalDocuments: ["Marriage Certificate"],
    govFee: 25,
    serviceCharge: 75,
    estimatedDays: 7,
  },
  {
    name: "Death Certificate Application",
    category: "DEATH_CERTIFICATE",
    description: "Municipal / Gram Panchayat death certificate copy",
    requiredDocuments: ["Hospital / Doctor Cause Notice", "Deceased Aadhaar", "Applicant Aadhaar"],
    optionalDocuments: ["Cremation Pass"],
    govFee: 25,
    serviceCharge: 75,
    estimatedDays: 7,
  },
  {
    name: "New / Correction PAN Card",
    category: "PAN_CARD",
    description: "NSDL / UTIITSL PAN application or demographic correction",
    requiredDocuments: ["Aadhaar Card", "2 Passport Photos", "Signature Scan"],
    optionalDocuments: ["Old PAN Copy"],
    govFee: 107,
    serviceCharge: 93,
    estimatedDays: 14,
  },
  {
    name: "Voter ID Registration / Update",
    category: "VOTER_ID",
    description: "Form 6 / Form 8 NVSP voter enrollment or address update",
    requiredDocuments: ["Aadhaar Card", "Address Proof", "Passport Photo"],
    optionalDocuments: ["Birth Proof"],
    govFee: 0,
    serviceCharge: 50,
    estimatedDays: 21,
  },
  {
    name: "Ration Card Member Add / Split",
    category: "RATION_CARD",
    description: "Food & Civil Supplies ration card update application",
    requiredDocuments: ["Existing Ration Card", "All Members Aadhaar Cards", "Passport Photo"],
    optionalDocuments: ["Income Certificate", "Gas Connection Book"],
    govFee: 30,
    serviceCharge: 70,
    estimatedDays: 15,
  },
  {
    name: "MahaDBT / Post-Matric Scholarship",
    category: "SCHOLARSHIP",
    description: "Annual scholarship filing, document scan & form printout",
    requiredDocuments: ["Aadhaar Card", "Income Certificate", "Caste Certificate", "Previous Marksheet", "Fee Receipt"],
    optionalDocuments: ["Hostel Certificate", "Domicile Certificate"],
    govFee: 0,
    serviceCharge: 100,
    estimatedDays: 3,
  },
  {
    name: "Government Welfare Scheme Form",
    category: "GOVERNMENT_SCHEME",
    description: "State or central citizen welfare scheme portal registration",
    requiredDocuments: ["Aadhaar Card", "Bank Passbook", "Passport Photo"],
    optionalDocuments: ["Income Certificate", "Ration Card"],
    govFee: 0,
    serviceCharge: 50,
    estimatedDays: 5,
  },
];
