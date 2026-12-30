import { z } from "zod";

export const indianPhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ""))
  .refine((v) => v.length >= 10 && v.length <= 13, {
    message: "Enter a valid 10-digit mobile number",
  });

export const shopMemberRoleSchema = z.enum(["OWNER", "OPERATOR", "ACCOUNTANT"]);

export const shopMemberInviteSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid staff email address"),
  name: z.string().trim().min(2, "Staff name is required").max(100),
  role: shopMemberRoleSchema,
});

export const shopMemberUpdateSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  memberId: z.string().trim().min(2).max(160),
  role: shopMemberRoleSchema.optional(),
  status: z.enum(["INVITED", "ACTIVE", "DISABLED"]).optional(),
});

export const customerCreateSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2, "Customer name is required").max(120),
  phone: indianPhoneSchema,
  address: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
  aadhaarLast4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Store only last 4 digits of Aadhaar (never full 12 digits)")
    .optional()
    .or(z.literal("")),
  consentAccepted: z.boolean().default(false),
});

export const customerUpdateSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  customerId: z.string().trim().min(2).max(160),
  name: z.string().trim().min(2).max(120).optional(),
  phone: indianPhoneSchema.optional(),
  address: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
  aadhaarLast4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Store only last 4 digits of Aadhaar")
    .optional()
    .or(z.literal("")),
  consentAccepted: z.boolean().optional(),
});

export const SETU_SERVICE_CATEGORIES = [
  "CASTE_CERTIFICATE",
  "INCOME_CERTIFICATE",
  "DOMICILE_CERTIFICATE",
  "NON_CREAMY_LAYER",
  "BIRTH_CERTIFICATE",
  "DEATH_CERTIFICATE",
  "PAN_CARD",
  "VOTER_ID",
  "RATION_CARD",
  "SCHOLARSHIP",
  "GOVERNMENT_SCHEME",
  "OTHER",
] as const;

export const govServiceSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(120),
  category: z.enum(SETU_SERVICE_CATEGORIES),
  description: z.string().trim().max(500).optional(),
  requiredDocuments: z.array(z.string().trim().min(1).max(100)).min(1),
  optionalDocuments: z.array(z.string().trim().min(1).max(100)).default([]),
  govFee: z.number().min(0).max(500000),
  serviceCharge: z.number().min(0).max(100000),
  estimatedDays: z.number().int().min(0).max(365).default(7),
  active: z.boolean().default(true),
});

export const govServiceUpdateSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  serviceId: z.string().trim().min(2).max(160),
  name: z.string().trim().min(2).max(120).optional(),
  category: z.enum(SETU_SERVICE_CATEGORIES).optional(),
  description: z.string().trim().max(500).optional(),
  requiredDocuments: z.array(z.string().trim().min(1).max(100)).min(1).optional(),
  optionalDocuments: z.array(z.string().trim().min(1).max(100)).optional(),
  govFee: z.number().min(0).max(500000).optional(),
  serviceCharge: z.number().min(0).max(100000).optional(),
  estimatedDays: z.number().int().min(0).max(365).optional(),
  active: z.boolean().optional(),
});

export const applicationCreateSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  customerId: z.string().trim().min(2).max(160),
  serviceId: z.string().trim().min(2).max(160),
  initialStatus: z.enum(["DRAFT", "DOCUMENTS_PENDING", "READY_TO_SUBMIT"]).default("DOCUMENTS_PENDING"),
  portalReferenceNumber: z.string().trim().max(100).optional(),
  govFee: z.number().min(0).max(500000).optional(),
  serviceCharge: z.number().min(0).max(100000).optional(),
  printingCharge: z.number().min(0).max(100000).default(0),
  scanningCharge: z.number().min(0).max(100000).default(0),
  otherCharge: z.number().min(0).max(100000).default(0),
  operatorNotes: z.string().trim().max(1000).optional(),
  linkedDocIds: z.array(z.string().trim().min(2).max(160)).max(30).default([]),
});

export const applicationPatchSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  applicationId: z.string().trim().min(2).max(160),
  portalReferenceNumber: z.string().trim().max(100).optional().nullable(),
  operatorNotes: z.string().trim().max(1000).optional(),
  linkedDocIds: z.array(z.string().trim().min(2).max(160)).max(30).optional(),
  certificateDocId: z.string().trim().max(160).optional().nullable(),
  printingCharge: z.number().min(0).max(100000).optional(),
  scanningCharge: z.number().min(0).max(100000).optional(),
  otherCharge: z.number().min(0).max(100000).optional(),
  checklistUpdates: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        status: z.enum(["PENDING", "PROVIDED", "VERIFIED"]),
        vaultDocId: z.string().trim().max(160).optional().nullable(),
      })
    )
    .optional(),
});

