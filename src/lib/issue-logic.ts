import type {
  IssueAttachment,
  IssueCategory,
  OrderActivityEvent,
  OrderFile,
  OrderFileVersion,
  OrderIssue,
  OrderStatus,
  PrintOrder,
} from "./types";

export const MAX_CORRECTED_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_PAYMENT_PROOF_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_PRINT_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

const ALLOWED_PROOF_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export class IssueOperationError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = "ISSUE_ERROR") {
    super(message);
    this.name = "IssueOperationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function sanitizeStorageFilename(fileName: string): string {
  const trimmed = (fileName || "file").trim();
  const safe = trimmed.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return safe || `file_${Date.now()}`;
}

export function buildVersionStoragePath(
  orderId: string,
  versionId: string,
  fileName: string
): string {
  return `orders/${orderId}/versions/${versionId}/${sanitizeStorageFilename(fileName)}`;
}

export function buildPaymentProofStoragePath(
  orderId: string,
  proofId: string,
  fileName: string
): string {
  return `orders/${orderId}/payment-proofs/${proofId}/${sanitizeStorageFilename(fileName)}`;
}

/**
 * Validates uploaded file metadata and inspects magic bytes for PDFs and images
 * to catch corrupted or disguised uploads before persisting.
 */
export function validateIssueFileUpload(params: {
  fileName: string;
  mimeType?: string;
  fileSize: number;
  bytes?: Uint8Array;
  kind: "CORRECTED_FILE" | "PAYMENT_PROOF";
}): { resolvedMimeType: string } {
  const { fileName, mimeType, fileSize, bytes, kind } = params;
  const lowerName = (fileName || "").toLowerCase();
  const normalizedMime = (mimeType || "").toLowerCase().trim();

  if (!fileName || fileSize <= 0) {
    throw new IssueOperationError(
      "Uploaded file is empty.",
      400,
      "EMPTY_FILE"
    );
  }

  const maxBytes =
    kind === "PAYMENT_PROOF" ? MAX_PAYMENT_PROOF_BYTES : MAX_CORRECTED_FILE_BYTES;
  if (fileSize > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new IssueOperationError(
      `File exceeds the ${limitMb} MB limit.`,
      413,
      "FILE_TOO_LARGE"
    );
  }

  const inferredMime =
    normalizedMime && normalizedMime !== "application/octet-stream"
      ? normalizedMime
      : lowerName.endsWith(".pdf")
        ? "application/pdf"
        : lowerName.endsWith(".png")
          ? "image/png"
          : lowerName.endsWith(".webp")
            ? "image/webp"
            : /\.(jpe?g)$/i.test(lowerName)
              ? "image/jpeg"
              : lowerName.endsWith(".docx")
                ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                : lowerName.endsWith(".doc")
                  ? "application/msword"
                  : lowerName.endsWith(".pptx")
                    ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
                    : lowerName.endsWith(".ppt")
                      ? "application/vnd.ms-powerpoint"
                      : "";

  const allowSet =
    kind === "PAYMENT_PROOF" ? ALLOWED_PROOF_MIME_TYPES : ALLOWED_PRINT_MIME_TYPES;

  if (!inferredMime || !allowSet.has(inferredMime)) {
    throw new IssueOperationError(
      kind === "PAYMENT_PROOF"
        ? "Payment proof must be an image (PNG, JPG, WebP) or PDF screenshot."
        : `Unsupported file type "${fileName}". Upload a PDF, image, or Office document.`,
      422,
      "UNSUPPORTED_FILE_TYPE"
    );
  }

  if (bytes && bytes.length >= 4) {
    if (inferredMime === "application/pdf") {
      const header = String.fromCharCode(
        bytes[0],
        bytes[1],
        bytes[2],
        bytes[3],
        bytes[4] ?? 0
      );
      if (!header.startsWith("%PDF-")) {
        throw new IssueOperationError(
          "The uploaded PDF appears corrupted or is not a valid PDF file.",
          422,
          "CORRUPTED_PDF"
        );
      }
    } else if (inferredMime === "image/png") {
      if (
        bytes[0] !== 0x89 ||
        bytes[1] !== 0x50 ||
        bytes[2] !== 0x4e ||
        bytes[3] !== 0x47
      ) {
        throw new IssueOperationError(
          "The uploaded PNG image appears corrupted.",
          422,
          "CORRUPTED_IMAGE"
        );
      }
    } else if (inferredMime === "image/jpeg" || inferredMime === "image/jpg") {
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
        throw new IssueOperationError(
          "The uploaded JPEG image appears corrupted.",
          422,
          "CORRUPTED_IMAGE"
        );
      }
    }
  }

  return { resolvedMimeType: inferredMime };
}

