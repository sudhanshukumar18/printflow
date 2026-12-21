import type { NextResponse } from "next/server";
import type { ZodType } from "zod";
import { getAdminDb } from "../firebase-admin";
import { getServerAuthContext, type ServerAuthContext } from "../auth";
import {
  createRequestId,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  toErrorResponse,
  UnauthorizedError,
} from "../errors/app-error";
import {
  assertPermission,
  resolveEffectivePermissions,
  type Permission,
  type PermissionOverrides,
  type ShopMemberRole,
} from "../permissions";
import {
  buildMemberId,
  findActiveShopMembership,
  type ShopMemberRecord,
} from "../repositories/shop-member-repo";
import { parseJsonBody } from "../validation/parse";
import { recordAuditLog } from "../audit";
import { getRequestLogger } from "../logger";

export interface TenantMemberContext {
  auth: ServerAuthContext;
  shopId: string;
  role: ShopMemberRole;
  permissions: Set<Permission>;
  memberId: string;
}

/**
 * Strictly resolves an authenticated user's membership and role inside a shop.
 * Fails closed whenever Admin DB is unavailable or no valid membership exists.
 */
export async function resolveShopMemberContext(params: {
  authCtx: ServerAuthContext | null;
  shopId: string;
  requiredPermission?: Permission;
}): Promise<TenantMemberContext> {
  const { authCtx, shopId, requiredPermission } = params;

  if (!authCtx) {
    throw new UnauthorizedError("Active Clerk session required");
  }
  if (!shopId || !shopId.trim()) {
    throw new ForbiddenError("Valid shopId is required");
  }

  if (authCtx.isAdmin) {
    const perms = resolveEffectivePermissions("OWNER");
    if (requiredPermission) assertPermission("OWNER", requiredPermission);
    return {
      auth: authCtx,
      shopId,
      role: "OWNER",
      permissions: perms,
      memberId: `admin_${authCtx.userId}`,
    };
  }

  const db = getAdminDb();
  if (!db) {
    throw new ServiceUnavailableError("Authorization service unavailable");
  }

  // 1. Check shopMembers collection (and claim pre-invited matching email if needed)
  const member = await findActiveShopMembership({
    shopId,
    userId: authCtx.userId,
    email: authCtx.email,
  });

  if (member) {
    if (requiredPermission) {
      assertPermission(member.role, requiredPermission, member.permissions);
    }
    return {
      auth: authCtx,
      shopId,
      role: member.role,
      permissions: resolveEffectivePermissions(member.role, member.permissions),
      memberId: member.id,
    };
  }

  // 2. Non-destructive dual-read bridge for legacy single-owner shops
  const shopSnap = await db.collection("shops").doc(shopId).get();
  if (!shopSnap.exists) {
    throw new NotFoundError("Shop not found");
  }

  const shopData = shopSnap.data() as { ownerId?: string } | undefined;
  if (shopData?.ownerId && shopData.ownerId === authCtx.userId) {
    // Lazily ensure legacy owner has a shopMembers OWNER record without blocking
    if (authCtx.email) {
      const now = new Date().toISOString();
      const memberId = buildMemberId(shopId, authCtx.email);
      const backfillRecord: ShopMemberRecord = {
        id: memberId,
        shopId,
        userId: authCtx.userId,
        email: authCtx.email,
        name: "Shop Owner",
        role: "OWNER",
        status: "ACTIVE",
        invitedBy: "system_migration",
        createdAt: now,
        updatedAt: now,
      };
      await db.collection("shopMembers").doc(memberId).set(backfillRecord, { merge: true }).catch(() => {});
    }

    if (requiredPermission) {
      assertPermission("OWNER", requiredPermission);
    }
    return {
      auth: authCtx,
      shopId,
      role: "OWNER",
      permissions: resolveEffectivePermissions("OWNER"),
      memberId: `owner_${authCtx.userId}`,
    };
  }

  throw new ForbiddenError("You are not a member of this shop");
}

export async function runWithTenantGuard<TBody = unknown>(params: {
  req: Request;
  routeName: string;
  schema?: ZodType<TBody>;
  resolveShopId: (parsedBody: TBody, url: URL) => string;
  requiredPermission?: Permission;
  auditAction?: { action: string; targetType: string };
  handler: (ctx: {
    requestId: string;
    tenant: TenantMemberContext;
    body: TBody;
    url: URL;
    log: ReturnType<typeof getRequestLogger>;
  }) => Promise<NextResponse>;
}): Promise<NextResponse> {
  const requestId = createRequestId();
  const url = new URL(params.req.url);
  const log = getRequestLogger({ requestId, route: params.routeName });

  try {
    const authCtx = await getServerAuthContext();
    const body = params.schema
      ? await parseJsonBody(params.req, params.schema)
      : (undefined as unknown as TBody);

    const shopId = params.resolveShopId(body, url);
    const tenant = await resolveShopMemberContext({
      authCtx,
      shopId,
      requiredPermission: params.requiredPermission,
    });

    const routeLog = getRequestLogger({
      requestId,
      route: params.routeName,
      shopId: tenant.shopId,
      userId: tenant.auth.userId,
    });

    const response = await params.handler({
      requestId,
      tenant,
      body,
      url,
      log: routeLog,
    });

    if (params.auditAction && response.ok) {
      await recordAuditLog({
        shopId: tenant.shopId,
        actorId: tenant.auth.userId,
        actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
        action: params.auditAction.action,
        targetType: params.auditAction.targetType,
        targetId: tenant.shopId,
        requestId,
      });
    }

    response.headers.set("x-request-id", requestId);
    return response;
  } catch (err) {
    log.warn(
      { err: err instanceof Error ? err.message : String(err) },
      "API request rejected or failed"
    );
    return toErrorResponse(err, requestId);
  }
}

export type { PermissionOverrides };
