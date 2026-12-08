import type {
  OrderFile,
  OrderFileVersion,
  OrderItem,
  Orientation,
  PrintOrder,
} from "../types";
import { getAdminDb, getAdminStorage } from "./firebase-admin";
import { verifyShopOwnership } from "./auth";
import {
  SmartPrintError,
  type SmartPrintInputFile,
  type SmartPrintOptions,
} from "../smart-print-engine";

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const ALLOWED_STORAGE_HOSTS = new Set([
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
]);

/**
 * Validates that a Firebase Storage path is strictly scoped under `orders/` with no traversal.
 */
export function isSafeOrderStoragePath(storagePath?: string): storagePath is string {
  if (!storagePath || typeof storagePath !== "string") return false;
  const trimmed = storagePath.trim();
  if (!trimmed.startsWith("orders/")) return false;
  if (trimmed.includes("..") || trimmed.includes("\\") || trimmed.startsWith("/")) {
    return false;
  }
  return true;
}

/**
 * Decodes an inline base64 data URL (used by small offline fallback uploads) into bytes.
 */
function decodeDataUrlBytes(dataUrl: string): Uint8Array | null {
  const match = dataUrl.match(/^data:([^;,]+)?(?:;[^,]*)?;base64,(.+)$/i);
  if (!match) return null;
  const buf = Buffer.from(match[2], "base64");
  if (buf.byteLength > MAX_FILE_BYTES) {
    throw new SmartPrintError("File exceeds 50 MB size limit.", "CORRUPTED_PDF");
  }
  return new Uint8Array(buf);
}

/**
 * Fetches bytes from an allowlisted Firebase/Google Cloud Storage HTTPS URL.
 */
async function fetchAllowlistedStorageUrl(fileUrl: string): Promise<Uint8Array | null> {
  let parsed: URL;
  try {
    parsed = new URL(fileUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" || !ALLOWED_STORAGE_HOSTS.has(parsed.hostname)) {
    return null;
  }

  const res = await fetch(parsed.toString(), {
    method: "GET",
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    return null;
  }

  const arr = await res.arrayBuffer();
  if (arr.byteLength > MAX_FILE_BYTES) {
    throw new SmartPrintError("File exceeds 50 MB size limit.", "CORRUPTED_PDF");
  }
  return new Uint8Array(arr);
}

/**
 * Downloads an OrderFile's raw bytes securely via Firebase Admin Storage,
 * falling back to inline data URLs or allowlisted Firebase download URLs.
 */
export async function downloadOrderFileBytesOnServer(
  file: OrderFile
): Promise<Uint8Array | null> {
  const adminStorage = getAdminStorage();

  if (adminStorage && isSafeOrderStoragePath(file.storagePath)) {
    try {
      const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
      const bucket = bucketName ? adminStorage.bucket(bucketName) : adminStorage.bucket();
      const storageFile = bucket.file(file.storagePath);
      const [exists] = await storageFile.exists();
      if (exists) {
        const [buffer] = await storageFile.download();
        if (buffer.byteLength > MAX_FILE_BYTES) {
          throw new SmartPrintError("File exceeds 50 MB size limit.", "CORRUPTED_PDF");
        }
        return new Uint8Array(buffer);
      }
    } catch (err: unknown) {
      if (err instanceof SmartPrintError) throw err;
      console.warn(
        `[SmartPrint] Admin Storage download failed for ${file.storagePath}:`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  if (file.fileUrl) {
    if (file.fileUrl.startsWith("data:")) {
      return decodeDataUrlBytes(file.fileUrl);
    }
    if (file.fileUrl.startsWith("https://")) {
      return fetchAllowlistedStorageUrl(file.fileUrl);
    }
  }

  return null;
}

export interface LoadedOrderForPrint {
  order: PrintOrder;
  items: OrderItem[];
}

/**
 * Loads an order and verifies shop ownership on the server.
 * Returns null if Admin DB is not configured or the order doesn't exist in Firestore.
 */
export async function loadAuthorizedOrderOnServer(params: {
  orderIdOrNumber: string;
  userId: string;
  isAdmin: boolean;
}): Promise<{ status: "ok"; data: LoadedOrderForPrint } | { status: "not_found" } | { status: "forbidden" } | { status: "db_unavailable" }> {
  const { orderIdOrNumber, userId, isAdmin } = params;
  const db = getAdminDb();
  if (!db) {
    return { status: "db_unavailable" };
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
    return { status: "not_found" };
  }

  const order = snap.data() as PrintOrder;
  const authorized = await verifyShopOwnership(
    userId,
    order.printCenterId || order.shopId || "",
    isAdmin
  );
  if (!authorized) {
    return { status: "forbidden" };
  }

  const itemsSnap = await db
    .collection("order_items")
    .where("orderId", "==", order.id)
    .get();
  const items = itemsSnap.docs.map((d) => d.data() as OrderItem);

  return { status: "ok", data: { order, items } };
}

/**
 * Resolves input files and normalized SmartPrintOptions for a server-loaded order.
 */
export async function resolveOrderPrintInputsOnServer(
  order: PrintOrder,
  items: OrderItem[],
  overrides?: {
    pageSelection?: "ALL" | "CUSTOM";
    customPageRange?: string;
    orientation?: Orientation;
    copies?: number;
    fallbackToAllOnInvalidRange?: boolean;
  }
): Promise<{
  inputFiles: SmartPrintInputFile[];
  options: SmartPrintOptions;
}> {
  if (order.documentPurged) {
    throw new SmartPrintError(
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

  // Respect explicitly owner-approved corrected file version if activePrintVersionId is set
  if (order.activePrintVersionId) {
    const db = getAdminDb();
    if (db) {
      try {
        const verSnap = await db
          .collection("orders")
          .doc(order.id)
          .collection("file_versions")
          .doc(order.activePrintVersionId)
          .get();
        if (verSnap.exists) {
          const activeVersion = verSnap.data() as OrderFileVersion;
          if (activeVersion.isActivePrintSource && activeVersion.storagePath) {
            sourceFiles = [
              {
                fileId: activeVersion.fileId,
                fileName: activeVersion.fileName,
                fileType: activeVersion.mimeType,
                storagePath: activeVersion.storagePath,
                fileUrl: activeVersion.fileUrl,
                pageCount: activeVersion.pageCount || 1,
                fileSize: activeVersion.fileSize || 0,
              },
            ];
          }
        }
      } catch {
        // Fallback to order.files if subcollection read fails
      }
    }
  }

  if (sourceFiles.length === 0) {
    throw new SmartPrintError(
      "No document files are stored on this order.",
      "FILE_NOT_FOUND"
    );
  }

  const inputFiles: SmartPrintInputFile[] = [];
  for (const file of sourceFiles) {
    const bytes = await downloadOrderFileBytesOnServer(file);
    if (!bytes) {
      continue;
    }

    const matchedItem = items.find(
      (it) => it.documentId === file.fileId || it.documentName === file.fileName
    );
    const hasCustomOverride =
      overrides?.pageSelection !== undefined ||
      overrides?.customPageRange !== undefined;

    const effectiveSelection = hasCustomOverride
      ? overrides?.pageSelection
      : order.printSettings?.pageSelection || "ALL";

    const effectiveRange = hasCustomOverride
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
    throw new SmartPrintError(
      "Could not retrieve stored PDF bytes from Firebase Storage for this order.",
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

  return { inputFiles, options };
}
