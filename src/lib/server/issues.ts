import type {
  IssueAttachment,
  IssueCategory,
  OrderActivityEvent,
  OrderFileVersion,
  OrderIssue,
  PrintOrder,
} from "../types";
import { getAdminDb, getAdminStorage } from "./firebase-admin";
import { hashToken, secureCompareHashes, verifyShopOwnership } from "./auth";
import type { ServerAuthContext } from "./auth";
import {
  applyCreateIssue,
  applyCustomerAttachmentUpload,
  applyCustomerRespond,
  applyOwnerIssueAction,
  buildBaselineActivity,
  buildBaselineVersions,
  buildPaymentProofStoragePath,
  buildVersionStoragePath,
  IssueOperationError,
  type OwnerIssueAction,
  validateIssueFileUpload,
} from "../issue-logic";

export interface AuthorizedOrderAccess {
  order: PrintOrder;
  actorRole: "OWNER" | "ADMIN" | "CUSTOMER";
  actorId: string;
}

/**
 * Strips sensitive hashes before returning an order to a customer.
 */
export function sanitizeOrderForPublic(order: PrintOrder): Partial<PrintOrder> {
  const { trackingTokenHash, ...safe } = order;
  void trackingTokenHash;
  return safe;
}

/**
 * Loads an order from Firestore by document ID or orderNumber.
 */
export async function findOrderDocOnServer(orderIdOrNumber: string) {
  const db = getAdminDb();
  if (!db) {
    throw new IssueOperationError(
      "Database service unavailable",
      503,
      "DB_UNAVAILABLE"
    );
  }

  let snap = await db.collection("orders").doc(orderIdOrNumber).get();
  if (!snap.exists) {
    const byNum = await db
      .collection("orders")
      .where("orderNumber", "==", orderIdOrNumber)
      .limit(1)
      .get();
    if (!byNum.empty) {
      snap = byNum.docs[0];
    }
  }

  if (!snap.exists) {
    throw new IssueOperationError("Order not found", 404, "ORDER_NOT_FOUND");
  }

  return { db, orderRef: snap.ref, order: snap.data() as PrintOrder };
}

/**
 * Strictly authorizes either the shop owner/admin OR the customer owning the order
 * (via Clerk userId === order.customerId or valid constant-time trackingToken).
 */
export async function authorizeOrderActor(params: {
  order: PrintOrder;
  authCtx: ServerAuthContext | null;
  trackingToken?: string | null;
  requireRole?: "OWNER_OR_ADMIN" | "CUSTOMER_ONLY" | "ANY";
}): Promise<{ actorRole: "OWNER" | "ADMIN" | "CUSTOMER"; actorId: string }> {
  const { order, authCtx, trackingToken, requireRole = "ANY" } = params;

  const isOwnerOrAdmin = authCtx
    ? await verifyShopOwnership(
        authCtx.userId,
        order.printCenterId || order.shopId || "",
        authCtx.isAdmin
      )
    : false;

  const isClerkCustomer = Boolean(
    authCtx?.userId && order.customerId && authCtx.userId === order.customerId
  );

  let isTokenCustomer = false;
  if (trackingToken && order.trackingTokenHash) {
    const submittedHash = hashToken(trackingToken);
    isTokenCustomer = secureCompareHashes(order.trackingTokenHash, submittedHash);
  }

  const isCustomer = isClerkCustomer || isTokenCustomer;

  if (requireRole === "OWNER_OR_ADMIN") {
    if (!authCtx) {
      throw new IssueOperationError("Unauthorized", 401, "UNAUTHORIZED");
    }
    if (!isOwnerOrAdmin) {
      throw new IssueOperationError(
        "Forbidden: Only the shop owner or admin can perform this action.",
        403,
        "FORBIDDEN_OWNER_ONLY"
      );
    }
    return {
      actorRole: authCtx.isAdmin ? "ADMIN" : "OWNER",
      actorId: authCtx.userId,
    };
  }

  if (requireRole === "CUSTOMER_ONLY") {
    if (!isCustomer) {
      throw new IssueOperationError(
        "Forbidden: Customer ownership or valid tracking token required.",
        authCtx || trackingToken ? 403 : 401,
        "FORBIDDEN_CUSTOMER_ONLY"
      );
    }
    return {
      actorRole: "CUSTOMER",
      actorId: authCtx?.userId || order.customerId || "guest_customer",
    };
  }

  if (isOwnerOrAdmin && authCtx) {
    return {
      actorRole: authCtx.isAdmin ? "ADMIN" : "OWNER",
      actorId: authCtx.userId,
    };
  }

  if (isCustomer) {
    return {
      actorRole: "CUSTOMER",
      actorId: authCtx?.userId || order.customerId || "guest_customer",
    };
  }

  throw new IssueOperationError(
    "Forbidden: You do not have permission to access this order.",
    authCtx || trackingToken ? 403 : 401,
    "FORBIDDEN"
  );
}

