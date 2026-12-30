import { NextResponse } from "next/server";
import { createOrderOnServer } from "@/lib/server/orders";
import { getServerAuthContext, verifyShopOwnership } from "@/lib/server/auth";
import { getAdminDb } from "@/lib/server/firebase-admin";
import type { PrintOrder } from "@/lib/types";

// POST /api/orders — Customer creates order (trusted pricing + tracking token generated)
export async function POST(req: Request) {
  try {
    const authCtx = await getServerAuthContext();
    const body = await req.json();
    const result = await createOrderOnServer({
      ...body,
      // Bind authenticated customerId strictly from server Clerk session when signed in
      customerId: authCtx?.userId || body.customerId,
    });

    return NextResponse.json(
      {
        success: true,
        order: result.order,
        trackingToken: result.trackingToken,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("[API POST /api/orders error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create order" },
      { status: 400 }
    );
  }
}

// GET /api/orders?shopId=... — Shop owner retrieves shop orders
export async function GET(req: Request) {
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const shopId = searchParams.get("shopId");

    if (!shopId) {
      return NextResponse.json({ error: "Missing shopId parameter" }, { status: 400 });
    }

    // Verify caller is owner of shopId or admin
    const isAuthorized = await verifyShopOwnership(authCtx.userId, shopId, authCtx.isAdmin);
    if (!isAuthorized) {
      return NextResponse.json(
        { error: "Forbidden: You do not own this shop" },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ orders: [] });
    }

    const snap = await db
      .collection("orders")
      .where("printCenterId", "==", shopId)
      .limit(200)
      .get();

    const orders: PrintOrder[] = snap.docs.map((d) => d.data() as PrintOrder);
    orders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return NextResponse.json({ success: true, orders });
  } catch (err: unknown) {
    console.error("[API GET /api/orders error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch orders" },
      { status: 500 }
    );
  }
}
