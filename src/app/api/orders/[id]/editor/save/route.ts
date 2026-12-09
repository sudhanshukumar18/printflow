import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { saveEditedOrderPdfOnServer } from "@/lib/server/editor";
import { IssueOperationError } from "@/lib/issue-logic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: orderId } = await params;
    const authCtx = await getServerAuthContext();

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json(
        { error: "Invalid multipart form data or file exceeds upload limit.", code: "INVALID_FORM_DATA" },
        { status: 400 }
      );
    }
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing edited PDF file.", code: "MISSING_FILE" },
        { status: 400 }
      );
    }

    const trackingToken =
      req.headers.get("x-tracking-token") ||
      (typeof formData.get("trackingToken") === "string"
        ? String(formData.get("trackingToken"))
        : null);

    const pageSelectionRaw = formData.get("pageSelection");
    const pageSelection =
      pageSelectionRaw === "CUSTOM"
        ? "CUSTOM"
        : pageSelectionRaw === "ALL"
          ? "ALL"
          : undefined;
    const customPageRange =
      typeof formData.get("customPageRange") === "string"
        ? String(formData.get("customPageRange"))
        : undefined;
    const selectedPageCountRaw = formData.get("selectedPageCount");
    const selectedPageCount =
      typeof selectedPageCountRaw === "string" && Number(selectedPageCountRaw) > 0
        ? Math.floor(Number(selectedPageCountRaw))
        : undefined;
    const setAsActivePrintSource =
      formData.get("setAsActivePrintSource") === "true";
    const operationsSummary =
      typeof formData.get("operationsSummary") === "string"
        ? String(formData.get("operationsSummary"))
        : undefined;

    const bytes = new Uint8Array(await file.arrayBuffer());

    const result = await saveEditedOrderPdfOnServer({
      orderId,
      authCtx,
      trackingToken,
      fileName: file.name || "edited-document.pdf",
      bytes,
      pageSelection,
      customPageRange,
      selectedPageCount,
      setAsActivePrintSource,
      operationsSummary,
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
    console.error("[API POST /api/orders/[id]/editor/save error]:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to save edited document",
      },
      { status: 500 }
    );
  }
}