/**
 * Fetches issues, file versions, and chronological activity timeline for an authorized caller.
 */
export async function getOrderIssuesBundleOnServer(params: {
  orderId: string;
  authCtx: ServerAuthContext | null;
  trackingToken?: string | null;
}): Promise<{
  order: Partial<PrintOrder>;
  issues: OrderIssue[];
  fileVersions: OrderFileVersion[];
  activity: OrderActivityEvent[];
}> {
  const { orderId, authCtx, trackingToken } = params;
  const { orderRef, order } = await findOrderDocOnServer(orderId);

  const actor = await authorizeOrderActor({
    order,
    authCtx,
    trackingToken,
    requireRole: "ANY",
  });

  const [issuesSnap, versionsSnap, activitySnap] = await Promise.all([
    orderRef.collection("issues").get(),
    orderRef.collection("file_versions").get(),
    orderRef.collection("activity").get(),
  ]);

  const issues = issuesSnap.docs
    .map((d) => d.data() as OrderIssue)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  const rawVersions = versionsSnap.docs.map(
    (d) => d.data() as OrderFileVersion
  );
  const fileVersions = (
    rawVersions.length > 0 ? rawVersions : buildBaselineVersions(order)
  ).sort((a, b) => a.versionNumber - b.versionNumber);

  const rawActivity = activitySnap.docs.map(
    (d) => d.data() as OrderActivityEvent
  );
  const baseActivity = buildBaselineActivity(order);
  const activityMap = new Map<string, OrderActivityEvent>();
  for (const ev of baseActivity) {
    activityMap.set(ev.activityId, ev);
  }
  for (const ev of rawActivity) {
    activityMap.set(ev.activityId, ev);
  }
  const activity = Array.from(activityMap.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  return {
    order: actor.actorRole === "CUSTOMER" ? sanitizeOrderForPublic(order) : order,
    issues,
    fileVersions,
    activity,
  };
}

/**
 * Atomically creates a new customer-action issue on an order (Shop Owner / Admin only).
 */
export async function createOrderIssueOnServer(params: {
  orderId: string;
  authCtx: ServerAuthContext | null;
  type: string;
  category: IssueCategory;
  title: string;
  message: string;
}): Promise<{
  order: PrintOrder;
  issue: OrderIssue;
  fileVersions: OrderFileVersion[];
  activities: OrderActivityEvent[];
}> {
  const { orderId, authCtx, type, category, title, message } = params;
  const { db, orderRef, order } = await findOrderDocOnServer(orderId);

  const actor = await authorizeOrderActor({
    order,
    authCtx,
    requireRole: "OWNER_OR_ADMIN",
  });

  return db.runTransaction(async (tx) => {
    const freshOrderSnap = await tx.get(orderRef);
    if (!freshOrderSnap.exists) {
      throw new IssueOperationError("Order not found", 404, "ORDER_NOT_FOUND");
    }
    const freshOrder = freshOrderSnap.data() as PrintOrder;

    const issuesSnap = await tx.get(orderRef.collection("issues"));
    const versionsSnap = await tx.get(orderRef.collection("file_versions"));

    const existingIssues = issuesSnap.docs.map((d) => d.data() as OrderIssue);
    const existingVersions = versionsSnap.docs.map(
      (d) => d.data() as OrderFileVersion
    );

    const outcome = applyCreateIssue({
      order: freshOrder,
      existingIssues,
      existingVersions,
      type,
      category,
      title,
      message,
      createdBy: actor.actorId,
      actorName: actor.actorRole === "ADMIN" ? "Platform Admin" : "Shop Owner",
    });

    tx.update(orderRef, {
      status: outcome.updatedOrder.status,
      hasActiveIssue: outcome.updatedOrder.hasActiveIssue,
      issueStatus: outcome.updatedOrder.issueStatus,
      activeIssueId: outcome.updatedOrder.activeIssueId,
      lastIssueUpdatedAt: outcome.updatedOrder.lastIssueUpdatedAt,
      issuesCount: outcome.updatedOrder.issuesCount,
      updatedAt: outcome.updatedOrder.lastIssueUpdatedAt,
    });

    if (outcome.supersededIssue) {
      tx.set(
        orderRef.collection("issues").doc(outcome.supersededIssue.issueId),
        outcome.supersededIssue
      );
    }

    tx.set(
      orderRef.collection("issues").doc(outcome.newIssue.issueId),
      outcome.newIssue
    );

    for (const v of outcome.initializedVersions) {
      tx.set(orderRef.collection("file_versions").doc(v.versionId), v);
    }

    for (const act of outcome.newActivities) {
      tx.set(orderRef.collection("activity").doc(act.activityId), act);
    }

    const finalVersions =
      existingVersions.length > 0
        ? existingVersions
        : outcome.initializedVersions;

    return {
      order: outcome.updatedOrder,
      issue: outcome.newIssue,
      fileVersions: finalVersions,
      activities: outcome.newActivities,
    };
  });
}

/**
 * Validates customer ownership, uploads corrected file or payment proof to Firebase Storage,
 * and atomically appends versioned attachment metadata without overwriting original files.
 */
export async function uploadIssueAttachmentOnServer(params: {
  orderId: string;
  issueId: string;
  authCtx: ServerAuthContext | null;
  trackingToken?: string | null;
  kind: "CORRECTED_FILE" | "PAYMENT_PROOF";
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  pageCount?: number;
}): Promise<{
  attachment: IssueAttachment;
  fileVersion?: OrderFileVersion;
  issue: OrderIssue;
  order: Partial<PrintOrder>;
  activity: OrderActivityEvent;
}> {
  const {
    orderId,
    issueId,
    authCtx,
    trackingToken,
    kind,
    fileName,
    mimeType,
    bytes,
    pageCount = 1,
  } = params;

  const { db, orderRef, order } = await findOrderDocOnServer(orderId);
  const actor = await authorizeOrderActor({
    order,
    authCtx,
    trackingToken,
    requireRole: "CUSTOMER_ONLY",
  });

  const { resolvedMimeType } = validateIssueFileUpload({
    fileName,
    mimeType,
    fileSize: bytes.byteLength,
    bytes,
    kind,
  });

  const issueRef = orderRef.collection("issues").doc(issueId);
  const preIssueSnap = await issueRef.get();
  if (!preIssueSnap.exists) {
    throw new IssueOperationError("Issue not found", 404, "ISSUE_NOT_FOUND");
  }
  const preIssue = preIssueSnap.data() as OrderIssue;
  if (preIssue.status === "RESOLVED" || preIssue.status === "CANCELLED") {
    throw new IssueOperationError(
      "This issue is already closed and cannot accept uploads.",
      409,
      "ISSUE_CLOSED"
    );
  }

  const adminStorage = getAdminStorage();
  if (!adminStorage) {
    throw new IssueOperationError(
      "Firebase Admin Storage is unavailable in this environment.",
      503,
      "STORAGE_UNAVAILABLE"
    );
  }

  const attachmentId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const versionId =
    kind === "CORRECTED_FILE"
      ? `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      : undefined;
  const proofId =
    kind === "PAYMENT_PROOF"
      ? `prf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      : undefined;

  const storagePath =
    kind === "CORRECTED_FILE"
      ? buildVersionStoragePath(order.id, versionId!, fileName)
      : buildPaymentProofStoragePath(order.id, proofId!, fileName);

  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const bucket = bucketName
    ? adminStorage.bucket(bucketName)
    : adminStorage.bucket();
  const storageFile = bucket.file(storagePath);

  await storageFile.save(Buffer.from(bytes), {
    contentType: resolvedMimeType,
    metadata: {
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        issueId,
        kind,
        originalName: fileName,
        uploadedBy: actor.actorId,
      },
    },
  });

  const secureViewUrl = `/api/orders/${encodeURIComponent(order.id)}/files/view?storagePath=${encodeURIComponent(storagePath)}`;
  const now = new Date().toISOString();

  const attachment: IssueAttachment = {
    attachmentId,
    kind,
    fileName,
    storagePath,
    fileUrl: secureViewUrl,
    mimeType: resolvedMimeType,
    fileSize: bytes.byteLength,
    pageCount: kind === "CORRECTED_FILE" ? Math.max(1, pageCount) : undefined,
    versionId,
    uploadedAt: now,
  };

  try {
    return await db.runTransaction(async (tx) => {
      const freshOrderSnap = await tx.get(orderRef);
      const freshIssueSnap = await tx.get(issueRef);
      if (!freshOrderSnap.exists || !freshIssueSnap.exists) {
        throw new IssueOperationError(
          "Order or issue not found",
          404,
          "NOT_FOUND"
        );
      }

      const freshOrder = freshOrderSnap.data() as PrintOrder;
      const freshIssue = freshIssueSnap.data() as OrderIssue;
      const versionsSnap = await tx.get(orderRef.collection("file_versions"));
      const existingVersions = versionsSnap.docs.map(
        (d) => d.data() as OrderFileVersion
      );

      const outcome = applyCustomerAttachmentUpload({
        order: freshOrder,
        issue: freshIssue,
        existingVersions,
        attachment,
        customerId: actor.actorId,
        customerName: freshOrder.customerName || "Customer",
        now,
      });

      tx.set(issueRef, outcome.updatedIssue);

      for (const initV of outcome.initializedVersions) {
        tx.set(orderRef.collection("file_versions").doc(initV.versionId), initV);
      }

      if (outcome.newVersion) {
        tx.set(
          orderRef
            .collection("file_versions")
            .doc(outcome.newVersion.versionId),
          outcome.newVersion
        );
      }

      const orderUpdates: Record<string, unknown> = {
        lastIssueUpdatedAt: outcome.updatedOrder.lastIssueUpdatedAt,
        updatedAt: now,
      };
      if (kind === "PAYMENT_PROOF" && outcome.updatedOrder.payment) {
        orderUpdates["payment.screenshotEvidenceUrl"] =
          outcome.updatedOrder.payment.screenshotEvidenceUrl;
        orderUpdates["payment.evidenceSubmittedAt"] =
          outcome.updatedOrder.payment.evidenceSubmittedAt;
      }
      tx.update(orderRef, orderUpdates);

      tx.set(
        orderRef.collection("activity").doc(outcome.newActivity.activityId),
        outcome.newActivity
      );

      return {
        attachment: outcome.newVersion
          ? {
              ...attachment,
              versionId: outcome.newVersion.versionId,
              versionNumber: outcome.newVersion.versionNumber,
            }
          : attachment,
        fileVersion: outcome.newVersion,
        issue: outcome.updatedIssue,
        order: sanitizeOrderForPublic(outcome.updatedOrder),
        activity: outcome.newActivity,
      };
    });
  } catch (err) {
    // Clean up orphaned blob if transaction fails
    await storageFile.delete({ ignoreNotFound: true }).catch(() => {});
    throw err;
  }
}