export const receiptCreateSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  customerId: z.string().trim().min(2).max(160),
  applicationId: z.string().trim().max(160).optional(),
  orderId: z.string().trim().max(160).optional(),
  govFee: z.number().min(0).max(500000).default(0),
  serviceCharge: z.number().min(0).max(100000).default(0),
  printingCharge: z.number().min(0).max(100000).default(0),
  scanningCharge: z.number().min(0).max(100000).default(0),
  otherCharge: z.number().min(0).max(100000).default(0),
  notes: z.string().trim().max(500).optional(),
  initialPayment: z
    .object({
      amount: z.number().positive().max(10000000),
      method: z.enum(["CASH", "UPI", "GATEWAY"]),
      referenceId: z.string().trim().max(120).optional(),
      idempotencyKey: z.string().trim().min(8).max(128),
    })
    .optional(),
});

export const vaultMetadataSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  customerId: z.string().trim().min(2).max(160),
  category: z.enum([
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
  ]),
  label: z.string().trim().min(2).max(140),
  consentAccepted: z.boolean().refine((v) => v === true, {
    message: "Explicit customer consent is required before storing citizen documents",
  }),
  applicationId: z.string().trim().max(160).optional(),
  expiresAt: z.string().trim().max(40).optional().nullable(),
  retentionDays: z.number().int().min(1).max(3650).default(90),
});

export const APPLICATION_STATUS_VALUES = [
  "DRAFT",
  "DOCUMENTS_PENDING",
  "READY_TO_SUBMIT",
  "SUBMITTED",
  "UNDER_PROCESSING",
  "APPROVED",
  "REJECTED",
  "COMPLETED",
  "CANCELLED",
] as const;

export const applicationStatusUpdateSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  applicationId: z.string().trim().min(2).max(160),
  toStatus: z.enum(APPLICATION_STATUS_VALUES),
  portalReferenceNumber: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional(),
});

export const expenseCreateSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  category: z.enum([
    "ELECTRICITY",
    "INTERNET",
    "PAPER",
    "INK_TONER",
    "SALARY",
    "MAINTENANCE",
    "OTHER",
  ]),
  amount: z.number().positive("Expense amount must be greater than zero").max(10000000),
  description: z.string().trim().min(2).max(300),
  date: z.string().trim().min(8).max(40),
});

export const billingPaymentSchema = z.object({
  shopId: z.string().trim().min(2).max(120),
  receiptId: z.string().trim().min(2).max(160).optional(),
  idempotencyKey: z.string().trim().min(8).max(128),
  customerId: z.string().trim().min(2).max(160),
  applicationId: z.string().trim().max(160).optional(),
  orderId: z.string().trim().max(160).optional(),
  amount: z.number().positive().max(10000000),
  method: z.enum(["CASH", "UPI", "GATEWAY"]),
  referenceId: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional(),
  type: z.enum(["PAYMENT", "REFUND"]).default("PAYMENT"),
});

export const uploadSessionRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  fileSize: z.number().int().positive().max(50 * 1024 * 1024),
  contentType: z.string().trim().min(3).max(150).optional(),
  orderNumber: z.string().trim().min(2).max(80).optional(),
  scope: z.enum(["ORDER", "VAULT"]).default("ORDER"),
  shopId: z.string().trim().max(120).optional(),
  trackingToken: z.string().trim().max(256).optional(),
});

export type ShopMemberInviteInput = z.infer<typeof shopMemberInviteSchema>;
export type ShopMemberUpdateInput = z.infer<typeof shopMemberUpdateSchema>;
export type CustomerCreateInput = z.infer<typeof customerCreateSchema>;
export type CustomerUpdateInput = z.infer<typeof customerUpdateSchema>;
export type GovServiceInput = z.infer<typeof govServiceSchema>;
export type GovServiceUpdateInput = z.infer<typeof govServiceUpdateSchema>;
export type ApplicationCreateInput = z.infer<typeof applicationCreateSchema>;
export type ApplicationPatchInput = z.infer<typeof applicationPatchSchema>;
export type ApplicationStatusUpdateInput = z.infer<typeof applicationStatusUpdateSchema>;
export type ReceiptCreateInput = z.infer<typeof receiptCreateSchema>;
export type VaultMetadataInput = z.infer<typeof vaultMetadataSchema>;
export type ExpenseCreateInput = z.infer<typeof expenseCreateSchema>;
export type BillingPaymentInput = z.infer<typeof billingPaymentSchema>;
export type UploadSessionRequestInput = z.infer<typeof uploadSessionRequestSchema>;