/**
 * Synthesizes V1 baseline file versions from an order's original `files[]`
 * so legacy orders without `file_versions` continue working seamlessly.
 */
export function buildBaselineVersions(order: PrintOrder): OrderFileVersion[] {
  const files: OrderFile[] = order.files || [];
  const hasExplicitActive = Boolean(order.activePrintVersionId);

  return files.map((f, idx) => {
    const versionId = `ver_v1_${f.fileId || idx + 1}`;
    const storagePath =
      f.storagePath || `orders/${order.orderNumber || order.id}/${sanitizeStorageFilename(f.fileName)}`;
    return {
      versionId,
      versionNumber: 1,
      label: files.length > 1 ? `V1.${idx + 1}` : "V1",
      fileId: f.fileId || `orig_${idx + 1}`,
      fileName: f.fileName,
      storagePath,
      fileUrl: f.fileUrl,
      mimeType: f.fileType || "application/pdf",
      fileSize: f.fileSize || 0,
      pageCount: f.pageCount || 1,
      uploadedBy: order.customerId || "customer",
      uploadedByRole: "CUSTOMER",
      uploadedAt: order.createdAt,
      issueId: null,
      reviewStatus: !hasExplicitActive ? "ORIGINAL" : "ORIGINAL",
      isActivePrintSource: !hasExplicitActive,
    };
  });
}

/**
 * Synthesizes baseline activity events from existing order timestamps
 * when no explicit activity subcollection entries exist yet.
 */
export function buildBaselineActivity(order: PrintOrder): OrderActivityEvent[] {
  const events: OrderActivityEvent[] = [];
  if (order.createdAt) {
    events.push({
      activityId: `act_base_submitted_${order.id}`,
      orderId: order.id,
      actionType: "ORDER_SUBMITTED",
      actorRole: "CUSTOMER",
      actorId: order.customerId || "customer",
      actorName: order.customerName || "Customer",
      timestamp: order.createdAt,
      message: `Order #${order.orderNumber} submitted (${order.files?.length || 1} file(s)).`,
    });
  }
  if (order.acceptedAt) {
    events.push({
      activityId: `act_base_accepted_${order.id}`,
      orderId: order.id,
      actionType: "ORDER_ACCEPTED",
      actorRole: "OWNER",
      actorId: "shop_owner",
      actorName: "Shop Owner",
      timestamp: order.acceptedAt,
      message: "Order accepted into print queue.",
    });
  }
  if (order.printingStartedAt || order.printingAt) {
    events.push({
      activityId: `act_base_printing_${order.id}`,
      orderId: order.id,
      actionType: "PRINTING_STARTED",
      actorRole: "OWNER",
      actorId: "shop_owner",
      actorName: "Shop Owner",
      timestamp: (order.printingStartedAt || order.printingAt)!,
      message: "Printing started.",
    });
  }
  if (order.readyAt) {
    events.push({
      activityId: `act_base_ready_${order.id}`,
      orderId: order.id,
      actionType: "ORDER_READY",
      actorRole: "OWNER",
      actorId: "shop_owner",
      actorName: "Shop Owner",
      timestamp: order.readyAt,
      message: `Order marked ready for pickup${order.pickupCode ? ` (PIN ${order.pickupCode})` : ""}.`,
    });
  }
  if (order.collectedAt || order.completedAt) {
    events.push({
      activityId: `act_base_collected_${order.id}`,
      orderId: order.id,
      actionType: "ORDER_COLLECTED",
      actorRole: "OWNER",
      actorId: "shop_owner",
      actorName: "Shop Owner",
      timestamp: (order.collectedAt || order.completedAt)!,
      message: "Order collected by customer.",
    });
  }
  if (order.rejectedAt) {
    events.push({
      activityId: `act_base_rejected_${order.id}`,
      orderId: order.id,
      actionType: "ORDER_REJECTED",
      actorRole: "OWNER",
      actorId: "shop_owner",
      actorName: "Shop Owner",
      timestamp: order.rejectedAt,
      message: "Order rejected by shop.",
    });
  }
  if (order.cancelledAt) {
    events.push({
      activityId: `act_base_cancelled_${order.id}`,
      orderId: order.id,
      actionType: "ORDER_CANCELLED",
      actorRole: "CUSTOMER",
      actorId: order.customerId || "customer",
      actorName: order.customerName || "Customer",
      timestamp: order.cancelledAt,
      message: "Order cancelled.",
    });
  }
  return events;
}

