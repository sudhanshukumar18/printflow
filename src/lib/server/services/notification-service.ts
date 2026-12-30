import crypto from "crypto";
import { getAdminDb } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "../repositories/firestore-query";
import { ServiceUnavailableError } from "../errors/app-error";
import type { SetuNotificationLog } from "@/lib/types/setu";
import type { NotificationLogCreateInput } from "@/lib/validation/setu";

export async function listShopNotificationLogs(params: {
  shopId: string;
  applicationId?: string;
  limit?: number;
}): Promise<SetuNotificationLog[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const cap = Math.min(Math.max(params.limit ?? 50, 1), 100);
  let list = await queryShopCollectionWithFallback<SetuNotificationLog>({
    db,
    collectionName: "notificationLogs",
    shopId: params.shopId,
    limit: cap,
    fallbackLimit: Math.max(cap * 3, 250),
    indexedQuery: () =>
      db
        .collection("notificationLogs")
        .where("shopId", "==", params.shopId)
        .orderBy("createdAt", "desc")
        .limit(cap),
    fallbackSort: (a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""),
  });

  if (params.applicationId) {
    list = list.filter((n) => n.applicationId === params.applicationId);
  }
  return list;
}

export async function recordWhatsAppNotificationLog(params: {
  shopId: string;
  input: NotificationLogCreateInput;
  actorId: string;
}): Promise<SetuNotificationLog> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const now = new Date().toISOString();
  const logId = `nlog_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const digits = params.input.phone.replace(/\D/g, "");
  const maskedPhone = digits.length >= 4 ? `XXXXXX${digits.slice(-4)}` : params.input.phone;

  const entry: SetuNotificationLog = {
    id: logId,
    shopId: params.shopId,
    customerId: params.input.customerId || null,
    customerName: params.input.customerName.trim(),
    phone: maskedPhone,
    applicationId: params.input.applicationId || null,
    applicationNumber: params.input.applicationNumber || null,
    template: params.input.template.trim(),
    channel: "WHATSAPP_LINK",
    messagePreview: params.input.messagePreview.trim().slice(0, 500),
    sentBy: params.actorId,
    createdAt: now,
  };

  await db.collection("notificationLogs").doc(logId).set(entry);
  return entry;
}
