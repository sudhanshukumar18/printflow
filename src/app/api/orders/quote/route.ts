import { NextResponse } from "next/server";
import { calculateTrustedQuote } from "@/lib/server/pricing";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { shopId, pages, copies, paperSize, colorMode, sides, selectedServices, deliveryFee } = body;

    if (!shopId) {
      return NextResponse.json({ error: "Missing required field: shopId" }, { status: 400 });
    }

    const quote = await calculateTrustedQuote({
      shopId,
      pages: Number(pages) || 1,
      copies: Number(copies) || 1,
      paperSize,
      colorMode,
      sides,
      selectedServices,
      deliveryFee: Number(deliveryFee) || 0,
    });

    return NextResponse.json({ success: true, quote });
  } catch (err: any) {
    console.error("[API orders/quote error]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to calculate quote" },
      { status: 500 }
    );
  }
}