const NON_ISSUE_ELIGIBLE_STATUSES = new Set<OrderStatus>([
  "PRINTING",
  "QUALITY_CHECK",
  "READY",
  "COLLECTED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
]);

export function applyCreateIssue(params: {
  order: PrintOrder;
  existingIssues: OrderIssue[];
  existingVersions: OrderFileVersion[];
  type: string;
  category: IssueCategory;
  title: string;
  message: string;
  createdBy: string;
  actorName?: string;
  now?: string;
  issueId?: string;
}): {
  updatedOrder: PrintOrder;
  newIssue: OrderIssue;
  supersededIssue?: OrderIssue;
  initializedVersions: OrderFileVersion[];
  newActivities: OrderActivityEvent[];
} {
  const {
    order,
    existingIssues,
    existingVersions,
    type,
    category,
    title,
    message,
    createdBy,
    actorName = "Shop Owner",
    now = new Date().toISOString(),
    issueId = `iss_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  } = params;

  if (NON_ISSUE_ELIGIBLE_STATUSES.has(order.status)) {
    throw new IssueOperationError(
      `Cannot flag an issue when order status is ${order.status}.`,
      409,
      "INVALID_ORDER_STATUS"
    );
  }

  const trimmedTitle = title.trim();
  const trimmedMessage = message.trim();
  if (!trimmedTitle || !trimmedMessage) {
    throw new IssueOperationError(
      "Issue title and customer message are required.",
      400,
      "MISSING_ISSUE_CONTENT"
    );
  }

  const existingOpen = existingIssues.find((i) => i.status === "OPEN");
  if (existingOpen) {
    throw new IssueOperationError(
      `An open issue ("${existingOpen.title}") is already awaiting customer response.`,
      409,
      "DUPLICATE_OPEN_ISSUE"
    );
  }

  // If the customer already responded to a prior issue and the owner requests a 2nd correction,
  // close the prior responded issue as RESOLVED (preserving full history) before opening the new one.
  const priorResponded = existingIssues.find(
    (i) => i.status === "CUSTOMER_RESPONDED"
  );
  let supersededIssue: OrderIssue | undefined;
  const newActivities: OrderActivityEvent[] = [];

  if (priorResponded) {
    supersededIssue = {
      ...priorResponded,
      status: "RESOLVED",
      version: priorResponded.version + 1,
      updatedAt: now,
      resolvedAt: now,
      resolvedBy: createdBy,
      resolutionNote: "Follow-up correction requested by shop.",
    };
    newActivities.push({
      activityId: `act_${Date.now()}_sup_${Math.random().toString(36).slice(2, 6)}`,
      orderId: order.id,
      actionType: "ISSUE_RESOLVED",
      actorRole: "OWNER",
      actorId: createdBy,
      actorName,
      timestamp: now,
      message: `Closed previous issue "${priorResponded.title}" to request follow-up correction.`,
      issueId: priorResponded.issueId,
    });
  }

  const initializedVersions =
    existingVersions.length > 0 ? [] : buildBaselineVersions(order);

  const newIssue: OrderIssue = {
    issueId,
    orderId: order.id,
    type: type || "CUSTOM",
    category,
    title: trimmedTitle,
    message: trimmedMessage,
    status: "OPEN",
    createdBy,
    createdAt: now,
    updatedAt: now,
    version: 1,
    attachments: [],
  };

  newActivities.push({
    activityId: `act_${Date.now()}_iss_${Math.random().toString(36).slice(2, 6)}`,
    orderId: order.id,
    actionType: "ISSUE_CREATED",
    actorRole: "OWNER",
    actorId: createdBy,
    actorName,
    timestamp: now,
    message: `Owner flagged "${trimmedTitle}": ${trimmedMessage}`,
    issueId: newIssue.issueId,
  });

  const updatedOrder: PrintOrder = {
    ...order,
    status: "ACTION_REQUIRED",
    hasActiveIssue: true,
    issueStatus: "OPEN",
    activeIssueId: newIssue.issueId,
    lastIssueUpdatedAt: now,
    issuesCount: existingIssues.length + 1,
  };

  return {
    updatedOrder,
    newIssue,
    supersededIssue,
    initializedVersions,
    newActivities,
  };
}

export function applyCustomerAttachmentUpload(params: {
  order: PrintOrder;
  issue: OrderIssue;
  existingVersions: OrderFileVersion[];
  attachment: IssueAttachment;
  customerId: string;
  customerName?: string;
  now?: string;
}): {
  updatedIssue: OrderIssue;
  updatedOrder: PrintOrder;
  newVersion?: OrderFileVersion;
  initializedVersions: OrderFileVersion[];
  newActivity: OrderActivityEvent;
} {
  const {
    order,
    issue,
    existingVersions,
    attachment,
    customerId,
    customerName = "Customer",
    now = new Date().toISOString(),
  } = params;

  if (issue.status === "RESOLVED" || issue.status === "CANCELLED") {
    throw new IssueOperationError(
      "This issue is already closed and cannot accept new uploads.",
      409,
      "ISSUE_CLOSED"
    );
  }

  const initializedVersions =
    existingVersions.length > 0 ? [] : buildBaselineVersions(order);
  const allVersions =
    existingVersions.length > 0 ? existingVersions : initializedVersions;

  let newVersion: OrderFileVersion | undefined;
  let enrichedAttachment = { ...attachment };

  if (attachment.kind === "CORRECTED_FILE") {
    const maxVersionNum = allVersions.reduce(
      (max, v) => Math.max(max, v.versionNumber || 1),
      1
    );
    const nextVersionNum = maxVersionNum + 1;
    const versionId =
      attachment.versionId ||
      `ver_v${nextVersionNum}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

    newVersion = {
      versionId,
      versionNumber: nextVersionNum,
      label: `V${nextVersionNum}`,
      fileId: attachment.attachmentId,
      fileName: attachment.fileName,
      storagePath: attachment.storagePath,
      fileUrl: attachment.fileUrl,
      mimeType: attachment.mimeType,
      fileSize: attachment.fileSize,
      pageCount: attachment.pageCount || 1,
      uploadedBy: customerId,
      uploadedByRole: "CUSTOMER",
      uploadedAt: now,
      issueId: issue.issueId,
      replacesFileId: order.files?.[0]?.fileId,
      reviewStatus: "PENDING_REVIEW",
      isActivePrintSource: false,
    };

    enrichedAttachment = {
      ...enrichedAttachment,
      versionId,
      versionNumber: nextVersionNum,
    };
  }

  const updatedIssue: OrderIssue = {
    ...issue,
    updatedAt: now,
    version: issue.version + 1,
    attachments: [...(issue.attachments || []), enrichedAttachment],
  };

  let updatedOrder: PrintOrder = {
    ...order,
    lastIssueUpdatedAt: now,
  };

  if (attachment.kind === "PAYMENT_PROOF") {
    // Store payment proof evidence WITHOUT changing paymentStatus to PAID
    updatedOrder = {
      ...updatedOrder,
      payment: {
        method: order.payment?.method || order.paymentMethod || "UPI",
        status: order.payment?.status || order.paymentStatus,
        ...order.payment,
        screenshotEvidenceUrl:
          attachment.fileUrl || attachment.storagePath,
        evidenceSubmittedAt: now,
      },
    };
  }

  const newActivity: OrderActivityEvent = {
    activityId: `act_${Date.now()}_upl_${Math.random().toString(36).slice(2, 6)}`,
    orderId: order.id,
    actionType:
      attachment.kind === "PAYMENT_PROOF"
        ? "PAYMENT_PROOF_UPLOADED"
        : "CORRECTED_FILE_UPLOADED",
    actorRole: "CUSTOMER",
    actorId: customerId,
    actorName: customerName,
    timestamp: now,
    message:
      attachment.kind === "PAYMENT_PROOF"
        ? `Customer uploaded payment proof "${attachment.fileName}".`
        : `Customer uploaded corrected file "${attachment.fileName}" (${newVersion?.label || "V2"}).`,
    issueId: issue.issueId,
    fileName: attachment.fileName,
    versionLabel: newVersion?.label,
    storagePath: attachment.storagePath,
  };

  return {
    updatedIssue,
    updatedOrder,
    newVersion,
    initializedVersions,
    newActivity,
  };
}

