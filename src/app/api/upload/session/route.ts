import { NextResponse } from "next/server";
import crypto from "crypto";
import { getServerAuthContext } from "@/lib/server/auth";
import { resolveShopMemberContext } from "@/lib/server/auth/tenant";
import { PERMISSIONS } from "@/lib/server/permissions";
import { parseJsonBody } from "@/lib/server/validation/parse";
import { uploadSessionRequestSchema } from "@/lib/validation/setu";
import {
  createRequestId,
  ServiceUnavailableError,
  toErrorResponse,
  UnauthorizedError,
  ValidationError,
} from "@/lib/server/errors/app-error";
import { recordAuditLog } from "@/lib/server/audit";

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const ALLOWED_EXTENSIONS = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp", ".doc", ".docx"]);

export async function POST(req: Request) {
  const requestId = createRequestId();
  try {
    const signingSecret = process.env.UPLOAD_SIGNING_SECRET || process.env.CLERK_SECRET_KEY;
    if (!signingSecret) {
      throw new ServiceUnavailableError("Upload signing service is not configured");
    }

    const body = await parseJsonBody(req, uploadSessionRequestSchema);
    const authCtx = await getServerAuthContext();

    const lowerName = body.fileName.toLowerCase();
    const ext = lowerName.includes(".") ? lowerName.slice(lowerName.lastIndexOf(".")) : "";
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new ValidationError("Unsupported file extension for document upload");
    }

    if (body.contentType && !ALLOWED_MIME_TYPES.has(body.contentType)) {
      throw new ValidationError(`File type ${body.contentType} is not permitted`);
    }

    let storagePath: string;
    if (body.scope === "VAULT") {
      if (!authCtx) throw new UnauthorizedError("Authentication required for Vault uploads");
      if (!body.shopId) throw new ValidationError("shopId is required for Vault uploads");

      const tenant = await resolveShopMemberContext({
        authCtx,
        shopId: body.shopId,
        requiredPermission: PERMISSIONS.VAULT_UPLOAD,
      });

      const docId = `doc_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
      const sanitizedName = body.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      storagePath = `shops/${tenant.shopId}/vault/pending/${docId}/${sanitizedName}`;

      await recordAuditLog({
        shopId: tenant.shopId,
        actorId: tenant.auth.userId,
        actorRole: tenant.auth.isAdmin ? "ADMIN" : tenant.role,
        action: "VAULT_UPLOAD_SESSION_ISSUED",
        targetType: "customerDocuments",
        targetId: docId,
        requestId,
      });
    } else {
      // Order uploads allow authenticated users or active storefront sessions
      const sanitizedName = body.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const targetOrderNumber = (body.orderNumber || `PF_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "");
      storagePath = `orders/${targetOrderNumber}/${sanitizedName}`;
    }

    const expiresAtMs = Date.now() + 15 * 60 * 1000;
    const signature = crypto
      .createHmac("sha256", signingSecret)
      .update(`${storagePath}:${body.fileSize}:${expiresAtMs}`)
      .digest("hex");

    return NextResponse.json(
      {
        success: true,
        requestId,
        storagePath,
        ticket: signature,
        maxSizeBytes: MAX_FILE_SIZE,
        expiresAt: new Date(expiresAtMs).toISOString(),
      },
      { headers: { "x-request-id": requestId } }
    );
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}
