import { auth, currentUser } from "@clerk/nextjs/server";
import crypto from "crypto";
import { getAdminDb } from "./firebase-admin";
import { SOLE_ADMIN_EMAIL } from "../multi-shop";

export interface ServerAuthContext {
  userId: string;
  email: string;
  isAdmin: boolean;
}

export async function getServerAuthContext(): Promise<ServerAuthContext | null> {
  try {
    const { userId } = await auth();
    if (!userId) return null;

    const user = await currentUser();
    const email = user?.emailAddresses?.[0]?.emailAddress?.toLowerCase().trim() || "";
    const adminEmail = (process.env.NEXT_PUBLIC_ADMIN_EMAIL || SOLE_ADMIN_EMAIL).toLowerCase().trim();
    const isAdmin = Boolean(email && email === adminEmail);

    return {
      userId,
      email,
      isAdmin,
    };
  } catch (err) {
    console.error("[Server Auth] Failed to resolve auth context:", err);
    return null;
  }
}

/**
 * Asserts whether a given user is authorized to administer a shop.
 * Verifies platform SuperAdmin, active shopMembers membership, or legacy ownerId.
 * Fails closed whenever Firebase Admin DB is unavailable.
 */
export async function verifyShopOwnership(
  userId: string,
  shopId: string,
  isAdmin = false
): Promise<boolean> {
  if (isAdmin) return true;
  if (!shopId || !userId) return false;

  const db = getAdminDb();
  if (!db) {
    // Fail closed: never grant fallback ownership of center_001 or substring-matched IDs
    return false;
  }

  try {
    const memberSnap = await db
      .collection("shopMembers")
      .where("shopId", "==", shopId)
      .where("userId", "==", userId)
      .where("status", "==", "ACTIVE")
      .limit(1)
      .get();

    if (!memberSnap.empty) {
      const role = (memberSnap.docs[0].data() as { role?: string })?.role;
      return role === "OWNER" || role === "OPERATOR" || role === "ACCOUNTANT";
    }

    const snap = await db.collection("shops").doc(shopId).get();
    if (!snap.exists) return false;
    const shopData = snap.data();
    return shopData?.ownerId === userId;
  } catch (err) {
    console.error("[Server Auth] Error checking shop ownership:", err);
    return false;
  }
}

/**
 * Generates a cryptographically strong 32-byte hex token.
 */
export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Computes a SHA-256 hash of a token.
 */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token.trim()).digest("hex");
}

/**
 * Constant-time comparison between two hashes to prevent timing attacks.
 */
export function secureCompareHashes(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}
