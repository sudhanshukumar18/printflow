import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import { applicationStatusUpdateSchema } from "@/lib/validation/setu";
import { transitionApplicationStatus } from "@/lib/server/services/application-service";

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/applications/status",
    schema: applicationStatusUpdateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.APPLICATION_STATUS_UPDATE,
    auditAction: {
      action: "SETU_APPLICATION_STATUS_TRANSITIONED",
      targetType: "applications",
    },
    handler: async ({ requestId, tenant, body }) => {
      const result = await transitionApplicationStatus({
        shopId: tenant.shopId,
        input: body,
        actorId: tenant.auth.userId,
        actorName: tenant.auth.email || tenant.role,
      });

      return NextResponse.json({
        success: true,
        requestId,
        application: result.application,
        historyItem: result.historyItem,
      });
    },
  });
}
