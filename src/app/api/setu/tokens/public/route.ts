import { NextResponse } from "next/server";
import { createRequestId, NotFoundError, toErrorResponse, ValidationError } from "@/lib/server/errors/app-error";
import { getPublicShopQueueBoard } from "@/lib/server/services/token-service";

export async function GET(req: Request) {
  const requestId = createRequestId();
  try {
    const url = new URL(req.url);
    const shopRef = (url.searchParams.get("shop") || "").trim();
    if (!shopRef) {
      throw new ValidationError("Missing shop slug or id query parameter");
    }

    const board = await getPublicShopQueueBoard(shopRef);
    if (!board) {
      throw new NotFoundError("Setu shop queue board not found");
    }

    return NextResponse.json(
      { success: true, requestId, board },
      { headers: { "Cache-Control": "no-store", "x-request-id": requestId } }
    );
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}
