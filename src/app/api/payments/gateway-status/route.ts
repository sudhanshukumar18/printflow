import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { getServerGatewayAvailability } from "@/lib/server/payment-gateways";

export async function GET() {
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const availability = getServerGatewayAvailability();
    return NextResponse.json({
      success: true,
      gateways: availability,
    });
  } catch (err: unknown) {
    console.error("[API GET /api/payments/gateway-status error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to inspect gateway status" },
      { status: 500 }
    );
  }
}
