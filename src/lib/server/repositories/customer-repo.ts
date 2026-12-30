import crypto from "crypto";
import { getAdminDb } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "./firestore-query";
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from "../errors/app-error";
import { canSafelyDeleteCustomer } from "@/lib/setu-logic";
import type { SetuCustomer } from "@/lib/types/setu";
import type { CustomerCreateInput, CustomerUpdateInput } from "@/lib/validation/setu";

function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export async function listShopCustomers(params: {
  shopId: string;
  search?: string;
  limit?: number;
}): Promise<SetuCustomer[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const cap = Math.min(Math.max(params.limit ?? 60, 1), 100);
  let customers = await queryShopCollectionWithFallback<SetuCustomer>({
    db,
    collectionName: "customers",
    shopId: params.shopId,
    limit: cap,
    fallbackLimit: Math.max(cap * 3, 250),
    indexedQuery: () =>
      db
        .collection("customers")
        .where("shopId", "==", params.shopId)
        .where("isDeleted", "==", false)
        .orderBy("updatedAt", "desc")
        .limit(cap),
    fallbackFilter: (c) => c.isDeleted !== true,
    fallbackSort: (a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""),
  });

  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    const digitsQ = q.replace(/\D/g, "");
    customers = customers.filter(
      (c) =>
        (c.name || "").toLowerCase().includes(q) ||
        (c.phoneNormalized || c.phone || "").includes(digitsQ || q) ||
        (c.aadhaarLast4 && c.aadhaarLast4.includes(q)) ||
        (c.address && c.address.toLowerCase().includes(q))
    );
  }

  return customers;
}

export async function getCustomerById(
  shopId: string,
  customerId: string
): Promise<SetuCustomer> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const snap = await db.collection("customers").doc(customerId).get();
  if (!snap.exists) {
    throw new NotFoundError("Customer not found");
  }
  const customer = { ...(snap.data() as SetuCustomer), id: snap.id };
  if (customer.shopId !== shopId || customer.isDeleted) {
    throw new NotFoundError("Customer not found");
  }
  return customer;
}

export async function createShopCustomer(params: {
  shopId: string;
  input: CustomerCreateInput;
  actorId: string;
}): Promise<SetuCustomer> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const phoneNormalized = normalizeIndianPhone(params.input.phone);

  // Prevent duplicate active customer profiles per mobile number inside the same shop
  const existingMatches = await queryShopCollectionWithFallback<SetuCustomer>({
    db,
    collectionName: "customers",
    shopId: params.shopId,
    limit: 5,
    fallbackLimit: 300,
    indexedQuery: () =>
      db
        .collection("customers")
        .where("shopId", "==", params.shopId)
        .where("phoneNormalized", "==", phoneNormalized)
        .limit(5),
    fallbackFilter: (c) => c.phoneNormalized === phoneNormalized,
  });

  const activeMatch = existingMatches.find((c) => c.isDeleted !== true);

  if (activeMatch) {
    throw new ConflictError(
      `Customer with mobile number ${phoneNormalized} already exists in this shop`,
      "DUPLICATE_CUSTOMER_PHONE"
    );
  }

  const now = new Date().toISOString();
  const customerId = `cust_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const cleanAadhaar = params.input.aadhaarLast4?.trim() || undefined;

  const record: SetuCustomer = {
    id: customerId,
    shopId: params.shopId,
    name: params.input.name.trim(),
    phone: phoneNormalized,
    phoneNormalized,
    address: params.input.address?.trim() || "",
    notes: params.input.notes?.trim() || "",
    ...(cleanAadhaar ? { aadhaarLast4: cleanAadhaar } : {}),
    consentAccepted: Boolean(params.input.consentAccepted),
    consentRecordedAt: params.input.consentAccepted ? now : null,
    isDeleted: false,
    deletedAt: null,
    createdBy: params.actorId,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection("customers").doc(customerId).set(record);
  return record;
}

export async function updateShopCustomer(params: {
  shopId: string;
  input: CustomerUpdateInput;
}): Promise<SetuCustomer> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const existing = await getCustomerById(params.shopId, params.input.customerId);
  const now = new Date().toISOString();

  let phoneNormalized = existing.phoneNormalized;
  if (params.input.phone) {
    const nextNorm = normalizeIndianPhone(params.input.phone);
    if (nextNorm !== existing.phoneNormalized) {
      const dupMatches = await queryShopCollectionWithFallback<SetuCustomer>({
        db,
        collectionName: "customers",
        shopId: params.shopId,
        limit: 5,
        fallbackLimit: 300,
        indexedQuery: () =>
          db
            .collection("customers")
            .where("shopId", "==", params.shopId)
            .where("phoneNormalized", "==", nextNorm)
            .limit(5),
        fallbackFilter: (c) => c.phoneNormalized === nextNorm,
      });
      const dup = dupMatches.find((c) => c.id !== existing.id && c.isDeleted !== true);
      if (dup) {
        throw new ConflictError(`Another customer already uses mobile number ${nextNorm}`);
      }
      phoneNormalized = nextNorm;
    }
  }

  const nextConsent =
    params.input.consentAccepted !== undefined
      ? params.input.consentAccepted
      : existing.consentAccepted;

  const updated: SetuCustomer = {
    ...existing,
    ...(params.input.name !== undefined ? { name: params.input.name.trim() } : {}),
    phone: phoneNormalized,
    phoneNormalized,
    ...(params.input.address !== undefined ? { address: params.input.address.trim() } : {}),
    ...(params.input.notes !== undefined ? { notes: params.input.notes.trim() } : {}),
    ...(params.input.aadhaarLast4 !== undefined
      ? { aadhaarLast4: params.input.aadhaarLast4.trim() || undefined }
      : {}),
    consentAccepted: nextConsent,
    consentRecordedAt:
      nextConsent && !existing.consentRecordedAt ? now : nextConsent ? existing.consentRecordedAt : null,
    updatedAt: now,
  };

  await db.collection("customers").doc(existing.id).set(updated, { merge: true });
  return updated;
}

const ACTIVE_APP_STATUSES = [
  "DRAFT",
  "DOCUMENTS_PENDING",
  "READY_TO_SUBMIT",
  "SUBMITTED",
  "UNDER_PROCESSING",
  "APPROVED",
];

export async function softDeleteShopCustomer(params: {
  shopId: string;
  customerId: string;
}): Promise<void> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const existing = await getCustomerById(params.shopId, params.customerId);

  // Safeguard: block deletion if non-terminal government applications are still active
  const apps = await queryShopCollectionWithFallback<{ id: string; customerId?: string; status?: string }>({
    db,
    collectionName: "applications",
    shopId: params.shopId,
    limit: 50,
    fallbackLimit: 300,
    indexedQuery: () =>
      db
        .collection("applications")
        .where("shopId", "==", params.shopId)
        .where("customerId", "==", existing.id)
        .limit(20),
    fallbackFilter: (a) => a.customerId === existing.id,
  });

  const activeCount = apps.filter((a) =>
    ACTIVE_APP_STATUSES.includes(a.status || "")
  ).length;

  if (!canSafelyDeleteCustomer(activeCount)) {
    throw new ConflictError(
      `Cannot delete customer while ${activeCount} active application(s) remain open`,
      "CUSTOMER_HAS_ACTIVE_APPLICATIONS"
    );
  }

  const now = new Date().toISOString();
  await db.collection("customers").doc(existing.id).update({
    isDeleted: true,
    deletedAt: now,
    updatedAt: now,
  });
}
