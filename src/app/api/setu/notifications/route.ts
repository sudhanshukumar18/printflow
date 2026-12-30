import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import { notificationLogCreateSchema } from "@/lib/validation/setu";
import {
  listShopNotificationLogs,
  recordWhatsAppNotificationLog,
} from "@/lib/server/services/notification-service";

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/notifications",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.APPLICATION_READ,
    handler: async ({ requestId, tenant, url }) => {
      const applicationId = url.searchParams.get("applicationId") || undefined;
      const logs = await listShopNotificationLogs({
        shopId: tenant.shopId,
        applicationId,
      });
      return NextResponse.json({ success: true, requestId, logs });
    },
  });
}

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/notifications",
    schema: notificationLogCreateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.APPLICATION_WRITE,
    handler: async ({ requestId, tenant, body }) => {
      const log = await recordWhatsAppNotificationLog({
        shopId: tenant.shopId,
        input: body,
        actorId: tenant.auth.userId,
      });
      return NextResponse.json({ success: true, requestId, log }, { status: 201 });
    },
  });
}
