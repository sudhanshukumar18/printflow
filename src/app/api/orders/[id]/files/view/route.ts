import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { downloadAuthorizedOrderAssetOnServer } from "@/lib/server/issues";
import { IssueOperationError } from "@/lib/issue-logic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: orderId } = await params;
    const authCtx = await getServerAuthContext();
    const url = new URL(req.url);
    const storagePath = url.searchParams.get("storagePath") || "";
    const isDownload = url.searchParams.get("download") === "1";
    const trackingToken =
      req.headers.get("x-tracking-token") || url.searchParams.get("token");

    const asset = await downloadAuthorizedOrderAssetOnServer({
      orderId,
      storagePath,
      authCtx,
      trackingToken,
    });

    const disposition = isDownload ? "attachment" : "inline";
    const safeName = asset.fileName.replace(/["\r\n]/g, "_");

    return new NextResponse(Buffer.from(asset.bytes), {
      status: 200,
      headers: {
        "Content-Type": asset.contentType,
        "Content-Disposition": `${disposition}; filename="${safeName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err: unknown) {
    if (err instanceof IssueOperationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error("[API GET /api/orders/[id]/files/view error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load file" },
      { status: 500 }
    );
  }
}