/**
 * Customer submits response to an open issue via Firestore transaction.
 */
export async function submitCustomerIssueResponseOnServer(params: {
  orderId: string;
  issueId: string;
  authCtx: ServerAuthContext | null;
  trackingToken?: string | null;
  message?: string;
  upiRefNumber?: string;
  attachments?: IssueAttachment[];
  expectedVersion?: number;
}): Promise<{
  order: Partial<PrintOrder>;
  issue: OrderIssue;
  activity: OrderActivityEvent;
}> {
  const {
    orderId,
    issueId,
    authCtx,
    trackingToken,
    message,
    upiRefNumber,
    attachments,
    expectedVersion,
  } = params;

  const { db, orderRef, order } = await findOrderDocOnServer(orderId);
  const actor = await authorizeOrderActor({
    order,
    authCtx,
    trackingToken,
    requireRole: "CUSTOMER_ONLY",
  });

  const issueRef = orderRef.collection("issues").doc(issueId);

  return db.runTransaction(async (tx) => {
    const freshOrderSnap = await tx.get(orderRef);
    const freshIssueSnap = await tx.get(issueRef);
    if (!freshOrderSnap.exists || !freshIssueSnap.exists) {
      throw new IssueOperationError(
        "Order or issue not found",
        404,
        "NOT_FOUND"
      );
    }

    const freshOrder = freshOrderSnap.data() as PrintOrder;
    const freshIssue = freshIssueSnap.data() as OrderIssue;

    const outcome = applyCustomerRespond({
      order: freshOrder,
      issue: freshIssue,
      message,
      upiRefNumber,
      attachments,
      expectedVersion,
      respondedBy: actor.actorId,
      actorName: freshOrder.customerName || "Customer",
    });

    tx.set(issueRef, outcome.updatedIssue);

    const orderUpdates: Record<string, unknown> = {
      status: outcome.updatedOrder.status,
      hasActiveIssue: outcome.updatedOrder.hasActiveIssue,
      issueStatus: outcome.updatedOrder.issueStatus,
      activeIssueId: outcome.updatedOrder.activeIssueId,
      lastIssueUpdatedAt: outcome.updatedOrder.lastIssueUpdatedAt,
      updatedAt: outcome.updatedOrder.lastIssueUpdatedAt,
    };
    if (outcome.updatedOrder.upiRefNumber) {
      orderUpdates.upiRefNumber = outcome.updatedOrder.upiRefNumber;
      orderUpdates["payment.submittedUtr"] = outcome.updatedOrder.upiRefNumber;
      orderUpdates["payment.evidenceSubmittedAt"] =
        outcome.updatedOrder.lastIssueUpdatedAt;
    }
    tx.update(orderRef, orderUpdates);

    tx.set(
      orderRef.collection("activity").doc(outcome.newActivity.activityId),
      outcome.newActivity
    );

    return {
      order: sanitizeOrderForPublic(outcome.updatedOrder),
      issue: outcome.updatedIssue,
      activity: outcome.newActivity,
    };
  });
}

