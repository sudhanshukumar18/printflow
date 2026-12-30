import { NextResponse } from "next/server";
import { z } from "zod";
import { runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import {
  govServiceSchema,
  govServiceUpdateSchema,
  SETU_SERVICE_CATEGORIES,
} from "@/lib/validation/setu";
import type { SetuServiceCategory } from "@/lib/types/setu";
import {
  createShopGovService,
  listShopGovServices,
  seedDefaultGovServicesForShop,
  updateShopGovService,
} from "@/lib/server/repositories/gov-service-repo";

const postGovServiceUnionSchema = z.union([
  z.object({
    action: z.literal("SEED_DEFAULTS"),
    shopId: z.string().trim().min(2).max(120),
  }),
  govServiceSchema,
]);

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/services",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.SERVICE_CATALOG_READ,
    handler: async ({ requestId, tenant, url }) => {
      const activeOnly = url.searchParams.get("activeOnly") === "1";
      const rawCat = url.searchParams.get("category") || undefined;
      const category =
        rawCat && (SETU_SERVICE_CATEGORIES as readonly string[]).includes(rawCat)
          ? (rawCat as SetuServiceCategory)
          : undefined;

      const services = await listShopGovServices({
        shopId: tenant.shopId,
        activeOnly,
        category,
      });
      return NextResponse.json({ success: true, requestId, services });
    },
  });
}

export async function POST(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "POST /api/setu/services",
    schema: postGovServiceUnionSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.SERVICE_CATALOG_MANAGE,
    auditAction: { action: "GOV_SERVICE_CATALOG_MUTATED", targetType: "services" },
    handler: async ({ requestId, tenant, body }) => {
      if ("action" in body) {
        const seeded = await seedDefaultGovServicesForShop(tenant.shopId);
        return NextResponse.json(
          {
            success: true,
            requestId,
            createdCount: seeded.createdCount,
            services: seeded.services,
          },
          { status: 201 }
        );
      }

      const service = await createShopGovService({
        shopId: tenant.shopId,
        input: body,
      });
      return NextResponse.json({ success: true, requestId, service }, { status: 201 });
    },
  });
}

export async function PATCH(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "PATCH /api/setu/services",
    schema: govServiceUpdateSchema,
    resolveShopId: (body) => body.shopId,
    requiredPermission: PERMISSIONS.SERVICE_CATALOG_MANAGE,
    auditAction: { action: "GOV_SERVICE_UPDATED", targetType: "services" },
    handler: async ({ requestId, tenant, body }) => {
      const service = await updateShopGovService({
        shopId: tenant.shopId,
        input: body,
      });
      return NextResponse.json({ success: true, requestId, service });
    },
  });
}
