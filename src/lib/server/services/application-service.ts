import crypto from "crypto";
import { getAdminDb } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "../repositories/firestore-query";
import {
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../errors/app-error";
import {
  calculateSetuFeeBreakdown,
  isValidApplicationTransition,
  reconcileReceiptStatus,
} from "@/lib/setu-logic";
import { getCustomerById } from "../repositories/customer-repo";
import { getGovServiceById } from "../repositories/gov-service-repo";
import type {
  ApplicationDocumentChecklistItem,
  SetuApplication,
  SetuApplicationStatus,
  SetuApplicationStatusHistoryItem,
} from "@/lib/types/setu";
import type {
  ApplicationCreateInput,
  ApplicationPatchInput,
  ApplicationStatusUpdateInput,
} from "@/lib/validation/setu";

export async function listShopApplications(params: {
  shopId: string;
  status?: SetuApplicationStatus;
  customerId?: string;
  limit?: number;
}): Promise<SetuApplication[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const cap = Math.min(Math.max(params.limit ?? 60, 1), 100);
  return queryShopCollectionWithFallback<SetuApplication>({
    db,
    collectionName: "applications",
    shopId: params.shopId,
    limit: cap,
    fallbackLimit: Math.max(cap * 3, 250),
    indexedQuery: () => {
      let query: FirebaseFirestore.Query = db
        .collection("applications")
        .where("shopId", "==", params.shopId);

      if (params.status) {
        query = query.where("status", "==", params.status);
      }
      if (params.customerId) {
        query = query.where("customerId", "==", params.customerId);
        query = query.orderBy("createdAt", "desc");
      } else {
        query = query.orderBy("updatedAt", "desc");
      }

      return query.limit(cap);
    },
    fallbackFilter: (app) => {
      if (params.status && app.status !== params.status) return false;
      if (params.customerId && app.customerId !== params.customerId) return false;
      return true;
    },
    fallbackSort: (a, b) =>
      params.customerId
        ? (b.createdAt || "").localeCompare(a.createdAt || "")
        : (b.updatedAt || "").localeCompare(a.updatedAt || ""),
  });
}

export async function getApplicationDetails(params: {
  shopId: string;
  applicationId: string;
}): Promise<{
  application: SetuApplication;
  history: SetuApplicationStatusHistoryItem[];
}> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const snap = await db.collection("applications").doc(params.applicationId).get();
  if (!snap.exists) {
    throw new NotFoundError("Application not found");
  }

  const application = { ...(snap.data() as SetuApplication), id: snap.id };
  if (application.shopId !== params.shopId) {
    throw new NotFoundError("Application not found");
  }

  const history = await queryShopCollectionWithFallback<SetuApplicationStatusHistoryItem>({
    db,
    collectionName: "applicationStatusHistory",
    shopId: params.shopId,
    limit: 100,
    fallbackLimit: 300,
    indexedQuery: () =>
      db
        .collection("applicationStatusHistory")
        .where("shopId", "==", params.shopId)
        .where("applicationId", "==", application.id)
        .orderBy("createdAt", "asc")
        .limit(100),
    fallbackFilter: (h) => h.applicationId === application.id,
    fallbackSort: (a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""),
  });

  return { application, history };
}

export async function createSetuApplication(params: {
  shopId: string;
  input: ApplicationCreateInput;
  actorId: string;
  actorName?: string;
}): Promise<{
  application: SetuApplication;
  historyItem: SetuApplicationStatusHistoryItem;
}> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const [customer, service] = await Promise.all([
    getCustomerById(params.shopId, params.input.customerId),
    getGovServiceById(params.shopId, params.input.serviceId),
  ]);

  const fees = calculateSetuFeeBreakdown({
    govFee: params.input.govFee ?? service.govFee,
    serviceCharge: params.input.serviceCharge ?? service.serviceCharge,
    printingCharge: params.input.printingCharge ?? 0,
    scanningCharge: params.input.scanningCharge ?? 0,
    otherCharge: params.input.otherCharge ?? 0,
  });

  const checklist: ApplicationDocumentChecklistItem[] = [
    ...service.requiredDocuments.map((name) => ({
      name,
      required: true,
      status: "PENDING" as const,
      vaultDocId: null,
    })),
    ...service.optionalDocuments.map((name) => ({
      name,
      required: false,
      status: "PENDING" as const,
      vaultDocId: null,
    })),
  ];

  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  const counterRef = db.collection("counters").doc(`app_${params.shopId}_${year}`);
  const appId = `app_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const historyId = `hist_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

  const expectedCompletionAt = new Date(
    Date.now() + service.estimatedDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const result = await db.runTransaction(async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const currentSeq = counterSnap.exists
      ? ((counterSnap.data() as { seq?: number }).seq ?? 0)
      : 0;
    const nextSeq = currentSeq + 1;

    tx.set(
      counterRef,
      {
        id: counterRef.id,
        shopId: params.shopId,
        year,
        seq: nextSeq,
        updatedAt: now,
      },
      { merge: true }
    );

    const applicationNumber = `SETU-${year}-${String(nextSeq).padStart(4, "0")}`;

    const application: SetuApplication = {
      id: appId,
      shopId: params.shopId,
      applicationNumber,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      serviceId: service.id,
      serviceName: service.name,
      serviceCategory: service.category,
      status: params.input.initialStatus,
      portalReferenceNumber: params.input.portalReferenceNumber?.trim() || null,
      documentChecklist: checklist,
      linkedDocIds: params.input.linkedDocIds || [],
      certificateDocId: null,
      govFee: fees.govFee,
      serviceCharge: fees.serviceCharge,
      printingCharge: fees.printingCharge,
      scanningCharge: fees.scanningCharge,
      otherCharge: fees.otherCharge,
      totalAmount: fees.totalAmount,
      paidAmount: 0,
      balanceDue: fees.totalAmount,
      receiptId: null,
      operatorNotes: params.input.operatorNotes?.trim() || "",
      submittedAt: null,
      expectedCompletionAt,
      completedAt: null,
      createdBy: params.actorId,
      createdAt: now,
      updatedAt: now,
    };

    const historyItem: SetuApplicationStatusHistoryItem = {
      id: historyId,
      shopId: params.shopId,
      applicationId: appId,
      fromStatus: null,
      toStatus: params.input.initialStatus,
      note: "Application created at Setu counter",
      portalReferenceNumber: application.portalReferenceNumber,
      changedBy: params.actorId,
      changedByName: params.actorName || "Staff",
      createdAt: now,
    };

    tx.set(db.collection("applications").doc(appId), application);
    tx.set(db.collection("applicationStatusHistory").doc(historyId), historyItem);

    return { application, historyItem };
  });

  return result;
}

