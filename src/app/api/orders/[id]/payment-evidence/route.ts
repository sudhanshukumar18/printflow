import { NextResponse } from "next/server";
import { submitPaymentEvidenceOnServer } from "@/lib/server/orders";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: orderId } = await params;
    const body = await req.json();
    const { trackingToken, upiRefNumber, upiApp, screenshotUrl } = body;

    if (!trackingToken) {
      return NextResponse.json(
        { error: "Missing trackingToken required to submit payment evidence" },
        { status: 401 }
      );
    }

    const success = await submitPaymentEvidenceOnServer({
      orderId,
      trackingToken,
      upiRefNumber,
      upiApp,
      screenshotUrl,
    });

    if (!success) {
      return NextResponse.json(
        { error: "Invalid tracking token or order not found" },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Payment evidence submitted successfully. Awaiting shop owner verification.",
    });
  } catch (err: any) {
    console.error("[API /api/orders/[id]/payment-evidence error]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to submit payment evidence" },
      { status: 500 }
    );
  }
}
