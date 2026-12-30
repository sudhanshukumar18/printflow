"use client";

import { resolveStorageDownloadUrl } from "./storage-service";
import { getLocalIssuesBundle, resolveAuthorizedAssetUrl } from "./issue-client";
import { getOrderVersionBytesFromIDB } from "./editor-storage";
import type {
  BatchZipOrderInput,
  SmartPrintInputFile,
  SmartPrintOptions,
  SmartPrintSkippedFileInfo,
} from "./smart-print-engine";
import type { OrderFile, OrderItem, Orientation, PrintOrder } from "./types";

export interface SmartPrintClientResult {
  blob: Blob;
  blobUrl: string;
  fileName: string;
  totalOutputPages: number;
  totalPagesPerCopy: number;
  copies: number;
  appliedOrientation: Orientation;
  appliedPageRange: string;
  warnings: string[];
  skippedFiles: SmartPrintSkippedFileInfo[];
  source: "server" | "client";
}

export interface BatchZipClientResult {
  blob: Blob;
  fileName: string;
  includedCount: number;
  failedOrders: { orderNumber: string; error: string }[];
  totalPdfPages: number;
}

export class SmartPrintClientError extends Error {
  code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "SmartPrintClientError";
    this.code = code;
  }
}

function parseJsonHeader<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(decodeURIComponent(raw)) as T;
  } catch {
    return fallback;
  }
}

function parseFilenameFromDisposition(
  header: string | null,
  fallback: string
): string {
  if (!header) return fallback;
  const match = header.match(/filename="?([^"]+)"?/i);
  return match?.[1] || fallback;
}