export async function updateSetuApplication(params: {
  shopId: string;
  input: ApplicationPatchInput;
}): Promise<SetuApplication> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const appRef = db.collection("applications").doc(params.input.applicationId);
  const now = new Date().toISOString();

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(appRef);
    if (!snap.exists) {
      throw new NotFoundError("Application not found");
    }
    const existing = { ...(snap.data() as SetuApplication), id: snap.id };
    if (existing.shopId !== params.shopId) {
      throw new NotFoundError("Application not found");
    }

    let checklist = existing.documentChecklist;
    if (params.input.checklistUpdates) {
      const updatesByName = new Map(
        params.input.checklistUpdates.map((u) => [u.name, u])
      );
      checklist = checklist.map((item) => {
        const upd = updatesByName.get(item.name);
        if (!upd) return item;
        return {
          ...item,
          status: upd.status,
          vaultDocId: upd.vaultDocId !== undefined ? upd.vaultDocId : item.vaultDocId,
        };
      });
    }

    const fees = calculateSetuFeeBreakdown({
      govFee: existing.govFee,
      serviceCharge: existing.serviceCharge,
      printingCharge: params.input.printingCharge ?? existing.printingCharge,
      scanningCharge: params.input.scanningCharge ?? existing.scanningCharge,
      otherCharge: params.input.otherCharge ?? existing.otherCharge,
    });

    const reconciled = reconcileReceiptStatus({
      totalAmount: fees.totalAmount,
      paidAmount: existing.paidAmount,
      refundedAmount: 0,
    });

    const updated: SetuApplication = {
      ...existing,
      portalReferenceNumber:
        params.input.portalReferenceNumber !== undefined
          ? params.input.portalReferenceNumber
          : existing.portalReferenceNumber,
      operatorNotes:
        params.input.operatorNotes !== undefined
          ? params.input.operatorNotes.trim()
          : existing.operatorNotes,
      linkedDocIds:
        params.input.linkedDocIds !== undefined
          ? Array.from(new Set(params.input.linkedDocIds))
          : existing.linkedDocIds,
      certificateDocId:
        params.input.certificateDocId !== undefined
          ? params.input.certificateDocId
          : existing.certificateDocId,
      documentChecklist: checklist,
      printingCharge: fees.printingCharge,
      scanningCharge: fees.scanningCharge,
      otherCharge: fees.otherCharge,
      totalAmount: fees.totalAmount,
      balanceDue: reconciled.balanceDue,
      updatedAt: now,
    };

    tx.set(appRef, updated, { merge: true });
    return updated;
  });
}

export async function transitionApplicationStatus(params: {
  shopId: string;
  input: ApplicationStatusUpdateInput;
  actorId: string;
  actorName?: string;
}): Promise<{
  application: SetuApplication;
  historyItem: SetuApplicationStatusHistoryItem;
}> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const appRef = db.collection("applications").doc(params.input.applicationId);
  const historyId = `hist_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const now = new Date().toISOString();

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(appRef);
    if (!snap.exists) {
      throw new NotFoundError("Application not found");
    }

    const existing = { ...(snap.data() as SetuApplication), id: snap.id };
    if (existing.shopId !== params.shopId) {
      throw new NotFoundError("Application not found");
    }

    if (!isValidApplicationTransition(existing.status, params.input.toStatus)) {
      throw new ValidationError(
        `Invalid status transition from ${existing.status} to ${params.input.toStatus}`,
        "INVALID_APPLICATION_TRANSITION"
      );
    }

    const updated: SetuApplication = {
      ...existing,
      status: params.input.toStatus,
      portalReferenceNumber:
        params.input.portalReferenceNumber?.trim() || existing.portalReferenceNumber || null,
      submittedAt:
        params.input.toStatus === "SUBMITTED" && !existing.submittedAt
          ? now
          : existing.submittedAt || null,
      completedAt:
        params.input.toStatus === "COMPLETED" && !existing.completedAt
          ? now
          : existing.completedAt || null,
      updatedAt: now,
    };

    const historyItem: SetuApplicationStatusHistoryItem = {
      id: historyId,
      shopId: params.shopId,
      applicationId: existing.id,
      fromStatus: existing.status,
      toStatus: params.input.toStatus,
      note: params.input.note?.trim() || undefined,
      portalReferenceNumber: updated.portalReferenceNumber,
      changedBy: params.actorId,
      changedByName: params.actorName || "Staff",
      createdAt: now,
    };

    tx.set(appRef, updated, { merge: true });
    tx.set(db.collection("applicationStatusHistory").doc(historyId), historyItem);

    return { application: updated, historyItem };
  });
}
