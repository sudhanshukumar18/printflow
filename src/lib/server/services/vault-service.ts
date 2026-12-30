import crypto from "crypto";
import { getAdminDb, getAdminStorage } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "../repositories/firestore-query";
import {
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../errors/app-error";
import { validateFileMagicBytes } from "../validation/file-signature";
import { getCustomerById } from "../repositories/customer-repo";
import { computeRetentionDeadline, VAULT_CATEGORY_META } from "@/lib/setu-logic";
import type { SetuVaultDocument, VaultDocumentCategory } from "@/lib/types/setu";
import type { VaultMetadataInput } from "@/lib/validation/setu";

const MAX_VAULT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_VAULT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
];

export async function listVaultDocuments(params: {
  shopId: string;
  customerId?: string;
  category?: VaultDocumentCategory;
  limit?: number;
}): Promise<SetuVaultDocument[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const cap = Math.min(Math.max(params.limit ?? 60, 1), 100);
  const rawDocs = await queryShopCollectionWithFallback<SetuVaultDocument>({
    db,
    collectionName: "customerDocuments",
    shopId: params.shopId,
    limit: cap,
    fallbackLimit: Math.max(cap * 3, 250),
    indexedQuery: () => {
      let query: FirebaseFirestore.Query = db
        .collection("customerDocuments")
        .where("shopId", "==", params.shopId);

      if (params.customerId) {
        query = query.where("customerId", "==", params.customerId);
      }

      return query.orderBy("createdAt", "desc").limit(cap);
    },
    fallbackFilter: (d) =>
      d.deletedAt === null && (!params.customerId || d.customerId === params.customerId),
    fallbackSort: (a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""),
  });

  let docs = rawDocs.filter((d) => d.deletedAt === null);

  if (params.category) {
    docs = docs.filter((d) => d.category === params.category);
  }

  return docs;
}

export async function uploadVaultDocument(params: {
  shopId: string;
  meta: VaultMetadataInput;
  fileBytes: Buffer;
  fileName: string;
  mimeType: string;
  actorId: string;
}): Promise<SetuVaultDocument> {
  const db = getAdminDb();
  const storage = getAdminStorage();
  if (!db || !storage) {
    throw new ServiceUnavailableError("Firebase Admin Storage/DB unavailable for secure Vault uploads");
  }

  if (params.fileBytes.length === 0) {
    throw new ValidationError("Uploaded file is empty");
  }
  if (params.fileBytes.length > MAX_VAULT_FILE_BYTES) {
    throw new ValidationError("Document exceeds the 15 MB Vault limit");
  }

  const normalizedMime = params.mimeType.toLowerCase();
  if (!ALLOWED_VAULT_MIME_TYPES.includes(normalizedMime)) {
    throw new ValidationError("Only PDF, JPG, PNG, and WEBP documents are supported in the Vault");
  }

  const magicCheck = validateFileMagicBytes(params.fileBytes, {
    allowedKinds: ["PDF", "JPEG", "PNG", "WEBP"],
    maxBytes: MAX_VAULT_FILE_BYTES,
  });
  if (!magicCheck.valid) {
    throw new ValidationError(magicCheck.error || "Invalid file signature");
  }

  const customer = await getCustomerById(params.shopId, params.meta.customerId);
  const now = new Date().toISOString();
  const docId = `vdoc_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const folder =
    params.meta.category === "CERTIFICATE_OUTPUT" ? "certificates" : `vault/${customer.id}`;
  const storagePath = `shops/${params.shopId}/${folder}/${docId}/${safeName}`;

  const bucket = storage.bucket();
  await bucket.file(storagePath).save(params.fileBytes, {
    contentType: normalizedMime,
    resumable: false,
    metadata: {
      cacheControl: "private, no-store",
      metadata: {
        shopId: params.shopId,
        customerId: customer.id,
        category: params.meta.category,
        uploadedBy: params.actorId,
      },
    },
  });

  const defaultDays = VAULT_CATEGORY_META[params.meta.category]?.defaultRetentionDays ?? 90;
  const retentionDays = params.meta.retentionDays || defaultDays;
  const retentionDeleteAt = computeRetentionDeadline(retentionDays);

  const record: SetuVaultDocument = {
    id: docId,
    shopId: params.shopId,
    customerId: customer.id,
    customerName: customer.name,
    applicationIds: params.meta.applicationId ? [params.meta.applicationId] : [],
    category: params.meta.category,
    label: params.meta.label.trim(),
    fileName: safeName,
    storagePath,
    mimeType: normalizedMime,
    fileSize: params.fileBytes.length,
    consentAccepted: true,
    consentRecordedAt: now,
    expiresAt: params.meta.expiresAt || null,
    retentionDeleteAt,
    deletedAt: null,
    uploadedBy: params.actorId,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection("customerDocuments").doc(docId).set(record);

  // Also link to application when uploaded directly inside an application flow
  if (params.meta.applicationId) {
    const appRef = db.collection("applications").doc(params.meta.applicationId);
    const appSnap = await appRef.get();
    if (appSnap.exists) {
      const appData = appSnap.data() as {
        shopId?: string;
        linkedDocIds?: string[];
        certificateDocId?: string | null;
      };
      if (appData.shopId === params.shopId) {
        const nextLinked = Array.from(new Set([...(appData.linkedDocIds || []), docId]));
        await appRef.update({
          linkedDocIds: nextLinked,
          ...(params.meta.category === "CERTIFICATE_OUTPUT" ? { certificateDocId: docId } : {}),
          updatedAt: now,
        });
      }
    }
  }

  return record;
}

export async function downloadAuthorizedVaultDocument(params: {
  shopId: string;
  docId: string;
}): Promise<{ doc: SetuVaultDocument; bytes: Buffer }> {
  const db = getAdminDb();
  const storage = getAdminStorage();
  if (!db || !storage) {
    throw new ServiceUnavailableError("Vault storage service unavailable");
  }

  const snap = await db.collection("customerDocuments").doc(params.docId).get();
  if (!snap.exists) {
    throw new NotFoundError("Document not found");
  }

  const doc = { ...(snap.data() as SetuVaultDocument), id: snap.id };
  if (doc.shopId !== params.shopId || doc.deletedAt !== null) {
    throw new NotFoundError("Document not found");
  }

  const [bytes] = await storage.bucket().file(doc.storagePath).download();
  return { doc, bytes };
}

export async function deleteVaultDocument(params: {
  shopId: string;
  docId: string;
}): Promise<SetuVaultDocument> {
  const db = getAdminDb();
  const storage = getAdminStorage();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const ref = db.collection("customerDocuments").doc(params.docId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new NotFoundError("Document not found");
  }

  const doc = { ...(snap.data() as SetuVaultDocument), id: snap.id };
  if (doc.shopId !== params.shopId || doc.deletedAt !== null) {
    throw new NotFoundError("Document not found");
  }

  if (storage && doc.storagePath) {
    await storage.bucket().file(doc.storagePath).delete({ ignoreNotFound: true });
  }

  const now = new Date().toISOString();
  const updated: SetuVaultDocument = {
    ...doc,
    consentAccepted: false,
    deletedAt: now,
    updatedAt: now,
  };

  await ref.update({
    consentAccepted: false,
    deletedAt: now,
    updatedAt: now,
  });

  return updated;
}
