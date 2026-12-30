import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import { receiptCreateSchema } from "@/lib/validation/setu";
import {
  createSetuReceipt,
  listShopReceipts,
  listShopTransactions,
} from "@/lib/server/services/billing-service";

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/billing",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.BILLING_READ,
    handler: async ({ requestId, tenant, url }) => {
      const customerId = url.searchParams.get("customerId") || undefined;
      const receiptId = url.searchParams.get("receiptId") || undefined;
      const limit = Number(url.searchParams.get("limit") || 60);
      const safeLimit = Number.isFinite(limit) ? limit : 60;

      const [receipts, transactions] = await Promise.all([
        listShopReceipts({ shopId: tenant.shopId, customerId, limit: safeLimit }),
        listShopTransactions({ shopId: tenant.shopId, receiptId, limit: safeLimit }),
      ]);

      return NextResponse.json({
        success: true,
        requestId,
        receipts,
        transactions,
      });
    },
  });
}

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/billing",
    schema: receiptCreateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.BILLING_COLLECT,
    auditAction: { action: "SETU_RECEIPT_CREATED", targetType: "receipts" },
    handler: async ({ requestId, tenant, body }) => {
      const result = await createSetuReceipt({
        shopId: tenant.shopId,
        input: body,
        actorId: tenant.auth.userId,
      });

      return NextResponse.json(
        {
          success: true,
          requestId,
          receipt: result.receipt,
          initialTransaction: result.initialTransaction || null,
        },
        { status: 201 }
      );
    },
  });
}
