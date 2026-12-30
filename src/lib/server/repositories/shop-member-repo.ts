import crypto from "crypto";
import { getAdminDb } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "./firestore-query";
import type { PermissionOverrides, ShopMemberRole } from "../permissions";
import { ConflictError, NotFoundError, ServiceUnavailableError } from "../errors/app-error";

export interface ShopMemberRecord {
  id: string;
  shopId: string;
  userId: string | null;
  email: string;
  name: string;
  role: Exclude<ShopMemberRole, "CUSTOMER">;
  permissions?: PermissionOverrides;
  status: "INVITED" | "ACTIVE" | "DISABLED";
  invitedBy: string;
  createdAt: string;
  updatedAt: string;
}

export function buildMemberId(shopId: string, email: string): string {
  const emailHash = crypto
    .createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex")
    .slice(0, 16);
  return `${shopId}_${emailHash}`;
}

export async function listShopMembers(shopId: string, limit = 50): Promise<ShopMemberRecord[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const snap = await db
    .collection("shopMembers")
    .where("shopId", "==", shopId)
    .limit(Math.min(limit, 100))
    .get();

  return snap.docs
    .map((d) => ({ ...(d.data() as ShopMemberRecord), id: d.id }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function findActiveShopMembership(params: {
  shopId: string;
  userId: string;
  email?: string;
}): Promise<ShopMemberRecord | null> {
  const db = getAdminDb();
  if (!db) return null;

  const matches = await queryShopCollectionWithFallback<ShopMemberRecord>({
    db,
    collectionName: "shopMembers",
    shopId: params.shopId,
    limit: 5,
    fallbackLimit: 100,
    indexedQuery: () =>
      db
        .collection("shopMembers")
        .where("shopId", "==", params.shopId)
        .where("userId", "==", params.userId)
        .limit(1),
    fallbackFilter: (m) => m.userId === params.userId,
  });

  if (matches.length > 0) {
    const member = matches[0];
    return member.status === "ACTIVE" ? member : null;
  }

  // Claim pre-invited member record matching verified Clerk email
  if (params.email) {
    const cleanEmail = params.email.trim().toLowerCase();
    const deterministicId = buildMemberId(params.shopId, cleanEmail);
    const inviteRef = db.collection("shopMembers").doc(deterministicId);
    const inviteSnap = await inviteRef.get();
    if (inviteSnap.exists) {
      const invited = { ...(inviteSnap.data() as ShopMemberRecord), id: inviteSnap.id };
      if (invited.status === "INVITED" || (invited.status === "ACTIVE" && !invited.userId)) {
        const now = new Date().toISOString();
        await inviteRef.set(
          { userId: params.userId, status: "ACTIVE", updatedAt: now },
          { merge: true }
        );
        return { ...invited, userId: params.userId, status: "ACTIVE", updatedAt: now };
      }
      if (invited.status === "ACTIVE" && invited.userId === params.userId) {
        return invited;
      }
    }
  }

  return null;
}

export async function listMembershipsForUser(params: {
  userId: string;
  email?: string;
}): Promise<ShopMemberRecord[]> {
  const db = getAdminDb();
  if (!db) return [];

  const byUserSnap = await db
    .collection("shopMembers")
    .where("userId", "==", params.userId)
    .where("status", "==", "ACTIVE")
    .limit(20)
    .get();

  const results = new Map<string, ShopMemberRecord>();
  for (const doc of byUserSnap.docs) {
    results.set(doc.id, { ...(doc.data() as ShopMemberRecord), id: doc.id });
  }

  if (params.email) {
    const cleanEmail = params.email.trim().toLowerCase();
    const byEmailSnap = await db
      .collection("shopMembers")
      .where("email", "==", cleanEmail)
      .limit(20)
      .get();

    const now = new Date().toISOString();
    for (const doc of byEmailSnap.docs) {
      const data = { ...(doc.data() as ShopMemberRecord), id: doc.id };
      if (data.status === "INVITED") {
        await doc.ref.set(
          { userId: params.userId, status: "ACTIVE", updatedAt: now },
          { merge: true }
        );
        results.set(doc.id, { ...data, userId: params.userId, status: "ACTIVE", updatedAt: now });
      } else if (data.status === "ACTIVE") {
        results.set(doc.id, data);
      }
    }
  }

  return Array.from(results.values());
}

export async function inviteShopMember(params: {
  shopId: string;
  email: string;
  name: string;
  role: Exclude<ShopMemberRole, "CUSTOMER">;
  invitedBy: string;
}): Promise<ShopMemberRecord> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const cleanEmail = params.email.trim().toLowerCase();
  const memberId = buildMemberId(params.shopId, cleanEmail);
  const memberRef = db.collection("shopMembers").doc(memberId);

  const now = new Date().toISOString();
  const record = await db.runTransaction(async (tx) => {
    const existing = await tx.get(memberRef);
    if (existing.exists) {
      const data = existing.data() as ShopMemberRecord;
      if (data.status !== "DISABLED") {
        throw new ConflictError("A staff member with this email already exists in this shop");
      }
    }

    const nextDoc: ShopMemberRecord = {
      id: memberId,
      shopId: params.shopId,
      userId: null,
      email: cleanEmail,
      name: params.name.trim(),
      role: params.role,
      status: "INVITED",
      invitedBy: params.invitedBy,
      createdAt: existing.exists ? (existing.data() as ShopMemberRecord).createdAt : now,
      updatedAt: now,
    };
    tx.set(memberRef, nextDoc, { merge: false });
    return nextDoc;
  });

  return record;
}

export async function updateShopMember(params: {
  shopId: string;
  memberId: string;
  role?: Exclude<ShopMemberRole, "CUSTOMER">;
  status?: "INVITED" | "ACTIVE" | "DISABLED";
}): Promise<ShopMemberRecord> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const ref = db.collection("shopMembers").doc(params.memberId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new NotFoundError("Staff member not found");
  }
  const existing = { ...(snap.data() as ShopMemberRecord), id: snap.id };
  if (existing.shopId !== params.shopId) {
    throw new NotFoundError("Staff member not found in this shop");
  }

  const updates: Partial<ShopMemberRecord> = {
    updatedAt: new Date().toISOString(),
  };
  if (params.role) updates.role = params.role;
  if (params.status) updates.status = params.status;

  await ref.update(updates);
  return { ...existing, ...updates };
}
