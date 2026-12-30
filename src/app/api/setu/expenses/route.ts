import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import { expenseCreateSchema } from "@/lib/validation/setu";
import { ValidationError } from "@/lib/server/errors/app-error";
import {
  createShopExpense,
  deleteShopExpense,
  listShopExpenses,
} from "@/lib/server/services/billing-service";

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/expenses",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.EXPENSE_READ,
    handler: async ({ requestId, tenant, url }) => {
      const limit = Number(url.searchParams.get("limit") || 60);
      const expenses = await listShopExpenses({
        shopId: tenant.shopId,
        limit: Number.isFinite(limit) ? limit : 60,
      });
      return NextResponse.json({ success: true, requestId, expenses });
    },
  });
}

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/expenses",
    schema: expenseCreateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.EXPENSE_WRITE,
    auditAction: { action: "SETU_EXPENSE_RECORDED", targetType: "expenses" },
    handler: async ({ requestId, tenant, body }) => {
      const expense = await createShopExpense({
        shopId: tenant.shopId,
        input: body,
        actorId: tenant.auth.userId,
      });
      return NextResponse.json({ success: true, requestId, expense }, { status: 201 });
    },
  });
}

export async function DELETE(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "DELETE /api/setu/expenses",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.EXPENSE_DELETE,
    auditAction: { action: "SETU_EXPENSE_DELETED", targetType: "expenses" },
    handler: async ({ requestId, tenant, url }) => {
      const expenseId = url.searchParams.get("expenseId") || "";
      if (!expenseId.trim()) {
        throw new ValidationError("expenseId query parameter is required");
      }
      await deleteShopExpense({
        shopId: tenant.shopId,
        expenseId,
      });
      return NextResponse.json({ success: true, requestId, deletedId: expenseId });
    },
  });
}
