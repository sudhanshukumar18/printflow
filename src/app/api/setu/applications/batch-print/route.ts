import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { ForbiddenError } from "@/lib/server/errors/app-error";
import { PERMISSIONS } from "@/lib/server/permissions";
import { applicationBatchPrintSchema } from "@/lib/validation/setu";
import {
  buildBatchApplicationsZip,
  buildSetuApplicationPackage,
  enqueuePdfIntoPrintQueue,
} from "@/lib/server/services/package-service";
import { recordAuditLog } from "@/lib/server/audit";

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/applications/batch-print",
    schema: applicationBatchPrintSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.APPLICATION_READ,
    handler: async ({ requestId, tenant, body }) => {
      if (body.mode === "SEND_TO_QUEUE" && !tenant.permissions.has(PERMISSIONS.ORDER_PRINT)) {
        throw new ForbiddenError(
          `Role ${tenant.role} does not permit ${PERMISSIONS.ORDER_PRINT}`,
          "INSUFFICIENT_PERMISSION"
        );
      }

      if (body.mode === "SEND_TO_QUEUE") {
        const enqueuedOrders: Array<{ applicationId: string; orderNumber: string; orderId: string }> = [];
        const failed: Array<{ applicationId: string; error: string }> = [];

        for (const appId of body.applicationIds) {
          try {
            const pkg = await buildSetuApplicationPackage({
              shopId: tenant.shopId,
              applicationId: appId,
              paperSize: body.paperSize,
              copies: 1,
              includeCoverSheet: body.includeCoverSheet,
            });
            const queued = await enqueuePdfIntoPrintQueue({
              shopId: tenant.shopId,
              actorId: tenant.auth.userId,
              fileBytes: pkg.pdfBytes,
              fileName: pkg.fileName,
              customerName: pkg.customerName,
              customerPhone: pkg.customerPhone,
              customerNotes: `Bulk Setu Package (${pkg.applicationNumber})`,
              paperSize: body.paperSize,
              colorMode: body.colorMode,
              sides: body.sides,
              copies: 1,
              applicationId: appId,
            });
            enqueuedOrders.push({
              applicationId: appId,
              orderNumber: queued.order.orderNumber,
              orderId: queued.order.id,
            });
          } catch (err) {
            failed.push({
              applicationId: appId,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        await recordAuditLog({
          shopId: tenant.shopId,
          actorId: tenant.auth.userId,
          actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
          action: "SETU_BATCH_SENT_TO_QUEUE",
          targetType: "orders",
          targetId: tenant.shopId,
          requestId,
          metadata: {
            requestedCount: body.applicationIds.length,
            enqueuedCount: enqueuedOrders.length,
            failedCount: failed.length,
          },
        });

        return NextResponse.json(
          {
            success: true,
            requestId,
            enqueuedOrders,
            failed,
          },
          { status: 201 }
        );
      }

      const zipResult = await buildBatchApplicationsZip({
        shopId: tenant.shopId,
        applicationIds: body.applicationIds,
        paperSize: body.paperSize,
        includeCoverSheet: body.includeCoverSheet,
      });

      await recordAuditLog({
        shopId: tenant.shopId,
        actorId: tenant.auth.userId,
        actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
        action: "SETU_BATCH_ZIP_DOWNLOADED",
        targetType: "applications",
        targetId: tenant.shopId,
        requestId,
        metadata: {
          requestedCount: body.applicationIds.length,
          successCount: zipResult.successCount,
          failedCount: zipResult.failed.length,
        },
      });

      return new NextResponse(Buffer.from(zipResult.zipBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="${zipResult.fileName}"`,
          "Cache-Control": "private, no-store",
        },
      });
    },
  });
}
