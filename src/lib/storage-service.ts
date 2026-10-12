/* =============================================
   PrintFlow — Firebase Storage Service
   Secure file upload, download, and retention cleanup
   ============================================= */

import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from "firebase/storage";
import { storage } from "./firebase";
import type { OrderFile } from "./types";

/**
 * Uploads a document file to Firebase Storage under `orders/{orderNumber}/{fileName}`.
 * Falls back to a local object URL if offline or if storage is unreachable.
 */
export async function uploadDocumentToStorage(
  orderNumber: string,
  file: File,
  onProgress?: (progress: number) => void
): Promise<{ storagePath: string; downloadUrl: string }> {
  const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `orders/${orderNumber}/${sanitizedName}`;

  try {
    const storageRef = ref(storage, storagePath);
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: file.type || "application/octet-stream",
      customMetadata: {
        originalName: file.name,
        uploadedAt: new Date().toISOString(),
        orderNumber,
      },
    });

    return await new Promise((resolve) => {
      uploadTask.on(
        "state_changed",
        (snapshot) => {
          if (onProgress && snapshot.totalBytes > 0) {
            const pct = Math.round(
              (snapshot.bytesTransferred / snapshot.totalBytes) * 100
            );
            onProgress(pct);
          }
        },
        (error) => {
          console.warn(
            `Firebase Storage upload failed for ${file.name}, using local blob fallback:`,
            error
          );
          // Fallback to local object URL so user flow is never blocked
          const localUrl = URL.createObjectURL(file);
          resolve({ storagePath, downloadUrl: localUrl });
        },
        async () => {
          try {
            const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
            resolve({ storagePath, downloadUrl });
          } catch {
            const localUrl = URL.createObjectURL(file);
            resolve({ storagePath, downloadUrl: localUrl });
          }
        }
      );
    });
  } catch (error) {
    console.warn("Storage upload exception, using local fallback:", error);
    const localUrl = URL.createObjectURL(file);
    return { storagePath, downloadUrl: localUrl };
  }
}

/**
 * Safely deletes a file from Firebase Cloud Storage by its storage path.
 * Ignores 404 / object-not-found errors to guarantee idempotent execution.
 */
export async function deleteDocumentFromStorage(storagePath: string): Promise<boolean> {
  if (!storagePath) return false;
  try {
    const storageRef = ref(storage, storagePath);
    await deleteObject(storageRef);
    return true;
  } catch (error: unknown) {
    const err = error as { code?: string };
    // Ignore if already deleted or does not exist
    if (err?.code === "storage/object-not-found") {
      return true;
    }
    console.warn(`Failed to delete storage path ${storagePath}:`, error);
    return false;
  }
}

/**
 * Purges all storage files associated with an order according to the retention policy.
 */
export async function purgeOrderStorageFiles(
  files: (OrderFile | { storagePath?: string })[]
): Promise<{ deletedCount: number; errorsCount: number }> {
  let deletedCount = 0;
  let errorsCount = 0;

  for (const f of files) {
    if (f.storagePath) {
      const success = await deleteDocumentFromStorage(f.storagePath);
      if (success) {
        deletedCount += 1;
      } else {
        errorsCount += 1;
      }
    }
  }

  return { deletedCount, errorsCount };
}

/**
 * Downloads a file to the user's browser given its URL or blob URL.
 */
export function triggerBrowserFileDownload(url: string, fileName: string): void {
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch {
    window.open(url, "_blank");
  }
}
