import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { resolveShopMemberContext, runWithTenantGuard } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import {
  createRequestId,
  toErrorResponse,
  ValidationError,
} from "@/lib/server/errors/app-error";
import { parseValueWithSchema } from "@/lib/server/validation/parse";
import { vaultMetadataSchema } from "@/lib/validation/setu";
import {
  VAULT_DOCUMENT_CATEGORIES,
  type VaultDocumentCategory,
} from "@/lib/types/setu";
import {
  deleteVaultDocument,
  listVaultDocuments,
  uploadVaultDocument,
} from "@/lib/server/services/vault-service";
import { recordAuditLog } from "@/lib/server/audit";

export async function GET(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "GET /api/setu/vault",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.VAULT_READ,
    handler: async ({ requestId, tenant, url }) => {
      const customerId = url.searchParams.get("customerId") || undefined;
      const rawCat = url.searchParams.get("category") || undefined;
      const category =
        rawCat && (VAULT_DOCUMENT_CATEGORIES as readonly string[]).includes(rawCat)
          ? (rawCat as VaultDocumentCategory)
          : undefined;
      const limit = Number(url.searchParams.get("limit") || 60);

      const documents = await listVaultDocuments({
        shopId: tenant.shopId,
        customerId,
        category,
        limit: Number.isFinite(limit) ? limit : 60,
      });

      return NextResponse.json({ success: true, requestId, documents });
    },
  });
}

export async function POST(req: Request) {
  const requestId = createRequestId();
  try {
    const authCtx = await getServerAuthContext();
    const formData = await req.formData();

    const shopId = String(formData.get("shopId") || "").trim();
    const tenant = await resolveShopMemberContext({
      authCtx,
      shopId,
      requiredPermission: PERMISSIONS.VAULT_UPLOAD,
    });

    const rawConsent = formData.get("consentAccepted");
    const consentAccepted = rawConsent === "true" || rawConsent === "1" || rawConsent === "on";
    const retentionDaysRaw = Number(formData.get("retentionDays") || 90);

    const meta = parseValueWithSchema(
      {
        shopId: tenant.shopId,
        customerId: String(formData.get("customerId") || ""),
        category: String(formData.get("category") || "OTHER"),
        label: String(formData.get("label") || ""),
        consentAccepted,
        applicationId: formData.get("applicationId")
          ? String(formData.get("applicationId"))
          : undefined,
        expiresAt: formData.get("expiresAt")
          ? String(formData.get("expiresAt")) || null
          : null,
        retentionDays: Number.isFinite(retentionDaysRaw) ? retentionDaysRaw : 90,
      },
      vaultMetadataSchema
    );

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new ValidationError("Document file is required");
    }

    const arrayBuf = await fileEntry.arrayBuffer();
    const document = await uploadVaultDocument({
      shopId: tenant.shopId,
      meta,
      fileBytes: Buffer.from(arrayBuf),
      fileName: fileEntry.name || "document.pdf",
      mimeType: fileEntry.type || "application/octet-stream",
      actorId: tenant.auth.userId,
    });

    await recordAuditLog({
      shopId: tenant.shopId,
      actorId: tenant.auth.userId,
      actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
      action: "VAULT_DOCUMENT_UPLOADED",
      targetType: "customerDocuments",
      targetId: document.id,
      requestId,
      metadata: {
        customerId: document.customerId,
        category: document.category,
        fileSize: document.fileSize,
      },
    });

    return NextResponse.json(
      { success: true, requestId, document },
      { status: 201, headers: { "x-request-id": requestId } }
    );
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}

export async function DELETE(req: Request) {
  return runWithTenantGuard({
    req,
    routeName: "DELETE /api/setu/vault",
    resolveShopId: (_body, url) => url.searchParams.get("shopId") || "",
    requiredPermission: PERMISSIONS.VAULT_DELETE,
    auditAction: { action: "VAULT_DOCUMENT_DELETED", targetType: "customerDocuments" },
    handler: async ({ requestId, tenant, url }) => {
      const docId = url.searchParams.get("docId") || "";
      if (!docId.trim()) {
        throw new ValidationError("docId query parameter is required");
      }

      const deleted = await deleteVaultDocument({
        shopId: tenant.shopId,
        docId,
      });

      return NextResponse.json({ success: true, requestId, deletedId: deleted.id });
    },
  });
}
