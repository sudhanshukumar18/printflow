"use client";

import {
  getShopBySlugFromDB,
  getShopFromDB,
} from "./db-service";
import {
  getOrderVersionBytesFromIDB,
  saveOrderVersionBytesToIDB,
  toExactArrayBuffer,
} from "./editor-storage";
import {
  getTrackingTokenForOrder,
  recordLocalEditedFileVersion,
  resolveAuthorizedAssetUrl,
} from "./issue-client";
import {
  buildBaselineVersions,
  buildVersionStoragePath,
  sanitizeStorageFilename,
} from "./issue-logic";
import { inspectPdfSource } from "./pdf-editor-processor";
import { resolveStorageDownloadUrl } from "./storage-service";
import type {
  OrderActivityEvent,
  OrderFileVersion,
  PrintCenter,
  PrintOrder,
} from "./types";

const PRE_ACCEPT_CUSTOMER_EDIT_STATUSES = new Set([
  "SUBMITTED",
  "ORDER_RECEIVED",
  "PAYMENT_PENDING",
  "ACTION_REQUIRED",
  "CUSTOMER_RESPONDED",
]);

export interface EditorPermissionCheck {
  allowed: boolean;
  reason: string;
  code?:
    | "DOCUMENTS_PURGED"
    | "POST_ACCEPT_EDIT_LOCKED"
    | "EDIT_NOT_PERMITTED"
    | "ORDER_CLOSED";
}

export function resolveCustomerOrderEditPermission(
  order: PrintOrder,
  allowCustomerPostAcceptEdits = false
): EditorPermissionCheck {
  if (order.documentPurged) {
    return {
      allowed: false,
      reason: "Documents for this order have already been purged.",
      code: "DOCUMENTS_PURGED",
    };
  }

  if (PRE_ACCEPT_CUSTOMER_EDIT_STATUSES.has(order.status)) {
    return {
      allowed: true,
      reason: "Editable before shop acceptance.",
    };
  }

  if (order.status === "ACCEPTED") {
    if (allowCustomerPostAcceptEdits) {
      return {
        allowed: true,
        reason: "Shop allows post-acceptance document edits.",
      };
    }
    return {
      allowed: false,
      reason:
        "Order has already been accepted by the shop. Customer editing is locked unless enabled in Shop Settings.",
      code: "POST_ACCEPT_EDIT_LOCKED",
    };
  }

  return {
    allowed: false,
    reason: `Editing is locked while order status is ${order.status}.`,
    code: "EDIT_NOT_PERMITTED",
  };
}

export function resolveOwnerOrderEditPermission(
  order: PrintOrder
): EditorPermissionCheck {
  if (order.documentPurged) {
    return {
      allowed: false,
      reason: "Documents for this order have already been purged.",
      code: "DOCUMENTS_PURGED",
    };
  }

  if (
    order.status === "COLLECTED" ||
    order.status === "COMPLETED" ||
    order.status === "REJECTED" ||
    order.status === "CANCELLED"
  ) {
    return {
      allowed: false,
      reason: `Cannot edit documents once order status is ${order.status}.`,
      code: "ORDER_CLOSED",
    };
  }

  return {
    allowed: true,
    reason: "Shop owner can edit active print files.",
  };
}

export async function loadShopPostAcceptEditSettingClient(
  shopId?: string | null
): Promise<boolean> {
  if (typeof window !== "undefined") {
    try {
      const cachedRaw = localStorage.getItem("printflow_shop_info");
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as Partial<PrintCenter>;
        const matches =
          !shopId ||
          cached.id === shopId ||
          cached.slug === shopId;
        if (matches && typeof cached.allowCustomerPostAcceptEdits === "boolean") {
          return cached.allowCustomerPostAcceptEdits;
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  if (!shopId) return false;

  try {
    const byId = await getShopFromDB(shopId);
    if (byId && typeof byId.allowCustomerPostAcceptEdits === "boolean") {
      return byId.allowCustomerPostAcceptEdits;
    }
    const bySlug = await getShopBySlugFromDB(shopId);
    if (bySlug && typeof bySlug.allowCustomerPostAcceptEdits === "boolean") {
      return bySlug.allowCustomerPostAcceptEdits;
    }
  } catch {
    // Graceful fallback
  }

  return false;
}

function isPdfCandidate(fileName?: string, mimeType?: string): boolean {
  const name = (fileName || "").toLowerCase();
  const mime = (mimeType || "").toLowerCase();
  return name.endsWith(".pdf") || mime.includes("pdf");
}

async function fetchUrlAsBytes(
  url: string,
  headers?: Record<string, string>
): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers,
    });
    if (!res.ok) {
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const payload = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (payload?.error) {
          throw new Error(payload.error);
        }
      }
      return null;
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      return null;
    }

    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength === 0) return null;
    return new Uint8Array(buf);
  } catch (err) {
    if (err instanceof Error && !err.message.includes("Failed to fetch")) {
      throw err;
    }
    return null;
  }
}

