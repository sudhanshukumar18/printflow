import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { getAdminAuth, getAdminDb, isFirebaseAdminConfigured } from "@/lib/server/firebase-admin";
import { listMembershipsForUser } from "@/lib/server/repositories/shop-member-repo";

export async function POST() {
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized: Active Clerk session required" }, { status: 401 });
    }

    if (!isFirebaseAdminConfigured) {
      return NextResponse.json({
        success: false,
        message: "Firebase Admin is not configured with a valid private key. Using direct server operations.",
      });
    }

    const adminAuth = getAdminAuth();
    if (!adminAuth) {
      return NextResponse.json(
        { error: "Firebase Admin Auth service unavailable" },
        { status: 503 }
      );
    }

    // Resolve user's primary shopId and role via shopMembers first, then legacy shops.ownerId
    let shopId = "";
    let staffRole = authCtx.isAdmin ? "ADMIN" : "PRINT_CENTER_OWNER";

    const memberships = await listMembershipsForUser({
      userId: authCtx.userId,
      email: authCtx.email,
    }).catch(() => []);

    if (memberships.length > 0) {
      shopId = memberships[0].shopId;
      if (!authCtx.isAdmin) {
        staffRole = memberships[0].role;
      }
    } else {
      const adminDb = getAdminDb();
      if (adminDb) {
        try {
          const shopSnap = await adminDb
            .collection("shops")
            .where("ownerId", "==", authCtx.userId)
            .limit(1)
            .get();
          if (!shopSnap.empty) {
            shopId = shopSnap.docs[0].id;
          }
        } catch {
          // Non-fatal fallback
        }
      }
    }

    const claims: Record<string, string> = {
      role: staffRole,
      email: authCtx.email,
      ...(shopId ? { shopId } : {}),
    };

    const customToken = await adminAuth.createCustomToken(authCtx.userId, claims);

    return NextResponse.json({
      success: true,
      token: customToken,
    });
  } catch (err: unknown) {
    console.error("[API /api/auth/firebase-token error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to mint Firebase custom token" },
      { status: 500 }
    );
  }
}
