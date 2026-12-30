import crypto from "crypto";
import { getAdminDb } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "./firestore-query";
import { NotFoundError, ServiceUnavailableError } from "../errors/app-error";
import { DEFAULT_SETU_SERVICE_CATALOG } from "@/lib/setu-logic";
import type { SetuGovService, SetuServiceCategory } from "@/lib/types/setu";
import type { GovServiceInput, GovServiceUpdateInput } from "@/lib/validation/setu";

export async function listShopGovServices(params: {
  shopId: string;
  activeOnly?: boolean;
  category?: SetuServiceCategory;
}): Promise<SetuGovService[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const items = await queryShopCollectionWithFallback<SetuGovService>({
    db,
    collectionName: "services",
    shopId: params.shopId,
    limit: 100,
    fallbackLimit: 200,
    indexedQuery: () => {
      let query: FirebaseFirestore.Query = db
        .collection("services")
        .where("shopId", "==", params.shopId);

      if (params.activeOnly) {
        query = query.where("active", "==", true);
      }
      if (params.category) {
        query = query.where("category", "==", params.category);
      }

      return query.limit(100);
    },
    fallbackFilter: (s) => {
      if (params.activeOnly && s.active !== true) return false;
      if (params.category && s.category !== params.category) return false;
      return true;
    },
  });

  return items.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}

export async function getGovServiceById(
  shopId: string,
  serviceId: string
): Promise<SetuGovService> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const snap = await db.collection("services").doc(serviceId).get();
  if (!snap.exists) {
    throw new NotFoundError("Government service not found");
  }
  const svc = { ...(snap.data() as SetuGovService), id: snap.id };
  if (svc.shopId !== shopId) {
    throw new NotFoundError("Government service not found");
  }
  return svc;
}

export async function createShopGovService(params: {
  shopId: string;
  input: GovServiceInput;
}): Promise<SetuGovService> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const now = new Date().toISOString();
  const serviceId = `gsvc_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

  const record: SetuGovService = {
    id: serviceId,
    shopId: params.shopId,
    name: params.input.name.trim(),
    category: params.input.category,
    description: params.input.description?.trim() || "",
    requiredDocuments: params.input.requiredDocuments,
    optionalDocuments: params.input.optionalDocuments || [],
    govFee: params.input.govFee,
    serviceCharge: params.input.serviceCharge,
    estimatedDays: params.input.estimatedDays,
    active: params.input.active,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection("services").doc(serviceId).set(record);
  return record;
}

export async function updateShopGovService(params: {
  shopId: string;
  input: GovServiceUpdateInput;
}): Promise<SetuGovService> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const existing = await getGovServiceById(params.shopId, params.input.serviceId);
  const updated: SetuGovService = {
    ...existing,
    ...(params.input.name !== undefined ? { name: params.input.name.trim() } : {}),
    ...(params.input.category !== undefined ? { category: params.input.category } : {}),
    ...(params.input.description !== undefined ? { description: params.input.description.trim() } : {}),
    ...(params.input.requiredDocuments !== undefined
      ? { requiredDocuments: params.input.requiredDocuments }
      : {}),
    ...(params.input.optionalDocuments !== undefined
      ? { optionalDocuments: params.input.optionalDocuments }
      : {}),
    ...(params.input.govFee !== undefined ? { govFee: params.input.govFee } : {}),
    ...(params.input.serviceCharge !== undefined ? { serviceCharge: params.input.serviceCharge } : {}),
    ...(params.input.estimatedDays !== undefined ? { estimatedDays: params.input.estimatedDays } : {}),
    ...(params.input.active !== undefined ? { active: params.input.active } : {}),
    updatedAt: new Date().toISOString(),
  };

  await db.collection("services").doc(existing.id).set(updated, { merge: true });
  return updated;
}

export async function seedDefaultGovServicesForShop(shopId: string): Promise<{
  createdCount: number;
  services: SetuGovService[];
}> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const existing = await listShopGovServices({ shopId });
  const existingNames = new Set(existing.map((s) => s.name.trim().toLowerCase()));

  const batch = db.batch();
  const now = new Date().toISOString();
  const created: SetuGovService[] = [];

  for (const tmpl of DEFAULT_SETU_SERVICE_CATALOG) {
    if (existingNames.has(tmpl.name.trim().toLowerCase())) continue;
    const slugKey = tmpl.category.toLowerCase();
    const serviceId = `gsvc_${shopId}_${slugKey}_${crypto.randomBytes(2).toString("hex")}`;
    const record: SetuGovService = {
      id: serviceId,
      shopId,
      name: tmpl.name,
      category: tmpl.category,
      description: tmpl.description,
      requiredDocuments: [...tmpl.requiredDocuments],
      optionalDocuments: [...tmpl.optionalDocuments],
      govFee: tmpl.govFee,
      serviceCharge: tmpl.serviceCharge,
      estimatedDays: tmpl.estimatedDays,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    batch.set(db.collection("services").doc(serviceId), record);
    created.push(record);
  }

  if (created.length > 0) {
    await batch.commit();
  }

  const allServices = await listShopGovServices({ shopId });
  return { createdCount: created.length, services: allServices };
}
