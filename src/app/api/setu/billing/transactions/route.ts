import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { ForbiddenError } from "@/lib/server/errors/app-error";
import { PERMISSIONS } from "@/lib/server/permissions";
import { billingPaymentSchema } from "@/lib/validation/setu";
import { recordReceiptTransaction } from "@/lib/server/services/billing-service";
import { recordAuditLog } from "@/lib/server/audit";

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/billing/transactions",
    schema: billingPaymentSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.BILLING_COLLECT,
    handler: async ({ requestId, tenant, body }) => {
      if (body.type === "REFUND" && !tenant.permissions.has(PERMISSIONS.BILLING_REFUND)) {
        throw new ForbiddenError(
          `Role ${tenant.role} does not permit ${PERMISSIONS.BILLING_REFUND}`,
          "INSUFFICIENT_PERMISSION"
        );
      }

      const result = await recordReceiptTransaction({
        shopId: tenant.shopId,
        input: body,
        actorId: tenant.auth.userId,
      });

      if (!result.duplicate) {
        await recordAuditLog({
          shopId: tenant.shopId,
          actorId: tenant.auth.userId,
          actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
          action: body.type === "REFUND" ? "SETU_REFUND_RECORDED" : "SETU_PAYMENT_RECORDED",
          targetType: "transactions",
          targetId: result.transaction.id,
          requestId,
          metadata: {
            receiptId: result.receipt.id,
            amount: result.transaction.amount,
            method: result.transaction.method,
          },
        });
      }

      return NextResponse.json(
        {
          success: true,
          requestId,
          duplicate: result.duplicate,
          receipt: result.receipt,
          transaction: result.transaction,
        },
        { status: result.duplicate ? 200 : 201 }
      );
    },
  });
}
