"use client";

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
} from "./issue-logic";
import { uploadDocumentToStorage, resolveStorageDownloadUrl } from "./storage-service";
import type {
  IssueAttachment,
  IssueCategory,
  OrderActivityEvent,
  OrderFileVersion,
  OrderIssue,
  PrintOrder,
} from "./types";

const LOCAL_ISSUES_KEY = "printflow_order_issues";
const LOCAL_VERSIONS_KEY = "printflow_file_versions";
const LOCAL_ACTIVITY_KEY = "printflow_order_activity";

export interface OrderIssuesBundle {
  order?: Partial<PrintOrder>;
  issues: OrderIssue[];
  fileVersions: OrderFileVersion[];
  activity: OrderActivityEvent[];
}

export class IssueClientError extends Error {
  statusCode: number;
  code?: string;

  constructor(message: string, statusCode = 400, code?: string) {
    super(message);
    this.name = "IssueClientError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function getTrackingTokenForOrder(order?: Partial<PrintOrder> | null): string | null {
  if (typeof window === "undefined" || !order) return order?.trackingToken || null;
  try {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get("token");
    if (urlToken) return urlToken;

    const tokenMapRaw = localStorage.getItem("printflow_tracking_tokens");
    if (tokenMapRaw) {
      const tokenMap = JSON.parse(tokenMapRaw) as Record<string, string>;
      if (order.id && tokenMap[order.id]) return tokenMap[order.id];
      if (order.orderNumber && tokenMap[order.orderNumber]) {
        return tokenMap[order.orderNumber];
      }
    }

    if (order.orderNumber) {
      const guestTok = localStorage.getItem(
        `printflow_guest_token_${order.orderNumber}`
      );
      if (guestTok) return guestTok;
    }
  } catch {
    // Ignore storage access errors
  }
  return order.trackingToken || null;
}

function readLocalMap<T>(key: string): Record<string, T[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, T[]>) : {};
  } catch {
    return {};
  }
}

