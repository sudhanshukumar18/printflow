import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { uploadIssueAttachmentOnServer } from "@/lib/server/issues";
import { IssueOperationError } from "@/lib/issue-logic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; issueId: string }> }
) {
  try {
    const { id: orderId, issueId } = await params;
    const authCtx = await getServerAuthContext();

    const formData = await req.formData();
    const file = formData.get("file");
    const kindRaw = formData.get("kind");
    const trackingToken =
      req.headers.get("x-tracking-token") ||
      (typeof formData.get("trackingToken") === "string"
        ? String(formData.get("trackingToken"))
        : null);
    const pageCountRaw = formData.get("pageCount");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing file in upload request", code: "MISSING_FILE" },
        { status: 400 }
      );
    }

    const kind =
      kindRaw === "PAYMENT_PROOF" ? "PAYMENT_PROOF" : "CORRECTED_FILE";
    const pageCount =
      typeof pageCountRaw === "string" && Number(pageCountRaw) > 0
        ? Math.floor(Number(pageCountRaw))
        : 1;

    const bytes = new Uint8Array(await file.arrayBuffer());

    const result = await uploadIssueAttachmentOnServer({
      orderId,
      issueId,
      authCtx,
      trackingToken,
      kind,
      fileName: file.name,
      mimeType: file.type,
      bytes,
      pageCount,
    });

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof IssueOperationError) {
      const clientFallbackAllowed =
        err.code === "DB_UNAVAILABLE" ||
        err.code === "ORDER_NOT_FOUND" ||
        err.code === "STORAGE_UNAVAILABLE";
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          ...(clientFallbackAllowed ? { clientFallbackAllowed: true } : {}),
        },
        { status: err.statusCode }
      );
    }
    console.error(
      "[API POST /api/orders/[id]/issues/[issueId]/upload error]:",
      err
    );
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}
