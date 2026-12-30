import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { ForbiddenError } from "@/lib/server/errors/app-error";
import { PERMISSIONS } from "@/lib/server/permissions";
import { applicationPackageSchema } from "@/lib/validation/setu";
import {
  buildSetuApplicationPackage,
  enqueuePdfIntoPrintQueue,
} from "@/lib/server/services/package-service";
import { recordAuditLog } from "@/lib/server/audit";

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/applications/package",
    schema: applicationPackageSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.APPLICATION_READ,
    handler: async ({ requestId, tenant, body }) => {
      if (body.mode === "SEND_TO_QUEUE" && !tenant.permissions.has(PERMISSIONS.ORDER_PRINT)) {
        throw new ForbiddenError(
          `Role ${tenant.role} does not permit ${PERMISSIONS.ORDER_PRINT}`,
          "INSUFFICIENT_PERMISSION"
        );
      }

      const pkg = await buildSetuApplicationPackage({
        shopId: tenant.shopId,
        applicationId: body.applicationId,
        docIds: body.docIds,
        paperSize: body.paperSize,
        copies: body.mode === "SEND_TO_QUEUE" ? 1 : body.copies,
        includeCoverSheet: body.includeCoverSheet,
      });

      if (body.mode === "SEND_TO_QUEUE") {
        const queued = await enqueuePdfIntoPrintQueue({
          shopId: tenant.shopId,
          actorId: tenant.auth.userId,
          fileBytes: pkg.pdfBytes,
          fileName: pkg.fileName,
          customerName: pkg.customerName,
          customerPhone: pkg.customerPhone,
          customerNotes: `Setu Application Package (${pkg.applicationNumber})`,
          paperSize: body.paperSize,
          colorMode: body.colorMode,
          sides: body.sides,
          copies: body.copies,
          applicationId: body.applicationId,
        });

        await recordAuditLog({
          shopId: tenant.shopId,
          actorId: tenant.auth.userId,
          actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
          action: "SETU_PACKAGE_SENT_TO_QUEUE",
          targetType: "orders",
          targetId: queued.order.id,
          requestId,
          metadata: {
            applicationId: body.applicationId,
            applicationNumber: pkg.applicationNumber,
            pageCount: queued.pageCount,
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
          { status: 201 }
        );
      }

      await recordAuditLog({
        shopId: tenant.shopId,
        actorId: tenant.auth.userId,
        actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
        action: "SETU_PACKAGE_PDF_DOWNLOADED",
        targetType: "applications",
        targetId: body.applicationId,
        requestId,
        metadata: {
          applicationNumber: pkg.applicationNumber,
          pagesPerCopy: pkg.totalPagesPerCopy,
          copies: pkg.copies,
        },
      });

      return new NextResponse(Buffer.from(pkg.pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${pkg.fileName}"`,
          "Cache-Control": "private, no-store",
        },
      });
    },
  });
}