async function fetchFileBytesOnClient(
  file: OrderFile,
  order?: PrintOrder
): Promise<Uint8Array | null> {
  if (order && (file.storagePath?.includes("/versions/") || file.fileUrl?.startsWith("/api/orders/"))) {
    const authUrl = await resolveAuthorizedAssetUrl({
      order,
      storagePath: file.storagePath,
      fileUrl: file.fileUrl,
    });
    if (authUrl) {
      try {
        const res = await fetch(authUrl);
        if (res.ok) {
          return new Uint8Array(await res.arrayBuffer());
        }
      } catch {
        // Continue to fallback
      }
    }
  }

  // 1. Prefer resolving a fresh signed URL from Firebase Storage via the existing secure helper
  if (file.storagePath) {
    const resolvedUrl = await resolveStorageDownloadUrl(file.storagePath);
    if (resolvedUrl) {
      try {
        const res = await fetch(resolvedUrl);
        if (res.ok) {
          return new Uint8Array(await res.arrayBuffer());
        }
      } catch (err) {
        console.warn(
          `[SmartPrint Client] Fetch via resolved storage URL failed for ${file.fileName}:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    }
  }

  // 2. Fallback to stored fileUrl (data URI, local blob URI, or direct download URL)
  if (file.fileUrl) {
    try {
      const res = await fetch(file.fileUrl);
      if (res.ok) {
        return new Uint8Array(await res.arrayBuffer());
      }
    } catch (err) {
      console.warn(
        `[SmartPrint Client] Fetch via fileUrl failed for ${file.fileName}:`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  return null;
}

async function buildSingleOrderClientSide(params: {
  order: PrintOrder;
  items: OrderItem[];
  overrides?: {
    pageSelection?: "ALL" | "CUSTOM";
    customPageRange?: string;
    orientation?: Orientation;
    copies?: number;
    fallbackToAllOnInvalidRange?: boolean;
  };
}) {
  const { order, items, overrides } = params;

  if (order.documentPurged) {
    throw new SmartPrintClientError(
      "Documents for this order have already been purged per retention policy.",
      "FILE_NOT_FOUND"
    );
  }

  let sourceFiles: OrderFile[] =
    order.files && order.files.length > 0
      ? order.files
      : items.map((item, idx) => ({
          fileId: item.documentId || `${order.id}_item_${idx}`,
          fileName: item.documentName,
          fileType: item.mimeType,
          pageCount: item.pageCount || 1,
          fileSize: item.fileSize || 0,
        }));

  if (order.activePrintVersionId) {
    const localBundle = getLocalIssuesBundle(order);
    const activeVer = localBundle.fileVersions.find(
      (v) => v.versionId === order.activePrintVersionId && v.isActivePrintSource
    );
    if (activeVer) {
      sourceFiles = [
        {
          fileId: activeVer.fileId,
          fileName: activeVer.fileName,
          fileType: activeVer.mimeType,
          storagePath: activeVer.storagePath,
          fileUrl: activeVer.fileUrl,
          pageCount: activeVer.pageCount || 1,
          fileSize: activeVer.fileSize || 0,
        },
      ];
    }
  }

  if (sourceFiles.length === 0) {
    throw new SmartPrintClientError(
      "No files found for this order.",
      "FILE_NOT_FOUND"
    );
  }

  const inputFiles: SmartPrintInputFile[] = [];
  for (const file of sourceFiles) {
    let bytes: Uint8Array | null = null;
    if (order.activePrintVersionId) {
      bytes = await getOrderVersionBytesFromIDB(
        order.id,
        order.activePrintVersionId
      );
    }
    if (!bytes) {
      bytes = await fetchFileBytesOnClient(file, order);
    }
    if (!bytes) continue;

    const matchedItem = items.find(
      (it) => it.documentId === file.fileId || it.documentName === file.fileName
    );
    const hasOverride =
      overrides?.pageSelection !== undefined ||
      overrides?.customPageRange !== undefined;

    const effectiveSelection = hasOverride
      ? overrides?.pageSelection
      : order.printSettings?.pageSelection || "ALL";
    const effectiveRange = hasOverride
      ? overrides?.customPageRange
      : effectiveSelection === "CUSTOM"
        ? order.printSettings?.customPageRange ?? matchedItem?.selectedPages
        : undefined;

    inputFiles.push({
      fileName: file.fileName,
      mimeType: file.fileType || matchedItem?.mimeType,
      bytes,
      pageSelection: effectiveSelection,
      customPageRange: effectiveRange,
    });
  }

  if (inputFiles.length === 0) {
    throw new SmartPrintClientError(
      "Could not download original PDF bytes from Firebase Storage. Check Firebase Storage CORS or network connection.",
      "FILE_NOT_FOUND"
    );
  }

  const primaryItem = items[0];
  const options: SmartPrintOptions = {
    orderNumber: order.orderNumber || order.id,
    customerName: order.customerName,
    paperSize: order.printSettings?.paperSize || primaryItem?.paperSize || "A4",
    colorMode: order.printSettings?.colorMode || primaryItem?.colorMode || "BW",
    sides: order.printSettings?.sides || primaryItem?.sides || "SINGLE",
    orientation:
      overrides?.orientation ||
      order.printSettings?.orientation ||
      primaryItem?.orientation ||
      "AUTO",
    copies:
      overrides?.copies ??
      order.printSettings?.copies ??
      primaryItem?.copies ??
      1,
    pageSelection:
      overrides?.pageSelection || order.printSettings?.pageSelection || "ALL",
    customPageRange:
      overrides?.customPageRange !== undefined
        ? overrides.customPageRange
        : order.printSettings?.customPageRange,
    fallbackToAllOnInvalidRange: overrides?.fallbackToAllOnInvalidRange,
  };

  try {
    const { buildPrintReadyPdf } = await import("./smart-print-engine");
    return await buildPrintReadyPdf(inputFiles, options);
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "SmartPrintError") {
      throw new SmartPrintClientError(
        err.message,
        (err as Error & { code?: string }).code
      );
    }
    throw err;
  }
}

/**
 * Generates a Print-Ready PDF for a single order.
 * Prefers the authenticated server Smart Print API (avoids browser CORS and enforces shop ownership)
 * and transparently falls back to client-side processing only when the server is unavailable or local-only.
 */
export async function prepareSingleOrderPrintReadyPdf(params: {
  order: PrintOrder;
  items: OrderItem[];
  overrides?: {
    pageSelection?: "ALL" | "CUSTOM";
    customPageRange?: string;
    orientation?: Orientation;
    copies?: number;
    fallbackToAllOnInvalidRange?: boolean;
  };
}): Promise<SmartPrintClientResult> {
  const { order, items, overrides } = params;

  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/smart-print`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(overrides || {}),
    });

    if (res.ok) {
      const blob = await res.blob();
      const fileName = parseFilenameFromDisposition(
        res.headers.get("Content-Disposition"),
        `PrintFlow-${order.orderNumber}-PRINT-READY.pdf`
      );
      const totalOutputPages = Number(
        res.headers.get("X-PrintFlow-Output-Pages") || "1"
      );
      const totalPagesPerCopy = Number(
        res.headers.get("X-PrintFlow-Per-Copy-Pages") || "1"
      );
      const copies = Number(res.headers.get("X-PrintFlow-Copies") || "1");
      const appliedOrientation = (res.headers.get("X-PrintFlow-Orientation") ||
        order.printSettings?.orientation ||
        "AUTO") as Orientation;
      const appliedPageRange = decodeURIComponent(
        res.headers.get("X-PrintFlow-Page-Range") || "ALL"
      );
      const warnings = parseJsonHeader<string[]>(
        res.headers.get("X-PrintFlow-Warnings"),
        []
      );
      const skippedFiles = parseJsonHeader<SmartPrintSkippedFileInfo[]>(
        res.headers.get("X-PrintFlow-Skipped"),
        []
      );

      return {
        blob,
        blobUrl: URL.createObjectURL(blob),
        fileName,
        totalOutputPages,
        totalPagesPerCopy,
        copies,
        appliedOrientation,
        appliedPageRange,
        warnings,
        skippedFiles,
        source: "server",
      };
    }

    let errPayload: {
      error?: string;
      code?: string;
      clientFallbackAllowed?: boolean;
    } = {};
    try {
      errPayload = await res.json();
    } catch {
      // Non-JSON response
    }

    // Do NOT bypass real auth or PDF/page-range validation errors
    if (
      res.status === 401 ||
      res.status === 403 ||
      res.status === 410 ||
      res.status === 422 ||
      !errPayload.clientFallbackAllowed
    ) {
      throw new SmartPrintClientError(
        errPayload.error || `Failed to prepare Print-Ready PDF (HTTP ${res.status})`,
        errPayload.code
      );
    }
  } catch (err: unknown) {
    if (err instanceof SmartPrintClientError) {
      throw err;
    }
    // Network errors fall through to client-side fallback
  }

  const built = await buildSingleOrderClientSide({ order, items, overrides });
  const blob = new Blob([new Uint8Array(built.pdfBytes)], {
    type: "application/pdf",
  });
  return {
    blob,
    blobUrl: URL.createObjectURL(blob),
    fileName: built.fileName,
    totalOutputPages: built.totalOutputPages,
    totalPagesPerCopy: built.totalPagesPerCopy,
    copies: built.copies,
    appliedOrientation: built.appliedOrientation,
    appliedPageRange: built.appliedPageRange,
    warnings: built.warnings,
    skippedFiles: built.skippedFiles,
    source: "client",
  };
}

/**
 * Packages multiple orders' normalized Print-Ready PDFs into a single ZIP archive.
 */
export async function prepareBatchOrdersPrintZip(params: {
  orders: PrintOrder[];
  getOrderItems: (orderId: string) => OrderItem[];
  fallbackToAllOnInvalidRange?: boolean;
  onProgress?: (completed: number, total: number, currentOrderNumber: string) => void;
}): Promise<BatchZipClientResult> {
  const {
    orders,
    getOrderItems,
    fallbackToAllOnInvalidRange = false,
    onProgress,
  } = params;

  if (orders.length === 0) {
    throw new SmartPrintClientError("Select at least one order to download as ZIP.");
  }

  // Try server batch endpoint first
  try {
    onProgress?.(0, orders.length, orders[0].orderNumber);
    const res = await fetch("/api/orders/batch-print-zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderIds: orders.map((o) => o.id),
        fallbackToAllOnInvalidRange,
      }),
    });

    if (res.ok) {
      const blob = await res.blob();
      const fileName = parseFilenameFromDisposition(
        res.headers.get("Content-Disposition"),
        "PrintFlow-SmartPrint-Batch.zip"
      );
      const includedCount = Number(
        res.headers.get("X-PrintFlow-Batch-Included") || "0"
      );
      const failedOrders = parseJsonHeader<{ orderNumber: string; error: string }[]>(
        res.headers.get("X-PrintFlow-Batch-Failed"),
        []
      );
      const totalPdfPages = Number(
        res.headers.get("X-PrintFlow-Batch-Pages") || "0"
      );
      onProgress?.(orders.length, orders.length, orders[orders.length - 1].orderNumber);
      return {
        blob,
        fileName,
        includedCount,
        failedOrders,
        totalPdfPages,
      };
    }

    let errPayload: { error?: string; clientFallbackAllowed?: boolean } = {};
    try {
      errPayload = await res.json();
    } catch {
      // Ignore
    }

    if (
      res.status === 401 ||
      res.status === 403 ||
      res.status === 400 ||
      !errPayload.clientFallbackAllowed
    ) {
      throw new SmartPrintClientError(
        errPayload.error || `Batch ZIP failed (HTTP ${res.status})`
      );
    }
  } catch (err: unknown) {
    if (err instanceof SmartPrintClientError) throw err;
  }

  // Client fallback for local/dev mode
  const batchInputs: BatchZipOrderInput[] = [];
  for (let i = 0; i < orders.length; i++) {
    const order = orders[i];
    onProgress?.(i, orders.length, order.orderNumber);
    try {
      const result = await buildSingleOrderClientSide({
        order,
        items: getOrderItems(order.id),
        overrides: { fallbackToAllOnInvalidRange },
      });
      batchInputs.push({ order, result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      batchInputs.push({ order, error: msg });
    }
  }
  onProgress?.(orders.length, orders.length, orders[orders.length - 1].orderNumber);

  const { buildBatchPrintZip } = await import("./smart-print-engine");
  const zipResult = await buildBatchPrintZip(batchInputs);
  const blob = new Blob([new Uint8Array(zipResult.zipBytes)], {
    type: "application/zip",
  });

  return {
    blob,
    fileName: zipResult.fileName,
    includedCount: zipResult.includedOrders.length,
    failedOrders: zipResult.failedOrders,
    totalPdfPages: zipResult.totalPdfPages,
  };
}

/**
 * Triggers a clean browser file download for a generated Blob.
 */
export function downloadGeneratedBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Opens a generated Print-Ready PDF in a browser print tab/window.
 */
export function openPrintReadyPdfTab(blobUrl: string): boolean {
  const win = window.open(blobUrl, "_blank");
  if (!win) return false;
  try {
    win.focus();
  } catch {
    // Ignore focus restrictions
  }
  return true;
}
