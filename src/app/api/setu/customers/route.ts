import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import {
  customerCreateSchema,
  customerUpdateSchema,
} from "@/lib/validation/setu";
import { ValidationError } from "@/lib/server/errors/app-error";
import {
  createShopCustomer,
  listShopCustomers,
  softDeleteShopCustomer,
  updateShopCustomer,
} from "@/lib/server/repositories/customer-repo";

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/customers",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.CUSTOMER_READ,
    handler: async ({ requestId, tenant, url }) => {
      const search = url.searchParams.get("search") || undefined;
      const limit = Number(url.searchParams.get("limit") || 60);
      const customers = await listShopCustomers({
        shopId: tenant.shopId,
        search,
        limit: Number.isFinite(limit) ? limit : 60,
      });
      return NextResponse.json({ success: true, requestId, customers });
    },
  });
}

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/customers",
    schema: customerCreateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.CUSTOMER_WRITE,
    auditAction: { action: "CUSTOMER_CREATED", targetType: "customers" },
    handler: async ({ requestId, tenant, body }) => {
      const customer = await createShopCustomer({
        shopId: tenant.shopId,
        input: body,
        actorId: tenant.auth.userId,
      });
      return NextResponse.json({ success: true, requestId, customer }, { status: 201 });
    },
  });
}

export async function PATCH(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "PATCH /api/setu/customers",
    schema: customerUpdateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.CUSTOMER_WRITE,
    auditAction: { action: "CUSTOMER_UPDATED", targetType: "customers" },
    handler: async ({ requestId, tenant, body }) => {
      const customer = await updateShopCustomer({
        shopId: tenant.shopId,
        input: body,
      });
      return NextResponse.json({ success: true, requestId, customer });
    },
  });
}

export async function DELETE(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "DELETE /api/setu/customers",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.CUSTOMER_DELETE,
    auditAction: { action: "CUSTOMER_SOFT_DELETED", targetType: "customers" },
    handler: async ({ requestId, tenant, url }) => {
      const customerId = url.searchParams.get("customerId") || "";
      if (!customerId.trim()) {
        throw new ValidationError("customerId query parameter is required");
      }
      await softDeleteShopCustomer({
        shopId: tenant.shopId,
        customerId,
      });
      return NextResponse.json({ success: true, requestId, deletedId: customerId });
    },
  });
}