/**
 * Shop Owner / Admin reviews, approves file version, resolves, or cancels an issue atomically.
 * Strictly blocks customers (403).
 */
export async function performOwnerIssueActionOnServer(params: {
  orderId: string;
  issueId: string;
  authCtx: ServerAuthContext | null;
  action: OwnerIssueAction;
  versionId?: string;
  resolutionNote?: string;
  acceptOrder?: boolean;
  expectedVersion?: number;
}): Promise<{
  order: PrintOrder;
  issue: OrderIssue;
  updatedVersions: OrderFileVersion[];
  activities: OrderActivityEvent[];
}> {
  const {
    orderId,
    issueId,
    authCtx,
    action,
    versionId,
    resolutionNote,
    acceptOrder,
    expectedVersion,
  } = params;

  const { db, orderRef, order } = await findOrderDocOnServer(orderId);
  const actor = await authorizeOrderActor({
    order,
    authCtx,
    requireRole: "OWNER_OR_ADMIN",
  });

  const issueRef = orderRef.collection("issues").doc(issueId);

  return db.runTransaction(async (tx) => {
    const freshOrderSnap = await tx.get(orderRef);
    const freshIssueSnap = await tx.get(issueRef);
    if (!freshOrderSnap.exists || !freshIssueSnap.exists) {
      throw new IssueOperationError(
        "Order or issue not found",
        404,
        "NOT_FOUND"
      );
    }

    const freshOrder = freshOrderSnap.data() as PrintOrder;
    const freshIssue = freshIssueSnap.data() as OrderIssue;
    const versionsSnap = await tx.get(orderRef.collection("file_versions"));
    const existingVersions = versionsSnap.docs.map(
      (d) => d.data() as OrderFileVersion
    );

    const outcome = applyOwnerIssueAction({
      order: freshOrder,
      issue: freshIssue,
      existingVersions,
      action,
      versionId,
      resolutionNote,
      acceptOrder,
      expectedVersion,
      ownerId: actor.actorId,
      actorName: actor.actorRole === "ADMIN" ? "Platform Admin" : "Shop Owner",
    });

    tx.set(issueRef, outcome.updatedIssue);

    for (const v of outcome.updatedVersions) {
      tx.set(orderRef.collection("file_versions").doc(v.versionId), v);
    }

    const orderUpdates: Record<string, unknown> = {
      status: outcome.updatedOrder.status,
      hasActiveIssue: outcome.updatedOrder.hasActiveIssue,
      issueStatus: outcome.updatedOrder.issueStatus,
      activeIssueId: outcome.updatedOrder.activeIssueId,
      lastIssueUpdatedAt: outcome.updatedOrder.lastIssueUpdatedAt,
      updatedAt: outcome.updatedOrder.lastIssueUpdatedAt,
    };
    if (outcome.updatedOrder.acceptedAt) {
      orderUpdates.acceptedAt = outcome.updatedOrder.acceptedAt;
    }
    if (outcome.updatedOrder.activePrintVersionId !== undefined) {
      orderUpdates.activePrintVersionId =
        outcome.updatedOrder.activePrintVersionId;
    }

    tx.update(orderRef, orderUpdates);

    for (const act of outcome.newActivities) {
      tx.set(orderRef.collection("activity").doc(act.activityId), act);
    }

    return {
      order: outcome.updatedOrder,
      issue: outcome.updatedIssue,
      updatedVersions: outcome.updatedVersions,
      activities: outcome.newActivities,
    };
  });
}