export interface LoadedOrderPdf {
  bytes: Uint8Array;
  fileName: string;
  fileId: string;
  versionId?: string;
  storagePath?: string;
  fileUrl?: string;
  pageCount?: number;
}

/**
 * Loads the authorized PDF bytes for an order file or version from API / Firebase Storage / local fallback.
 */
export async function loadOrderPdfForEditor(params: {
  order: PrintOrder;
  fileId?: string | null;
  versionId?: string | null;
  fileVersions?: OrderFileVersion[];
  trackingToken?: string | null;
}): Promise<LoadedOrderPdf> {
  const { order, fileId, versionId, fileVersions = [], trackingToken } = params;
  const effectiveToken = trackingToken || getTrackingTokenForOrder(order);

  const versions =
    fileVersions.length > 0 ? fileVersions : buildBaselineVersions(order);

  let targetVersion: OrderFileVersion | undefined;
  if (versionId) {
    targetVersion = versions.find(
      (v) => v.versionId === versionId && isPdfCandidate(v.fileName, v.mimeType)
    );
  }
  if (!targetVersion && order.activePrintVersionId) {
    targetVersion = versions.find(
      (v) =>
        v.versionId === order.activePrintVersionId &&
        isPdfCandidate(v.fileName, v.mimeType)
    );
  }
  if (!targetVersion && fileId) {
    targetVersion = versions.find(
      (v) => v.fileId === fileId && isPdfCandidate(v.fileName, v.mimeType)
    );
  }
  if (!targetVersion) {
    targetVersion =
      versions.find(
        (v) => v.isActivePrintSource && isPdfCandidate(v.fileName, v.mimeType)
      ) || versions.find((v) => isPdfCandidate(v.fileName, v.mimeType));
  }

  const orderFile =
    (fileId
      ? order.files?.find(
          (f) => f.fileId === fileId && isPdfCandidate(f.fileName, f.fileType)
        )
      : undefined) ||
    order.files?.find((f) => isPdfCandidate(f.fileName, f.fileType));

  const targetName =
    targetVersion?.fileName || orderFile?.fileName || "document.pdf";
  const targetStoragePath =
    targetVersion?.storagePath || orderFile?.storagePath;
  const targetFileUrl = targetVersion?.fileUrl || orderFile?.fileUrl;
  const targetFileId =
    targetVersion?.fileId || orderFile?.fileId || `file_${order.id}`;

  if (!targetVersion && !orderFile) {
    throw new Error(
      "No PDF document found on this order. Only PDF files can be edited in the Document Editor."
    );
  }

  // 0. Check IndexedDB persisted edited order version bytes (works reliably offline/across reloads)
  if (targetVersion?.versionId) {
    const idbBytes = await getOrderVersionBytesFromIDB(
      order.id,
      targetVersion.versionId
    );
    if (idbBytes && idbBytes.byteLength > 0) {
      return {
        bytes: idbBytes,
        fileName: targetName,
        fileId: targetFileId,
        versionId: targetVersion.versionId,
        storagePath: targetStoragePath,
        fileUrl: targetFileUrl,
        pageCount: targetVersion.pageCount || orderFile?.pageCount,
      };
    }
  }

  // 1. Direct data:/blob: URLs (offline / local draft uploads)
  if (
    targetFileUrl &&
    (targetFileUrl.startsWith("data:") || targetFileUrl.startsWith("blob:"))
  ) {
    const directBytes = await fetchUrlAsBytes(targetFileUrl);
    if (directBytes) {
      return {
        bytes: directBytes,
        fileName: targetName,
        fileId: targetFileId,
        versionId: targetVersion?.versionId,
        storagePath: targetStoragePath,
        fileUrl: targetFileUrl,
        pageCount: targetVersion?.pageCount || orderFile?.pageCount,
      };
    }
  }

  // 2. Same-origin authenticated proxy endpoint (avoids browser CORS issues with Firebase Storage)
  if (targetStoragePath) {
    const qs = new URLSearchParams({ storagePath: targetStoragePath });
    if (effectiveToken) qs.set("token", effectiveToken);
    const proxyBytes = await fetchUrlAsBytes(
      `/api/orders/${encodeURIComponent(order.id)}/files/view?${qs.toString()}`,
      effectiveToken ? { "x-tracking-token": effectiveToken } : undefined
    );
    if (proxyBytes) {
      return {
        bytes: proxyBytes,
        fileName: targetName,
        fileId: targetFileId,
        versionId: targetVersion?.versionId,
        storagePath: targetStoragePath,
        fileUrl: targetFileUrl,
        pageCount: targetVersion?.pageCount || orderFile?.pageCount,
      };
    }
  }

  // 3. Authorized asset resolver
  const authorizedUrl = await resolveAuthorizedAssetUrl({
    order,
    storagePath: targetStoragePath,
    fileUrl: targetFileUrl,
  });
  if (authorizedUrl) {
    const resolvedBytes = await fetchUrlAsBytes(
      authorizedUrl,
      effectiveToken ? { "x-tracking-token": effectiveToken } : undefined
    );
    if (resolvedBytes) {
      return {
        bytes: resolvedBytes,
        fileName: targetName,
        fileId: targetFileId,
        versionId: targetVersion?.versionId,
        storagePath: targetStoragePath,
        fileUrl: targetFileUrl,
        pageCount: targetVersion?.pageCount || orderFile?.pageCount,
      };
    }
  }

  // 4. Direct Firebase Storage download URL fallback
  if (targetStoragePath) {
    const directDownloadUrl = await resolveStorageDownloadUrl(targetStoragePath);
    if (directDownloadUrl) {
      const storageBytes = await fetchUrlAsBytes(directDownloadUrl);
      if (storageBytes) {
        return {
          bytes: storageBytes,
          fileName: targetName,
          fileId: targetFileId,
          versionId: targetVersion?.versionId,
          storagePath: targetStoragePath,
          fileUrl: directDownloadUrl,
          pageCount: targetVersion?.pageCount || orderFile?.pageCount,
        };
      }
    }
  }

  throw new Error(
    `Unable to load "${targetName}" for editing. Ensure the file is accessible and you are authorized.`
  );
}

