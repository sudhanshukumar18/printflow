import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { resolveShopMemberContext } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import {
  createRequestId,
  toErrorResponse,
  ValidationError,
} from "@/lib/server/errors/app-error";
import { parseValueWithSchema } from "@/lib/server/validation/parse";
import { validateFileMagicBytes } from "@/lib/server/validation/file-signature";
import { setuEnqueuePrintSchema } from "@/lib/validation/setu";
import { enqueuePdfIntoPrintQueue } from "@/lib/server/services/package-service";
import { recordAuditLog } from "@/lib/server/audit";

const MAX_PRINT_ENQUEUE_BYTES = 50 * 1024 * 1024; // 50 MB

export async function POST(req: Request) {
  const requestId = createRequestId();
  try {
    const authCtx = await getServerAuthContext();
    const formData = await req.formData();

    const shopId = String(formData.get("shopId") || "").trim();
    const tenant = await resolveShopMemberContext({
      authCtx,
      shopId,
      requiredPermission: PERMISSIONS.ORDER_PRINT,
    });

    const parsed = parseValueWithSchema(
      {
        shopId: tenant.shopId,
        customerName: String(formData.get("customerName") || "Setu Counter Print"),
        customerPhone: String(formData.get("customerPhone") || "9999999999"),
        customerNotes: formData.get("customerNotes")
          ? String(formData.get("customerNotes"))
          : undefined,
        paperSize: String(formData.get("paperSize") || "A4"),
        colorMode: String(formData.get("colorMode") || "BW"),
        sides: String(formData.get("sides") || "SINGLE"),
        copies: Number(formData.get("copies") || 1),
        applicationId: formData.get("applicationId")
          ? String(formData.get("applicationId"))
          : undefined,
      },
      setuEnqueuePrintSchema
    );

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new ValidationError("PDF file is required to send to Print Queue");
    }

    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    const magic = validateFileMagicBytes(bytes, {
      allowedKinds: ["PDF"],
      maxBytes: MAX_PRINT_ENQUEUE_BYTES,
    });
    if (!magic.valid) {
      throw new ValidationError(magic.error || "Only valid PDF files can be queued for printing");
    }

    const queued = await enqueuePdfIntoPrintQueue({
      shopId: tenant.shopId,
      actorId: tenant.auth.userId,
      fileBytes: bytes,
      fileName: fileEntry.name || "Setu_Print.pdf",
      customerName: parsed.customerName,
      customerPhone: parsed.customerPhone,
      customerNotes: parsed.customerNotes,
      paperSize: parsed.paperSize,
      colorMode: parsed.colorMode,
      sides: parsed.sides,
      copies: parsed.copies,
      applicationId: parsed.applicationId,
    });

    await recordAuditLog({
      shopId: tenant.shopId,
      actorId: tenant.auth.userId,
      actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
      action: "SETU_DOCUMENT_ENQUEUED_TO_PRINT",
      targetType: "orders",
      targetId: queued.order.id,
      requestId,
      metadata: {
        orderNumber: queued.order.orderNumber,
        pageCount: queued.pageCount,
        paperSize: parsed.paperSize,
        colorMode: parsed.colorMode,
      },
    });

    return NextResponse.json(
      {
        success: true,
        requestId,
        order: queued.order,
        fileName: queued.fileName,
        pageCount: queued.pageCount,
      },
      { status: 201, headers: { "x-request-id": requestId } }
    );
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}