function writeLocalList<T>(key: string, orderId: string, list: T[]): void {
  if (typeof window === "undefined") return;
  try {
    const map = readLocalMap<T>(key);
    map[orderId] = list;
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalIssuesBundle(order: PrintOrder): OrderIssuesBundle {
  const issues = (readLocalMap<OrderIssue>(LOCAL_ISSUES_KEY)[order.id] || []).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const storedVersions = readLocalMap<OrderFileVersion>(LOCAL_VERSIONS_KEY)[order.id] || [];
  const fileVersions = (
    storedVersions.length > 0 ? storedVersions : buildBaselineVersions(order)
  ).sort((a, b) => a.versionNumber - b.versionNumber);

  const storedActivity = readLocalMap<OrderActivityEvent>(LOCAL_ACTIVITY_KEY)[order.id] || [];
  const baseActivity = buildBaselineActivity(order);
  const map = new Map<string, OrderActivityEvent>();
  baseActivity.forEach((ev) => map.set(ev.activityId, ev));
  storedActivity.forEach((ev) => map.set(ev.activityId, ev));
  const activity = Array.from(map.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  return { order, issues, fileVersions, activity };
}

function saveLocalIssuesBundle(orderId: string, bundle: OrderIssuesBundle): void {
  writeLocalList(LOCAL_ISSUES_KEY, orderId, bundle.issues);
  writeLocalList(LOCAL_VERSIONS_KEY, orderId, bundle.fileVersions);
  writeLocalList(LOCAL_ACTIVITY_KEY, orderId, bundle.activity);
}

/**
 * Persists a locally edited PDF version into the localStorage version/activity store
 * so Smart Print and Order Details resolve the active edited PDF in offline/dev mode.
 */
export function recordLocalEditedFileVersion(
  order: PrintOrder,
  newVersion: OrderFileVersion,
  activity: OrderActivityEvent
): void {
  const existing = getLocalIssuesBundle(order);
  const nextVersions = existing.fileVersions
    .filter((v) => v.versionId !== newVersion.versionId)
    .map((v) =>
      newVersion.isActivePrintSource ? { ...v, isActivePrintSource: false } : v
    );
  nextVersions.push(newVersion);

  const nextActivity = [
    ...existing.activity.filter((a) => a.activityId !== activity.activityId),
    activity,
  ];

  saveLocalIssuesBundle(order.id, {
    ...existing,
    fileVersions: nextVersions,
    activity: nextActivity,
  });
}

/**
 * Fetches issues, file versions, and activity log for an order.
 * Merges server results cleanly and falls back to local storage only when Admin DB is unavailable.
 */
export async function fetchOrderIssuesBundle(
  order: PrintOrder
): Promise<OrderIssuesBundle> {
  const token = getTrackingTokenForOrder(order);
  try {
    const res = await fetch(
      `/api/orders/${encodeURIComponent(order.id)}/issues${
        token ? `?token=${encodeURIComponent(token)}` : ""
      }`,
      {
        method: "GET",
        headers: token ? { "x-tracking-token": token } : undefined,
        cache: "no-store",
      }
    );

    if (res.ok) {
      const data = (await res.json()) as OrderIssuesBundle & { success: boolean };
      const bundle: OrderIssuesBundle = {
        order: data.order,
        issues: data.issues || [],
        fileVersions: data.fileVersions || buildBaselineVersions(order),
        activity: data.activity || buildBaselineActivity(order),
      };
      saveLocalIssuesBundle(order.id, bundle);
      return bundle;
    }

    const errData = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      clientFallbackAllowed?: boolean;
    };

    if (!errData.clientFallbackAllowed) {
      throw new IssueClientError(
        errData.error || `Failed to load order issues (${res.status})`,
        res.status,
        errData.code
      );
    }
  } catch (err) {
    if (err instanceof IssueClientError) throw err;
  }

  return getLocalIssuesBundle(order);
}

/**
 * Owner creates a Quick Issue / Request Customer Action on an order.
 */
export async function createOrderIssueClient(params: {
  order: PrintOrder;
  type: string;
  category: IssueCategory;
  title: string;
  message: string;
  ownerId: string;
  ownerName?: string;
}): Promise<{
  order: PrintOrder;
  issue: OrderIssue;
  fileVersions: OrderFileVersion[];
  activities: OrderActivityEvent[];
}> {
  const { order, type, category, title, message, ownerId, ownerName } = params;

  try {
    const res = await fetch(
      `/api/orders/${encodeURIComponent(order.id)}/issues`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, category, title, message }),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const current = getLocalIssuesBundle(order);
      saveLocalIssuesBundle(order.id, {
        order: data.order,
        issues: [data.issue, ...current.issues.filter((i) => i.issueId !== data.issue.issueId)],
        fileVersions: data.fileVersions || current.fileVersions,
        activity: [...current.activity, ...(data.activities || [])],
      });
      return data;
    }

    const errData = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      clientFallbackAllowed?: boolean;
    };

    if (!errData.clientFallbackAllowed) {
      throw new IssueClientError(
        errData.error || `Failed to create issue (${res.status})`,
        res.status,
        errData.code
      );
    }
  } catch (err) {
    if (err instanceof IssueClientError) throw err;
  }

  // Local dev fallback when Admin DB is unconfigured
  const bundle = getLocalIssuesBundle(order);
  try {
    const outcome = applyCreateIssue({
      order,
      existingIssues: bundle.issues,
      existingVersions: bundle.fileVersions,
      type,
      category,
      title,
      message,
      createdBy: ownerId,
      actorName: ownerName || "Shop Owner",
    });

    const updatedIssues = bundle.issues.map((i) =>
      outcome.supersededIssue && i.issueId === outcome.supersededIssue.issueId
        ? outcome.supersededIssue
        : i
    );
    const nextBundle: OrderIssuesBundle = {
      order: outcome.updatedOrder,
      issues: [outcome.newIssue, ...updatedIssues],
      fileVersions:
        bundle.fileVersions.length > 0
          ? bundle.fileVersions
          : outcome.initializedVersions,
      activity: [...bundle.activity, ...outcome.newActivities],
    };
    saveLocalIssuesBundle(order.id, nextBundle);

    return {
      order: outcome.updatedOrder,
      issue: outcome.newIssue,
      fileVersions: nextBundle.fileVersions,
      activities: outcome.newActivities,
    };
  } catch (err) {
    if (err instanceof IssueOperationError) {
      throw new IssueClientError(err.message, err.statusCode, err.code);
    }
    throw err;
  }
}

/**
 * Uploads a corrected print file or payment proof screenshot with real XHR progress reporting
 * and graceful cancellation/error handling.
 */
