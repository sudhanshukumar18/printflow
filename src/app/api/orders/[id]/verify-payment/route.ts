import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { verifyOrderPaymentOnServer } from "@/lib/server/orders";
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
    const {
      paymentStatus = "PAID",
      upiRefNumber,
      upiApp,
      advanceToStatus,
    } = body as {
      paymentStatus: "PAID" | "PAID_AT_COUNTER";
      upiRefNumber?: string;
      upiApp?: string;
      advanceToStatus?: OrderStatus;
    };

    if (paymentStatus !== "PAID" && paymentStatus !== "PAID_AT_COUNTER") {
      return NextResponse.json(
        { error: "Invalid payment status. Must be PAID or PAID_AT_COUNTER" },
        { status: 400 }
      );
    }

    const updatedOrder = await verifyOrderPaymentOnServer({
      orderId,
      paymentStatus,
      userId: authCtx.userId,
      isAdmin: authCtx.isAdmin,
      upiRefNumber,
      upiApp,
      advanceToStatus,
    });

    return NextResponse.json({ success: true, order: updatedOrder });
  } catch (err: any) {
    console.error("[API /api/orders/[id]/verify-payment error]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to verify payment" },
      { status: 400 }
    );
  }
}
