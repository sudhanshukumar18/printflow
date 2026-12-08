import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import {
  loadAuthorizedOrderOnServer,
  resolveOrderPrintInputsOnServer,
} from "@/lib/server/smart-print";
import {
  buildPrintReadyPdf,
  SmartPrintError,
} from "@/lib/smart-print-engine";
import type { Orientation } from "@/lib/types";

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
    let body: {
      pageSelection?: "ALL" | "CUSTOM";
      customPageRange?: string;
      orientation?: Orientation;
      copies?: number;
      fallbackToAllOnInvalidRange?: boolean;
      disposition?: "attachment" | "inline";
    } = {};
    try {
      body = await req.json();
    } catch {
      // Optional JSON body
    }

    const loaded = await loadAuthorizedOrderOnServer({
      orderIdOrNumber: orderId,
      userId: authCtx.userId,
      isAdmin: authCtx.isAdmin,
    });

    if (loaded.status === "db_unavailable") {
      return NextResponse.json(
        {
          error: "Firebase Admin is unavailable in this environment.",
          clientFallbackAllowed: true,
        },
        { status: 503 }
      );
    }

    if (loaded.status === "not_found") {
      return NextResponse.json(
        {
          error: "Order not found in server database.",
          clientFallbackAllowed: true,
        },
        { status: 404 }
      );
    }

    if (loaded.status === "forbidden") {
      return NextResponse.json(
        { error: "Forbidden: You do not own this print order." },
        { status: 403 }
      );
    }

    const { order, items } = loaded.data;

    let result;
    try {
      const { inputFiles, options } = await resolveOrderPrintInputsOnServer(
        order,
        items,
        {
          pageSelection: body.pageSelection,
          customPageRange: body.customPageRange,
          orientation: body.orientation,
          copies: body.copies,
          fallbackToAllOnInvalidRange: body.fallbackToAllOnInvalidRange,
        }
      );
      result = await buildPrintReadyPdf(inputFiles, options);
    } catch (err: unknown) {
      if (err instanceof SmartPrintError) {
        if (err.code === "FILE_NOT_FOUND") {
          return NextResponse.json(
            {
              error: err.message,
              code: err.code,
              clientFallbackAllowed: !order.documentPurged,
            },
            { status: order.documentPurged ? 410 : 404 }
          );
        }
        return NextResponse.json(
          {
            error: err.message,
            code: err.code,
          },
          { status: 422 }
        );
      }
      throw err;
    }

    const dispositionType =
      body.disposition === "inline" ? "inline" : "attachment";

    return new NextResponse(Buffer.from(result.pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${dispositionType}; filename="${result.fileName}"`,
        "Cache-Control": "no-store",
        "X-PrintFlow-Output-Pages": String(result.totalOutputPages),
        "X-PrintFlow-Per-Copy-Pages": String(result.totalPagesPerCopy),
        "X-PrintFlow-Copies": String(result.copies),
        "X-PrintFlow-Orientation": result.appliedOrientation,
        "X-PrintFlow-Page-Range": encodeURIComponent(result.appliedPageRange),
        "X-PrintFlow-Warnings": encodeURIComponent(
          JSON.stringify(result.warnings)
        ),
        "X-PrintFlow-Skipped": encodeURIComponent(
          JSON.stringify(result.skippedFiles)
        ),
      },
    });
  } catch (err: unknown) {
    console.error("[API /api/orders/[id]/smart-print error]:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to prepare print-ready PDF",
      },
      { status: 500 }
    );
  }
}
