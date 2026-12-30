import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import {
  APPLICATION_STATUS_VALUES,
  applicationCreateSchema,
  applicationPatchSchema,
} from "@/lib/validation/setu";
import type { SetuApplicationStatus } from "@/lib/types/setu";
import {
  createSetuApplication,
  getApplicationDetails,
  listShopApplications,
  updateSetuApplication,
} from "@/lib/server/services/application-service";

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/applications",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.APPLICATION_READ,
    handler: async ({ requestId, tenant, url }) => {
      const applicationId = url.searchParams.get("applicationId");
      if (applicationId) {
        const details = await getApplicationDetails({
          shopId: tenant.shopId,
          applicationId,
        });
        return NextResponse.json({
          success: true,
          requestId,
          application: details.application,
          history: details.history,
        });
      }

      const rawStatus = url.searchParams.get("status") || undefined;
      const status =
        rawStatus && (APPLICATION_STATUS_VALUES as readonly string[]).includes(rawStatus)
          ? (rawStatus as SetuApplicationStatus)
          : undefined;
      const customerId = url.searchParams.get("customerId") || undefined;
      const limit = Number(url.searchParams.get("limit") || 60);

      const applications = await listShopApplications({
        shopId: tenant.shopId,
        status,
        customerId,
        limit: Number.isFinite(limit) ? limit : 60,
      });

      return NextResponse.json({ success: true, requestId, applications });
    },
  });
}

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/applications",
    schema: applicationCreateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.APPLICATION_WRITE,
    auditAction: { action: "SETU_APPLICATION_CREATED", targetType: "applications" },
    handler: async ({ requestId, tenant, body }) => {
      const result = await createSetuApplication({
        shopId: tenant.shopId,
        input: body,
        actorId: tenant.auth.userId,
        actorName: tenant.auth.email || tenant.role,
      });
      return NextResponse.json(
        {
          success: true,
          requestId,
          application: result.application,
          historyItem: result.historyItem,
        },
        { status: 201 }
      );
    },
  });
}

export async function PATCH(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "PATCH /api/setu/applications",
    schema: applicationPatchSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.APPLICATION_WRITE,
    auditAction: { action: "SETU_APPLICATION_UPDATED", targetType: "applications" },
    handler: async ({ requestId, tenant, body }) => {
      const application = await updateSetuApplication({
        shopId: tenant.shopId,
        input: body,
      });
      return NextResponse.json({ success: true, requestId, application });
    },
  });
}