export function applyCustomerRespond(params: {
  order: PrintOrder;
  issue: OrderIssue;
  message?: string;
  upiRefNumber?: string;
  attachments?: IssueAttachment[];
  expectedVersion?: number;
  respondedBy: string;
  actorName?: string;
  now?: string;
}): {
  updatedOrder: PrintOrder;
  updatedIssue: OrderIssue;
  newActivity: OrderActivityEvent;
} {
  const {
    order,
    issue,
    message,
    upiRefNumber,
    attachments = [],
    expectedVersion,
    respondedBy,
    actorName = "Customer",
    now = new Date().toISOString(),
  } = params;

  if (expectedVersion !== undefined && issue.version !== expectedVersion) {
    throw new IssueOperationError(
      "This issue was updated simultaneously. Please refresh and try again.",
      409,
      "CONFLICT"
    );
  }

  if (issue.status === "RESOLVED" || issue.status === "CANCELLED") {
    throw new IssueOperationError(
      "This issue is already closed and cannot be updated.",
      409,
      "ISSUE_CLOSED"
    );
  }

  const mergedAttachmentsMap = new Map<string, IssueAttachment>();
  for (const existingAtt of issue.attachments || []) {
    mergedAttachmentsMap.set(existingAtt.attachmentId, existingAtt);
  }
  for (const incomingAtt of attachments) {
    mergedAttachmentsMap.set(incomingAtt.attachmentId, incomingAtt);
  }
  const mergedAttachments = Array.from(mergedAttachmentsMap.values());

  const trimmedMessage = (message || "").trim();
  const trimmedUtr = (upiRefNumber || "").trim();

  if (!trimmedMessage && !trimmedUtr && mergedAttachments.length === 0) {
    throw new IssueOperationError(
      "Please upload a corrected file/proof or enter a response message.",
      400,
      "EMPTY_RESPONSE"
    );
  }

  const updatedIssue: OrderIssue = {
    ...issue,
    status: "CUSTOMER_RESPONDED",
    updatedAt: now,
    version: issue.version + 1,
    attachments: mergedAttachments,
    customerResponse: {
      message: trimmedMessage || undefined,
      respondedBy,
      respondedAt: now,
      upiRefNumber: trimmedUtr || issue.customerResponse?.upiRefNumber,
      attachments: mergedAttachments,
    },
  };

  let updatedPayment = order.payment;
  let updatedUpiRef = order.upiRefNumber;
  if (trimmedUtr) {
    updatedUpiRef = trimmedUtr;
    updatedPayment = {
      method: order.payment?.method || order.paymentMethod || "UPI",
      status: order.payment?.status || order.paymentStatus,
      ...order.payment,
      submittedUtr: trimmedUtr,
      evidenceSubmittedAt: now,
      // Explicitly keep paymentStatus unverified
      ...(order.paymentStatus !== "PAID" && order.paymentStatus !== "PAID_AT_COUNTER"
        ? { status: "PENDING" as const }
        : {}),
    };
  }

  const updatedOrder: PrintOrder = {
    ...order,
    status: "CUSTOMER_RESPONDED",
    hasActiveIssue: true,
    issueStatus: "CUSTOMER_RESPONDED",
    activeIssueId: issue.issueId,
    lastIssueUpdatedAt: now,
    upiRefNumber: updatedUpiRef,
    payment: updatedPayment,
  };

  const parts: string[] = [];
  if (mergedAttachments.length > 0) {
    parts.push(`${mergedAttachments.length} attachment(s)`);
  }
  if (trimmedUtr) {
    parts.push(`UTR ${trimmedUtr}`);
  }
  if (trimmedMessage) {
    parts.push(`"${trimmedMessage}"`);
  }

  const newActivity: OrderActivityEvent = {
    activityId: `act_${Date.now()}_resp_${Math.random().toString(36).slice(2, 6)}`,
    orderId: order.id,
    actionType: "CUSTOMER_RESPONDED",
    actorRole: "CUSTOMER",
    actorId: respondedBy,
    actorName,
    timestamp: now,
    message: `Customer responded to "${issue.title}" (${parts.join(" • ")}).`,
    issueId: issue.issueId,
  };

  return {
    updatedOrder,
    updatedIssue,
    newActivity,
  };
}