export interface SaveOrderPdfResult {
  order: Partial<PrintOrder>;
  fileVersion: OrderFileVersion;
  activity: OrderActivityEvent;
  usedFallback?: boolean;
}

function bytesToLocalPreviewUrl(bytes: Uint8Array, fileName: string): Promise<string> {
  return new Promise((resolve) => {
    const blob = new Blob([toExactArrayBuffer(bytes)], {
      type: "application/pdf",
    });
    if (bytes.byteLength <= 320 * 1024 && typeof FileReader !== "undefined") {
      try {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            resolve(reader.result);
          } else {
            resolve(URL.createObjectURL(blob));
          }
        };
        reader.onerror = () => resolve(URL.createObjectURL(blob));
        reader.readAsDataURL(blob);
        return;
      } catch {
        // Fallback to object URL
      }
    }
    try {
      resolve(URL.createObjectURL(blob));
    } catch {
      resolve(`local-edited://${encodeURIComponent(fileName)}`);
    }
  });
}

/**
 * Saves an edited PDF as a new immutable version on an existing order.
 * Preserves V1 originals and locked order totals.
 */
export async function saveEditedPdfToOrderClient(params: {
  order: PrintOrder;
  pdfBytes: Uint8Array;
  fileName: string;
  trackingToken?: string | null;
  actorRole: "OWNER" | "ADMIN" | "CUSTOMER";
  allowCustomerPostAcceptEdits?: boolean;
  pageSelection?: "ALL" | "CUSTOM";
  customPageRange?: string;
  selectedPageCount?: number;
  setAsActivePrintSource?: boolean;
  operationsSummary?: string;
  existingVersions?: OrderFileVersion[];
}): Promise<SaveOrderPdfResult> {
  const {
    order,
    pdfBytes,
    fileName,
    trackingToken,
    actorRole,
    allowCustomerPostAcceptEdits = false,
    pageSelection,
    customPageRange,
    selectedPageCount,
    setAsActivePrintSource = false,
    operationsSummary,
    existingVersions = [],
  } = params;

  const effectiveToken = trackingToken || getTrackingTokenForOrder(order);
  const safeName = fileName.toLowerCase().endsWith(".pdf")
    ? fileName
    : `${fileName}.pdf`;

  const formData = new FormData();
  formData.append(
    "file",
    new File([toExactArrayBuffer(pdfBytes)], safeName, {
      type: "application/pdf",
    })
  );
  if (effectiveToken) formData.append("trackingToken", effectiveToken);
  if (pageSelection) formData.append("pageSelection", pageSelection);
  if (typeof customPageRange === "string") {
    formData.append("customPageRange", customPageRange);
  }
  if (typeof selectedPageCount === "number" && selectedPageCount > 0) {
    formData.append("selectedPageCount", String(selectedPageCount));
  }
  formData.append(
    "setAsActivePrintSource",
    setAsActivePrintSource ? "true" : "false"
  );
  if (operationsSummary) {
    formData.append("operationsSummary", operationsSummary);
  }

  const STRICT_POLICY_OR_VALIDATION_CODES = new Set([
    "POST_ACCEPT_EDIT_LOCKED",
    "EDIT_NOT_PERMITTED",
    "ORDER_CLOSED",
    "DOCUMENTS_PURGED",
    "FORBIDDEN",
    "FORBIDDEN_OWNER_ONLY",
    "FORBIDDEN_CUSTOMER_ONLY",
    "UNAUTHORIZED",
    "ENCRYPTED_PDF",
    "CORRUPTED_PDF",
    "INVALID_PAGE_COUNT",
    "EMPTY_FILE",
    "FILE_TOO_LARGE",
    "UNSUPPORTED_FILE_TYPE",
    "MISSING_FILE",
    "INVALID_FORM_DATA",
  ]);

  let res: Response;
  let networkFailed = false;
  try {
    res = await fetch(
      `/api/orders/${encodeURIComponent(order.id)}/editor/save`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: effectiveToken
          ? { "x-tracking-token": effectiveToken }
          : undefined,
        body: formData,
      }
    );
  } catch {
    networkFailed = true;
    res = new Response(
      JSON.stringify({
        error: "Network error",
        code: "DB_UNAVAILABLE",
        clientFallbackAllowed: true,
      }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    );
  }

  interface SaveApiPayload {
    success?: boolean;
    error?: string;
    code?: string;
    clientFallbackAllowed?: boolean;
    order?: Partial<PrintOrder>;
    fileVersion?: OrderFileVersion;
    activity?: OrderActivityEvent;
  }

  let payload: SaveApiPayload | null = null;

  try {
    const rawText = await res.text();
    payload = rawText ? (JSON.parse(rawText) as SaveApiPayload) : null;
  } catch {
    payload = null;
  }

  if (res.ok && payload?.success && payload.fileVersion && payload.activity) {
    await saveOrderVersionBytesToIDB(
      order.id,
      payload.fileVersion.versionId,
      pdfBytes
    );
    return {
      order: payload.order || {},
      fileVersion: payload.fileVersion,
      activity: payload.activity,
      usedFallback: false,
    };
  }

  const isExplicitRejection = Boolean(
    payload?.code && STRICT_POLICY_OR_VALIDATION_CODES.has(payload.code)
  );
  const canUseLocalFallback =
    !isExplicitRejection &&
    (networkFailed ||
      Boolean(payload?.clientFallbackAllowed) ||
      res.status === 404 ||
      res.status === 500 ||
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504 ||
      payload === null);

  if (!canUseLocalFallback) {
    throw new Error(
      payload?.error || `Failed to save edited PDF to order (HTTP ${res.status}).`
    );
  }

  // Strictly enforce identical permission rules in local fallback mode
  const perm =
    actorRole === "CUSTOMER"
      ? resolveCustomerOrderEditPermission(order, allowCustomerPostAcceptEdits)
      : resolveOwnerOrderEditPermission(order);

  if (!perm.allowed) {
    throw new Error(perm.reason);
  }

  const inspected = await inspectPdfSource({
    fileName: safeName,
    bytes: pdfBytes,
  });

  const baseline =
    existingVersions.length > 0
      ? existingVersions
      : buildBaselineVersions(order);
  const maxVersionNumber = baseline.reduce(
    (max, v) => Math.max(max, v.versionNumber || 1),
    1
  );
  const nextVersionNumber = maxVersionNumber + 1;
  const versionId = `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const storagePath = buildVersionStoragePath(order.id, versionId, safeName);
  const localUrl = await bytesToLocalPreviewUrl(pdfBytes, safeName);

  const promoteToActive =
    setAsActivePrintSource ||
    actorRole === "OWNER" ||
    actorRole === "ADMIN" ||
    order.status !== "ACCEPTED";

  const newVersion: OrderFileVersion = {
    versionId,
    versionNumber: nextVersionNumber,
    label: `V${nextVersionNumber}`,
    fileId: `ed_${sanitizeStorageFilename(safeName)}_${Date.now()}`,
    fileName: safeName,
    storagePath,
    fileUrl: localUrl,
    mimeType: "application/pdf",
    fileSize: pdfBytes.byteLength,
    pageCount: inspected.sourceDoc.pageCount,
    uploadedBy: actorRole === "CUSTOMER" ? order.customerId || "customer" : "shop_owner",
    uploadedByRole: actorRole === "CUSTOMER" ? "CUSTOMER" : "OWNER",
    uploadedAt: now,
    issueId: order.activeIssueId || null,
    reviewStatus: promoteToActive ? "APPROVED" : "PENDING_REVIEW",
    isActivePrintSource: promoteToActive,
  };

  const nextPrintSettings = {
    paperSize: order.printSettings?.paperSize || "A4",
    colorMode: order.printSettings?.colorMode || "BW",
    sides: order.printSettings?.sides || "SINGLE",
    orientation: "AUTO" as const,
    copies: order.printSettings?.copies || 1,
    pageSelection:
      pageSelection || order.printSettings?.pageSelection || "ALL",
    customPageRange:
      pageSelection === "CUSTOM"
        ? customPageRange || ""
        : pageSelection === "ALL"
          ? ""
          : order.printSettings?.customPageRange,
    selectedPageCount:
      selectedPageCount ||
      (pageSelection === "ALL"
        ? inspected.sourceDoc.pageCount
        : order.printSettings?.selectedPageCount || inspected.sourceDoc.pageCount),
  };

  const updatedOrderPatch: Partial<PrintOrder> = {
    editingStatus: "EDITED",
    editedPageCount: inspected.sourceDoc.pageCount,
    printSettings: nextPrintSettings,
    lastIssueUpdatedAt: now,
    ...(promoteToActive ? { activePrintVersionId: versionId } : {}),
  };

  const activity: OrderActivityEvent = {
    activityId: `act_${Date.now()}_ed_${Math.random().toString(36).slice(2, 6)}`,
    orderId: order.id,
    actionType: promoteToActive
      ? "FILE_VERSION_APPROVED"
      : "CORRECTED_FILE_UPLOADED",
    actorRole,
    actorId: actorRole === "CUSTOMER" ? order.customerId || "customer" : "shop_owner",
    actorName:
      actorRole === "CUSTOMER" ? order.customerName || "Customer" : "Shop Owner",
    timestamp: now,
    message: `${actorRole === "CUSTOMER" ? "Customer" : "Shop owner"} saved edited PDF "${safeName}" (${newVersion.label}, ${inspected.sourceDoc.pageCount} pages)${operationsSummary ? ` — ${operationsSummary}` : ""}.`,
    fileName: safeName,
    versionLabel: newVersion.label,
    storagePath,
  };

  await saveOrderVersionBytesToIDB(order.id, versionId, pdfBytes);
  recordLocalEditedFileVersion(order, newVersion, activity);

  // Sync updated order metadata into cached printflow_orders cleanly as well
  if (typeof window !== "undefined") {
    try {
      const rawOrders = localStorage.getItem("printflow_orders");
      if (rawOrders) {
        const parsed = JSON.parse(rawOrders) as PrintOrder[];
        if (Array.isArray(parsed)) {
          const nextOrders = parsed.map((o) =>
            o.id === order.id ? { ...o, ...updatedOrderPatch } : o
          );
          localStorage.setItem("printflow_orders", JSON.stringify(nextOrders));
        }
      }
    } catch {
      // Ignore storage quota / parse issues
    }
  }

  return {
    order: updatedOrderPatch,
    fileVersion: newVersion,
    activity,
    usedFallback: true,
  };
}

/**
 * Triggers a browser download for raw binary bytes cleanly.
 */
export function triggerBytesDownload(
  bytes: Uint8Array,
  fileName: string,
  mimeType = "application/pdf"
): void {
  const blob = new Blob([toExactArrayBuffer(bytes)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
