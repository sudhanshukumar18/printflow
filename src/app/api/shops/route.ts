import { NextRequest, NextResponse } from "next/server";
import { collection, getDocs } from "firebase/firestore";
import { db as clientDb } from "@/lib/firebase";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { getServerAuthContext, verifyShopOwnership } from "@/lib/server/auth";
import { DEFAULT_SHOPS, matchShopBySlug, slugify } from "@/lib/multi-shop";
import type { PrintCenter, User } from "@/lib/types";

function sanitizePublicShop(shop: PrintCenter): PrintCenter {
  return {
    id: shop.id,
    ownerId: shop.ownerId,
    name: shop.name,
    slug: slugify(shop.slug || shop.name),
    address: shop.address,
    phone: shop.phone,
    upiId: shop.upiId,
    status: shop.status || "ACTIVE",
    paymentGateway: shop.paymentGateway,
    allowCustomerPostAcceptEdits: Boolean(shop.allowCustomerPostAcceptEdits),
    createdAt: shop.createdAt,
    updatedAt: shop.updatedAt,
  };
}

/**
 * GET /api/shops?slug=jitesh | ?id=center_... | ?list=1
 * Resolves storefront metadata from Firestore via Admin SDK so customer links
 * (`/?store=slug`) work reliably across devices and browsers.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const slugParam = (searchParams.get("slug") || searchParams.get("store") || "").trim();
    const idParam = (searchParams.get("id") || "").trim();
    const listParam = searchParams.get("list") === "1";

    const adminDb = getAdminDb();

    // Fast path: direct ID lookup without loading whole collection
    if (idParam && adminDb) {
      try {
        const directSnap = await adminDb.collection("shops").doc(idParam).get();
        if (directSnap.exists) {
          return NextResponse.json({
            success: true,
            shop: sanitizePublicShop({ ...(directSnap.data() as PrintCenter), id: directSnap.id }),
          });
        }
      } catch {
        // Fall through to DEFAULT_SHOPS fallback if Firestore is temporarily unreachable
      }
    }

    // Fast path: indexed exact slug query before scanning shops collection
    if (slugParam && adminDb && !listParam) {
      const cleanSlug = slugify(slugParam);
      if (cleanSlug) {
        try {
          const slugSnap = await adminDb
            .collection("shops")
            .where("slug", "==", cleanSlug)
            .limit(1)
            .get();
          if (!slugSnap.empty) {
            const docSnap = slugSnap.docs[0];
            return NextResponse.json({
              success: true,
              shop: sanitizePublicShop({ ...(docSnap.data() as PrintCenter), id: docSnap.id }),
            });
          }
        } catch {
          // Fall through on transient error
        }
      }
    }

    let shops: PrintCenter[] = [];
    let dbUnavailable = false;

    if (adminDb) {
      try {
        const snap = await adminDb.collection("shops").limit(200).get();
        shops = snap.docs.map((d) => ({ ...(d.data() as PrintCenter), id: d.id }));
      } catch {
        dbUnavailable = true;
      }
    } else {
      try {
        const snap = await getDocs(collection(clientDb, "shops"));
        shops = snap.docs.map((d) => ({ ...(d.data() as PrintCenter), id: d.id }));
      } catch {
        dbUnavailable = true;
      }
    }

    if (shops.length === 0) {
      shops = DEFAULT_SHOPS;
    }

    if (listParam) {
      return NextResponse.json({
        success: true,
        shops: shops.map(sanitizePublicShop),
      });
    }

    if (idParam) {
      const matchedById = shops.find((s) => s.id === idParam);
      if (!matchedById) {
        return NextResponse.json({ success: false, error: "Shop not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, shop: sanitizePublicShop(matchedById) });
    }

    if (!slugParam) {
      return NextResponse.json(
        { success: false, error: "Missing slug or id query parameter" },
        { status: 400 }
      );
    }

    const matched = matchShopBySlug(shops, slugParam);
    if (matched) {
      return NextResponse.json({ success: true, shop: sanitizePublicShop(matched) });
    }

    // Fallback: if an owner account's name/first-name matches the slug, resolve via user -> printCenterId
    if (adminDb && !dbUnavailable) {
      try {
        const clean = slugify(slugParam);
        const usersSnap = await adminDb
          .collection("users")
          .where("role", "==", "PRINT_CENTER_OWNER")
          .limit(200)
          .get();
        const matchingUsers = usersSnap.docs
          .map((d) => ({ ...(d.data() as User), id: d.id }))
          .filter((u) => {
            if (!u.printCenterId) return false;
            const fullSlug = slugify(u.fullName || "");
            const firstToken = fullSlug.split("-")[0] || "";
            return fullSlug === clean || firstToken === clean;
          });

        if (matchingUsers.length === 1 && matchingUsers[0].printCenterId) {
          const ownerShop = shops.find((s) => s.id === matchingUsers[0].printCenterId);
          if (ownerShop) {
            return NextResponse.json({ success: true, shop: sanitizePublicShop(ownerShop) });
          }
        }
      } catch {
        // Ignore fallback lookup errors
      }
    }

    return NextResponse.json({ success: false, error: "Shop not found" }, { status: 404 });
  } catch (err) {
    console.error("[GET /api/shops] Error resolving shop:", err);
    return NextResponse.json(
      { success: false, error: "Failed to resolve store" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/shops
 * Persists storefront metadata (name, slug, address, phone, upiId, settings) directly
 * to Firestore via Admin SDK for authenticated shop owners and SuperAdmin.
 */
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }

    const body = (await req.json().catch(() => null)) as Partial<PrintCenter> | null;
    if (!body || !body.id || !body.name) {
      return NextResponse.json(
        { success: false, error: "Shop id and name are required" },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    if (!adminDb) {
      return NextResponse.json(
        { success: false, persisted: false, error: "Firebase Admin SDK is not configured" },
        { status: 503 }
      );
    }

    const shopId = String(body.id).trim();
    const existingSnap = await adminDb.collection("shops").doc(shopId).get();
    const existing = existingSnap.exists ? (existingSnap.data() as PrintCenter) : null;

    if (existing) {
      const allowed = await verifyShopOwnership(authCtx.userId, shopId, authCtx.isAdmin);
      if (!allowed) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
    } else if (!authCtx.isAdmin) {
      // Non-admin creating a new shop: bind ownerId strictly to authenticated Clerk user
      body.ownerId = authCtx.userId;
    }

    const cleanSlug = slugify(body.slug || body.name) || slugify(shopId) || `shop-${Date.now()}`;

    // Check slug uniqueness against other shops so another shop cannot hijack an existing slug
    const slugConflictSnap = await adminDb
      .collection("shops")
      .where("slug", "==", cleanSlug)
      .get();
    const conflict = slugConflictSnap.docs.find((d) => d.id !== shopId);
    const finalSlug = conflict ? `${cleanSlug}-${shopId.slice(-4).toLowerCase()}` : cleanSlug;

    const now = new Date().toISOString();
    const shopDoc: PrintCenter = {
      id: shopId,
      ownerId: existing?.ownerId || body.ownerId || authCtx.userId,
      name: String(body.name).trim(),
      slug: finalSlug,
      address: String(body.address || existing?.address || "Shop Counter").trim(),
      phone: String(body.phone || existing?.phone || "+91 98765 00000").trim(),
      upiId: String(body.upiId || existing?.upiId || `${finalSlug}@upi`).trim(),
      status: body.status || existing?.status || "ACTIVE",
      subscriptionStatus: body.subscriptionStatus || existing?.subscriptionStatus || "TRIAL",
      subscriptionPlanId: body.subscriptionPlanId || existing?.subscriptionPlanId || "plan_trial_7d",
      subscriptionPlanName:
        body.subscriptionPlanName || existing?.subscriptionPlanName || "7-Day Free Starter Trial",
      trialEndsAt: body.trialEndsAt || existing?.trialEndsAt || now,
      subscriptionEndsAt: body.subscriptionEndsAt || existing?.subscriptionEndsAt || now,
      paymentGateway: body.paymentGateway ?? existing?.paymentGateway,
      allowCustomerPostAcceptEdits:
        typeof body.allowCustomerPostAcceptEdits === "boolean"
          ? body.allowCustomerPostAcceptEdits
          : Boolean(existing?.allowCustomerPostAcceptEdits),
      createdAt: existing?.createdAt || body.createdAt || now,
      updatedAt: now,
    };

    await adminDb.collection("shops").doc(shopId).set(shopDoc, { merge: true });

    return NextResponse.json({
      success: true,
      persisted: true,
      shop: sanitizePublicShop(shopDoc),
    });
  } catch (err) {
    console.error("[POST /api/shops] Error saving shop:", err);
    return NextResponse.json({ success: false, error: "Failed to save shop" }, { status: 500 });
  }
}