export type OwnerIssueAction =
  | "MARK_REVIEWED"
  | "APPROVE_VERSION"
  | "RESOLVE"
  | "CANCEL";

export function applyOwnerIssueAction(params: {
  order: PrintOrder;
  issue: OrderIssue;
  existingVersions: OrderFileVersion[];
  action: OwnerIssueAction;
  versionId?: string;
  resolutionNote?: string;
  acceptOrder?: boolean;
  expectedVersion?: number;
  ownerId: string;
  actorName?: string;
  now?: string;
}): {
  updatedOrder: PrintOrder;
  updatedIssue: OrderIssue;
  updatedVersions: OrderFileVersion[];
  newActivities: OrderActivityEvent[];
} {
  const {
    order,
    issue,
    existingVersions,
    action,
    versionId,
    resolutionNote,
    acceptOrder = false,
    expectedVersion,
    ownerId,
    actorName = "Shop Owner",
    now = new Date().toISOString(),
  } = params;

  if (expectedVersion !== undefined && issue.version !== expectedVersion) {
    throw new IssueOperationError(
      "This issue was modified simultaneously by another session. Refresh to see the latest state.",
      409,
      "CONFLICT"
    );
  }

  const allVersions =
    existingVersions.length > 0
      ? [...existingVersions]
      : buildBaselineVersions(order);
  const changedVersions: OrderFileVersion[] = [];
  const newActivities: OrderActivityEvent[] = [];

  if (action === "MARK_REVIEWED") {
    if (issue.status === "RESOLVED" || issue.status === "CANCELLED") {
      throw new IssueOperationError(
        "Cannot mark a closed issue as reviewed.",
        409,
        "ISSUE_CLOSED"
      );
    }

    const updatedIssue: OrderIssue = {
      ...issue,
      ownerReviewedAt: now,
      ownerReviewedBy: ownerId,
      updatedAt: now,
      version: issue.version + 1,
    };

    newActivities.push({
      activityId: `act_${Date.now()}_rev_${Math.random().toString(36).slice(2, 6)}`,
      orderId: order.id,
      actionType: "OWNER_REVIEWED_FILE",
      actorRole: "OWNER",
      actorId: ownerId,
      actorName,
      timestamp: now,
      message: `Owner reviewed customer response for "${issue.title}".`,
      issueId: issue.issueId,
    });

    return {
      updatedOrder: { ...order, lastIssueUpdatedAt: now },
      updatedIssue,
      updatedVersions: changedVersions,
      newActivities,
    };
  }

  const applyVersionApproval = (targetVersionId: string): string | null => {
    const target = allVersions.find((v) => v.versionId === targetVersionId);
    if (!target) {
      throw new IssueOperationError(
        `File version "${targetVersionId}" was not found on this order.`,
        404,
        "VERSION_NOT_FOUND"
      );
    }
    for (const v of allVersions) {
      if (v.versionId === targetVersionId) {
        const nextV: OrderFileVersion = {
          ...v,
          reviewStatus: "ACTIVE_PRINT",
          isActivePrintSource: true,
          reviewedAt: now,
          reviewedBy: ownerId,
        };
        changedVersions.push(nextV);
      } else if (v.isActivePrintSource) {
        const nextV: OrderFileVersion = {
          ...v,
          isActivePrintSource: false,
          reviewStatus: v.versionNumber === 1 ? "ORIGINAL" : "APPROVED",
        };
        changedVersions.push(nextV);
      }
    }
    newActivities.push({
      activityId: `act_${Date.now()}_ver_${Math.random().toString(36).slice(2, 6)}`,
      orderId: order.id,
      actionType: "FILE_VERSION_APPROVED",
      actorRole: "OWNER",
      actorId: ownerId,
      actorName,
      timestamp: now,
      message: `Owner approved ${target.label} ("${target.fileName}") as active print source.`,
      issueId: issue.issueId,
      fileName: target.fileName,
      versionLabel: target.label,
      storagePath: target.storagePath,
    });
    return target.versionId;
  };

  if (action === "APPROVE_VERSION") {
    if (!versionId) {
      throw new IssueOperationError(
        "versionId is required to approve a file version.",
        400,
        "MISSING_VERSION_ID"
      );
    }
    const approvedId = applyVersionApproval(versionId);
    const updatedIssue: OrderIssue = {
      ...issue,
      ownerReviewedAt: now,
      ownerReviewedBy: ownerId,
      updatedAt: now,
      version: issue.version + 1,
    };
    return {
      updatedOrder: {
        ...order,
        activePrintVersionId: approvedId,
        lastIssueUpdatedAt: now,
      },
      updatedIssue,
      updatedVersions: changedVersions,
      newActivities,
    };
  }

  if (issue.status === "RESOLVED" || issue.status === "CANCELLED") {
    throw new IssueOperationError(
      `This issue is already ${issue.status.toLowerCase()}.`,
      409,
      "ISSUE_ALREADY_CLOSED"
    );
  }

  if (action === "CANCEL") {
    const updatedIssue: OrderIssue = {
      ...issue,
      status: "CANCELLED",
      updatedAt: now,
      cancelledAt: now,
      cancelledBy: ownerId,
      version: issue.version + 1,
    };
    const nextOrderStatus: OrderStatus =
      order.status === "ACTION_REQUIRED" || order.status === "CUSTOMER_RESPONDED"
        ? "SUBMITTED"
        : order.status;

    newActivities.push({
      activityId: `act_${Date.now()}_can_${Math.random().toString(36).slice(2, 6)}`,
      orderId: order.id,
      actionType: "ISSUE_CANCELLED",
      actorRole: "OWNER",
      actorId: ownerId,
      actorName,
      timestamp: now,
      message: `Owner cancelled issue request "${issue.title}".`,
      issueId: issue.issueId,
    });

    return {
      updatedOrder: {
        ...order,
        status: nextOrderStatus,
        hasActiveIssue: false,
        issueStatus: "CANCELLED",
        activeIssueId: null,
        lastIssueUpdatedAt: now,
      },
      updatedIssue,
      updatedVersions: changedVersions,
      newActivities,
    };
  }

  // action === "RESOLVE"
  let approvedVersionId = order.activePrintVersionId ?? null;
  if (versionId) {
    approvedVersionId = applyVersionApproval(versionId);
  }

  const trimmedNote = resolutionNote?.trim();
  const updatedIssue: OrderIssue = {
    ...issue,
    status: "RESOLVED",
    updatedAt: now,
    ownerReviewedAt: issue.ownerReviewedAt || now,
    ownerReviewedBy: issue.ownerReviewedBy || ownerId,
    resolvedAt: now,
    resolvedBy: ownerId,
    resolutionNote: trimmedNote || undefined,
    version: issue.version + 1,
  };

  let nextOrderStatus: OrderStatus = order.status;
  let acceptedAt = order.acceptedAt;
  if (acceptOrder) {
    nextOrderStatus = "ACCEPTED";
    acceptedAt = order.acceptedAt || now;
  } else if (
    order.status === "ACTION_REQUIRED" ||
    order.status === "CUSTOMER_RESPONDED"
  ) {
    nextOrderStatus = "SUBMITTED";
  }

  newActivities.push({
    activityId: `act_${Date.now()}_res_${Math.random().toString(36).slice(2, 6)}`,
    orderId: order.id,
    actionType: "ISSUE_RESOLVED",
    actorRole: "OWNER",
    actorId: ownerId,
    actorName,
    timestamp: now,
    message: trimmedNote
      ? `Issue "${issue.title}" resolved: ${trimmedNote}`
      : `Issue "${issue.title}" marked as resolved.`,
    issueId: issue.issueId,
  });

  if (acceptOrder) {
    newActivities.push({
      activityId: `act_${Date.now()}_acc_${Math.random().toString(36).slice(2, 6)}`,
      orderId: order.id,
      actionType: "ORDER_ACCEPTED",
      actorRole: "OWNER",
      actorId: ownerId,
      actorName,
      timestamp: now,
      message: `Order #${order.orderNumber} accepted into print queue after issue resolution.`,
      issueId: issue.issueId,
    });
  }

  return {
    updatedOrder: {
      ...order,
      status: nextOrderStatus,
      acceptedAt,
      hasActiveIssue: false,
      issueStatus: "RESOLVED",
      activeIssueId: null,
      lastIssueUpdatedAt: now,
      activePrintVersionId: approvedVersionId,
    },
    updatedIssue,
    updatedVersions: changedVersions,
    newActivities,
  };
}
