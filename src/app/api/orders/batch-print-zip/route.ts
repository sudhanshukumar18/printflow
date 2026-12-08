import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import {
  loadAuthorizedOrderOnServer,
  resolveOrderPrintInputsOnServer,
} from "@/lib/server/smart-print";
import {
  buildBatchPrintZip,
  buildPrintReadyPdf,
  SmartPrintError,
  type BatchZipOrderInput,
} from "@/lib/smart-print-engine";

const MAX_BATCH_ORDERS = 30;

export async function POST(req: Request) {
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const orderIds = Array.isArray(body?.orderIds)
      ? (body.orderIds as unknown[]).filter(
          (id): id is string => typeof id === "string" && id.trim().length > 0
        )
      : [];
    const fallbackToAllOnInvalidRange = Boolean(
      body?.fallbackToAllOnInvalidRange
    );

    if (orderIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one order to download as ZIP." },
        { status: 400 }
      );
    }

    if (orderIds.length > MAX_BATCH_ORDERS) {
      return NextResponse.json(
        {
          error: `Batch limit exceeded: select up to ${MAX_BATCH_ORDERS} orders at once.`,
        },
        { status: 400 }
      );
    }

    const batchInputs: BatchZipOrderInput[] = [];
    let anyDbUnavailable = false;
    const missingOrderIds: string[] = [];

    for (const orderId of orderIds) {
      const loaded = await loadAuthorizedOrderOnServer({
        orderIdOrNumber: orderId,
        userId: authCtx.userId,
        isAdmin: authCtx.isAdmin,
      });

      if (loaded.status === "db_unavailable") {
        anyDbUnavailable = true;
        break;
      }

      if (loaded.status === "forbidden") {
        return NextResponse.json(
          { error: `Forbidden: You do not own order ${orderId}.` },
          { status: 403 }
        );
      }

      if (loaded.status === "not_found") {
        missingOrderIds.push(orderId);
        continue;
      }

      const { order, items } = loaded.data;
      try {
        const { inputFiles, options } = await resolveOrderPrintInputsOnServer(
          order,
          items,
          { fallbackToAllOnInvalidRange }
        );
        const result = await buildPrintReadyPdf(inputFiles, options);
        batchInputs.push({ order, result });
      } catch (err: unknown) {
        const msg =
          err instanceof SmartPrintError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Failed to process PDF";
        batchInputs.push({ order, error: msg });
      }
    }

    if (anyDbUnavailable || missingOrderIds.length > 0) {
      if (anyDbUnavailable || batchInputs.length === 0) {
        return NextResponse.json(
          {
            error: "Orders unavailable in server storage; falling back to client processing.",
            clientFallbackAllowed: true,
          },
          { status: anyDbUnavailable ? 503 : 404 }
        );
      }
      for (const missingId of missingOrderIds) {
        batchInputs.push({
          order: {
            id: missingId,
            orderNumber: missingId,
            printCenterId: "",
            customerId: "",
            status: "SUBMITTED",
            paymentStatus: "PENDING",
            subtotal: 0,
            serviceTotal: 0,
            deliveryFee: 0,
            totalAmount: 0,
            currency: "INR",
            createdAt: new Date().toISOString(),
          },
          error: "Order not found in server database.",
        });
      }
    }

    const zipResult = await buildBatchPrintZip(batchInputs);

    return new NextResponse(Buffer.from(zipResult.zipBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipResult.fileName}"`,
        "Cache-Control": "no-store",
        "X-PrintFlow-Batch-Included": String(zipResult.includedOrders.length),
        "X-PrintFlow-Batch-Failed": encodeURIComponent(
          JSON.stringify(zipResult.failedOrders)
        ),
        "X-PrintFlow-Batch-Pages": String(zipResult.totalPdfPages),
      },
    });
  } catch (err: unknown) {
    console.error("[API /api/orders/batch-print-zip error]:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to prepare batch ZIP archive",
      },
      { status: 500 }
    );
  }
}
