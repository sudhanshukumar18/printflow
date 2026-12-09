import { PDFDocument } from "pdf-lib";
import type {
  OrderActivityEvent,
  OrderFileVersion,
  PrintCenter,
  PrintOrder,
} from "../types";
import type { ServerAuthContext } from "./auth";
import { getAdminStorage } from "./firebase-admin";
import {
  authorizeOrderActor,
  findOrderDocOnServer,
  sanitizeOrderForPublic,
} from "./issues";
import {
  buildBaselineVersions,
  buildVersionStoragePath,
  IssueOperationError,
  validateIssueFileUpload,
} from "../issue-logic";
import { MAX_EDITOR_PAGE_COUNT } from "../pdf-editor-processor";

const PRE_ACCEPT_CUSTOMER_EDIT_STATUSES = new Set([
  "SUBMITTED",
  "ORDER_RECEIVED",
  "PAYMENT_PENDING",
  "ACTION_REQUIRED",
  "CUSTOMER_RESPONDED",
]);

/**
 * Verifies whether a customer or shop owner/admin is permitted to save an edited PDF
 * for an existing order based on workflow state and shop settings.
 */
export function assertCanEditOrderDocument(params: {
  order: PrintOrder;
  actorRole: "OWNER" | "ADMIN" | "CUSTOMER";
  allowCustomerPostAcceptEdits?: boolean;
}): void {
  const { order, actorRole, allowCustomerPostAcceptEdits = false } = params;

  if (order.documentPurged) {
    throw new IssueOperationError(
      "Documents for this order have already been purged.",
      410,
      "DOCUMENTS_PURGED"
    );
  }

  if (actorRole === "OWNER" || actorRole === "ADMIN") {
    if (
      order.status === "COLLECTED" ||
      order.status === "COMPLETED" ||
      order.status === "REJECTED" ||
      order.status === "CANCELLED"
    ) {
      throw new IssueOperationError(
        `Cannot edit documents once order status is ${order.status}.`,
        409,
        "ORDER_CLOSED"
      );
    }
    return;
  }

  // Customer edit rules
  if (PRE_ACCEPT_CUSTOMER_EDIT_STATUSES.has(order.status)) {
    return;
  }

  if (order.status === "ACCEPTED") {
    if (allowCustomerPostAcceptEdits) {
      return;
    }
    throw new IssueOperationError(
      "Order has already been accepted by the shop. Customer editing is locked unless enabled by the shop.",
      403,
      "POST_ACCEPT_EDIT_LOCKED"
    );
  }

  throw new IssueOperationError(
    `Documents cannot be edited by customer while order is in ${order.status} status.`,
    403,
    "EDIT_NOT_PERMITTED"
  );
}

/**
 * Validates, stores as a new immutable version (preserving original V1),
 * updates safe print-range metadata without altering order totalAmount,
 * and records an immutable activity log entry.
 */
