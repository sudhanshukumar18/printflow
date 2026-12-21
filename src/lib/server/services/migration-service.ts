import { getAdminDb } from "../firebase-admin";
import { ServiceUnavailableError } from "../errors/app-error";
import { buildMemberId, type ShopMemberRecord } from "../repositories/shop-member-repo";
import { recordAuditLog } from "../audit";
import type { PrintCenter, User } from "@/lib/types";

export interface MigrationDryRunSummary {
  dryRun: boolean;
  totalShopsScanned: number;
  createdCount: number;
  alreadyExistsCount: number;
  skippedLegacyOwners: { shopId: string; ownerId: string; reason: string }[];
}

/**
 * Idempotently backfills existing single-owner shops into the shopMembers collection
 * with role = OWNER. Never deletes shops, users, or existing orders.
 */
export async function migrateShopOwnersToMembers(params: {
  dryRun: boolean;
  actorId: string;
}): Promise<MigrationDryRunSummary> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const shopsSnap = await db.collection("shops").limit(500).get();
  const usersSnap = await db.collection("users").limit(500).get();
  const usersById = new Map<string, User>();
  for (const doc of usersSnap.docs) {
    usersById.set(doc.id, { ...(doc.data() as User), id: doc.id });
  }

  let createdCount = 0;
  let alreadyExistsCount = 0;
  const skippedLegacyOwners: { shopId: string; ownerId: string; reason: string }[] = [];
  const now = new Date().toISOString();

  for (const shopDoc of shopsSnap.docs) {
    const shop = { ...(shopDoc.data() as PrintCenter), id: shopDoc.id };
    if (!shop.ownerId || shop.ownerId === "owner_admin" || shop.ownerId.startsWith("local_")) {
      skippedLegacyOwners.push({
        shopId: shop.id,
        ownerId: shop.ownerId || "missing",
        reason: "Non-Clerk legacy or placeholder ownerId requires explicit claim",
      });
      continue;
    }

    const ownerUser = usersById.get(shop.ownerId);
    const email = (ownerUser?.email || `${shop.ownerId}@clerk.local`).trim().toLowerCase();
    const memberId = buildMemberId(shop.id, email);
    const memberRef = db.collection("shopMembers").doc(memberId);

    const existingSnap = await memberRef.get();
    if (existingSnap.exists) {
      alreadyExistsCount++;
      continue;
    }

    if (!params.dryRun) {
      const record: ShopMemberRecord = {
        id: memberId,
        shopId: shop.id,
        userId: shop.ownerId,
        email,
        name: ownerUser?.fullName || shop.name || "Shop Owner",
        role: "OWNER",
        status: "ACTIVE",
        invitedBy: "migration_v1",
        createdAt: shop.createdAt || now,
        updatedAt: now,
      };
      await memberRef.set(record);
    }
    createdCount++;
  }

  if (!params.dryRun) {
    await recordAuditLog({
      shopId: "platform",
      actorId: params.actorId,
      actorRole: "ADMIN",
      action: "MIGRATE_SHOP_OWNERS_TO_MEMBERS",
      targetType: "shopMembers",
      targetId: "batch",
      metadata: {
        totalShopsScanned: shopsSnap.size,
        createdCount,
        alreadyExistsCount,
        skippedCount: skippedLegacyOwners.length,
      },
    });
  }

  return {
    dryRun: params.dryRun,
    totalShopsScanned: shopsSnap.size,
    createdCount,
    alreadyExistsCount,
    skippedLegacyOwners,
  };
}

/**
 * Safe non-destructive rollback: marks only migration_v1-created records DISABLED
 * while leaving shops.ownerId and manually invited staff untouched.
 */
export async function rollbackMigratedShopMembers(actorId: string): Promise<{ disabledCount: number }> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const snap = await db
    .collection("shopMembers")
    .where("invitedBy", "==", "migration_v1")
    .limit(500)
    .get();

  let disabledCount = 0;
  const now = new Date().toISOString();
  const batch = db.batch();
  for (const doc of snap.docs) {
    batch.update(doc.ref, { status: "DISABLED", updatedAt: now });
    disabledCount++;
  }
  if (disabledCount > 0) {
    await batch.commit();
  }

  await recordAuditLog({
    shopId: "platform",
    actorId,
    actorRole: "ADMIN",
    action: "ROLLBACK_MIGRATED_SHOP_MEMBERS",
    targetType: "shopMembers",
    targetId: "batch",
    metadata: { disabledCount },
  });

  return { disabledCount };
}
