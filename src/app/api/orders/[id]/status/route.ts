import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { updateOrderStatusOnServer } from "@/lib/server/orders";
import type { OrderStatus } from "@/lib/types";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: orderId } = await params;
    const body = await req.json();
    const { newStatus } = body as { newStatus: OrderStatus };

    if (!newStatus) {
      return NextResponse.json(
        { error: "Missing newStatus parameter" },
        { status: 400 }
      );
    }

    const updatedOrder = await updateOrderStatusOnServer({
      orderId,
      newStatus,
      userId: authCtx.userId,
      isAdmin: authCtx.isAdmin,
    });

    return NextResponse.json({ success: true, order: updatedOrder });
  } catch (err: any) {
    console.error("[API /api/orders/[id]/status error]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to update status" },
      { status: 400 }
    );
  }
}
