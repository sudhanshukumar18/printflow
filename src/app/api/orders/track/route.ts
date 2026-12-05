import { NextResponse } from "next/server";
import { trackOrderOnServer } from "@/lib/server/orders";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { orderNumber, trackingToken } = body;

    if (!orderNumber || !trackingToken) {
      return NextResponse.json(
        { error: "Both orderNumber and trackingToken are required" },
        { status: 400 }
      );
    }

    const order = await trackOrderOnServer(orderNumber, trackingToken);
    if (!order) {
      return NextResponse.json(
        { error: "Order not found or invalid tracking token" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, order });
  } catch (err: any) {
    console.error("[API /api/orders/track error]:", err);
    return NextResponse.json(
      { error: err?.message || "Tracking lookup failed" },
      { status: 500 }
    );
  }
}