export async function uploadIssueAttachmentClient(params: {
  order: PrintOrder;
  issueId: string;
  file: File;
  kind: "CORRECTED_FILE" | "PAYMENT_PROOF";
  pageCount?: number;
  customerId: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<{
  attachment: IssueAttachment;
  fileVersion?: OrderFileVersion;
  issue: OrderIssue;
  order: Partial<PrintOrder>;
  activity: OrderActivityEvent;
}> {
  const {
    order,
    issueId,
    file,
    kind,
    pageCount = 1,
    customerId,
    onProgress,
    signal,
  } = params;

  // Immediate client-side preflight validation (size + MIME + PDF/image magic bytes)
  const preBytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  validateIssueFileUpload({
    fileName: file.name,
    mimeType: file.type,
    fileSize: file.size,
    bytes: preBytes,
    kind,
  });

  const token = getTrackingTokenForOrder(order);

  const serverResult = await new Promise<{
    ok: boolean;
    status: number;
    data: Record<string, unknown>;
  }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/api/orders/${encodeURIComponent(order.id)}/issues/${encodeURIComponent(issueId)}/upload`
    );
    if (token) {
      xhr.setRequestHeader("x-tracking-token", token);
    }

    const abortHandler = () => {
      xhr.abort();
      reject(new IssueClientError("Upload cancelled.", 499, "ABORTED"));
    };
    if (signal) {
      if (signal.aborted) {
        abortHandler();
        return;
      }
      signal.addEventListener("abort", abortHandler, { once: true });
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        const pct = Math.min(95, Math.round((ev.loaded / ev.total) * 95));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener("abort", abortHandler);
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(xhr.responseText || "{}");
      } catch {
        // Ignore parse failures
      }
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        data: parsed,
      });
    };

    xhr.onerror = () => {
      signal?.removeEventListener("abort", abortHandler);
      reject(
        new IssueClientError(
          "Upload interrupted by network error. Please retry.",
          0,
          "NETWORK_ERROR"
        )
      );
    };

    xhr.ontimeout = () => {
      signal?.removeEventListener("abort", abortHandler);
      reject(
        new IssueClientError(
          "Upload timed out. Check your connection and retry.",
          408,
          "TIMEOUT"
        )
      );
    };

    const formData = new FormData();
    formData.append("file", file);
    formData.append("kind", kind);
    formData.append("pageCount", String(pageCount));
    if (token) formData.append("trackingToken", token);

    xhr.timeout = 120_000;
    xhr.send(formData);
  });

  if (serverResult.ok) {
    onProgress?.(100);
    const typed = serverResult.data as unknown as {
      attachment: IssueAttachment;
      fileVersion?: OrderFileVersion;
      issue: OrderIssue;
      order: Partial<PrintOrder>;
      activity: OrderActivityEvent;
    };
    const bundle = getLocalIssuesBundle(order);
    const updatedIssues = bundle.issues.map((i) =>
      i.issueId === typed.issue.issueId ? typed.issue : i
    );
    const updatedVersions = typed.fileVersion
      ? [...bundle.fileVersions, typed.fileVersion]
      : bundle.fileVersions;
    saveLocalIssuesBundle(order.id, {
      order: typed.order,
      issues: updatedIssues,
      fileVersions: updatedVersions,
      activity: [...bundle.activity, typed.activity],
    });
    return typed;
  }

  if (!serverResult.data.clientFallbackAllowed) {
    throw new IssueClientError(
      String(serverResult.data.error || `Upload failed (${serverResult.status})`),
      serverResult.status,
      typeof serverResult.data.code === "string"
        ? serverResult.data.code
        : undefined
    );
  }

  // Local dev fallback when Admin Storage is unavailable
  const uploaded = await uploadDocumentToStorage(
    order.orderNumber,
    file,
    onProgress
  );
  onProgress?.(100);

  const bundle = getLocalIssuesBundle(order);
  const targetIssue = bundle.issues.find((i) => i.issueId === issueId);
  if (!targetIssue) {
    throw new IssueClientError("Issue not found", 404, "ISSUE_NOT_FOUND");
  }

  const now = new Date().toISOString();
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
      ? buildVersionStoragePath(order.id, versionId!, file.name)
      : buildPaymentProofStoragePath(order.id, proofId!, file.name);

  const attachment: IssueAttachment = {
    attachmentId,
    kind,
    fileName: file.name,
    storagePath,
    fileUrl: uploaded.downloadUrl,
    mimeType: file.type || "application/pdf",
    fileSize: file.size,
    pageCount: kind === "CORRECTED_FILE" ? Math.max(1, pageCount) : undefined,
    versionId,
    uploadedAt: now,
  };

  const outcome = applyCustomerAttachmentUpload({
    order,
    issue: targetIssue,
    existingVersions: bundle.fileVersions,
    attachment,
    customerId,
    customerName: order.customerName || "Customer",
    now,
  });

  const nextIssues = bundle.issues.map((i) =>
    i.issueId === outcome.updatedIssue.issueId ? outcome.updatedIssue : i
  );
  const nextVersions = outcome.newVersion
    ? [
        ...(bundle.fileVersions.length > 0
          ? bundle.fileVersions
          : outcome.initializedVersions),
        outcome.newVersion,
      ]
    : bundle.fileVersions;

  saveLocalIssuesBundle(order.id, {
    order: outcome.updatedOrder,
    issues: nextIssues,
    fileVersions: nextVersions,
    activity: [...bundle.activity, outcome.newActivity],
  });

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
    order: outcome.updatedOrder,
    activity: outcome.newActivity,
  };
}

/**
 * Customer submits text response / UTR / uploaded attachments to mark issue CUSTOMER_RESPONDED.
 */
export async function submitCustomerResponseClient(params: {
  order: PrintOrder;
  issueId: string;
  message?: string;
  upiRefNumber?: string;
  attachments?: IssueAttachment[];
  expectedVersion?: number;
  customerId: string;
}): Promise<{
  order: Partial<PrintOrder>;
  issue: OrderIssue;
  activity: OrderActivityEvent;
}> {
  const {
    order,
    issueId,
    message,
    upiRefNumber,
    attachments,
    expectedVersion,
    customerId,
  } = params;
  const token = getTrackingTokenForOrder(order);

  try {
    const res = await fetch(
      `/api/orders/${encodeURIComponent(order.id)}/issues/${encodeURIComponent(issueId)}/respond`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "x-tracking-token": token } : {}),
        },
        body: JSON.stringify({
          trackingToken: token || undefined,
          message,
          upiRefNumber,
          attachments,
          expectedVersion,
        }),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const bundle = getLocalIssuesBundle(order);
      saveLocalIssuesBundle(order.id, {
        order: data.order,
        issues: bundle.issues.map((i) =>
          i.issueId === data.issue.issueId ? data.issue : i
        ),
        fileVersions: bundle.fileVersions,
        activity: [...bundle.activity, data.activity],
      });
      return data;
    }

    const errData = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      clientFallbackAllowed?: boolean;
    };

    if (!errData.clientFallbackAllowed) {
      throw new IssueClientError(
        errData.error || `Failed to submit response (${res.status})`,
        res.status,
        errData.code
      );
    }
  } catch (err) {
    if (err instanceof IssueClientError) throw err;
  }

  // Local dev fallback
  const bundle = getLocalIssuesBundle(order);
  const targetIssue = bundle.issues.find((i) => i.issueId === issueId);
  if (!targetIssue) {
    throw new IssueClientError("Issue not found", 404, "ISSUE_NOT_FOUND");
  }

  try {
    const outcome = applyCustomerRespond({
      order,
      issue: targetIssue,
      message,
      upiRefNumber,
      attachments,
      expectedVersion,
      respondedBy: customerId,
      actorName: order.customerName || "Customer",
    });

    saveLocalIssuesBundle(order.id, {
      order: outcome.updatedOrder,
      issues: bundle.issues.map((i) =>
        i.issueId === outcome.updatedIssue.issueId ? outcome.updatedIssue : i
      ),
      fileVersions: bundle.fileVersions,
      activity: [...bundle.activity, outcome.newActivity],
    });

    return {
      order: outcome.updatedOrder,
      issue: outcome.updatedIssue,
      activity: outcome.newActivity,
    };
  } catch (err) {
    if (err instanceof IssueOperationError) {
      throw new IssueClientError(err.message, err.statusCode, err.code);
    }
    throw err;
  }
}

/**
 * Owner reviews, approves a file version, resolves, or cancels an issue.
 */
export async function performOwnerIssueActionClient(params: {
  order: PrintOrder;
  issueId: string;
  action: OwnerIssueAction;
  versionId?: string;
  resolutionNote?: string;
  acceptOrder?: boolean;
  expectedVersion?: number;
  ownerId: string;
  ownerName?: string;
}): Promise<{
  order: PrintOrder;
  issue: OrderIssue;
  updatedVersions: OrderFileVersion[];
  activities: OrderActivityEvent[];
}> {
  const {
    order,
    issueId,
    action,
    versionId,
    resolutionNote,
    acceptOrder,
    expectedVersion,
    ownerId,
    ownerName,
  } = params;

  try {
    const res = await fetch(
      `/api/orders/${encodeURIComponent(order.id)}/issues/${encodeURIComponent(issueId)}/resolve`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          versionId,
          resolutionNote,
          acceptOrder,
          expectedVersion,
        }),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const bundle = getLocalIssuesBundle(order);
      const updatedMap = new Map<string, OrderFileVersion>();
      bundle.fileVersions.forEach((v) => updatedMap.set(v.versionId, v));
      (data.updatedVersions || []).forEach((v: OrderFileVersion) =>
        updatedMap.set(v.versionId, v)
      );

      saveLocalIssuesBundle(order.id, {
        order: data.order,
        issues: bundle.issues.map((i) =>
          i.issueId === data.issue.issueId ? data.issue : i
        ),
        fileVersions: Array.from(updatedMap.values()).sort(
          (a, b) => a.versionNumber - b.versionNumber
        ),
        activity: [...bundle.activity, ...(data.activities || [])],
      });

      return data;
    }

    const errData = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      clientFallbackAllowed?: boolean;
    };

    if (!errData.clientFallbackAllowed) {
      throw new IssueClientError(
        errData.error || `Failed to update issue (${res.status})`,
        res.status,
        errData.code
      );
    }
  } catch (err) {
    if (err instanceof IssueClientError) throw err;
  }

  // Local dev fallback
  const bundle = getLocalIssuesBundle(order);
  const targetIssue = bundle.issues.find((i) => i.issueId === issueId);
  if (!targetIssue) {
    throw new IssueClientError("Issue not found", 404, "ISSUE_NOT_FOUND");
  }

  try {
    const outcome = applyOwnerIssueAction({
      order,
      issue: targetIssue,
      existingVersions: bundle.fileVersions,
      action,
      versionId,
      resolutionNote,
      acceptOrder,
      expectedVersion,
      ownerId,
      actorName: ownerName || "Shop Owner",
    });

    const updatedMap = new Map<string, OrderFileVersion>();
    bundle.fileVersions.forEach((v) => updatedMap.set(v.versionId, v));
    outcome.updatedVersions.forEach((v) => updatedMap.set(v.versionId, v));

    saveLocalIssuesBundle(order.id, {
      order: outcome.updatedOrder,
      issues: bundle.issues.map((i) =>
        i.issueId === outcome.updatedIssue.issueId ? outcome.updatedIssue : i
      ),
      fileVersions: Array.from(updatedMap.values()).sort(
        (a, b) => a.versionNumber - b.versionNumber
      ),
      activity: [...bundle.activity, ...outcome.newActivities],
    });

    return {
      order: outcome.updatedOrder,
      issue: outcome.updatedIssue,
      updatedVersions: outcome.updatedVersions,
      activities: outcome.newActivities,
    };
  } catch (err) {
    if (err instanceof IssueOperationError) {
      throw new IssueClientError(err.message, err.statusCode, err.code);
    }
    throw err;
  }
}

/**
 * Resolves a preview or download URL for an order file, version, or payment proof.
 */
export async function resolveAuthorizedAssetUrl(params: {
  order: PrintOrder;
  storagePath?: string;
  fileUrl?: string;
  download?: boolean;
}): Promise<string | null> {
  const { order, storagePath, fileUrl, download = false } = params;

  if (fileUrl && (fileUrl.startsWith("data:") || fileUrl.startsWith("blob:"))) {
    return fileUrl;
  }

  const token = getTrackingTokenForOrder(order);

  if (fileUrl && fileUrl.startsWith("/api/orders/")) {
    const sep = fileUrl.includes("?") ? "&" : "?";
    const extras: string[] = [];
    if (download) extras.push("download=1");
    if (token && !fileUrl.includes("token=")) {
      extras.push(`token=${encodeURIComponent(token)}`);
    }
    return extras.length > 0 ? `${fileUrl}${sep}${extras.join("&")}` : fileUrl;
  }

  if (storagePath) {
    if (
      storagePath.includes("/versions/") ||
      storagePath.includes("/payment-proofs/")
    ) {
      const base = `/api/orders/${encodeURIComponent(order.id)}/files/view?storagePath=${encodeURIComponent(storagePath)}`;
      const extras: string[] = [];
      if (download) extras.push("download=1");
      if (token) extras.push(`token=${encodeURIComponent(token)}`);
      return extras.length > 0 ? `${base}&${extras.join("&")}` : base;
    }

    if (fileUrl) return fileUrl;
    const resolved = await resolveStorageDownloadUrl(storagePath);
    if (resolved) return resolved;
  }

  return fileUrl || null;
}
