import { NextResponse } from "next/server";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import { generateShopSetuReport } from "@/lib/server/services/report-service";
import type { SetuReportRange } from "@/lib/types/setu";

const VALID_RANGES = new Set<SetuReportRange>(["TODAY", "7D", "30D", "ALL"]);

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/reports",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.REPORT_VIEW,
    handler: async ({ requestId, tenant, url }) => {
      const rawRange = (url.searchParams.get("range") || "30D").toUpperCase() as SetuReportRange;
      const range: SetuReportRange = VALID_RANGES.has(rawRange) ? rawRange : "30D";

      const result = await generateShopSetuReport({
        shopId: tenant.shopId,
        range,
      });

      return NextResponse.json({
        success: true,
        requestId,
        report: result.report,
        exportRows: result.exportRows,
      });
    },
  });
}