/**
 * Reads an order file (original, corrected version, or payment proof) securely
 * ONLY if `storagePath` belongs to that order and the caller is authorized.
 */
export async function downloadAuthorizedOrderAssetOnServer(params: {
  orderId: string;
  storagePath: string;
  authCtx: ServerAuthContext | null;
  trackingToken?: string | null;
}): Promise<{ bytes: Uint8Array; contentType: string; fileName: string }> {
  const { orderId, storagePath, authCtx, trackingToken } = params;

  if (
    !storagePath ||
    storagePath.includes("..") ||
    storagePath.includes("\\") ||
    storagePath.startsWith("/")
  ) {
    throw new IssueOperationError("Invalid storage path", 400, "INVALID_PATH");
  }

  const { orderRef, order } = await findOrderDocOnServer(orderId);
  await authorizeOrderActor({
    order,
    authCtx,
    trackingToken,
    requireRole: "ANY",
  });

  // Verify storagePath actually belongs to this order (prevents reading arbitrary storage objects)
  const [versionsSnap, issuesSnap] = await Promise.all([
    orderRef.collection("file_versions").get(),
    orderRef.collection("issues").get(),
  ]);

  const allowedPaths = new Set<string>();
  let matchedName = "document";
  let matchedMime = "application/octet-stream";

  for (const f of order.files || []) {
    if (f.storagePath) {
      allowedPaths.add(f.storagePath);
      if (f.storagePath === storagePath) {
        matchedName = f.fileName;
        matchedMime = f.fileType || matchedMime;
      }
    }
  }
  for (const d of versionsSnap.docs) {
    const v = d.data() as OrderFileVersion;
    if (v.storagePath) {
      allowedPaths.add(v.storagePath);
      if (v.storagePath === storagePath) {
        matchedName = v.fileName;
        matchedMime = v.mimeType || matchedMime;
      }
    }
  }
  for (const d of issuesSnap.docs) {
    const iss = d.data() as OrderIssue;
    for (const att of iss.attachments || []) {
      if (att.storagePath) {
        allowedPaths.add(att.storagePath);
        if (att.storagePath === storagePath) {
          matchedName = att.fileName;
          matchedMime = att.mimeType || matchedMime;
        }
      }
    }
  }
  if (order.payment?.screenshotEvidenceUrl) {
    allowedPaths.add(order.payment.screenshotEvidenceUrl);
  }

  if (!allowedPaths.has(storagePath)) {
    throw new IssueOperationError(
      "Forbidden: Requested file does not belong to this order.",
      403,
      "PATH_NOT_OWNED"
    );
  }

  const adminStorage = getAdminStorage();
  if (!adminStorage) {
    throw new IssueOperationError(
      "Storage service unavailable",
      503,
      "STORAGE_UNAVAILABLE"
    );
  }

  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const bucket = bucketName
    ? adminStorage.bucket(bucketName)
    : adminStorage.bucket();
  const file = bucket.file(storagePath);
  const [exists] = await file.exists();
  if (!exists) {
    throw new IssueOperationError("File not found in storage", 404, "FILE_NOT_FOUND");
  }

  const [[buffer], [metadata]] = await Promise.all([
    file.download(),
    file.getMetadata(),
  ]);

  return {
    bytes: new Uint8Array(buffer),
    contentType: String(metadata?.contentType || matchedMime),
    fileName: matchedName,
  };
}
