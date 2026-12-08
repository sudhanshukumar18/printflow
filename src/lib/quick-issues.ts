import type { IssueCategory } from "./types";

export interface QuickIssueTemplate {
  id: string;
  type: string;
  category: IssueCategory;
  shortLabel: string;
  title: string;
  defaultMessage: string;
  expectedAttachmentKind: "CORRECTED_FILE" | "PAYMENT_PROOF" | "ANY";
}

export const QUICK_ISSUE_TEMPLATES: QuickIssueTemplate[] = [
  // File-related issues
  {
    id: "corrupt_pdf",
    type: "CORRUPT_PDF",
    category: "FILE",
    shortLabel: "Corrupt PDF",
    title: "Corrupt PDF",
    defaultMessage: "Corrupt PDF – Please upload a valid PDF.",
    expectedAttachmentKind: "CORRECTED_FILE",
  },
  {
    id: "password_protected_pdf",
    type: "PASSWORD_PROTECTED_PDF",
    category: "FILE",
    shortLabel: "Password-Protected PDF",
    title: "Password-Protected PDF",
    defaultMessage: "Password-Protected PDF – Please upload an unlocked PDF.",
    expectedAttachmentKind: "CORRECTED_FILE",
  },
  {
    id: "low_resolution_image",
    type: "LOW_RESOLUTION_IMAGE",
    category: "FILE",
    shortLabel: "Low-Resolution Image",
    title: "Low-Resolution Image",
    defaultMessage: "Low-Resolution Image – Please upload a higher-quality image.",
    expectedAttachmentKind: "CORRECTED_FILE",
  },
  {
    id: "unsupported_format",
    type: "UNSUPPORTED_FILE_FORMAT",
    category: "FILE",
    shortLabel: "Unsupported Format",
    title: "Unsupported File Format",
    defaultMessage: "Unsupported File Format – Please upload a supported file.",
    expectedAttachmentKind: "CORRECTED_FILE",
  },
  {
    id: "missing_pages",
    type: "MISSING_PAGES",
    category: "FILE",
    shortLabel: "Missing Pages",
    title: "Missing Pages",
    defaultMessage:
      "Missing Pages – Some pages are missing. Please upload the complete document.",
    expectedAttachmentKind: "CORRECTED_FILE",
  },
  {
    id: "incorrect_file",
    type: "INCORRECT_FILE",
    category: "FILE",
    shortLabel: "Incorrect File",
    title: "Incorrect File",
    defaultMessage:
      "Incorrect File – The uploaded file does not match the requested printing job.",
    expectedAttachmentKind: "CORRECTED_FILE",
  },

  // Payment-related issues
  {
    id: "payment_proof_required",
    type: "PAYMENT_PROOF_REQUIRED",
    category: "PAYMENT",
    shortLabel: "Payment Proof Required",
    title: "Payment Proof Required",
    defaultMessage:
      "Payment Proof Required – Please upload your payment screenshot.",
    expectedAttachmentKind: "PAYMENT_PROOF",
  },
  {
    id: "incorrect_payment_amount",
    type: "INCORRECT_PAYMENT_AMOUNT",
    category: "PAYMENT",
    shortLabel: "Incorrect Payment Amount",
    title: "Incorrect Payment Amount",
    defaultMessage:
      "Incorrect Payment Amount – Please verify and upload the correct payment proof.",
    expectedAttachmentKind: "PAYMENT_PROOF",
  },
  {
    id: "payment_screenshot_unclear",
    type: "PAYMENT_SCREENSHOT_UNCLEAR",
    category: "PAYMENT",
    shortLabel: "Screenshot Unclear",
    title: "Payment Screenshot Unclear",
    defaultMessage:
      "Payment Screenshot Unclear – Please upload a clearer screenshot.",
    expectedAttachmentKind: "PAYMENT_PROOF",
  },

  // Custom issue
  {
    id: "custom_issue",
    type: "CUSTOM",
    category: "CUSTOM",
    shortLabel: "Custom Message",
    title: "Action Required",
    defaultMessage: "",
    expectedAttachmentKind: "ANY",
  },
];

export function getQuickIssueTemplateByType(
  type?: string
): QuickIssueTemplate | undefined {
  if (!type) return undefined;
  return QUICK_ISSUE_TEMPLATES.find((t) => t.type === type || t.id === type);
}
