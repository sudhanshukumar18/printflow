import crypto from "crypto";
import { getAdminDb } from "../firebase-admin";
import { redactSensitiveText, serverLogger } from "../logger";
import type { ShopMemberRole } from "../permissions";

export interface AuditLogInput {
  shopId: string;
  actorId: string;
  actorRole: ShopMemberRole | "ADMIN" | "SYSTEM";
  action: string;
  targetType: string;
  targetId: string;
  requestId?: string;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

function sanitizeMetadata(
  metadata?: Record<string, string | number | boolean | null | undefined>
): Record<string, string | number | boolean | null> {
  if (!metadata) return {};
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(metadata)) {
    const lower = k.toLowerCase();
    if (
      lower.includes("aadhaar") ||
      lower.includes("password") ||
      lower.includes("token") ||
      lower.includes("secret") ||
      lower.includes("key")
    ) {
      out[k] = "[REDACTED]";
      continue;
    }
    if (typeof v === "string") {
      out[k] = redactSensitiveText(v);
    } else if (v === undefined) {
      out[k] = null;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  const db = getAdminDb();
  const auditId = `aud_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const docData = {
    id: auditId,
    shopId: input.shopId,
    actorId: input.actorId,
    actorRole: input.actorRole,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    requestId: input.requestId || null,
    metadata: sanitizeMetadata(input.metadata),
    createdAt: new Date().toISOString(),
  };

  if (!db) {
    serverLogger.info({ audit: docData }, "Audit log recorded (no-db fallback)");
    return;
  }

  try {
    await db.collection("auditLogs").doc(auditId).set(docData);
  } catch (err) {
    serverLogger.warn(
      { err: err instanceof Error ? err.message : String(err), auditId, action: input.action },
      "Failed to persist audit log"
    );
  }
}
