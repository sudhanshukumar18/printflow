import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import {
  inviteShopMember,
  listMembershipsForUser,
  listShopMembers,
  updateShopMember,
} from "@/lib/server/repositories/shop-member-repo";
import {
  shopMemberInviteSchema,
  shopMemberUpdateSchema,
} from "@/lib/validation/setu";
import { getServerAuthContext } from "@/lib/server/auth";
import { createRequestId, toErrorResponse, UnauthorizedError, ValidationError } from "@/lib/server/errors/app-error";
import { recordAuditLog } from "@/lib/server/audit";

/**
 * GET /api/setu/members?shopId=...  -> list staff members for a shop (OWNER/Admin)
 * GET /api/setu/members?mine=1      -> list active shop memberships for current Clerk user
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.get("mine") === "1") {
    const requestId = createRequestId();
    try {
      const authCtx = await getServerAuthContext();
      if (!authCtx) throw new UnauthorizedError();
      const memberships = await listMembershipsForUser({
        userId: authCtx.userId,
        email: authCtx.email,
      });
      return NextResponse.json(
        { success: true, requestId, memberships },
        { headers: { "x-request-id": requestId } }
      );
    } catch (err) {
      return toErrorResponse(err, requestId);
    }
  }

  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/members",
    resolveShopId: (_body, u) => {
      const shopId = (u.searchParams.get("shopId") || "").trim();
      if (!shopId) throw new ValidationError("shopId query parameter is required");
      return shopId;
    },
    requiredPermission: PERMISSIONS.STAFF_MANAGE,
    handler: async ({ requestId, tenant }) => {
      const members = await listShopMembers(tenant.shopId);
      return NextResponse.json({
        success: true,
        requestId,
        members,
      });
    },
  });
}

/**
 * POST /api/setu/members -> invite a staff member by Clerk email (OWNER only)
 */
export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/members",
    schema: shopMemberInviteSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.STAFF_MANAGE,
    handler: async ({ requestId, tenant, body }) => {
      const member = await inviteShopMember({
        shopId: tenant.shopId,
        email: body.email,
        name: body.name,
        role: body.role,
        invitedBy: tenant.auth.userId,
      });

      await recordAuditLog({
        shopId: tenant.shopId,
        actorId: tenant.auth.userId,
        actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
        action: "STAFF_MEMBER_INVITED",
        targetType: "shopMembers",
        targetId: member.id,
        requestId,
        metadata: { role: member.role },
      });

      return NextResponse.json(
        { success: true, requestId, member },
        { status: 201 }
      );
    },
  });
}

/**
 * PATCH /api/setu/members -> update role or disable/enable a member (OWNER only)
 */
export async function PATCH(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "PATCH /api/setu/members",
    schema: shopMemberUpdateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.STAFF_MANAGE,
    handler: async ({ requestId, tenant, body }) => {
      const member = await updateShopMember({
        shopId: tenant.shopId,
        memberId: body.memberId,
        role: body.role,
        status: body.status,
      });

      await recordAuditLog({
        shopId: tenant.shopId,
        actorId: tenant.auth.userId,
        actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
        action: "STAFF_MEMBER_UPDATED",
        targetType: "shopMembers",
        targetId: member.id,
        requestId,
        metadata: { role: member.role, status: member.status },
      });

      return NextResponse.json({
        success: true,
        requestId,
        member,
      });
    },
  });
}
