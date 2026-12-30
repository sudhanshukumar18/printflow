import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import { tokenActionSchema, tokenIssueSchema } from "@/lib/validation/setu";
import {
  callNextWaitingToken,
  issueSetuToken,
  listTokensForDay,
  updateSetuTokenStatus,
} from "@/lib/server/services/token-service";
import { getIstDateKey } from "@/lib/setu-analytics";

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/tokens",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.TOKEN_MANAGE,
    handler: async ({ requestId, tenant, url }) => {
      const dateKey = url.searchParams.get("dateKey") || getIstDateKey();
      const tokens = await listTokensForDay({
        shopId: tenant.shopId,
        dateKey,
      });
      return NextResponse.json({ success: true, requestId, dateKey, tokens });
    },
  });
}

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/tokens",
    schema: tokenIssueSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.TOKEN_MANAGE,
    auditAction: { action: "SETU_TOKEN_ISSUED", targetType: "tokens" },
    handler: async ({ requestId, tenant, body }) => {
      const token = await issueSetuToken({
        shopId: tenant.shopId,
        input: body,
        actorId: tenant.auth.userId,
      });
      return NextResponse.json({ success: true, requestId, token }, { status: 201 });
    },
  });
}

export async function PATCH(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "PATCH /api/setu/tokens",
    schema: tokenActionSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.TOKEN_MANAGE,
    auditAction: { action: "SETU_TOKEN_UPDATED", targetType: "tokens" },
    handler: async ({ requestId, tenant, body }) => {
      if ("action" in body) {
        const result = await callNextWaitingToken({
          shopId: tenant.shopId,
          counterNumber: body.counterNumber,
        });
        return NextResponse.json({
          success: true,
          requestId,
          calledToken: result.calledToken,
          completedPreviousId: result.completedPreviousId,
        });
      }

      const token = await updateSetuTokenStatus({
        shopId: tenant.shopId,
        tokenId: body.tokenId,
        status: body.status,
        counterNumber: body.counterNumber,
      });
      return NextResponse.json({ success: true, requestId, token });
    },
  });
}
