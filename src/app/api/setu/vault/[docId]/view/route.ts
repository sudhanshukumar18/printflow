import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { resolveShopMemberContext } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import { createRequestId, toErrorResponse } from "@/lib/server/errors/app-error";
import { downloadAuthorizedVaultDocument } from "@/lib/server/services/vault-service";
import { recordAuditLog } from "@/lib/server/audit";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ docId: string }> }
) {
  const requestId = createRequestId();
  try {
    const { docId } = await params;
    const url = new URL(req.url);
    const shopId = url.searchParams.get("shopId") || "";
    const isDownload = url.searchParams.get("download") === "1";

    const authCtx = await getServerAuthContext();
    const tenant = await resolveShopMemberContext({
      authCtx,
      shopId,
      requiredPermission: PERMISSIONS.VAULT_READ,
    });

    const { doc, bytes } = await downloadAuthorizedVaultDocument({
      shopId: tenant.shopId,
      docId,
    });

    await recordAuditLog({
      shopId: tenant.shopId,
      actorId: tenant.auth.userId,
      actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
      action: isDownload ? "VAULT_DOCUMENT_DOWNLOADED" : "VAULT_DOCUMENT_VIEWED",
      targetType: "customerDocuments",
      targetId: doc.id,
      requestId,
      metadata: {
        customerId: doc.customerId,
        category: doc.category,
      },
    });

    const disposition = isDownload ? "attachment" : "inline";
    const safeName = doc.fileName.replace(/["\r\n]/g, "_");

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType || "application/octet-stream",
        "Content-Disposition": `${disposition}; filename="${safeName}"`,
        "Cache-Control": "private, no-store",
        "x-request-id": requestId,
      },
    });
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}
