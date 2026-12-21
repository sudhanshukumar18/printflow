import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerAuthContext } from "@/lib/server/auth";
import {
  createRequestId,
  ForbiddenError,
  toErrorResponse,
  UnauthorizedError,
} from "@/lib/server/errors/app-error";
import { parseJsonBody } from "@/lib/server/validation/parse";
import {
  migrateShopOwnersToMembers,
  rollbackMigratedShopMembers,
} from "@/lib/server/services/migration-service";

const migrationActionSchema = z.object({
  mode: z.enum(["dry-run", "execute", "rollback"]).default("dry-run"),
});

export async function POST(req: Request) {
  const requestId = createRequestId();
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) throw new UnauthorizedError();
    if (!authCtx.isAdmin) {
      throw new ForbiddenError("SuperAdmin privilege required for platform migration");
    }

    const body = await parseJsonBody(req, migrationActionSchema);
    if (body.mode === "rollback") {
      const result = await rollbackMigratedShopMembers(authCtx.userId);
      return NextResponse.json(
        { success: true, requestId, mode: "rollback", result },
        { headers: { "x-request-id": requestId } }
      );
    }

    const summary = await migrateShopOwnersToMembers({
      dryRun: body.mode === "dry-run",
      actorId: authCtx.userId,
    });

    return NextResponse.json(
      { success: true, requestId, summary },
      { headers: { "x-request-id": requestId } }
    );
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}