export async function saveEditedOrderPdfOnServer(params: {
  orderId: string;
  authCtx: ServerAuthContext | null;
  trackingToken?: string | null;
  fileName: string;
  bytes: Uint8Array;
  pageSelection?: "ALL" | "CUSTOM";
  customPageRange?: string;
  selectedPageCount?: number;
  setAsActivePrintSource?: boolean;
  resetOrientationToAuto?: boolean;
  operationsSummary?: string;
}): Promise<{
  order: Partial<PrintOrder>;
  fileVersion: OrderFileVersion;
  activity: OrderActivityEvent;
}> {
  const {
    orderId,
    authCtx,
    trackingToken,
    fileName,
    bytes,
    pageSelection,
    customPageRange,
    selectedPageCount,
    setAsActivePrintSource = false,
    resetOrientationToAuto = true,
    operationsSummary,
  } = params;

  const { db, orderRef, order } = await findOrderDocOnServer(orderId);
  const actor = await authorizeOrderActor({
    order,
    authCtx,
    trackingToken,
    requireRole: "ANY",
  });

  // Read shop's post-acceptance customer edit setting from Firestore
  let allowPostAccept = false;
  if (actor.actorRole === "CUSTOMER") {
    const shopId = order.printCenterId || order.shopId;
    if (shopId) {
      const shopSnap = await db.collection("shops").doc(shopId).get();
      if (shopSnap.exists) {
        const shopData = shopSnap.data() as PrintCenter;
        allowPostAccept = Boolean(shopData.allowCustomerPostAcceptEdits);
      }
    }
  }

  assertCanEditOrderDocument({
    order,
    actorRole: actor.actorRole,
    allowCustomerPostAcceptEdits: allowPostAccept,
  });

  const { resolvedMimeType } = validateIssueFileUpload({
    fileName,
    mimeType: "application/pdf",
    fileSize: bytes.byteLength,
    bytes,
    kind: "CORRECTED_FILE",
  });

  // Parse PDF structure & page count authoritatively
  let actualPageCount = 1;
  try {
    const loadedPdf = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
    if (loadedPdf.isEncrypted) {
      throw new IssueOperationError(
        "Edited PDF cannot be encrypted.",
        422,
        "ENCRYPTED_PDF"
      );
    }
    actualPageCount = loadedPdf.getPageCount();
    if (actualPageCount < 1 || actualPageCount > MAX_EDITOR_PAGE_COUNT) {
      throw new IssueOperationError(
        `Edited PDF page count (${actualPageCount}) must be between 1 and ${MAX_EDITOR_PAGE_COUNT}.`,
        422,
        "INVALID_PAGE_COUNT"
      );
    }
  } catch (err) {
    if (err instanceof IssueOperationError) throw err;
    throw new IssueOperationError(
      "Saved PDF could not be parsed as a valid PDF.",
      422,
      "CORRUPTED_PDF"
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

  const versionId = `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const storagePath = buildVersionStoragePath(order.id, versionId, fileName);

  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.replace(/^gs:\/\//i, "").trim();
  const bucket = bucketName
    ? adminStorage.bucket(bucketName)
    : adminStorage.bucket();
  const storageFile = bucket.file(storagePath);

  try {
    await storageFile.save(Buffer.from(bytes), {
      contentType: resolvedMimeType,
      metadata: {
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          originalName: fileName,
          editedBy: actor.actorId,
          editedRole: actor.actorRole,
        },
      },
    });
  } catch (err) {
    console.warn("[Server Editor] Cloud Storage save unavailable, allowing client fallback:", err);
    throw new IssueOperationError(
      "Firebase Admin Storage upload unavailable in this environment.",
      503,
      "STORAGE_UNAVAILABLE"
    );
  }

  const secureViewUrl = `/api/orders/${encodeURIComponent(order.id)}/files/view?storagePath=${encodeURIComponent(storagePath)}`;
  const now = new Date().toISOString();

  // Only Shop Owner / Admin can explicitly set an edited version as the active print source
  const promoteToActivePrint =
    (actor.actorRole === "OWNER" || actor.actorRole === "ADMIN") &&
    Boolean(setAsActivePrintSource);

  try {
    return await db.runTransaction(async (tx) => {
      const freshOrderSnap = await tx.get(orderRef);
      if (!freshOrderSnap.exists) {
        throw new IssueOperationError("Order not found", 404, "ORDER_NOT_FOUND");
      }
      const freshOrder = freshOrderSnap.data() as PrintOrder;

      assertCanEditOrderDocument({
        order: freshOrder,
        actorRole: actor.actorRole,
        allowCustomerPostAcceptEdits: allowPostAccept,
      });

      const versionsSnap = await tx.get(orderRef.collection("file_versions"));
      const existingVersions = versionsSnap.docs.map(
        (d) => d.data() as OrderFileVersion
      );
      const initializedVersions =
        existingVersions.length > 0 ? [] : buildBaselineVersions(freshOrder);
      const allVersions =
        existingVersions.length > 0 ? existingVersions : initializedVersions;

      const maxVersionNum = allVersions.reduce(
        (max, v) => Math.max(max, v.versionNumber || 1),
        1
      );
      const nextVersionNum = maxVersionNum + 1;

      const replacesFileId = freshOrder.files?.[0]?.fileId;
      const newVersion: OrderFileVersion = {
        versionId,
        versionNumber: nextVersionNum,
        label: `V${nextVersionNum}`,
        fileId: `ed_${versionId}`,
        fileName,
        storagePath,
        fileUrl: secureViewUrl,
        mimeType: resolvedMimeType,
        fileSize: bytes.byteLength,
        pageCount: actualPageCount,
        uploadedBy: actor.actorId,
        uploadedByRole: actor.actorRole === "CUSTOMER" ? "CUSTOMER" : "OWNER",
        uploadedAt: now,
        issueId: freshOrder.activeIssueId || null,
        ...(replacesFileId ? { replacesFileId } : {}),
        reviewStatus: promoteToActivePrint ? "ACTIVE_PRINT" : "PENDING_REVIEW",
        ...(promoteToActivePrint
          ? { reviewedAt: now, reviewedBy: actor.actorId }
          : {}),
        isActivePrintSource: promoteToActivePrint,
      };

      for (const initV of initializedVersions) {
        const cleanInit = Object.fromEntries(
          Object.entries({
            ...initV,
            ...(promoteToActivePrint ? { isActivePrintSource: false } : {}),
          }).filter(([, v]) => v !== undefined)
        );
        tx.set(
          orderRef.collection("file_versions").doc(initV.versionId),
          cleanInit
        );
      }

      if (promoteToActivePrint) {
        for (const existingV of existingVersions) {
          if (existingV.isActivePrintSource) {
            tx.set(orderRef.collection("file_versions").doc(existingV.versionId), {
              ...existingV,
              isActivePrintSource: false,
              reviewStatus:
                existingV.versionNumber === 1 ? "ORIGINAL" : "APPROVED",
            });
          }
        }
      }

      tx.set(orderRef.collection("file_versions").doc(versionId), newVersion);

      const resolvedCustomRange =
        pageSelection === "CUSTOM"
          ? customPageRange || ""
          : pageSelection === "ALL"
            ? ""
            : freshOrder.printSettings?.customPageRange;

      const nextPrintSettings = {
        paperSize: freshOrder.printSettings?.paperSize || "A4",
        colorMode: freshOrder.printSettings?.colorMode || "BW",
        sides: freshOrder.printSettings?.sides || "SINGLE",
        orientation: resetOrientationToAuto
          ? ("AUTO" as const)
          : freshOrder.printSettings?.orientation || ("AUTO" as const),
        copies: freshOrder.printSettings?.copies || 1,
        pageSelection:
          pageSelection || freshOrder.printSettings?.pageSelection || "ALL",
        ...(resolvedCustomRange !== undefined
          ? { customPageRange: resolvedCustomRange }
          : {}),
        selectedPageCount:
          selectedPageCount ||
          (pageSelection === "ALL" ? actualPageCount : freshOrder.printSettings?.selectedPageCount || actualPageCount),
      };

      // Note: Do NOT modify freshOrder.totalAmount on already-placed orders
      const orderUpdates: Record<string, unknown> = {
        editingStatus: "EDITED",
        editedPageCount: actualPageCount,
        printSettings: nextPrintSettings,
        updatedAt: now,
        lastIssueUpdatedAt: now,
      };

      if (promoteToActivePrint) {
        orderUpdates.activePrintVersionId = versionId;
      }

      tx.update(orderRef, orderUpdates);

      const activity: OrderActivityEvent = {
        activityId: `act_${Date.now()}_ed_${Math.random().toString(36).slice(2, 6)}`,
        orderId: freshOrder.id,
        actionType: promoteToActivePrint
          ? "FILE_VERSION_APPROVED"
          : "CORRECTED_FILE_UPLOADED",
        actorRole: actor.actorRole,
        actorId: actor.actorId,
        actorName:
          actor.actorRole === "CUSTOMER"
            ? freshOrder.customerName || "Customer"
            : "Shop Owner",
        timestamp: now,
        message: `${actor.actorRole === "CUSTOMER" ? "Customer" : "Shop owner"} saved edited PDF "${fileName}" (${newVersion.label}, ${actualPageCount} pages)${operationsSummary ? ` — ${operationsSummary}` : ""}.`,
        fileName,
        versionLabel: newVersion.label,
        storagePath,
      };

      tx.set(orderRef.collection("activity").doc(activity.activityId), activity);

      const mergedOrder: PrintOrder = {
        ...freshOrder,
        editingStatus: "EDITED",
        editedPageCount: actualPageCount,
        printSettings: nextPrintSettings,
        ...(promoteToActivePrint ? { activePrintVersionId: versionId } : {}),
      };

      return {
        order:
          actor.actorRole === "CUSTOMER"
            ? sanitizeOrderForPublic(mergedOrder)
            : mergedOrder,
        fileVersion: newVersion,
        activity,
      };
    });
  } catch (err) {
    await storageFile.delete({ ignoreNotFound: true }).catch(() => {});
    throw err;
  }
}
